// Admin: "Revisar ahora" en Eventos por aprobar. Solo administradores.
import { createClient } from '@supabase/supabase-js';
import { revisarCuentas, releerSugerido } from './_shared/eventos-instagram.js';

const ROLES_ADMIN = new Set(['admin', 'owner', 'superadmin', 'app_admin', 'app_owner', 'app_superadmin']);
const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (status: number, data: unknown) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });

export default async function handler(request: Request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return json(405, { ok: false, error: 'Método no permitido.' });
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json(500, { ok: false, error: 'Falta configuración del servidor.' });
  const db = createClient(url, key, { auth: { persistSession: false } });

  const jwt = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: u } = jwt ? await db.auth.getUser(jwt) : { data: null as any };
  const user = u?.user;
  if (!user) return json(401, { ok: false, error: 'Tienes que entrar de nuevo.' });
  let esAdmin = ROLES_ADMIN.has(String(user.app_metadata?.rol_app || '').trim().toLowerCase());
  if (!esAdmin) { const { data } = await db.rpc('fn_is_app_admin', { p_uid: user.id }).catch(() => ({ data: false })); esAdmin = data === true; }
  if (!esAdmin) return json(403, { ok: false, error: 'Solo administradores.' });

  const token = env('META_IG_TOKEN'), apiKey = env('OPENAI_KEY') || env('OPENAI_API_KEY');
  if (!token) return json(400, { ok: false, error: 'Falta conectar Instagram (META_IG_TOKEN en Netlify).' });
  if (!apiKey) return json(400, { ok: false, error: 'Falta la clave de la AI.' });

  const body = await request.json().catch(() => ({}));
  const m: any = await import('sharp');
  if (body.accion === 'releer') {
    try {
      const r = await releerSugerido(db, Number(body.id), { apiKey, model: env('EVENTOS_AI_MODEL') || undefined, sharp: m.default || m });
      return json(200, { ok: true, ...r });
    } catch (e: any) { return json(400, { ok: false, error: e?.message || 'No se pudo leer otra vez.' }); }
  }
  const resumen = await revisarCuentas(db, {
    token, apiKey, model: env('EVENTOS_AI_MODEL') || undefined, igUserId: env('META_IG_USER_ID') || undefined,
    soloFuenteId: Number(body.fuente_id) || null, sharp: m.default || m, presupuestoMs: 9200,
  });
  return json(200, { ok: true, ...resumen });
}

