// Foto de Google (Places API New) para un lugar o una playa que no tiene foto propia.
//   GET /.netlify/functions/foto-google?t=l&id=123&w=480   (t = l: lugar, p: playa)
//   → { ok: true, url, autor, autorUrl }   o   { ok: false, motivo }
//
// Reglas de Google que respetamos:
//  - Solo guardamos el place_id (permitido). La foto y su enlace NO se guardan: se piden en vivo.
//  - La foto siempre se muestra con el nombre de su autor y "Google Maps".
//
// Costo: buscar el place_id se hace UNA sola vez por lugar y se guarda.
// Cada foto mostrada = 1 consulta de detalles (solo el campo "photos") + 1 foto.
import { createClient } from '@supabase/supabase-js';

const TABLAS: Record<string, { tabla: string; radioMetros: number }> = {
  l: { tabla: 'LugaresTuristicos', radioMetros: 1500 },
  p: { tabla: 'playas', radioMetros: 2500 },
};
const REINTENTAR_SIN_FOTO_DIAS = 30;
const API = 'https://places.googleapis.com/v1';

const responder = (status: number, body: unknown, cache = 'no-store') =>
  Response.json(body, { status, headers: { 'Cache-Control': cache } });

// Error de Google en palabras simples (sin la clave) para poder diagnosticar.
async function errorGoogle(paso: string, r: Response) {
  const texto = await r.text();
  console.error('foto-google', paso, r.status, texto.slice(0, 300));
  let detalle = '';
  try { const e = JSON.parse(texto).error || {}; detalle = `${e.status || r.status}: ${String(e.message || '').slice(0, 200)}`; }
  catch { detalle = String(r.status); }
  return responder(502, { ok: false, motivo: 'google', paso, detalle });
}

function distanciaMetros(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export default async function handler(request: Request) {
  const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';
  const clave = env('GOOGLE_PLACES_KEY') || env('GOOGLE_MAPS_API_KEY');
  const supabaseUrl = env('SUPABASE_URL'), serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!clave || !supabaseUrl || !serviceKey) return responder(503, { ok: false, motivo: 'configuracion_pendiente' });

  const params = new URL(request.url).searchParams;
  const tipo = TABLAS[String(params.get('t') || '')];
  const id = Number(params.get('id'));
  const ancho = Math.min(Math.max(Number(params.get('w')) || 640, 200), 1200);
  if (!tipo || !Number.isInteger(id) || id <= 0) return responder(400, { ok: false, motivo: 'solicitud_invalida' });

  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: fila, error } = await db.from(tipo.tabla)
    .select('id,nombre,municipio,latitud,longitud,activo,google_place_id,google_buscado_en')
    .eq('id', id).maybeSingle();
  if (error) { console.error('foto-google db', error.message); return responder(500, { ok: false, motivo: 'db' }); }
  if (!fila || fila.activo === false) return responder(404, { ok: false, motivo: 'no_existe' });

  let placeId: string = fila.google_place_id || '';

  // 1) Buscar el place_id una sola vez (y no repetir la búsqueda fallida por 30 días).
  if (!placeId) {
    const yaBuscado = fila.google_buscado_en && Date.now() - Date.parse(fila.google_buscado_en) < REINTENTAR_SIN_FOTO_DIAS * 864e5;
    if (yaBuscado) return responder(200, { ok: false, motivo: 'sin_lugar_en_google' }, 'public, max-age=86400');
    const lat = Number(fila.latitud), lon = Number(fila.longitud);
    const cuerpo: any = { textQuery: `${fila.nombre}, ${fila.municipio || ''}, Puerto Rico`, pageSize: 3, languageCode: 'es' };
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      cuerpo.locationBias = { circle: { center: { latitude: lat, longitude: lon }, radius: tipo.radioMetros } };
    }
    const r = await fetch(`${API}/places:searchText`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': clave, 'X-Goog-FieldMask': 'places.id,places.location' },
      body: JSON.stringify(cuerpo),
    });
    if (!r.ok) return errorGoogle('buscar', r);
    const lugares: any[] = (await r.json()).places || [];
    // Solo aceptamos un resultado que esté cerca de nuestro punto (evita fotos de otro sitio).
    const cerca = Number.isFinite(lat) && Number.isFinite(lon)
      ? lugares.find((p) => p.location && distanciaMetros({ lat, lon }, { lat: p.location.latitude, lon: p.location.longitude }) <= tipo.radioMetros)
      : null;
    placeId = cerca?.id || '';
    await db.from(tipo.tabla).update({ google_place_id: placeId || null, google_buscado_en: new Date().toISOString() }).eq('id', id);
    if (!placeId) return responder(200, { ok: false, motivo: 'sin_lugar_en_google' }, 'public, max-age=86400');
  }

  // 2) Pedir solo las fotos del lugar (tarifa básica de Google).
  const d = await fetch(`${API}/places/${encodeURIComponent(placeId)}`, {
    headers: { 'X-Goog-Api-Key': clave, 'X-Goog-FieldMask': 'photos' },
  });
  if (!d.ok) {
    if (d.status === 404) await db.from(tipo.tabla).update({ google_place_id: null, google_buscado_en: null }).eq('id', id);
    return errorGoogle('detalles', d);
  }
  const foto = ((await d.json()).photos || [])[0];
  if (!foto?.name) return responder(200, { ok: false, motivo: 'sin_foto' }, 'public, max-age=86400');

  // 3) Enlace temporal de la foto (no se guarda).
  const m = await fetch(`${API}/${foto.name}/media?maxWidthPx=${ancho}&skipHttpRedirect=true`, { headers: { 'X-Goog-Api-Key': clave } });
  if (!m.ok) return errorGoogle('foto', m);
  const { photoUri } = await m.json();
  const autor = foto.authorAttributions?.[0] || {};
  return responder(200, { ok: true, url: photoUri, autor: autor.displayName || '', autorUrl: autor.uri || '' }, 'private, max-age=300');
}

export const config = {
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
