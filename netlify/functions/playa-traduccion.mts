// Traducción de la ficha completa de una playa (descripción, cómo llegar y datos de la ficha).
// GET /.netlify/functions/playa-traduccion?id=391&lang=en
// Se traduce una sola vez por playa e idioma y se guarda en playas_traducciones.
// Si el texto en español cambia (fuente_hash distinto), se vuelve a traducir.
// Reemplaza a la Edge Function translate-playa de Supabase, que está en mantenimiento.
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';
import { DEFAULT_FE_MODEL, modelRequestOptions } from './_shared/experience-model.js';

const IDIOMAS = new Set(['en', 'fr', 'de', 'pt', 'it', 'zh', 'ko', 'ja']);
const NOMBRE_IDIOMA: Record<string, string> = {
  en: 'English', fr: 'French', de: 'German', pt: 'Portuguese (Brazil)', it: 'Italian',
  zh: 'Simplified Chinese', ko: 'Korean', ja: 'Japanese',
};
const CAMPOS = ['descripcion', 'acceso', 'ideal_para', 'tipo_agua', 'costo', 'mejor_momento', 'servicios', 'consejo_local', 'advertencias'];

const responder = (status: number, body: unknown, cache = 'no-store') =>
  Response.json(body, { status, headers: { 'Cache-Control': cache, 'Access-Control-Allow-Origin': '*' } });

function textoDeRespuesta(r: any): string {
  return (r?.output || [])
    .filter((o: any) => o.type === 'message')
    .flatMap((m: any) => m.content || [])
    .filter((c: any) => c.type === 'output_text')
    .map((c: any) => c.text)
    .join('');
}

async function traducir(apiKey: string, model: string, lang: string, origen: Record<string, string>) {
  const respuesta = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model,
      store: false,
      ...modelRequestOptions(model),
      instructions:
        `Translate the values of this JSON from Puerto Rican Spanish into ${NOMBRE_IDIOMA[lang]} for travelers reading a beach guide. ` +
        'Keep the same keys. Keep place names, brand names and prices exactly as written (for example "$5", "DRNA", "La Paseadora"). ' +
        'Keep it short, natural and faithful; do not add information. Return only the JSON object.',
      input: `JSON to translate:\n${JSON.stringify(origen)}`,
      // Formato estricto: los mismos campos que se enviaron, todos como texto
      text: {
        format: {
          type: 'json_schema',
          name: 'ficha_traducida',
          strict: true,
          schema: {
            type: 'object',
            additionalProperties: false,
            required: Object.keys(origen),
            properties: Object.fromEntries(Object.keys(origen).map((k) => [k, { type: 'string' }])),
          },
        },
      },
    }),
  });
  if (!respuesta.ok) {
    const detalle = await respuesta.text().catch(() => '');
    throw new Error(`openai_${respuesta.status} ${detalle.slice(0, 300)}`);
  }
  const datos = JSON.parse(textoDeRespuesta(await respuesta.json()) || '{}');
  const limpio: Record<string, string | null> = {};
  for (const campo of Object.keys(origen)) {
    const valor = typeof datos?.[campo] === 'string' ? datos[campo].trim() : '';
    limpio[campo] = valor ? valor.slice(0, 2000) : null;
  }
  return limpio;
}

export default async function handler(request: Request) {
  if (request.method !== 'GET') return responder(405, { error: 'method_not_allowed' });
  const url = new URL(request.url);
  const id = Number(url.searchParams.get('id'));
  const lang = String(url.searchParams.get('lang') || '').toLowerCase().split('-')[0];
  if (!Number.isInteger(id) || id <= 0 || !IDIOMAS.has(lang)) return responder(400, { error: 'invalid_request' });

  const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';
  const supabaseUrl = env('SUPABASE_URL'), serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const apiKey = env('OPENAI_API_KEY') || env('OPENAI_KEY');
  if (!supabaseUrl || !serviceKey) return responder(503, { error: 'configuration_pending' });
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: playa, error } = await db.from('playas').select(['id', ...CAMPOS].join(',')).eq('id', id).maybeSingle();
  if (error) return responder(500, { error: 'db_error' });
  if (!playa) return responder(404, { error: 'not_found' });

  const origen: Record<string, string> = {};
  for (const campo of CAMPOS) {
    const valor = typeof (playa as any)[campo] === 'string' ? (playa as any)[campo].trim() : '';
    if (valor) origen[campo] = valor;
  }
  if (!Object.keys(origen).length) return responder(200, { ok: true, data: {} }, 'public, max-age=3600');
  const huella = createHash('sha256').update(JSON.stringify(origen)).digest('hex').slice(0, 32);

  const { data: guardada } = await db.from('playas_traducciones')
    .select(CAMPOS.join(',') + ',fuente_hash').eq('idplaya', id).eq('lang', lang).maybeSingle();
  if (guardada && (guardada as any).fuente_hash === huella) {
    const data = Object.fromEntries(CAMPOS.map((c) => [c, (guardada as any)[c] ?? null]));
    return responder(200, { ok: true, source: 'cache', data }, 'public, max-age=3600');
  }

  if (!apiKey) return responder(503, { error: 'configuration_pending' });
  try {
    const traducido = await traducir(apiKey, env('FE_OPENAI_MODEL') || DEFAULT_FE_MODEL, lang, origen);
    const fila: Record<string, unknown> = { idplaya: id, lang, fuente_hash: huella, updated_at: new Date().toISOString() };
    for (const campo of CAMPOS) fila[campo] = traducido[campo] ?? null;
    await db.from('playas_traducciones').upsert(fila, { onConflict: 'idplaya,lang' });
    const data = Object.fromEntries(CAMPOS.map((c) => [c, traducido[c] ?? null]));
    return responder(200, { ok: true, source: 'translated', data }, 'public, max-age=3600');
  } catch (e: any) {
    console.error(JSON.stringify({ playaTraduccion: 'error', id, lang, message: e?.message }));
    return responder(502, { error: 'translation_failed' });
  }
}

export const config = { rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
