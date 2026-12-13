// Port of public/js/carruselComercios.js (+ shared/horarioEspecial.js):
// carruseles del inicio (Comida y Jangueo) y datos compartidos con "Pa' Divertirse".
// - solo comercios de la categoría real (ComercioCategorias!inner);
// - una tarjeta por cadena (la sucursal más cercana);
// - primero los abiertos y más cercanos; los cerrados al final;
// - la tarjeta dice "Abierto / Cerrado" y el tiempo en carro.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import {
  calcularDistanciaHaversineKm,
  evaluarHorarioActual,
  resolverPlanComercio,
  shuffleArray,
} from '@findixi/shared';

import { supabase } from '../../lib/supabase';
import type { HomeComercioCard } from './types';

export const GALLERY_BASE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/';
const MAX_TARJETAS = 12;

const SELECT = `
  id, nombre, municipio, activo, latitud, longitud,
  plan_id, plan_nivel, plan_nombre, permite_perfil, aparece_en_cercanos, permite_menu,
  permite_especiales, permite_ordenes, estado_propiedad, estado_verificacion,
  propietario_verificado, habilitado_por_admin,
  ComercioCategorias!inner ( idCategoria )
`;

export type GeoRef = { lat: number; lon: number };

type Row = Record<string, unknown>;

export const normNombre = (v: unknown): string =>
  String(v || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/* ---------- Hora de Puerto Rico (UTC-4 todo el año, sin horario de verano) ---------- */
const DIAS_ES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_CORTOS_ES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES_CORTOS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];

function prDate(offsetDays = 0): Date {
  return new Date(Date.now() - 4 * 3600 * 1000 + offsetDays * 86400000);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** 'YYYY-MM-DD' de Puerto Rico (hoy + dias). */
export function fechaPR(dias = 0): string {
  const d = prDate(dias);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function ahoraPR(): { fecha: string; dia: number; minutos: number; hora: string; diaNombre: string } {
  const d = prDate(0);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  return {
    fecha: fechaPR(0),
    dia: d.getUTCDay(),
    minutos: h * 60 + m,
    hora: `${pad2(h)}:${pad2(m)}`,
    diaNombre: DIAS_ES[d.getUTCDay()],
  };
}

/** Como toLocaleDateString('es-PR', { weekday: 'short', day: 'numeric', month: 'short' }) sin puntos ni coma: "sáb 6 dic". */
export function fechaCortaES(iso: string): string {
  const [y, mo, da] = iso.split('-').map(Number);
  if (!y || !mo || !da) return iso;
  const d = new Date(Date.UTC(y, mo - 1, da, 12));
  return `${DIAS_CORTOS_ES[d.getUTCDay()]} ${da} ${MESES_CORTOS_ES[mo - 1]}`;
}

/* ---------- Ubicación sin molestar ---------- */
// Solo si la persona ya dio permiso; si no, el centro de su municipio guardado. Nunca se pregunta.
let ubicacionPromesa: Promise<GeoRef | null> | null = null;
export function ubicacionSinPreguntar(): Promise<GeoRef | null> {
  if (ubicacionPromesa) return ubicacionPromesa;
  ubicacionPromesa = (async () => {
    try {
      const permiso = await Location.getForegroundPermissionsAsync();
      if (permiso.status === 'granted') {
        const reciente = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 }).catch(() => null);
        if (reciente) return { lat: reciente.coords.latitude, lon: reciente.coords.longitude };
        const pos = (await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null),
          new Promise<null>((ok) => setTimeout(() => ok(null), 6000)),
        ])) as Location.LocationObject | null;
        if (pos) return { lat: pos.coords.latitude, lon: pos.coords.longitude };
      }
    } catch {
      /* sin permisos */
    }
    try {
      const municipio = await AsyncStorage.getItem('municipioUsuario');
      if (municipio) {
        const { data } = await supabase.from('Municipios').select('latitud, longitud').eq('nombre', municipio).maybeSingle();
        const row = data as Row | null;
        if (row?.latitud != null && row?.longitud != null) return { lat: Number(row.latitud), lon: Number(row.longitud) };
      }
    } catch {
      /* sin municipio */
    }
    return null;
  })();
  return ubicacionPromesa;
}

/* ---------- Horarios ---------- */
type HorarioRow = { idComercio?: number; diaSemana: number; apertura: string | null; cierre: string | null; cerrado: boolean };
type HorarioEspecialRow = { comercio_id: number; fecha: string; cerrado: boolean; apertura: string | null; cierre: string | null };

export async function cargarHorariosEspeciales(ids: number[], dias = 0): Promise<HorarioEspecialRow[]> {
  const lista = [...new Set(ids.map(Number).filter(Number.isFinite))];
  if (!lista.length) return [];
  try {
    const { data, error } = await supabase
      .from('comercio_horario_especial')
      .select('comercio_id, fecha, cerrado, apertura, cierre, motivo')
      .in('comercio_id', lista)
      .eq('activo', true)
      .gte('fecha', fechaPR(0))
      .lte('fecha', fechaPR(dias))
      .order('fecha');
    if (error) throw error;
    return (data || []) as HorarioEspecialRow[];
  } catch {
    return [];
  }
}

export function aplicarEspecialHoy(
  horarios: HorarioRow[],
  especiales: HorarioEspecialRow[],
  idComercio: number,
  diaActual: number
): HorarioRow[] {
  const hoy = fechaPR(0);
  const e = especiales.find((x) => Number(x.comercio_id) === Number(idComercio) && x.fecha === hoy);
  if (!e) return horarios;
  const resto = horarios.filter(
    (h) => !(Number(h.idComercio ?? idComercio) === Number(idComercio) && Number(h.diaSemana) === Number(diaActual))
  );
  return [
    ...resto,
    {
      idComercio: Number(idComercio),
      diaSemana: Number(diaActual),
      apertura: e.cerrado ? null : e.apertura,
      cierre: e.cerrado ? null : e.cierre,
      cerrado: !!e.cerrado,
    },
  ];
}

/** Devuelve un mapa id → abierto (true/false) o null si el comercio no tiene horarios. */
export async function abiertosAhora(ids: number[]): Promise<Map<number, boolean | null>> {
  const out = new Map<number, boolean | null>();
  if (!ids.length) return out;
  const [{ data: horarios }, especiales] = await Promise.all([
    supabase.from('Horarios').select('idComercio, diaSemana, apertura, cierre, cerrado').in('idComercio', ids),
    cargarHorariosEspeciales(ids, 0),
  ]);
  const { dia, hora } = ahoraPR();
  const todos = (horarios || []) as HorarioRow[];
  ids.forEach((id) => {
    const propios = todos.filter((h) => Number(h.idComercio) === Number(id));
    if (!propios.length) {
      out.set(id, null);
      return;
    }
    const conEspecial = aplicarEspecialHoy(propios, especiales, id, dia);
    out.set(id, Boolean(evaluarHorarioActual(conEspecial, dia, hora).abierto));
  });
  return out;
}

/* ---------- Comercios ordenados ---------- */
export type ComercioOrdenado = {
  id: number;
  nombre: string;
  municipio: string;
  latitud: number | null;
  longitud: number | null;
  abierto: boolean | null;
  km: number | null;
};

async function cargarComercios(idCategoria: number, municipios: string[] | null = null): Promise<Row[]> {
  let q = supabase.from('Comercios').select(SELECT).eq('activo', true).eq('ComercioCategorias.idCategoria', idCategoria);
  if (Array.isArray(municipios) && municipios.length) q = q.in('municipio', municipios);
  const { data, error } = await q.limit(200);
  if (error) throw error;
  return ((data || []) as Row[]).filter((c) => resolverPlanComercio(c).aparece_en_cercanos);
}

function ordenar(lista: ComercioOrdenado[], ref: GeoRef | null): ComercioOrdenado[] {
  const conDist = lista.map((c) => {
    const lat = Number(c.latitud);
    const lon = Number(c.longitud);
    const km =
      ref && c.latitud != null && c.longitud != null && Number.isFinite(lat) && Number.isFinite(lon)
        ? calcularDistanciaHaversineKm(ref.lat, ref.lon, lat, lon)
        : null;
    return { ...c, km };
  });
  // Una tarjeta por cadena: la sucursal más cercana (o una al azar si no sabemos dónde está la persona).
  const porNombre = new Map<string, ComercioOrdenado>();
  for (const c of shuffleArray([...conDist]) as ComercioOrdenado[]) {
    const k = normNombre(c.nombre);
    const previo = porNombre.get(k);
    if (!previo || (c.km != null && (previo.km == null || c.km < previo.km))) porNombre.set(k, c);
  }
  const unicos = [...porNombre.values()];
  const grupo = (c: ComercioOrdenado) => (c.abierto === true ? 0 : c.abierto == null ? 1 : 2);
  if (ref) return unicos.sort((a, b) => grupo(a) - grupo(b) || (a.km ?? 1e9) - (b.km ?? 1e9));
  return unicos.sort((a, b) => grupo(a) - grupo(b));
}

/** Comercios con abierto/cerrado y distancia, ya ordenados (obtenerComerciosOrdenados del web). */
export async function obtenerComerciosOrdenados(
  idCategoria: number,
  municipios: string[] | null = null
): Promise<ComercioOrdenado[]> {
  const [rows, ref] = await Promise.all([cargarComercios(idCategoria, municipios), ubicacionSinPreguntar()]);
  const ids = rows.map((r) => Number(r.id)).filter(Number.isFinite);
  const abiertos = await abiertosAhora(ids);
  const lista: ComercioOrdenado[] = rows.map((r) => ({
    id: Number(r.id),
    nombre: String(r.nombre ?? ''),
    municipio: String(r.municipio ?? ''),
    latitud: r.latitud == null ? null : Number(r.latitud),
    longitud: r.longitud == null ? null : Number(r.longitud),
    abierto: abiertos.get(Number(r.id)) ?? null,
    km: null,
  }));
  return ordenar(lista, ref);
}

function urlGaleria(path: unknown): string {
  const raw = String(path ?? '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return GALLERY_BASE + raw.replace(/^public\//i, '').replace(/^\/+/, '');
}

/** Tarjetas de un carrusel del inicio (renderCarruselComercios del web): solo con foto, máx. 12. */
export async function fetchCarruselComercios(idCategoria: number): Promise<HomeComercioCard[]> {
  const lista = await obtenerComerciosOrdenados(idCategoria);
  if (!lista.length) return [];
  const ids = lista.map((c) => c.id);
  const { data: imagenes, error } = await supabase
    .from('imagenesComercios')
    .select('imagen, idComercio, logo, portada')
    .in('idComercio', ids);
  if (error) throw error;

  type Media = { portada: string | null; primera: string | null; logo: string | null };
  const media = new Map<number, Media>();
  for (const r of (imagenes || []) as Row[]) {
    if (!r?.imagen) continue;
    const id = Number(r.idComercio);
    const m = media.get(id) || { portada: null, primera: null, logo: null };
    const img = String(r.imagen);
    if (r.logo === true) m.logo = m.logo || img;
    else {
      m.primera = m.primera || img;
      if (r.portada === true) m.portada = m.portada || img;
    }
    media.set(id, m);
  }

  return lista
    .map((c) => ({ c, m: media.get(Number(c.id)) }))
    .filter(({ m }) => m && (m.portada || m.primera))
    .slice(0, MAX_TARJETAS)
    .map(({ c, m }) => ({
      id: c.id,
      nombre: c.nombre,
      municipio: c.municipio,
      coverUrl: urlGaleria(m!.portada || m!.primera),
      logoUrl: m!.logo ? urlGaleria(m!.logo) : null,
      abierto: c.abierto,
      km: c.km,
    }));
}
