// Reclamo de negocios (dueños): código al teléfono que el negocio tiene en Google
// (texto o llamada, con Telnyx Verify) y luego Registro de Comerciante en 14 días.
// Plan B: subir Registro + identificación y Findixi lo aprueba a mano.
// Todo pasa por aquí (service role). La persona nunca escoge a qué número se envía.
import { createClient } from '@supabase/supabase-js';

const DIAS_PROVISIONAL = 14;
const CODIGO_MINUTOS = 10;
const ESPERA_REENVIO_SEG = 45;
const INTENTOS = 5;
const LIMITE_COMERCIO_HORA = 5;
const LIMITE_USUARIO_HORA = 8;
const LIMITE_IP_HORA = 12;
const BUCKET = 'documentos-comercio';
const VERIFY_PROFILE_DEFAULT = '4901a22d-115e-4ead-8821-f6ba82758afa';
const GOOGLE_API = 'https://places.googleapis.com/v1';
const ROLES_ADMIN = new Set(['admin', 'owner', 'superadmin', 'app_admin', 'app_owner', 'app_superadmin']);
const TIPOS_DOC = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);
const ACTIVOS = ['provisional', 'en_revision', 'aprobado'];

const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
function json(status: number, data: unknown) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });
}
const error = (status: number, mensaje: string, extra: Record<string, unknown> = {}) => json(status, { ok: false, error: mensaje, ...extra });

// ---------- teléfonos ----------
function normalizarTel(raw: unknown) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 10) return `+1${d}`;
  if (d.length === 11 && d.startsWith('1')) return `+${d}`;
  return '';
}
function enmascarar(e164: string) {
  const d = e164.replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `(${d.slice(0, 3)}) ***-${d.slice(6)}` : '***';
}

function distanciaMetros(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function sinAcentos(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
function nombresParecidos(a: string, b: string) {
  const x = sinAcentos(a), y = sinAcentos(b);
  if (!x || !y) return false;
  if (x.includes(y) || y.includes(x)) return true;
  const comunes = (t: string) => t.split(' ').filter((w) => w.length > 2 && !['the', 'los', 'las', 'del', 'restaurant', 'restaurante', 'bar', 'cafe'].includes(w));
  const A = new Set(comunes(x));
  return comunes(y).some((w) => A.has(w));
}

// Busca el teléfono que el negocio tiene en Google (guarda el place_id para la próxima)
async function telefonoDeGoogle(db: any, c: any) {
  const clave = env('GOOGLE_PLACES_KEY') || env('GOOGLE_MAPS_API_KEY') || env('GOOGLE_PLACES_SERVER_KEY');
  if (!clave) return { tel: normalizarTel(c.telefono_referencia_google), fuente: 'guardado' };

  let placeId = String(c.google_place_id || '');
  let tel = '';
  try {
    if (placeId) {
      const r = await fetch(`${GOOGLE_API}/places/${encodeURIComponent(placeId)}?languageCode=es`, {
        headers: { 'X-Goog-Api-Key': clave, 'X-Goog-FieldMask': 'id,nationalPhoneNumber,internationalPhoneNumber' },
      });
      if (r.ok) {
        const p = await r.json();
        tel = normalizarTel(p.internationalPhoneNumber || p.nationalPhoneNumber);
      } else console.warn('[reclamo] google details', r.status);
    } else {
      const lat = Number(c.latitud), lon = Number(c.longitud);
      const cuerpo: any = { textQuery: `${c.nombre}, ${c.municipio || ''}, Puerto Rico`, pageSize: 5, languageCode: 'es' };
      if (Number.isFinite(lat) && Number.isFinite(lon)) cuerpo.locationBias = { circle: { center: { latitude: lat, longitude: lon }, radius: 600 } };
      const r = await fetch(`${GOOGLE_API}/places:searchText`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json', 'X-Goog-Api-Key': clave,
          'X-Goog-FieldMask': 'places.id,places.displayName,places.location,places.nationalPhoneNumber,places.internationalPhoneNumber',
        },
        body: JSON.stringify(cuerpo),
      });
      if (r.ok) {
        const lugares: any[] = (await r.json()).places || [];
        const bueno = lugares.find((p) => {
          if (!nombresParecidos(c.nombre || '', p.displayName?.text || '')) return false;
          if (!Number.isFinite(lat) || !Number.isFinite(lon) || !p.location) return true;
          return distanciaMetros({ lat, lon }, { lat: p.location.latitude, lon: p.location.longitude }) <= 600;
        });
        if (!bueno) console.warn('[reclamo] google sin match', c.id, lugares.length, lugares.slice(0, 3).map((p) => p.displayName?.text).join(' / '));
        if (bueno) {
          placeId = bueno.id;
          tel = normalizarTel(bueno.internationalPhoneNumber || bueno.nationalPhoneNumber);
        }
      } else console.warn('[reclamo] google search', r.status);
    }
  } catch (e) {
    console.warn('[reclamo] google', (e as Error).message);
  }

  if (placeId && (placeId !== c.google_place_id || (tel && tel !== normalizarTel(c.telefono_referencia_google)))) {
    await servidor(db, c.id, { cambios: {
      google_place_id: placeId,
      ...(tel ? { telefono_referencia_google: tel } : {}),
      google_matched_at: new Date().toISOString(),
    } }).catch(() => null);
  }
  if (!tel) tel = normalizarTel(c.telefono_referencia_google);
  return { tel, fuente: placeId ? 'google' : 'guardado' };
}

// ---------- Telnyx Verify ----------
async function telnyx(path: string, body: unknown) {
  const key = env('TELNYX_API_KEY');
  if (!key) return { ok: false, status: 503, data: null, detalle: 'Telnyx no configurado' };
  const r = await fetch(`https://api.telnyx.com/v2${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  const detalle = data?.errors?.[0]?.detail || data?.errors?.[0]?.title || '';
  return { ok: r.ok, status: r.status, data, detalle };
}
const perfilVerify = () => env('TELNYX_VERIFY_PROFILE_ID') || VERIFY_PROFILE_DEFAULT;

// ---------- utilidades de datos ----------
// Cambios de dueño/verificación y accesos: solo por la función segura de la base de datos.
async function servidor(db: any, idComercio: number, o: {
  cambios?: Record<string, unknown>; dar?: string | null; quitar?: string | null;
  siOwner?: string | null; siSinOwner?: boolean; siEstado?: string | null;
}) {
  const { data, error: e } = await db.rpc('fn_reclamo_servidor', {
    p_comercio: idComercio, p_cambios: o.cambios || {}, p_dar_acceso: o.dar || null, p_quitar_acceso: o.quitar || null,
    p_si_owner: o.siOwner || null, p_si_sin_owner: Boolean(o.siSinOwner), p_si_estado: o.siEstado || null,
  });
  if (e) { console.error('[reclamo] servidor', idComercio, e.message); throw new Error(e.message); }
  return data;
}
async function cargarComercio(db: any, id: number) {
  const { data } = await db.from('Comercios')
    .select('id,nombre,municipio,latitud,longitud,activo,logo,portada,telefono,owner_user_id,estado_propiedad,estado_verificacion,google_place_id,telefono_referencia_google')
    .eq('id', id).maybeSingle();
  return data;
}
async function reclamoActivo(db: any, idComercio: number) {
  const { data } = await db.from('reclamos_comercio').select('*')
    .eq('idComercio', idComercio).in('estado', ACTIVOS)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  return data;
}
async function reclamoDelUsuario(db: any, idComercio: number, userId: string) {
  const { data } = await db.from('reclamos_comercio').select('*')
    .eq('idComercio', idComercio).eq('user_id', userId)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  return data;
}
async function contar(db: any, filtros: Record<string, unknown>) {
  let q = db.from('otp_challenges').select('id', { count: 'exact', head: true })
    .gte('created_at', new Date(Date.now() - 3600e3).toISOString());
  for (const [k, v] of Object.entries(filtros)) if (v) q = q.eq(k, v);
  const { count } = await q;
  return Number(count || 0);
}
async function quitarAcceso(db: any, userId: string, idComercio: number) {
  await servidor(db, idComercio, {
    quitar: userId, siOwner: userId,
    cambios: { owner_user_id: null, estado_propiedad: 'no_reclamado', estado_verificacion: 'none', propietario_verificado: false, bloqueo_datos_criticos: false },
  });
}
function diasRestantes(r: any) {
  if (!r?.vence_en) return null;
  return Math.max(0, Math.ceil((Date.parse(r.vence_en) - Date.now()) / 864e5));
}
function publicoReclamo(r: any) {
  if (!r) return null;
  return {
    id: r.id, estado: r.estado, metodo: r.metodo, vence_en: r.vence_en, dias_restantes: diasRestantes(r),
    registro_subido: Boolean(r.registro_path), identificacion_subida: Boolean(r.identificacion_path),
    nota_revision: r.nota_revision || null, created_at: r.created_at,
  };
}

// Vence los provisionales sin documentos (se corre también a diario)
export async function vencerProvisionales(db: any) {
  const { data } = await db.from('reclamos_comercio').select('id,idComercio,user_id')
    .eq('estado', 'provisional').lt('vence_en', new Date().toISOString()).limit(200);
  for (const r of data || []) {
    await db.from('reclamos_comercio').update({ estado: 'vencido', updated_at: new Date().toISOString() }).eq('id', r.id);
    await quitarAcceso(db, r.user_id, r.idComercio);
  }
  return (data || []).length;
}

// ---------- handler ----------
export default async function handler(request: Request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return error(405, 'Usa POST.');

  const url = env('SUPABASE_URL'), serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return error(503, 'Configuración pendiente.');
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  let body: any;
  try { body = await request.json(); } catch { return error(400, 'Solicitud inválida.'); }
  const accion = String(body?.accion || '');
  const idComercio = Number(body?.idComercio);

  // Lo único que no requiere cuenta: ver si el negocio se puede reclamar
  if (accion === 'publico') {
    if (!Number.isInteger(idComercio) || idComercio <= 0) return error(400, 'Negocio inválido.');
    const c = await cargarComercio(db, idComercio);
    if (!c) return error(404, 'No encontramos ese negocio.');
    const activo = await reclamoActivo(db, idComercio);
    return json(200, {
      ok: true,
      comercio: { id: c.id, nombre: c.nombre, municipio: c.municipio, logo: c.logo, portada: c.portada, telefono: c.telefono },
      tiene_dueno: Boolean(c.owner_user_id || activo),
    });
  }

  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return error(401, 'Entra a tu cuenta primero.');
  const { data: u, error: ue } = await db.auth.getUser(token);
  if (ue || !u?.user) return error(401, 'Tu sesión venció. Entra de nuevo.');
  const user = u.user;
  const esAdmin = ROLES_ADMIN.has(String(user.app_metadata?.rol_app || '').trim().toLowerCase());
  const ip = (request.headers.get('x-nf-client-connection-ip') || request.headers.get('x-forwarded-for') || '').split(',')[0].trim() || null;

  // ===== Acciones de administrador =====
  if (accion.startsWith('admin_')) {
    if (!esAdmin) return error(403, 'Solo administradores.');

    // Dar o quitar a una persona el acceso al panel de un negocio (desde Admin › Usuarios)
    if (accion === 'admin_acceso') {
      const persona = String(body?.idUsuario || '');
      if (!Number.isInteger(idComercio) || idComercio <= 0 || !/^[0-9a-f-]{36}$/i.test(persona)) return error(400, 'Datos inválidos.');
      const c = await cargarComercio(db, idComercio);
      if (!c) return error(404, 'No encontramos ese negocio.');
      const dar = body?.dar !== false;
      await servidor(db, idComercio, dar ? { dar: persona } : { quitar: persona });
      return json(200, { ok: true });
    }

    if (accion === 'admin_listar') {
      await vencerProvisionales(db);
      const { data, error: e } = await db.from('reclamos_comercio').select('*')
        .order('created_at', { ascending: false }).limit(200);
      if (e) return error(500, e.message);
      const ids = [...new Set((data || []).map((r: any) => r.idComercio))];
      const users = [...new Set((data || []).map((r: any) => r.user_id))];
      const [{ data: coms }, { data: perfiles }] = await Promise.all([
        ids.length ? db.from('Comercios').select('id,nombre,municipio,logo,telefono').in('id', ids) : { data: [] },
        users.length ? db.from('usuarios').select('id,nombre,apellido,email,telefono').in('id', users) : { data: [] },
      ]);
      const cm = new Map((coms || []).map((c: any) => [c.id, c]));
      const pm = new Map((perfiles || []).map((p: any) => [p.id, p]));
      return json(200, {
        ok: true,
        reclamos: (data || []).map((r: any) => ({
          ...publicoReclamo(r), idComercio: r.idComercio, nota: r.nota,
          telefono_verificado: r.telefono_verificado ? enmascarar(r.telefono_verificado) : null,
          revisado_en: r.revisado_en, comercio: cm.get(r.idComercio) || null, usuario: pm.get(r.user_id) || null,
        })),
      });
    }

    // Diagnóstico: qué devuelve Google para un negocio (no cambia nada)
    if (accion === 'admin_diag_google') {
      const c = await cargarComercio(db, idComercio);
      if (!c) return error(404, 'No existe.');
      const nombreClave = ['GOOGLE_PLACES_KEY', 'GOOGLE_MAPS_API_KEY', 'GOOGLE_PLACES_SERVER_KEY'].find((k) => env(k)) || null;
      if (!nombreClave) return json(200, { ok: true, clave: null });
      const lat = Number(c.latitud), lon = Number(c.longitud);
      const cuerpo: any = { textQuery: `${c.nombre}, ${c.municipio || ''}, Puerto Rico`, pageSize: 5, languageCode: 'es' };
      if (Number.isFinite(lat) && Number.isFinite(lon)) cuerpo.locationBias = { circle: { center: { latitude: lat, longitude: lon }, radius: 600 } };
      const r = await fetch(`${GOOGLE_API}/places:searchText`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': env(nombreClave),
          'X-Goog-FieldMask': 'places.id,places.displayName,places.location,places.nationalPhoneNumber' },
        body: JSON.stringify(cuerpo),
      });
      const j = await r.json().catch(() => ({}));
      return json(200, {
        ok: true, clave: nombreClave, status: r.status, error_google: j?.error?.message || null, consulta: cuerpo.textQuery,
        lugares: (j.places || []).map((p: any) => ({
          nombre: p.displayName?.text, tel: p.nationalPhoneNumber || null, parecido: nombresParecidos(c.nombre || '', p.displayName?.text || ''),
          metros: p.location && Number.isFinite(lat) ? Math.round(distanciaMetros({ lat, lon }, { lat: p.location.latitude, lon: p.location.longitude })) : null,
        })),
      });
    }

    const idReclamo = Number(body?.idReclamo);
    const { data: r } = await db.from('reclamos_comercio').select('*').eq('id', idReclamo).maybeSingle();
    if (!r) return error(404, 'Reclamo no encontrado.');

    if (accion === 'admin_ver_documento') {
      const path = body?.tipo === 'identificacion' ? r.identificacion_path : r.registro_path;
      if (!path) return error(404, 'No hay documento.');
      const { data, error: e } = await db.storage.from(BUCKET).createSignedUrl(path, 300);
      if (e) return error(500, e.message);
      return json(200, { ok: true, url: data.signedUrl });
    }

    if (accion === 'admin_decidir') {
      const aprobar = body?.decision === 'aprobar';
      const nota = String(body?.nota || '').slice(0, 1000) || null;
      const ahora = new Date().toISOString();
      if (aprobar) {
        if (r.metodo === 'documento') {
          const otro = await reclamoActivo(db, r.idComercio);
          if (otro && otro.id !== r.id) return error(409, 'Ese negocio ya tiene otro dueño activo. Rechaza uno primero.');
        }
        const { error: e } = await db.from('reclamos_comercio').update({
          estado: 'aprobado', vence_en: null, nota_revision: nota, revisado_por: user.id, revisado_en: ahora, updated_at: ahora,
        }).eq('id', r.id);
        if (e) return error(500, e.message);
        await servidor(db, r.idComercio, {
          dar: r.user_id,
          cambios: {
            owner_user_id: r.user_id, estado_propiedad: 'verificado',
            estado_verificacion: r.metodo === 'documento' ? 'manual_aprobado' : 'otp_verificado',
            metodo_verificacion: r.metodo === 'documento' ? 'revision_administrativa' : 'google_otp',
            propietario_verificado: true, bloqueo_datos_criticos: false, verificado_en: ahora,
          },
        });
      } else {
        await db.from('reclamos_comercio').update({
          estado: 'rechazado', nota_revision: nota, revisado_por: user.id, revisado_en: ahora, updated_at: ahora,
        }).eq('id', r.id);
        if (r.metodo !== 'documento' || ['provisional', 'en_revision', 'aprobado'].includes(r.estado)) {
          await quitarAcceso(db, r.user_id, r.idComercio);
        } else {
          await servidor(db, r.idComercio, {
            siSinOwner: true, siEstado: 'reclamacion_pendiente',
            cambios: { estado_propiedad: 'no_reclamado', estado_verificacion: 'none' },
          });
        }
      }
      return json(200, { ok: true });
    }
    return error(400, 'Acción desconocida.');
  }

  // ===== Acciones del dueño =====
  if (accion === 'mis_reclamos') {
    const { data } = await db.from('reclamos_comercio').select('*').eq('user_id', user.id)
      .in('estado', ['provisional', 'en_revision', 'pendiente_revision', 'aprobado', 'rechazado', 'vencido'])
      .order('created_at', { ascending: false }).limit(20);
    return json(200, { ok: true, reclamos: (data || []).map((r: any) => ({ ...publicoReclamo(r), idComercio: r.idComercio })) });
  }

  if (!Number.isInteger(idComercio) || idComercio <= 0) return error(400, 'Negocio inválido.');
  const c = await cargarComercio(db, idComercio);
  if (!c) return error(404, 'No encontramos ese negocio.');
  const activo = await reclamoActivo(db, idComercio);
  const mio = await reclamoDelUsuario(db, idComercio, user.id);
  const otroDueno = (c.owner_user_id && c.owner_user_id !== user.id) || (activo && activo.user_id !== user.id);

  if (accion === 'estado') {
    return json(200, { ok: true, reclamo: publicoReclamo(mio), ya_es_tuyo: Boolean(activo && activo.user_id === user.id) || c.owner_user_id === user.id });
  }

  if (accion === 'preparar') {
    if (activo && activo.user_id === user.id) return json(200, { ok: true, ya_es_tuyo: true, reclamo: publicoReclamo(activo) });
    if (c.owner_user_id === user.id) return json(200, { ok: true, ya_es_tuyo: true, reclamo: null });
    if (otroDueno) return json(200, { ok: true, tiene_dueno: true });
    if (mio?.estado === 'pendiente_revision') return json(200, { ok: true, en_revision_manual: true, reclamo: publicoReclamo(mio) });
    const { tel } = await telefonoDeGoogle(db, c);
    if (!tel) return json(200, { ok: true, sin_telefono: true });
    return json(200, { ok: true, telefono_mascara: enmascarar(tel) });
  }

  if (accion === 'enviar') {
    if (otroDueno) return error(409, 'Este negocio ya tiene dueño en Findixi.');
    const canal = body?.canal === 'llamada' ? 'llamada' : 'sms';
    const { tel } = await telefonoDeGoogle(db, c);
    if (!tel) return error(400, 'Este negocio no tiene un teléfono en Google. Verifica con tu Registro de Comerciante.', { sin_telefono: true });

    // Espera entre envíos y límites por hora
    const { data: ultimo } = await db.from('otp_challenges').select('id,cooldown_until,created_at')
      .eq('idComercio', idComercio).eq('requester_user_id', user.id).eq('purpose', 'owner_verification')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (ultimo?.cooldown_until && Date.parse(ultimo.cooldown_until) > Date.now()) {
      const seg = Math.ceil((Date.parse(ultimo.cooldown_until) - Date.now()) / 1000);
      return error(429, `Espera ${seg} segundos para pedir otro código.`, { espera: seg });
    }
    const [porComercio, porUsuario, porIp] = await Promise.all([
      contar(db, { idComercio }), contar(db, { requester_user_id: user.id }), ip ? contar(db, { requester_ip: ip }) : 0,
    ]);
    if (porComercio >= LIMITE_COMERCIO_HORA || porUsuario >= LIMITE_USUARIO_HORA || porIp >= LIMITE_IP_HORA) {
      return error(429, 'Pediste muchos códigos. Espera una hora o verifica con tu Registro de Comerciante.', { limite: true });
    }

    const ruta = canal === 'llamada' ? '/verifications/call' : '/verifications/sms';
    const codigoNuevo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
    const t = await telnyx(ruta, { phone_number: tel, verify_profile_id: perfilVerify(), timeout_secs: CODIGO_MINUTOS * 60, custom_code: codigoNuevo });
    const ahora = new Date();
    await db.from('otp_challenges').update({ status: 'expired', last_error: 'Reemplazado' })
      .eq('idComercio', idComercio).eq('requester_user_id', user.id).eq('purpose', 'owner_verification').eq('status', 'pending');
    const { error: ie } = await db.from('otp_challenges').insert({
      id: crypto.randomUUID(), idComercio, purpose: 'owner_verification', destination_phone: tel,
      hashed_code: 'telnyx_verify', expires_at: new Date(ahora.getTime() + CODIGO_MINUTOS * 60e3).toISOString(),
      attempts_left: INTENTOS, cooldown_until: new Date(ahora.getTime() + ESPERA_REENVIO_SEG * 1000).toISOString(),
      channel_used: canal === 'llamada' ? 'voice' : 'sms', status: t.ok ? 'pending' : 'blocked',
      requester_ip: ip, requester_user_id: user.id, provider: 'telnyx_verify',
      last_error: t.ok ? null : String(t.detalle || t.status).slice(0, 300),
      metadata: { verification_id: t.data?.data?.id || null, canal }, created_at: ahora.toISOString(),
    });
    if (ie) console.error('[reclamo] otp insert', ie.message);
    if (!t.ok) {
      console.error('[reclamo] telnyx', t.status, t.detalle);
      return error(502, canal === 'llamada'
        ? 'No pudimos hacer la llamada. Intenta con texto o en unos minutos.'
        : 'No pudimos enviar el texto. Prueba con la llamada.');
    }
    return json(200, { ok: true, canal, telefono_mascara: enmascarar(tel), vence_minutos: CODIGO_MINUTOS, espera: ESPERA_REENVIO_SEG });
  }

  if (accion === 'verificar') {
    if (otroDueno) return error(409, 'Este negocio ya tiene dueño en Findixi.');
    const codigo = String(body?.codigo || '').replace(/\D/g, '');
    if (codigo.length !== 6) return error(400, 'Escribe los 6 números del código.');
    const { data: ch } = await db.from('otp_challenges').select('*')
      .eq('idComercio', idComercio).eq('requester_user_id', user.id).eq('purpose', 'owner_verification').eq('status', 'pending')
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!ch) return error(400, 'Pide un código primero.');
    if (Date.parse(ch.expires_at) < Date.now()) {
      await db.from('otp_challenges').update({ status: 'expired' }).eq('id', ch.id);
      return error(410, 'Ese código venció. Pide otro.', { vencido: true });
    }
    if (Number(ch.attempts_left) <= 0) return error(429, 'Se acabaron los intentos. Pide otro código.', { bloqueado: true });

    const t = await telnyx(`/verifications/by_phone_number/${encodeURIComponent(ch.destination_phone)}/actions/verify`,
      { code: codigo, verify_profile_id: perfilVerify() });
    const aceptado = t.ok && t.data?.data?.response_code === 'accepted';
    if (!aceptado) {
      const quedan = Math.max(0, Number(ch.attempts_left) - 1);
      await db.from('otp_challenges').update({ attempts_left: quedan, status: quedan ? 'pending' : 'blocked', last_error: 'Código incorrecto' }).eq('id', ch.id);
      return error(400, quedan ? `Ese código no es. Te quedan ${quedan} intentos.` : 'Se acabaron los intentos. Pide otro código.', { intentos: quedan });
    }

    const ahora = new Date();
    await db.from('otp_challenges').update({ status: 'verified', verified_at: ahora.toISOString() }).eq('id', ch.id);
    const vence = new Date(ahora.getTime() + DIAS_PROVISIONAL * 864e5).toISOString();
    const { data: nuevo, error: ne } = await db.from('reclamos_comercio').insert({
      idComercio, user_id: user.id, metodo: ch.channel_used === 'voice' ? 'telefono_llamada' : 'telefono_sms',
      estado: 'provisional', telefono_verificado: ch.destination_phone, vence_en: vence,
    }).select('*').single();
    if (ne) {
      console.error('[reclamo] insert', ne.message);
      return error(409, 'Alguien más reclamó este negocio. Escríbenos si es un error.');
    }
    try {
      await servidor(db, idComercio, {
        dar: user.id,
        cambios: {
          owner_user_id: user.id, estado_propiedad: 'verificado', estado_verificacion: 'otp_verificado',
          metodo_verificacion: 'google_otp', verificado_en: ahora.toISOString(), telefono_verificado: true,
          propietario_verificado: false, bloqueo_datos_criticos: true,
        },
      });
    } catch {
      await db.from('reclamos_comercio').update({ estado: 'cancelado', nota_revision: 'Error asignando acceso' }).eq('id', nuevo.id);
      return error(500, 'Tu código está bien, pero no pudimos darte acceso. Intenta otra vez en un momento.');
    }
    // Si tenía una solicitud por documentos pendiente, ya no hace falta
    await db.from('reclamos_comercio').update({ estado: 'cancelado', updated_at: ahora.toISOString() })
      .eq('idComercio', idComercio).eq('user_id', user.id).eq('estado', 'pendiente_revision');
    return json(200, { ok: true, reclamo: publicoReclamo(nuevo) });
  }

  if (accion === 'url_subida') {
    const tipo = body?.tipo === 'identificacion' ? 'identificacion' : 'registro';
    const ct = String(body?.contentType || '').toLowerCase();
    if (!TIPOS_DOC.has(ct)) return error(400, 'Sube un PDF o una foto (JPG o PNG).');
    if (otroDueno && !(mio && ['provisional', 'en_revision'].includes(mio.estado))) return error(409, 'Este negocio ya tiene dueño en Findixi.');
    const ext = ct === 'application/pdf' ? 'pdf' : ct.split('/')[1].replace('jpeg', 'jpg');
    const path = `${idComercio}/${user.id}/${tipo}-${Date.now()}.${ext}`;
    const { data, error: e } = await db.storage.from(BUCKET).createSignedUploadUrl(path);
    if (e) return error(500, 'No pudimos preparar la subida. Intenta otra vez.');
    return json(200, { ok: true, path, token: data.token, signedUrl: data.signedUrl });
  }

  if (accion === 'confirmar_documentos') {
    const prefijo = `${idComercio}/${user.id}/`;
    const registro = String(body?.registro_path || '');
    const identificacion = String(body?.identificacion_path || '');
    if (registro && !registro.startsWith(prefijo)) return error(400, 'Documento inválido.');
    if (identificacion && !identificacion.startsWith(prefijo)) return error(400, 'Documento inválido.');
    if (!registro) return error(400, 'Falta el Registro de Comerciante.');
    const ahora = new Date().toISOString();

    // Dueño provisional: sube su Registro → queda en revisión (el reloj se detiene)
    if (mio && ['provisional', 'en_revision'].includes(mio.estado) && activo?.id === mio.id) {
      await db.from('reclamos_comercio').update({
        registro_path: registro, ...(identificacion ? { identificacion_path: identificacion } : {}),
        documentos_subidos_en: ahora, estado: 'en_revision', updated_at: ahora,
      }).eq('id', mio.id);
      return json(200, { ok: true, estado: 'en_revision' });
    }

    // Plan B: sin acceso hasta que Findixi apruebe
    if (otroDueno) return error(409, 'Este negocio ya tiene dueño en Findixi. Escríbenos si es un error.');
    if (!identificacion) return error(400, 'Falta la foto de tu identificación.');
    const nota = String(body?.nota || '').slice(0, 1000) || null;
    if (mio?.estado === 'pendiente_revision') {
      await db.from('reclamos_comercio').update({
        registro_path: registro, identificacion_path: identificacion, documentos_subidos_en: ahora, nota, updated_at: ahora,
      }).eq('id', mio.id);
    } else {
      const { error: e } = await db.from('reclamos_comercio').insert({
        idComercio, user_id: user.id, metodo: 'documento', estado: 'pendiente_revision',
        registro_path: registro, identificacion_path: identificacion, documentos_subidos_en: ahora, nota,
      });
      if (e) return error(500, 'No pudimos guardar tu solicitud. Intenta otra vez.');
    }
    await servidor(db, idComercio, {
      siSinOwner: true, cambios: { estado_propiedad: 'reclamacion_pendiente', estado_verificacion: 'manual_pendiente' },
    }).catch(() => null);
    return json(200, { ok: true, estado: 'pendiente_revision' });
  }

  return error(400, 'Acción desconocida.');
}

export const config = { rateLimit: { windowLimit: 40, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
