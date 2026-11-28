// Reportes de la gente: sargazo y aguas vivas en una playa.
//   GET  /.netlify/functions/playa-reportes?ids=391,525   → reportes de las últimas 6 horas por playa
//   POST /.netlify/functions/playa-reportes  { id, tipo }  → guarda un reporte (sin cuenta)
// Para evitar abusos: una misma persona (huella anónima por IP + navegador, sin guardar la IP)
// solo puede reportar lo mismo en la misma playa una vez cada 3 horas, y hay límite por minuto.
import { createClient } from '@supabase/supabase-js';
import { createHash } from 'node:crypto';

const TIPOS = new Set(['sargazo', 'aguas_vivas']);
const VENTANA_HORAS = 6;
const ESPERA_HORAS = 3;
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
  const desde = new Date(Date.now() - VENTANA_HORAS * 3600 * 1000).toISOString();

  if (request.method === 'GET') {
    const ids = String(new URL(request.url).searchParams.get('ids') || '')
      .split(',').map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 100);
    if (!ids.length) return responder(400, { error: 'invalid_request' });
    const { data, error } = await db.from('playas_reportes')
      .select('idplaya,tipo,creado_en').in('idplaya', ids).gte('creado_en', desde)
      .order('creado_en', { ascending: false }).limit(2000);
    if (error) return responder(500, { error: 'db_error' });
    // { "391": { "sargazo": { "cantidad": 3, "ultimo": "2026-11-28T…" } } }
    const resumen: Record<string, Record<string, { cantidad: number; ultimo: string }>> = {};
    for (const r of data || []) {
      const porPlaya = (resumen[r.idplaya] ||= {});
      const actual = porPlaya[r.tipo];
      if (actual) actual.cantidad += 1;
      else porPlaya[r.tipo] = { cantidad: 1, ultimo: r.creado_en };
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

  const { data: playa } = await db.from('playas').select('id').eq('id', id).maybeSingle();
  if (!playa) return responder(404, { error: 'not_found' });

  const ip = request.headers.get('x-nf-client-connection-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '';
  const sal = serviceKey.slice(-24);
  const huella = createHash('sha256').update(`${sal}|${ip}|${request.headers.get('user-agent') || ''}`).digest('hex').slice(0, 40);

  const espera = new Date(Date.now() - ESPERA_HORAS * 3600 * 1000).toISOString();
  const { data: previo } = await db.from('playas_reportes')
    .select('id').eq('huella', huella).eq('idplaya', id).eq('tipo', tipo).gte('creado_en', espera).limit(1);
  if (previo?.length) return responder(200, { ok: true, repetido: true });

  const { error } = await db.from('playas_reportes').insert({ idplaya: id, tipo, huella });
  if (error) return responder(500, { error: 'db_error' });
  return responder(200, { ok: true });
}

export const config = { rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
