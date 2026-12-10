// Busca dónde quedan los lugares de los eventos que todavía no tienen coordenadas
// (tabla evento_localidades). Así el perfil del evento puede decir "a X min" bien
// y los botones de Google Maps / Waze llevan al sitio correcto.
//
// Orden de búsqueda para cada lugar:
//   1) Un comercio o lugar turístico de Findixi con ese nombre en el mismo pueblo (gratis).
//   2) OpenStreetMap (Nominatim, gratis), solo dentro de Puerto Rico y cerca del pueblo del evento.
// Si nada sirve, se marca confianza = 0 para no volver a gastar búsquedas en ese lugar.
//
// Corre cada hora; cuando no hay pendientes solo hace una consulta a la base de datos.
import { createClient } from '@supabase/supabase-js';

import { esSitioPrincipal, saltado } from './_shared/sitio-principal.js';
const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';
const OSM = 'https://nominatim.openstreetmap.org/search';

// Nominatim pide un máximo de 1 búsqueda por segundo: todas pasan en fila por aquí.
let turno: Promise<unknown> = Promise.resolve();
let ultimo = 0;
function enTurno<T>(fn: () => Promise<T>): Promise<T> {
  const p = turno.then(async () => {
    const espera = 1100 - (Date.now() - ultimo);
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    ultimo = Date.now();
    return fn();
  });
  turno = p.catch(() => undefined);
  return p as Promise<T>;
}
const PRESUPUESTO_MS = 20000;
const MAX_KM_DEL_PUEBLO = 30;
const EN_PARALELO = 4;

const norm = (v = '') => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const clave = (v = '') => norm(v).replace(/&quot;/g, '"').replace(/[^a-z0-9]/g, '');

function enPR(lat: unknown, lon: unknown) {
  const a = Number(lat), b = Number(lon);
  if (lat == null || lon == null || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a < 17.5 || a > 18.7 || b < -67.95 || b > -65.2) return null;
  return { lat: a, lon: b };
}

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const R = 6371, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Nombres que no son un sitio concreto: no vale la pena buscarlos.
function esGenerico(nombre = '') {
  const n = norm(nombre).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  return !n || n.length < 4 || /^(multiple|varios|various|online|virtual|por anunciar|tba|tbd)\b/.test(n);
}

export default async function handler(_req?: Request, context?: any) {
  if (!esSitioPrincipal(context)) return saltado();
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('sin configuración', { status: 200 });
  const db = createClient(url, key, { auth: { persistSession: false } });
  const inicio = Date.now();

  const { data: pendientes, error } = await db
    .from('evento_localidades')
    .select('id,nombre,municipio_id,direccion_formateada,confianza')
    .is('latitud', null)
    .or('confianza.is.null,confianza.gt.0')
    .order('last_seen_at', { ascending: false })
    .limit(300);
  if (error) { console.error('[ubicar-lugares] db', error.message); return new Response('error', { status: 200 }); }
  if (!pendientes?.length) return new Response(JSON.stringify({ pendientes: 0 }), { headers: { 'Content-Type': 'application/json' } });

  const municipioIds = [...new Set(pendientes.map((p) => p.municipio_id).filter(Boolean))];
  const [{ data: municipios }, { data: comercios }, { data: lugares }] = await Promise.all([
    db.from('Municipios').select('id,nombre,latitud,longitud').in('id', municipioIds),
    db.from('Comercios').select('nombre,idMunicipio,latitud,longitud,activo').in('idMunicipio', municipioIds),
    db.from('LugaresTuristicos').select('nombre,idMunicipio,latitud,longitud').eq('activo', true).in('idMunicipio', municipioIds),
  ]);
  const muni = new Map((municipios || []).map((m: any) => [m.id, m]));

  const resumen = { pendientes: pendientes.length, por_findixi: 0, por_osm: 0, sin_resultado: 0, genericos: 0, errores: 0, sin_tiempo: 0 };

  async function guardar(id: number, cambios: Record<string, unknown>) {
    const { error: e } = await db.from('evento_localidades').update({ ...cambios, updated_at: new Date().toISOString() }).eq('id', id);
    if (e) { resumen.errores++; console.error('[ubicar-lugares] guardar', id, e.message); }
  }

  async function ubicar(p: any) {
    const m: any = muni.get(p.municipio_id);
    const centro = m ? enPR(m.latitud, m.longitud) : null;
    const k = clave(p.nombre);

    if (esGenerico(p.nombre)) { resumen.genericos++; await guardar(p.id, { confianza: 0, estado_geocoding: 'fallido' }); return; }

    // 1) Findixi: comercio o lugar con el mismo nombre en el pueblo.
    const candidatos = [
      ...(comercios || []).filter((c: any) => c.idMunicipio === p.municipio_id),
      ...(lugares || []).filter((l: any) => l.idMunicipio === p.municipio_id),
    ].filter((c: any) => k.length >= 4 && (clave(c.nombre) === k || clave(c.nombre).includes(k) || (clave(c.nombre).length >= 6 && k.includes(clave(c.nombre)))));
    candidatos.sort((a: any, b: any) => Number(clave(b.nombre) === k) - Number(clave(a.nombre) === k) || Number(b.activo === true) - Number(a.activo === true));
    const deFindixi = candidatos.map((c: any) => enPR(c.latitud, c.longitud)).find(Boolean);
    if (deFindixi) {
      resumen.por_findixi++;
      await guardar(p.id, { latitud: deFindixi.lat, longitud: deFindixi.lon, estado_geocoding: 'resuelto', fuente_geocoding: 'findixi', confianza: 90 });
      return;
    }

    // 2) OpenStreetMap (Nominatim), cerca del pueblo del evento. Gratis; máximo 1 pedido por segundo.
    //    (Antes era Google Places, que se cobra por cada búsqueda: apagado hasta saldar Google.)
    const q = `${p.nombre.replace(/&quot;/g, '"')}, ${m?.nombre || ''}, Puerto Rico`;
    const r = await enTurno(() => fetch(`${OSM}?${new URLSearchParams({ q, format: 'jsonv2', limit: '3', countrycodes: 'pr', 'accept-language': 'es' })}`, {
      headers: { 'User-Agent': 'Findixi/1.0 (support@findixi.com)' },
    }));
    if (!r.ok) { resumen.errores++; console.error('[ubicar-lugares] osm', r.status, (await r.text()).slice(0, 200)); return; }
    const res: any[] = await r.json();
    const bueno = (Array.isArray(res) ? res : [])
      .map((x) => ({ x, c: enPR(Number(x.lat), Number(x.lon)) }))
      .find(({ c }) => c && (!centro || km(centro, c) <= MAX_KM_DEL_PUEBLO));
    if (!bueno?.c) {
      resumen.sin_resultado++;
      await guardar(p.id, { confianza: 0, estado_geocoding: 'fallido' });
      return;
    }
    resumen.por_osm++;
    await guardar(p.id, {
      latitud: bueno.c.lat,
      longitud: bueno.c.lon,
      direccion_formateada: p.direccion_formateada || bueno.x.display_name || null,
      estado_geocoding: 'resuelto',
      fuente_geocoding: 'openstreetmap',
      confianza: 60,
    });
  }

  const cola = [...pendientes];
  await Promise.all(Array.from({ length: EN_PARALELO }, async () => {
    while (cola.length) {
      if (Date.now() - inicio > PRESUPUESTO_MS) { resumen.sin_tiempo = cola.length; cola.length = 0; break; }
      const p = cola.shift();
      try { await ubicar(p); } catch (e: any) { resumen.errores++; console.error('[ubicar-lugares]', p?.id, e?.message); }
    }
  }));

  console.log('[ubicar-lugares]', JSON.stringify(resumen));
  return new Response(JSON.stringify(resumen), { headers: { 'Content-Type': 'application/json' } });
}

// Cada hora a los :35 (UTC). Sin pendientes, no gasta nada.
export const config = { schedule: '35 * * * *' };
