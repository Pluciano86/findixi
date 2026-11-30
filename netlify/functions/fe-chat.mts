// "¿Pa' dónde vamos hoy?" — FE v2 conversation endpoint (streams Server-Sent Events).
// The previous engine (experience-pilot) is left untouched.
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_FE_MODEL } from './_shared/experience-model.js';
import { createOpenAIProvider } from './_shared/fe/openai.js';
import { createToolbox } from './_shared/fe/tools.js';
import { runTurn } from './_shared/fe/engine.js';
import { buildInstructions } from './_shared/fe/prompt.js';
import { sessionSecret, seal, open, newAnonId } from './_shared/fe/session.js';
import { point, loadTowns, distanceKm } from './_shared/fe/data.js';

const ALLOWED_ORIGINS = new Set([
  'https://test.findixi.com', 'https://findixi.com', 'https://www.findixi.com',
  'http://localhost:8888', 'http://127.0.0.1:8888',
]);

const json = (status, body) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export default async function handler(request: Request) {
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' });
  const origin = request.headers.get('origin');
  // Native apps send no Origin; browsers must come from a Findixi site.
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json(403, { error: 'origin_denied' });

  const env = (key: string) => (globalThis as any).Netlify?.env?.get(key)?.trim() || process.env[key]?.trim() || '';
  const url = env('SUPABASE_URL'), serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const apiKey = env('OPENAI_KEY') || env('OPENAI_API_KEY');
  const secret = sessionSecret(env);
  if (!url || !serviceKey || !apiKey || !secret) return json(503, { error: 'configuration_pending' });

  let body: any;
  try {
    const raw = await request.text();
    if (raw.length > 30000) return json(413, { error: 'too_large' });
    body = JSON.parse(raw);
  } catch { return json(400, { error: 'invalid_request' }); }
  const question = typeof body?.question === 'string' ? body.question.trim() : '';
  if (!question || question.length > 1000) return json(400, { error: 'invalid_question' });

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // Login is optional: an account only adds personalization (saved preferences).
  let userId: string | null = null;
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (token) {
    const { data, error } = await db.auth.getUser(token);
    if (!error && data?.user) userId = data.user.id;
  }

  const previous = open(body.session, secret);
  let uid: string;
  let state: any = {};
  if (previous && (previous.uid === userId || (userId && previous.uid.startsWith('anon:')) || (!userId && previous.uid.startsWith('anon:')))) {
    uid = userId || previous.uid;   // an anonymous chat continues after login
    state = previous.state;
  } else {
    uid = userId || newAnonId();
  }

  const loc = body.userLocation;
  const userLocation = loc && point(loc) ? { latitud: Number(loc.latitud), longitud: Number(loc.longitud) } : null;

  let preferences = '';
  if (userId) {
    const { data } = await db.from('fe_user_memory').select('consent,preferences').eq('user_id', userId).maybeSingle();
    if (data?.consent === true) preferences = String(data.preferences || '').slice(0, 800);
  }

  let userTown: string | null = null;
  if (userLocation) {
    try {
      const { towns } = await loadTowns(db);
      userTown = towns.map((t: any) => ({ t, d: distanceKm(userLocation, t) }))
        .filter((x: any) => Number.isFinite(x.d)).sort((a: any, b: any) => a.d - b.d)[0]?.t?.nombre || null;
    } catch { /* location context is optional */ }
  }

  const known = new Map<string, any>((state.known || []).map((c: any) => [c.ref, c]));
  const toolbox = createToolbox({
    db, known, userLocation,
    weatherKey: env('OPENWEATHER_API_KEY') || env('OPENWEATHER_BROWSER_KEY') || env('NEXT_PUBLIC_OPENWEATHER_API_KEY') || env('VITE_OPENWEATHER_API_KEY') || null,
  });
  const provider = createOpenAIProvider({
    apiKey, model: env('FE_MODEL') || env('FE_OPENAI_MODEL') || DEFAULT_FE_MODEL,
    reasoningEffort: env('FE_REASONING_EFFORT') || 'low',
  });
  const instructions = buildInstructions({ hasLocation: !!userLocation, userTown, preferences, lang: ['en','zh','fr','pt','de','it','ko','ja'].includes(body?.lang) ? body.lang : 'es' });
  const history = Array.isArray(state.history) ? state.history.slice(-6) : [];

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const abort = AbortSignal.timeout(45000);
      try {
        const result = await runTurn({ provider, instructions, history, question, toolbox, emit: send, signal: abort });
        const nextState = {
          history: [...history, { user: question.slice(0, 1000), guide: result.text.slice(0, 1500) }].slice(-6),
          known: [...toolbox.known.entries()].slice(-12).map(([ref, c]) => ({ ref, ...compactCard(c) })),
        };
        send('done', { session: seal(nextState, uid, secret), loggedIn: !!userId });
        console.log(JSON.stringify({ fe: 'turn', tools: result.toolLog.map((t: any) => t.name), cards: result.cards.length, anon: !userId }));
      } catch (error: any) {
        console.error(JSON.stringify({ fe: 'error', message: error?.message, detail: error?.detail }));
        send('error', { error: error?.name === 'TimeoutError' ? 'timeout' : 'unavailable' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' },
  });
}

// Keep only what a card needs so the session token stays small.
function compactCard(c: any) {
  const keep = ['tipo', 'id', 'nombre', 'nombreSucursal', 'municipio', 'portada', 'logo', 'telefono', 'latitud', 'longitud', 'perfil', 'fecha', 'horainicio', 'lugar', 'boleteria', 'mar', 'clima', 'gratis', 'distancia_km', 'minutos_aprox'];
  return Object.fromEntries(keep.filter((k) => c?.[k] != null).map((k) => [k, c[k]]));
}

export const config = { rateLimit: { windowLimit: 12, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
