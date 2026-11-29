import { buildHeaders, createSupabaseAdmin, parseBody, requireAuthUser } from './otpShared.js';
import { sincronizarMenuWeb } from './_shared/menu-web-sync-core.js';
import { leerMenuPegado } from './_shared/menu-web-readers.js';

// Copia al momento el menú de la web de un comercio. Solo administradores de Findixi.
const ALLOWED_ROLES = new Set(['admin', 'owner', 'superadmin', 'app_admin', 'app_owner', 'app_superadmin']);

function jsonResponse(statusCode, payload) {
  return { statusCode, headers: buildHeaders({ 'Access-Control-Allow-Methods': 'POST, OPTIONS' }), body: JSON.stringify(payload) };
}

const rol = (v) => String(v || '').trim().toLowerCase();

async function resolverRol(db, user) {
  const meta = rol(user?.app_metadata?.rol_app || user?.role);
  if (ALLOWED_ROLES.has(meta)) return meta;
  for (const col of ['rol_app', 'rol', 'role']) {
    const { data, error } = await db.from('usuarios').select(col).eq('id', user?.id).maybeSingle();
    if (!error && rol(data?.[col])) return rol(data[col]);
  }
  return meta;
}

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') return jsonResponse(200, { ok: true });
  if (event.httpMethod !== 'POST') return jsonResponse(405, { ok: false, error: 'Método no permitido.' });
  const body = parseBody(event);
  const comercioId = Number(body?.comercio_id);
  if (!Number.isFinite(comercioId) || comercioId <= 0) return jsonResponse(400, { ok: false, error: 'Falta comercio_id.' });
  try {
    const db = createSupabaseAdmin();
    const user = await requireAuthUser(event, db);
    if (!user) return jsonResponse(401, { ok: false, error: 'No autorizado.' });
    if (!ALLOWED_ROLES.has(await resolverRol(db, user))) return jsonResponse(403, { ok: false, error: 'Permisos insuficientes.' });
    const { data: fila, error } = await db.from('comercio_menu_web').select('comercio_id,url,importar').eq('comercio_id', comercioId).maybeSingle();
    if (error || !fila) return jsonResponse(404, { ok: false, error: 'Este comercio no tiene menú web guardado.' });
    // Menú pegado a mano por el admin (para webs que bloquean al servidor).
    if (typeof body?.contenido === 'string') {
      if (body.contenido.length > 3_000_000) return jsonResponse(413, { ok: false, error: 'Lo pegado es demasiado grande.' });
      let leido;
      try { leido = leerMenuPegado(body.contenido); } catch { return jsonResponse(400, { ok: false, error: 'Lo que pegaste no es un menú válido. Copia todo el contenido de la página otra vez.' }); }
      if (!leido.platos.length) return jsonResponse(400, { ok: false, error: 'No encontré platos en lo que pegaste.' });
      const r = await sincronizarMenuWeb(db, fila, { platosPegados: leido.platos, lectorPegado: leido.lector });
      return jsonResponse(r.ok === false ? 502 : 200, r);
    }
    if (!fila.importar) return jsonResponse(400, { ok: false, error: 'La copia diaria está apagada para este comercio.' });
    const resultado = await sincronizarMenuWeb(db, fila);
    return jsonResponse(resultado.ok === false ? 502 : 200, resultado);
  } catch (e) {
    return jsonResponse(500, { ok: false, error: String(e?.message || e).slice(0, 200) });
  }
}
