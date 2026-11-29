import { leerMenuWeb } from './menu-web-readers.js';

// Lee el menú de la web de un comercio y lo copia a Findixi (fn_menu_web_sincronizar).
export async function sincronizarMenuWeb(db, fila) {
  try {
    const { lector, platos } = await leerMenuWeb(fila.url);
    const { data, error } = await db.rpc('fn_menu_web_sincronizar', { p_comercio: fila.comercio_id, p_items: platos, p_fuente: fila.url });
    if (error) throw new Error(error.message);
    return { comercio: fila.comercio_id, lector, platos: platos.length, ...data };
  } catch (e) {
    const motivo = String(e?.message || e).slice(0, 150);
    await db.from('comercio_menu_web').update({ estado: `error: ${motivo}`, actualizado: new Date().toISOString() }).eq('comercio_id', fila.comercio_id);
    return { comercio: fila.comercio_id, ok: false, error: motivo };
  }
}
