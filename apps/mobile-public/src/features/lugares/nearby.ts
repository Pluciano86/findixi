// "Cerca de" del perfil de lugar y del perfil de evento.
// Portado de public/js/cercanosComida.js, lugaresCercanos.js y playasCercanas.js:
// mismas tablas, filtros y límites (comida ≤10 min / 12 resultados, lugares ≤20 min / 12,
// playas ≤45 min / 10). El origen es el lugar (no la persona), igual que en la web.
import { calcularDistanciaHaversineKm, calcularTiempoEnVehiculo, resolverPlanComercio } from '@findixi/shared';

import { getDrivingDistance } from '../../lib/osrm';
import { supabase } from '../../lib/supabase';
import { fetchBeachWeather } from '../playas/api';
import type { PlayaWeather } from '../playas/types';
import { buildLugarImageUrl, esLugarTipoMall, normalizarTexto, PLACEHOLDER_LUGAR, SUPABASE_PUBLIC_BASE, toFiniteNumber } from './helpers';

export type OrigenCercanos = {
  id: number;
  nombre: string;
  municipio: string;
  latitud: number;
  longitud: number;
};

export type CercanoComida = {
  id: number;
  nombre: string;
  municipio: string;
  telefono: string;
  portadaUrl: string;
  logoUrl: string;
  categoriaLabel: string;
  minutos: number;
  sinVerificar: boolean;
};

export type CercanoLugar = {
  id: number;
  nombre: string;
  municipio: string;
  imagenUrl: string;
  tieneImagen: boolean;
  categoriaPrincipal: string;
  fe_mensaje_admision: string;
  gratis: unknown;
  minutos: number;
};

export type CercanoPlaya = {
  id: number;
  nombre: string;
  municipio: string;
  imagenUrl: string;
  minutos: number;
  clima: PlayaWeather | null;
};

const PORTADA_FALLBACK = `${SUPABASE_PUBLIC_BASE}/imagenesapp/enpr/lugarnodisponible.jpg`;
const LOGO_FALLBACK = `${SUPABASE_PUBLIC_BASE}/findixi/logoNoActivo.png`;
const PLAYA_PLACEHOLDER = `${SUPABASE_PUBLIC_BASE}/findixi/imgPlayaNoDisponible.jpg`;

/** Minutos en carro: OSRM y, si falla, el estimado por distancia. 0 → 1 minuto. */
export async function minutosEnCarro(origen: { lat: number; lon: number }, destLat: number, destLon: number): Promise<number | null> {
  if (![origen.lat, origen.lon, destLat, destLon].every((n) => Number.isFinite(n))) return null;
  let minutos: number | null = null;
  const osrm = await getDrivingDistance({ lat: origen.lat, lng: origen.lon }, { lat: destLat, lng: destLon });
  if (osrm && Number.isFinite(osrm.duracion)) minutos = Math.round(osrm.duracion / 60);
  if (minutos === null) {
    const km = calcularDistanciaHaversineKm(origen.lat, origen.lon, destLat, destLon);
    if (Number.isFinite(km) && km > 0) minutos = calcularTiempoEnVehiculo(km).minutos;
  }
  if (minutos === 0) minutos = 1;
  return minutos;
}

function nombreClave(v: unknown): string {
  return normalizarTexto(v).replace(/[^a-z0-9]/g, '');
}

function storageComercio(path: unknown, fallback: string): string {
  const raw = String(path ?? '').trim();
  if (!raw) return fallback;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${SUPABASE_PUBLIC_BASE}/galeriacomercios/${raw.replace(/^public\//i, '').replace(/^\/+/, '')}`;
}

export async function fetchCercanosComida(origen: OrigenCercanos): Promise<CercanoComida[]> {
  const lat = origen.latitud;
  const lon = origen.longitud;
  if (!lat || !lon) return [];

  const { data: categorias } = await supabase
    .from('Categorias')
    .select('id, nombre')
    .in('nombre', ['Restaurantes', 'Coffee Shops', 'Food Trucks', 'Panaderías']);
  const catNombre = new Map<number, string>(((categorias || []) as Array<{ id: number; nombre: string }>).map((c) => [Number(c.id), c.nombre]));
  if (!catNombre.size) return [];

  const { data: comercios, error } = await supabase
    .from('Comercios')
    .select(
      'id,nombre,municipio,telefono,latitud,longitud,activo,estado_listing,logo,portada,idMunicipio,plan_id,plan_nivel,plan_nombre,permite_perfil,aparece_en_cercanos,permite_menu,permite_especiales,permite_ordenes,estado_propiedad,estado_verificacion,propietario_verificado,ComercioCategorias ( idCategoria )'
    )
    .gte('latitud', lat - 0.1)
    .lte('latitud', lat + 0.1)
    .gte('longitud', lon - 0.105)
    .lte('longitud', lon + 0.105)
    .or('estado_listing.is.null,estado_listing.neq.archivado')
    .neq('id', origen.id)
    .limit(1000);
  if (error || !Array.isArray(comercios)) return [];

  let sucursalesIds = new Set<number>();
  if (origen.id > 0) {
    const { data: rel } = await supabase
      .from('ComercioSucursales')
      .select('comercio_id, sucursal_id')
      .or(`comercio_id.eq.${Number(origen.id)},sucursal_id.eq.${Number(origen.id)}`);
    sucursalesIds = new Set(((rel || []) as Array<{ comercio_id: number; sucursal_id: number }>).flatMap((r) => [Number(r.comercio_id), Number(r.sucursal_id)]));
  }

  type Row = Record<string, unknown> & { ComercioCategorias?: Array<{ idCategoria?: number }> };
  const rango = (c: Row) => (c.activo === true ? (resolverPlanComercio(c).aparece_en_cercanos ? 0 : 1) : 2);

  const candidatos = (comercios as Row[])
    .filter((c) => !sucursalesIds.has(Number(c.id)))
    .filter((c) => (c.ComercioCategorias || []).some((cc) => catNombre.has(Number(cc.idCategoria))))
    .filter((c) => typeof c.latitud === 'number' && typeof c.longitud === 'number')
    .map((c) => ({ c, rango: rango(c), km: calcularDistanciaHaversineKm(lat, lon, Number(c.latitud), Number(c.longitud)) }))
    .sort((a, b) => a.rango - b.rango || a.km - b.km)
    .filter((x) => x.km <= 12)
    .slice(0, 40);

  const conTiempo = await Promise.all(
    candidatos.map(async (x) => ({ ...x, minutos: await minutosEnCarro({ lat, lon }, Number(x.c.latitud), Number(x.c.longitud)) }))
  );

  const ids = conTiempo.map((x) => Number(x.c.id));
  const imagenes = ids.length
    ? (((await supabase.from('imagenesComercios').select('imagen, idComercio, portada, logo').or('portada.eq.true,logo.eq.true').in('idComercio', ids)).data ||
        []) as Array<{ imagen: string; idComercio: number; portada: boolean; logo: boolean }>)
    : [];

  return conTiempo
    .filter((x) => x.minutos !== null && x.minutos <= 10)
    .sort((a, b) => a.rango - b.rango || Number(a.minutos) - Number(b.minutos))
    .filter((x, i, arr) => arr.findIndex((o) => nombreClave(o.c.nombre) === nombreClave(x.c.nombre)) === i)
    .slice(0, 12)
    .map(({ c, minutos }) => {
      const id = Number(c.id);
      const imgPortada = imagenes.find((img) => Number(img.idComercio) === id && img.portada);
      const imgLogo = imagenes.find((img) => Number(img.idComercio) === id && img.logo);
      const cat = (c.ComercioCategorias || []).map((cc) => catNombre.get(Number(cc.idCategoria))).find(Boolean) || '';
      return {
        id,
        nombre: String(c.nombre ?? ''),
        municipio: String(c.municipio ?? ''),
        telefono: String(c.telefono ?? '').trim(),
        portadaUrl: imgPortada ? storageComercio(imgPortada.imagen, PORTADA_FALLBACK) : storageComercio(c.portada, PORTADA_FALLBACK),
        logoUrl: imgLogo ? storageComercio(imgLogo.imagen, LOGO_FALLBACK) : storageComercio(c.logo, LOGO_FALLBACK),
        categoriaLabel: cat,
        minutos: Number(minutos),
        sinVerificar: c.activo !== true,
      } satisfies CercanoComida;
    });
}

const MAX_LUGARES_CERCANOS = 12;

export async function fetchLugaresCercanos(origen: OrigenCercanos): Promise<CercanoLugar[]> {
  const lat = origen.latitud;
  const lon = origen.longitud;
  if (!lat || !lon) return [];

  const { data: lugares, error } = await supabase.from('LugaresTuristicos').select('*').eq('activo', true);
  if (error || !Array.isArray(lugares) || !lugares.length) return [];

  const { data: imagenes } = await supabase.from('imagenesLugares').select('imagen, idLugar').eq('portada', true);
  const portadas = (imagenes || []) as Array<{ imagen: string; idLugar: number }>;

  type Row = Record<string, unknown>;
  // La web pide la ruta de todos; aquí solo de los más cercanos en línea recta (menos llamadas desde el teléfono).
  const candidatos = (lugares as Row[])
    .filter((l) => typeof l.latitud === 'number' && typeof l.longitud === 'number')
    .filter((l) => Number(l.id) !== Number(origen.id))
    .filter((l) => !esLugarTipoMall(l))
    .map((l) => ({ l, km: calcularDistanciaHaversineKm(lat, lon, Number(l.latitud), Number(l.longitud)) }))
    .filter((x) => x.km <= 30)
    .sort((a, b) => a.km - b.km)
    .slice(0, 40);

  const conTiempo = await Promise.all(
    candidatos.map(async ({ l }) => ({ l, minutos: await minutosEnCarro({ lat, lon }, Number(l.latitud), Number(l.longitud)) }))
  );

  const seen = new Set<string>();
  return conTiempo
    .filter((x) => x.minutos !== null && x.minutos <= 20)
    .filter(({ l }) => {
      const key = `${normalizarTexto(l.nombre)}__${normalizarTexto(l.municipio)}__${Number(l.latitud).toFixed(5)}__${Number(l.longitud).toFixed(5)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => Number(a.minutos) - Number(b.minutos))
    .slice(0, MAX_LUGARES_CERCANOS)
    .map(({ l, minutos }) => {
      const portada = portadas.find((img) => Number(img.idLugar) === Number(l.id));
      const imagen = buildLugarImageUrl(l.imagen) || buildLugarImageUrl(portada?.imagen) || '';
      const tieneImagen = Boolean(imagen) && !/imgagenLugarNoDisponible/i.test(imagen);
      return {
        id: Number(l.id),
        nombre: String(l.nombre ?? ''),
        municipio: String(l.municipio ?? ''),
        imagenUrl: tieneImagen ? imagen : PLACEHOLDER_LUGAR,
        tieneImagen,
        categoriaPrincipal: String(l.categoria_principal ?? ''),
        fe_mensaje_admision: String(l.fe_mensaje_admision ?? ''),
        gratis: l.gratis,
        minutos: Number(minutos),
      } satisfies CercanoLugar;
    });
}

export async function fetchPlayasCercanas(origen: OrigenCercanos, lang = 'es'): Promise<CercanoPlaya[]> {
  const lat = origen.latitud;
  const lon = origen.longitud;
  if (!lat || !lon || !String(origen.municipio || '').trim()) return [];

  const { data: municipioData } = await supabase.from('Municipios').select('costa').eq('nombre', origen.municipio).maybeSingle();
  if (!(municipioData as { costa?: boolean } | null)?.costa) return [];

  const { data: playas, error } = await supabase
    .from('playas')
    .select('*')
    .not('latitud', 'is', null)
    .not('longitud', 'is', null)
    .or('activo.is.null,activo.eq.true');
  if (error || !Array.isArray(playas) || !playas.length) return [];

  type Row = Record<string, unknown>;
  const candidatos = (playas as Row[])
    .map((p) => ({ p, plat: toFiniteNumber(p.latitud), plon: toFiniteNumber(p.longitud) }))
    .filter((x): x is { p: Row; plat: number; plon: number } => x.plat !== null && x.plon !== null)
    .map((x) => ({ ...x, km: calcularDistanciaHaversineKm(lat, lon, x.plat, x.plon) }))
    .filter((x) => x.km <= 60)
    .sort((a, b) => a.km - b.km)
    .slice(0, 40);

  const conTiempo = await Promise.all(candidatos.map(async (x) => ({ ...x, minutos: await minutosEnCarro({ lat, lon }, x.plat, x.plon) })));

  const top = conTiempo
    .filter((x) => x.minutos !== null && x.minutos <= 45)
    .sort((a, b) => Number(a.minutos) - Number(b.minutos))
    .slice(0, 10);

  return Promise.all(
    top.map(async ({ p, plat, plon, minutos }) => ({
      id: Number(p.id),
      nombre: String(p.nombre ?? ''),
      municipio: String(p.municipio ?? ''),
      imagenUrl: String(p.imagen ?? '').trim() || PLAYA_PLACEHOLDER,
      minutos: Number(minutos),
      clima: await fetchBeachWeather(plat, plon, lang).catch(() => null),
    }))
  );
}
