// Port of the data part of public/js/paDivertirse.js ("Pa' Divertirse", categoría 19):
// - primero los comercios activos (abiertos primero), después los "por reclamar" (no se abren
//   y llevan "Info sin verificar por el negocio");
// - una tarjeta por cadena (la sucursal más cercana);
// - la lista se guarda 12 horas en el teléfono para no pedirla en cada visita.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { calcularDistanciaHaversineKm, shuffleArray } from '@findixi/shared';

import { supabase } from '../../lib/supabase';
import { normNombre, obtenerComerciosOrdenados, ubicacionSinPreguntar } from './comerciosHome';

export const ID_CATEGORIA_DIVERTIRSE = 19;
const BASE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/';
const CACHE = 'fx_divertirse_v2';
const CACHE_MS = 12 * 3600 * 1000;
export const MAX_DIVERTIRSE = 12;

// Tipo que ve la gente → subcategorías de la base
export const TIPOS: [string, string[] | null][] = [
  ['Todo', null],
  ['Acuáticos', ['Parques acuáticos']],
  ['Paintball', ['Paintball']],
  ['Go-karts', ['Go-karts']],
  ['Boleras', ['Boleras']],
  ['Trampolines', ['Trampolines']],
  ['Escape rooms', ['Escape rooms']],
  ['Aventura', ['Aventura', 'Tours', 'Haciendas y fincas']],
  ['Para niños', ['Para niños', 'Arcades', 'Mini golf']],
  ['Cines', ['Cines']],
];

export const PLANES: [string, string, string[]][] = [
  ['nenes', 'Con los nenes', ['Para niños', 'Parques acuáticos', 'Trampolines', 'Mini golf', 'Arcades', 'Cines', 'Boleras']],
  ['pareja', 'En pareja', ['Escape rooms', 'Boleras', 'Go-karts', 'Cines', 'Aventura', 'Tours', 'Mini golf', 'Haciendas y fincas']],
  ['corillo', 'Con el corillo', ['Paintball', 'Go-karts', 'Escape rooms', 'Aventura', 'Boleras', 'Parques acuáticos', 'Tours']],
  ['techo', 'Bajo techo', ['Boleras', 'Trampolines', 'Escape rooms', 'Arcades', 'Cines', 'Para niños']],
  ['cumple', 'Cumpleaños', ['Para niños', 'Trampolines', 'Boleras', 'Parques acuáticos', 'Paintball', 'Arcades']],
];

// Color e ícono (path SVG 24×24, trazo) de cada tipo, para los que todavía no tienen foto
const ARTE: Record<string, [string, string]> = {
  'Parques acuáticos': ['#1f8fbf', 'M2 15c2 0 2-1.5 4-1.5S8 15 10 15s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M2 19c2 0 2-1.5 4-1.5S8 19 10 19s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M8 11V5a2 2 0 0 1 4 0v6M12 6h4a2 2 0 0 1 2 2v3'],
  Paintball: ['#3f7d3a', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2'],
  'Go-karts': ['#b45309', 'M3 16h18M5 16l2-5h7l3 5M7 19a2 2 0 1 0 0-4a2 2 0 1 0 0 4M17 19a2 2 0 1 0 0-4a2 2 0 1 0 0 4M15 7l3-3v6'],
  Boleras: ['#264b8c', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9 8.5h.01M12.5 7.5h.01M11 11h.01'],
  Trampolines: ['#6b4bb3', 'M4 20h16M6 20l2-6h8l2 6M12 4a2 2 0 1 0 0 4a2 2 0 1 0 0-4M12 8v4M9 10l3 2 3-2'],
  'Escape rooms': ['#3b3f4a', 'M8 14a4 4 0 1 0 0-8a4 4 0 1 0 0 8M11 11h10M18 11v3M15 11v2'],
  'Para niños': ['#d9572b', 'M12 3a3 3 0 1 0 0 6a3 3 0 1 0 0-6M7 21v-5l-2-3 4-3h6l4 3-2 3v5M9 21h6'],
  Cines: ['#7a2e4d', 'M4 6h16v12H4zM8 6v12M16 6v12M4 10h4M16 10h4M4 14h4M16 14h4'],
  Arcades: ['#a1386b', 'M6 12h4M8 10v4M15 11h.01M18 13h.01M3 8h18v8H3z'],
  'Mini golf': ['#2f7d5a', 'M12 3v14M12 3l6 3-6 3M8 21a4 1.5 0 1 0 8 0a4 1.5 0 1 0-8 0'],
  Aventura: ['#2f6b5a', 'M3 20l6-10 4 6 3-4 5 8z'],
  Tours: ['#2f6b5a', 'M3 20l6-10 4 6 3-4 5 8z'],
  'Haciendas y fincas': ['#6b5a2f', 'M3 21h18M5 21V10l7-5 7 5v11M10 21v-5h4v5'],
};
export const arteDe = (sub: string): [string, string] =>
  ARTE[sub] || ['#023047', 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z'];

// Muchos sitios llegaron sin subcategoría: se deduce por el nombre (solo para mostrar y filtrar).
const PISTAS: [RegExp, string][] = [
  [/trampol|altitude|formula fun|sky ?zone|jump/, 'Trampolines'],
  [/bowl|bolera|bolos|skipline/, 'Boleras'],
  [/escape/, 'Escape rooms'],
  [/paintball|airsoft/, 'Paintball'],
  [/kart|karting/, 'Go-karts'],
  [/cinema|cine |cines|theater|theatre/, 'Cines'],
  [/acuatic|water ?park|splash|cascadas|surf n fun/, 'Parques acuáticos'],
  [/arcade|game ?room|gamezone|chuck e/, 'Arcades'],
  [/mini ?golf|minigolf/, 'Mini golf'],
  [/kid|nino|playground|play ?land|indoor play/, 'Para niños'],
  [/zip|canopy|tirolesa|aventura|adventure|toro verde|kayak|atv|four ?track|cuatrimoto/, 'Aventura'],
  [/hacienda|finca|farm/, 'Haciendas y fincas'],
  [/tour/, 'Tours'],
];
const deducirSub = (nombre: string): string => PISTAS.find(([re]) => re.test(`${normNombre(nombre)} `))?.[1] || '';

export const fotoDe = (portada: string | null): string | null => {
  const p = String(portada || '').trim();
  if (!p) return null;
  return /^https?:\/\//.test(p) ? p : BASE + p.replace(/^\/+/, '');
};

type Basico = {
  id: number;
  nombre: string;
  municipio: string;
  activo: boolean;
  latitud: number | null;
  longitud: number | null;
  portada: string | null;
  sub: string;
};

export type ComercioDivertirse = Basico & {
  km: number | null;
  /** Solo para activos: true abierto, false cerrado, null sin horario. */
  abierto: boolean | null;
};

/* ---------- Datos ---------- */
async function cargarTodos(): Promise<Basico[]> {
  try {
    const g = JSON.parse((await AsyncStorage.getItem(CACHE)) || 'null') as { t: number; d: Basico[] } | null;
    if (g && Date.now() - g.t < CACHE_MS && Array.isArray(g.d)) return g.d;
  } catch {
    /* sin caché */
  }
  const { data, error } = await supabase
    .from('Comercios')
    .select('id, nombre, municipio, activo, latitud, longitud, portada, subCategorias, estado_listing, ComercioCategorias!inner(idCategoria)')
    .eq('ComercioCategorias.idCategoria', ID_CATEGORIA_DIVERTIRSE)
    .limit(800);
  if (error) throw error;
  const d: Basico[] = ((data || []) as Record<string, unknown>[])
    .filter((c) => c.estado_listing !== 'archivado')
    .map((c) => {
      const nombre = String(c.nombre ?? '');
      return {
        id: Number(c.id),
        nombre,
        municipio: String(c.municipio ?? ''),
        activo: Boolean(c.activo),
        latitud: c.latitud == null ? null : Number(c.latitud),
        longitud: c.longitud == null ? null : Number(c.longitud),
        portada: c.portada == null ? null : String(c.portada),
        sub: (c.subCategorias ? String(c.subCategorias) : '') || deducirSub(nombre),
      };
    });
  try {
    await AsyncStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), d }));
  } catch {
    /* lleno */
  }
  return d;
}

let datosPromesa: Promise<ComercioDivertirse[]> | null = null;
export function datosDivertirse(): Promise<ComercioDivertirse[]> {
  if (!datosPromesa) {
    datosPromesa = (async () => {
      const [todos, ref, activos] = await Promise.all([
        cargarTodos(),
        ubicacionSinPreguntar(),
        obtenerComerciosOrdenados(ID_CATEGORIA_DIVERTIRSE).catch(() => []),
      ]);
      const abiertoPorId = new Map((activos || []).map((c) => [c.id, c.abierto]));
      const conDist: ComercioDivertirse[] = todos.map((c) => {
        const lat = Number(c.latitud);
        const lon = Number(c.longitud);
        const km =
          ref && c.latitud != null && c.longitud != null && Number.isFinite(lat) && Number.isFinite(lon)
            ? calcularDistanciaHaversineKm(ref.lat, ref.lon, lat, lon)
            : null;
        return { ...c, km, abierto: c.activo ? (abiertoPorId.get(c.id) ?? null) : null };
      });
      // Una por cadena: la más cercana
      const porNombre = new Map<string, ComercioDivertirse>();
      for (const c of shuffleArray([...conDist]) as ComercioDivertirse[]) {
        const k = normNombre(c.nombre);
        const p = porNombre.get(k);
        if (
          !p ||
          (c.activo && !p.activo) ||
          (c.activo === p.activo && c.km != null && (p.km == null || c.km < p.km))
        ) {
          porNombre.set(k, c);
        }
      }
      const unicos = [...porNombre.values()];
      const grupo = (c: ComercioDivertirse) => (c.activo ? (c.abierto === false ? 1 : 0) : 2);
      unicos.sort((a, b) => grupo(a) - grupo(b) || (ref ? (a.km ?? 1e9) - (b.km ?? 1e9) : 0));
      return unicos;
    })().catch((e) => {
      datosPromesa = null;
      throw e;
    });
  }
  return datosPromesa;
}

/** Filtra como pintar() del web: tipo (pills) + plan (chips), máx. 12. */
export function filtrarDivertirse(lista: ComercioDivertirse[], tipo: string, plan: string | null): ComercioDivertirse[] {
  const subsTipo = TIPOS.find(([n]) => n === tipo)?.[1];
  const subsPlan = PLANES.find(([k]) => k === plan)?.[2];
  return lista
    .filter((c) => (!subsTipo || subsTipo.includes(c.sub)) && (!subsPlan || subsPlan.includes(c.sub)))
    .slice(0, MAX_DIVERTIRSE);
}
