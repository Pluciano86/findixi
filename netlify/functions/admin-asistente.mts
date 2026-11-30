// Asistente de IA del panel de administración. Solo administradores de Findixi.
// Consulta datos y prepara propuestas; los cambios los aplica el navegador del admin cuando él aprueba.
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_FE_MODEL } from './_shared/experience-model.js';
import { createOpenAIProvider } from './_shared/fe/openai.js';
import { TOOL_DEFINITIONS, createToolbox, instrucciones } from './_shared/admin-asistente/tools.js';

const ORIGENES = new Set([
  'https://administ.findixi.com', 'https://test.findixi.com', 'https://findixi.com',
  'http://localhost:8888', 'http://127.0.0.1:8888', 'http://localhost:5500', 'http://127.0.0.1:5500',
]);
const ROLES = new Set(['admin', 'owner', 'superadmin', 'app_admin', 'app_owner', 'app_superadmin']);
const MAX_PASOS = 8;

const cors = (origin: string | null) => ({
  'Access-Control-Allow-Origin': origin && ORIGENES.has(origin) ? origin : 'https://administ.findixi.com',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Vary': 'Origin',
});

export default async function handler(request: Request) {
  const origin = request.headers.get('origin');
  const json = (status: number, body: unknown) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', ...cors(origin) } });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
  if (request.method !== 'POST') return json(405, { error: 'Método no permitido.' });
  if (origin && !ORIGENES.has(origin)) return json(403, { error: 'Origen no permitido.' });

  const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';
  const url = env('SUPABASE_URL'), serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const apiKey = env('OPENAI_API_KEY') || env('OPENAI_KEY');
  if (!url || !serviceKey || !apiKey) return json(503, { error: 'Configuración pendiente.' });

  let body: any;
  try {
    const raw = await request.text();
    if (raw.length > 5_500_000) return json(413, { error: 'Las fotos pesan demasiado. Usa menos o más pequeñas.' });
    body = JSON.parse(raw);
  } catch { return json(400, { error: 'Solicitud inválida.' }); }

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return json(401, { error: 'Inicia sesión.' });
  const { data: u, error: ue } = await db.auth.getUser(token);
  if (ue || !u?.user) return json(401, { error: 'Sesión vencida. Entra de nuevo.' });
  // Mismo criterio que la base de datos (fn_is_app_admin): rol_app en app_metadata del usuario.
  const rol = String(u.user.app_metadata?.rol_app || '').trim().toLowerCase();
  const { data: perfil } = await db.from('usuarios').select('nombre').eq('id', u.user.id).maybeSingle();
  if (!ROLES.has(rol)) return json(403, { error: 'Solo administradores.' });

  const mensaje = typeof body?.mensaje === 'string' ? body.mensaje.trim().slice(0, 2000) : '';
  const imagenes = (Array.isArray(body?.imagenes) ? body.imagenes : [])
    .filter((x: any) => typeof x === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(x) && x.length < 2_000_000).slice(0, 4);
  if (!mensaje && !imagenes.length) return json(400, { error: 'Escribe algo o adjunta una foto.' });
  const historial = (Array.isArray(body?.historial) ? body.historial : []).slice(-8)
    .filter((h: any) => ['user', 'assistant'].includes(h?.rol) && typeof h?.texto === 'string')
    .map((h: any) => ({ role: h.rol, content: h.texto.slice(0, 2000) }));

  const nota = imagenes.length ? `\n(Adjuntó ${imagenes.length} foto(s) en este mensaje, numeradas del 1 al ${imagenes.length} en el orden en que van.)` : '';
  const contenido: any[] = [{ type: 'input_text', text: (mensaje || 'Mira la(s) foto(s) adjunta(s).') + nota }];
  for (const img of imagenes) contenido.push({ type: 'input_image', image_url: img, detail: 'high' });
  const input: any[] = [...historial, { role: 'user', content: contenido }];

  const toolbox = createToolbox({ db, fotos: imagenes.length });
  const provider = createOpenAIProvider({
    apiKey, model: env('ADMIN_ASSISTANT_MODEL') || env('FE_MODEL') || DEFAULT_FE_MODEL,
    reasoningEffort: env('ADMIN_ASSISTANT_REASONING') || 'low',
  });
  const instructions = instrucciones({ nombreAdmin: perfil?.nombre });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: unknown) => controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      const signal = AbortSignal.timeout(90000);
      let texto = '';
      const usadas: string[] = [];
      try {
        for (let paso = 0; paso < MAX_PASOS; paso++) {
          const ultimo = paso === MAX_PASOS - 1;
          const r = await provider.step({ instructions, input, signal, tools: ultimo ? [] : TOOL_DEFINITIONS, onText: (d: string) => { texto += d; send('text', d); } });
          if (!r.calls.length) break;
          input.push(...r.output);
          const salidas = await Promise.all(r.calls.map(async (call: any) => {
            usadas.push(call.name);
            send('status', etiqueta(call.name));
            const out = await toolbox.run(call.name, call.arguments);
            return { type: 'function_call_output', call_id: call.call_id, output: JSON.stringify(out).slice(0, 60000) };
          }));
          input.push(...salidas);
        }
        send('done', { texto: texto.trim(), propuestas: toolbox.propuestas });
        console.log(JSON.stringify({ asistente: 'turno', admin: u.user.id, herramientas: usadas, propuestas: toolbox.propuestas.length, fotos: imagenes.length }));
      } catch (e: any) {
        console.error(JSON.stringify({ asistente: 'error', message: e?.message, detail: e?.detail }));
        send('error', { error: e?.name === 'TimeoutError' ? 'Se tardó demasiado. Intenta de nuevo.' : 'El asistente no está disponible ahora.' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', ...cors(origin) } });
}

function etiqueta(name: string) {
  return ({
    buscar_comercios: 'Buscando comercios…', ver_comercio: 'Revisando el comercio…',
    proponer_cambio_comercio: 'Preparando el cambio…', proponer_horario: 'Preparando el horario…',
    proponer_horario_especial: 'Preparando el horario especial…', proponer_quitar_horario_especial: 'Preparando…', proponer_plan: 'Preparando el plan…',
    resumen_admin: 'Revisando qué necesita atención…', buscar_registros: 'Buscando…', ver_registro: 'Revisando…', proponer_cambios: 'Preparando el cambio…',
    proponer_imagen: 'Preparando la foto…', proponer_crear: 'Preparando lo nuevo…', proponer_categorias_comercio: 'Preparando las categorías…',
  } as Record<string, string>)[name] || 'Trabajando…';
}

export const config = { rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
