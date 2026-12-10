// Todos los días: los reclamos provisionales que pasaron sus 14 días sin subir
// el Registro de Comerciante pierden el acceso (la información del negocio se queda).
import { createClient } from '@supabase/supabase-js';

import { esSitioPrincipal, saltado } from './_shared/sitio-principal.js';
const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';

export default async function handler(_req?: Request, context?: any) {
  if (!esSitioPrincipal(context)) return saltado();
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('sin configuración', { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const ahora = new Date().toISOString();
  const { data } = await db.from('reclamos_comercio').select('id,idComercio,user_id')
    .eq('estado', 'provisional').lt('vence_en', ahora).limit(500);
  for (const r of data || []) {
    await db.from('reclamos_comercio').update({ estado: 'vencido', updated_at: ahora }).eq('id', r.id);
    const { error } = await db.rpc('fn_reclamo_servidor', {
      p_comercio: r.idComercio, p_quitar_acceso: r.user_id, p_si_owner: r.user_id,
      p_cambios: { owner_user_id: null, estado_propiedad: 'no_reclamado', estado_verificacion: 'none', propietario_verificado: false, bloqueo_datos_criticos: false },
    });
    if (error) console.error('[reclamo-vencer]', r.idComercio, error.message);
  }
  console.log('[reclamo-vencer] vencidos:', (data || []).length);
  return new Response('ok');
}

export const config = { schedule: '@daily' };
