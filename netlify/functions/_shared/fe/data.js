// Read-only catalog access for the FE engine ("¿Pa' dónde vamos hoy?").
// Catalogs are cached per warm function instance so a conversation turn does
// not re-download thousands of rows. Nothing here writes to the database.
import { approvedPlace, recommendablePlace, placeEvidence } from '../experience-places.js';

const TTL_MS = 5 * 60 * 1000;
const cache = new Map();

export const norm = (value) => String(value ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

async function readAll(db, build, pageSize = 1000) {
  const rows = [];
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await build().range(offset, offset + pageSize - 1);
    if (error) throw new Error('database_unavailable');
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

async function cached(key, loader, now = Date.now()) {
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.value;
  const value = await loader();
  cache.set(key, { at: now, value });
  return value;
}

export function clearCatalogCache() { cache.clear(); }

export const loadTowns = (db) => cached('towns', async () => {
  const [towns, areas] = await Promise.all([
    readAll(db, () => db.from('Municipios').select('id,nombre,idArea,costa,latitud,longitud').order('id')),
    readAll(db, () => db.from('Area').select('idArea,nombre,slug').order('idArea')),
  ]);
  return { towns, areas };
});

export const loadBeaches = (db) => cached('beaches', async () => {
  const rows = await readAll(db, () => db.from('playas')
    .select('id,nombre,municipio,descripcion,costa,acceso,estacionamiento,imagen,nadar,surfear,snorkeling,bote,activo,experience_engine_enabled,latitud,longitud,ideal_para,tipo_agua,servicios,costo,mejor_momento,consejo_local,advertencias,verificado_en')
    .order('id'));
  // Same beach entered twice (e.g. "Cerro Gordo" and "Balneario Cerro Gordo") is shown once.
  const unique = new Map();
  for (const row of rows) {
    if (row.activo === false) continue;
    const key = norm(row.nombre).replace(/^((playa|balneario)( de| del| el| la)? )+/, '') + '|' + norm(row.municipio);
    if (!unique.has(key)) unique.set(key, row);
  }
  return [...unique.values()];
});

export const loadPlaces = (db) => cached('places', async () => {
  const rows = await readAll(db, () => db.from('LugaresTuristicos')
    .select('id,nombre,municipio,descripcion,imagen,latitud,longitud,telefono,horario,precioEntrada,gratis,activo,visible_publico,cerradoTemporalmente,abiertoSiempre,fuente_aprobada,verification_status,certeza_admision,certeza_horario,estado_operativo,fecha_consulta')
    .eq('activo', true).order('id'));
  // Aprobados (verificados) + lugares recomendables con descripción y ubicación.
  // Los datos sin confirmar (horario, precio) quedan en null → "sin confirmar".
  return rows
    .filter((p) => approvedPlace(p) || recommendablePlace(p))
    .map((p) => ({ ...placeEvidence(p), verificado: approvedPlace(p) }));
});

// Los publicados (verificados) y también los "por reclamar" (no verificados por el comercio), que FE puede
// mencionar avisando que su información no está confirmada. Los archivados nunca.
export const loadMerchants = (db) => cached('merchants', async () => {
  const campos = 'id,nombre,descripcion,municipio,latitud,longitud,categoria,tieneSucursales,nombreSucursal,logo,portada,telefono_publico,telefono,permite_perfil,permite_menu';
  const [verificados, porReclamar] = await Promise.all([
    readAll(db, () => db.from('Comercios').select(campos).eq('activo', true).eq('estado_listing', 'publicado').order('id')),
    readAll(db, () => db.from('Comercios').select('id,nombre,municipio,latitud,longitud,categoria,telefono')
      .eq('activo', false).or('estado_listing.is.null,estado_listing.neq.archivado').order('id')).catch(() => []),
  ]);
  return [...verificados.map((r) => ({ ...r, verificado: true })), ...porReclamar.map((r) => ({ ...r, verificado: false }))];
});

export const loadEvents = (db) => cached('events', async () => readAll(db, () => db.from('eventos')
  .select('id,nombre,descripcion,imagen,costo,gratis,activo,categoria,enlaceboletos,boletos_por_localidad,eventos_municipios(id,municipio_id,lugar,direccion,enlaceboletos,eventoFechas(id,fecha,horainicio))')
  .eq('activo', true).order('id'), 500));

export async function loadMerchantHours(db, ids) {
  if (!ids.length) return [];
  const { data, error } = await db.from('Horarios').select('idComercio,diaSemana,apertura,cierre,cerrado').in('idComercio', ids);
  if (error) throw new Error('database_unavailable');
  return data || [];
}

// Horarios especiales (feriados, cierres, horario distinto) desde una fecha 'YYYY-MM-DD' por N días.
export async function loadMerchantSpecials(db, ids, fromDate, days = 0) {
  if (!ids.length || !/^\d{4}-\d{2}-\d{2}$/.test(fromDate || '')) return [];
  const end = new Date(fromDate + 'T12:00:00Z'); end.setUTCDate(end.getUTCDate() + days);
  const { data, error } = await db.from('comercio_horario_especial')
    .select('comercio_id,fecha,cerrado,apertura,cierre,motivo')
    .in('comercio_id', ids).eq('activo', true).gte('fecha', fromDate).lte('fecha', end.toISOString().slice(0, 10)).order('fecha');
  if (error) return [];
  return data || [];
}

export async function loadMerchantMenu(db, id, limit = 400) {
  const { data: menus, error } = await db.from('menus').select('id,idComercio,titulo').eq('idComercio', id).eq('activo', true);
  if (error) throw new Error('database_unavailable');
  if (!menus?.length) return [];
  const { data: products, error: productError } = await db.from('productos')
    .select('idMenu,nombre,descripcion,precio,precio_texto,activo')
    .in('idMenu', menus.map((m) => m.id)).eq('activo', true).limit(limit);
  if (productError) throw new Error('database_unavailable');
  const seccion = new Map(menus.map((m) => [m.id, String(m.titulo || '').slice(0, 60) || null]));
  return (products || []).map((p) => ({
    seccion: seccion.get(p.idMenu) || null,
    nombre: String(p.nombre || '').slice(0, 120),
    detalle: p.descripcion ? String(p.descripcion).replace(/\s+/g, ' ').slice(0, 90) : null,
    precio: Number(p.precio) > 0 ? Number(p.precio) : null,
    precio_texto: p.precio_texto || null,
  }));
}

export async function loadMerchantExtras(db, ids) {
  if (!ids.length) return { experience: [], amenities: [] };
  const [exp, rel, all] = await Promise.all([
    db.from('comercio_restaurante_experience').select('comercio_id,tipos_cocina,menu_infantil,opciones_veganas,acepta_grupos,acepta_reservaciones').in('comercio_id', ids),
    db.from('comercioAmenidades').select('idComercio,idAmenidad').in('idComercio', ids),
    cached('amenities', async () => {
      const { data, error } = await db.from('Amenidades').select('id,nombre');
      if (error) throw new Error('database_unavailable');
      return data || [];
    }),
  ]);
  const amenities = (rel.data || []).map((r) => ({
    idComercio: r.idComercio,
    nombre: all.find((a) => a.id === r.idAmenidad)?.nombre,
  })).filter((a) => a.nombre);
  return { experience: exp.data || [], amenities };
}

// ---------- Geography helpers ----------

export function point(row) {
  const lat = Number(row?.latitud ?? row?.lat);
  const lon = Number(row?.longitud ?? row?.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= 17 && lat <= 19 && lon >= -68 && lon <= -65
    ? { lat, lon } : null;
}

export function distanceKm(a, b) {
  const p = point(a), q = point(b);
  if (!p || !q) return null;
  const rad = (v) => (v * Math.PI) / 180;
  const dlat = rad(q.lat - p.lat), dlon = rad(q.lon - p.lon);
  const h = Math.sin(dlat / 2) ** 2 + Math.cos(rad(p.lat)) * Math.cos(rad(q.lat)) * Math.sin(dlon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

// Rough driving time for Puerto Rico roads: straight-line km × 1.35 at ~45 km/h.
export function drivingMinutes(km) {
  if (!Number.isFinite(km)) return null;
  return Math.max(5, Math.round((km * 1.35) / 45 * 60 / 5) * 5);
}

const AREA_ALIASES = { metro: 'metro', metropolitana: 'metro', 'area metropolitana': 'metro', norte: 'norte', sur: 'sur', este: 'este', oeste: 'oeste', centro: 'centro', 'la montana': 'centro', montana: 'centro' };

// Returns the set of municipality names a request covers, or null for "all island".
export function resolveScope({ municipio, zona }, { towns, areas }) {
  if (municipio) {
    const town = towns.find((t) => norm(t.nombre) === norm(municipio));
    if (town) return { label: town.nombre, names: new Set([norm(town.nombre)]), origin: town };
  }
  if (zona) {
    const key = AREA_ALIASES[norm(zona).replace(/^(el|la|area|zona|region|costa) /, '')] || norm(zona);
    const area = areas.find((a) => norm(a.nombre) === key || norm(a.slug) === key || norm(a.nombre).startsWith(key));
    if (area) {
      const members = towns.filter((t) => Number(t.idArea) === Number(area.idArea));
      return { label: area.nombre, names: new Set(members.map((t) => norm(t.nombre))), origin: null };
    }
  }
  return null;
}

export const inScope = (row, scope) => !scope || scope.names.has(norm(row.municipio));

export function textMatch(row, text, fields = ['nombre', 'descripcion']) {
  const words = norm(text).split(' ').filter((w) => w.length > 2 && !STOP.has(w));
  if (!words.length) return 1;
  const hay = norm(fields.map((f) => row[f]).join(' '));
  const hits = words.filter((w) => hay.includes(w.replace(/s$/, ''))).length;
  return hits / words.length;
}
const STOP = new Set(['que', 'para', 'con', 'los', 'las', 'del', 'una', 'uno', 'unos', 'unas', 'por', 'pal', 'algo', 'donde', 'lugar', 'lugares', 'sitio', 'sitios', 'cerca', 'bueno', 'buena', 'mejor', 'hoy']);
