// Reportes de la gente sobre un lugar: "está cerrado", "el horario es otro", "el precio es otro".
//   GET  /.netlify/functions/lugar-reportes?id=123   → reportes de las últimas 24 horas
//   POST /.netlify/functions/lugar-reportes  { id, tipo }  → guarda un reporte (sin cuenta)
// Una misma persona (huella anónima por IP + navegador, sin guardar la IP) solo puede
// reportar lo mismo en el mismo lugar una vez cada 6 horas, y hay límite por minuto.
// Los reportes también sirven para que revisemos la ficha.
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';

const TIPOS = new Set(['cerrado', 'horario_distinto', 'precio_distinto']);
const VENTANA_HORAS = 24;
const ESPERA_HORAS = 6;
const ORIGENES = new Set([
  'https://test.findixi.com', 'https://findixi.com', 'https://www.findixi.com',
  'http://localhost:8888', 'http://127.0.0.1:8888',
]);

const responder = (status: number, body: unknown, cache = 'no-store') =>
  Response.json(body, { status, headers: { 'Cache-Control': cache } });

export default async function handler(request: Request) {
  const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';
  const supabaseUrl = env('SUPABASE_URL'), serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return responder(503, { error: 'configuration_pending' });
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  if (request.method === 'GET') {
    const id = Number(new URL(request.url).searchParams.get('id'));
    if (!Number.isInteger(id) || id <= 0) return responder(400, { error: 'invalid_request' });
    const desde = new Date(Date.now() - VENTANA_HORAS * 3600 * 1000).toISOString();
    const { data, error } = await db.from('lugares_reportes')
      .select('tipo,creado_en').eq('idlugar', id).gte('creado_en', desde)
      .order('creado_en', { ascending: false }).limit(500);
    if (error) return responder(500, { error: 'db_error' });
    // { "cerrado": { "cantidad": 2, "ultimo": "2026-11-28T…" } }
    const resumen: Record<string, { cantidad: number; ultimo: string }> = {};
    for (const r of data || []) {
      const actual = resumen[r.tipo];
      if (actual) actual.cantidad += 1;
      else resumen[r.tipo] = { cantidad: 1, ultimo: r.creado_en };
    }
    return responder(200, { ok: true, horas: VENTANA_HORAS, data: resumen }, 'public, max-age=60');
  }

  if (request.method !== 'POST') return responder(405, { error: 'method_not_allowed' });
  const origin = request.headers.get('origin');
  if (origin && !ORIGENES.has(origin)) return responder(403, { error: 'origin_denied' });

  let body: any;
  try {
    const raw = await request.text();
    if (raw.length > 500) return responder(413, { error: 'too_large' });
    body = JSON.parse(raw);
  } catch { return responder(400, { error: 'invalid_request' }); }
  const id = Number(body?.id);
  const tipo = String(body?.tipo || '');
  if (!Number.isInteger(id) || id <= 0 || !TIPOS.has(tipo)) return responder(400, { error: 'invalid_request' });

  const { data: lugar } = await db.from('LugaresTuristicos').select('id').eq('id', id).eq('activo', true).maybeSingle();
  if (!lugar) return responder(404, { error: 'not_found' });

  const ip = request.headers.get('x-nf-client-connection-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  const sal = serviceKey.slice(-24);
  const huella = createHash('sha256').update(`${sal}|${ip}|${request.headers.get('user-agent') || ''}`).digest('hex').slice(0, 40);

  const espera = new Date(Date.now() - ESPERA_HORAS * 3600 * 1000).toISOString();
  const { data: previo } = await db.from('lugares_reportes')
    .select('id').eq('huella', huella).eq('idlugar', id).eq('tipo', tipo).gte('creado_en', espera).limit(1);
  if (previo?.length) return responder(200, { ok: true, repetido: true });

  const { error } = await db.from('lugares_reportes').insert({ idlugar: id, tipo, huella });
  if (error) return responder(500, { error: 'db_error' });
  return responder(200, { ok: true });
}

export const config = { rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
