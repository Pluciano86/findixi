// Todos los días a las 5:05 AM (Puerto Rico) archiva los especiales cuyo día ya pasó.
// No se borra nada: quedan en "Tus especiales" del dueño para volver a usarlos.
import { createClient } from '@supabase/supabase-js';

import { esSitioPrincipal, saltado } from './_shared/sitio-principal.js';
const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';

export default async function handler(_req?: Request, context?: any) {
  if (!esSitioPrincipal(context)) return saltado();
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('sin configuración', { status: 500 });
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('fn_especiales_archivar');
  if (error) {
    console.error('[especiales-archivar]', error.message);
    return new Response(error.message, { status: 500 });
  }
  console.log('[especiales-archivar] archivados:', data);
  return new Response(JSON.stringify({ ok: true, archivados: data }), { headers: { 'Content-Type': 'application/json' } });
}

// 09:05 UTC = 5:05 AM en Puerto Rico (no hay cambio de hora en PR)
export const config = { schedule: '5 9 * * *' };
