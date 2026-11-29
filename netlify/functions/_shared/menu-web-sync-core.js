import { leerMenuWeb } from './menu-web-readers.js';

// Lee el menú de la web de un comercio y lo copia a Findixi (fn_menu_web_sincronizar).
// Si llegan platosPegados (el admin pegó el menú a mano), no se visita la web.
export async function sincronizarMenuWeb(db, fila, { platosPegados = null, lectorPegado = 'pegado' } = {}) {
  try {
    const { lector, platos } = platosPegados ? { lector: lectorPegado, platos: platosPegados } : await leerMenuWeb(fila.url);
    const { data, error } = await db.rpc('fn_menu_web_sincronizar', { p_comercio: fila.comercio_id, p_items: platos, p_fuente: fila.url });
    if (error) throw new Error(error.message);
    return { comercio: fila.comercio_id, lector, platos: platos.length, ...data };
  } catch (e) {
    const motivo = String(e?.message || e).slice(0, 150);
    await db.from('comercio_menu_web').update({ estado: `error: ${motivo}`, actualizado: new Date().toISOString() }).eq('comercio_id', fila.comercio_id);
    return { comercio: fila.comercio_id, ok: false, error: motivo };
  }
}
