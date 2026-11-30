// Todos los días: los reclamos provisionales que pasaron sus 14 días sin subir
// el Registro de Comerciante pierden el acceso (la información del negocio se queda).
import { createClient } from '@supabase/supabase-js';

const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';

export default async function handler() {
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('sin configuración', { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const ahora = new Date().toISOString();
  const { data } = await db.from('reclamos_comercio').select('id,idComercio,user_id')
    .eq('estado', 'provisional').lt('vence_en', ahora).limit(500);
  for (const r of data || []) {
    await db.from('reclamos_comercio').update({ estado: 'vencido', updated_at: ahora }).eq('id', r.id);
    await db.from('UsuarioComercios').delete().eq('idUsuario', r.user_id).eq('idComercio', r.idComercio);
    await db.from('Comercios').update({
      owner_user_id: null, estado_propiedad: 'no_reclamado', estado_verificacion: 'none',
      propietario_verificado: false, bloqueo_datos_criticos: false,
    }).eq('id', r.idComercio).eq('owner_user_id', r.user_id);
  }
  console.log('[reclamo-vencer] vencidos:', (data || []).length);
  return new Response('ok');
}

export const config = { schedule: '@daily' };
