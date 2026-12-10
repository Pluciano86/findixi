import { createClient } from '@supabase/supabase-js';
import { sincronizarMenuWeb } from './_shared/menu-web-sync-core.js';

import { esSitioPrincipal, saltado } from './_shared/sitio-principal.js';
// Respaldo automático: copia a Findixi los menús de la web de cada comercio (tabla comercio_menu_web).
// Corre cada hora; cada comercio se actualiza si pasaron 20 horas desde la última copia.
// Para copiar al momento está menu-web-copiar (botón "Copiar ahora" en el admin).
export const config = { schedule: '23 * * * *' };

export default async (_request, context) => {
  if (!esSitioPrincipal(context)) return saltado();
  const env = (name: string) => Netlify.env.get(name) || '';
  if (context.site.id !== 'f935bb3d-8904-43cc-b67d-448fde9f7b5b') return;
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } });
  const limite = new Date(Date.now() - 20 * 3600 * 1000).toISOString();
  const { data: pendientes, error } = await db.from('comercio_menu_web')
    .select('comercio_id,url,actualizado')
    .eq('importar', true)
    .or(`actualizado.is.null,actualizado.lt.${limite}`)
    .limit(10);
  if (error) throw new Error('menu_web_config_no_disponible');
  const resumen = [];
  for (const fila of pendientes || []) resumen.push(await sincronizarMenuWeb(db, fila));
  console.info(JSON.stringify({ job: 'menu-web-sync', revisados: resumen.length, resumen }));
};
