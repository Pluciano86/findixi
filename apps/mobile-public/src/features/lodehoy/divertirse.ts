// "¿Qué hacemos hoy?" de Lo de Hoy (port de montarHoy() en public/js/paDivertirse.js).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { calcularDistanciaHaversineKm, evaluarHorarioActual, resolverPlanComercio, shuffleArray } from '@findixi/shared';

import { supabase } from '../../lib/supabase';
import { ahoraPR, fechaISO, horaLocalTexto, msDeHoraLocal } from './prTime';
import { ubicacionSinPreguntar, type Ref } from './location';
import { obtenerTiempo, type Tiempo } from './weather';

export const ID_CATEGORIA_DIVERTIRSE = 19;
const BASE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/';
const CACHE = 'fx_divertirse_v2';

const AFUERA = ['Parques acuáticos', 'Paintball', 'Go-karts', 'Aventura', 'Tours', 'Haciendas y fincas', 'Mini golf'];
const ADENTRO = ['Boleras', 'Trampolines', 'Escape rooms', 'Arcades', 'Cines', 'Para niños'];

// Color e ícono de cada tipo (para los que todavía no tienen foto)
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

const norm = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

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
const deducirSub = (nombre: string) => PISTAS.find(([re]) => re.test(`${norm(nombre)} `))?.[1] || '';

export function fotoDe(c: { portada?: string | null }): string | null {
  const p = String(c.portada || '').trim();
  if (!p) return null;
  return /^https?:\/\//.test(p) ? p : BASE + p.replace(/^\/+/, '');
}

export type SitioDivertirse = {
  id: number;
  nombre: string;
  municipio: string | null;
  activo: boolean;
  latitud: number | null;
  longitud: number | null;
  portada: string | null;
  sub: string;
  km: number | null;
  abierto: boolean | null;
};

type Crudo = Omit<SitioDivertirse, 'km' | 'abierto'>;

async function cargarTodos(): Promise<Crudo[]> {
  try {
    const raw = await AsyncStorage.getItem(CACHE);
    const g = raw ? JSON.parse(raw) : null;
    if (g && Date.now() - g.t < 12 * 3600 * 1000 && Array.isArray(g.d)) return g.d as Crudo[];
  } catch {
    /* sin caché */
  }
  const { data, error } = await supabase
    .from('Comercios')
    .select(
      'id, nombre, municipio, activo, latitud, longitud, portada, subCategorias, estado_listing, ComercioCategorias!inner(idCategoria)'
    )
    .eq('ComercioCategorias.idCategoria', ID_CATEGORIA_DIVERTIRSE)
    .limit(800);
  if (error) throw error;
  const d: Crudo[] = ((data || []) as any[])
    .filter((c) => c.estado_listing !== 'archivado')
    .map((c) => ({
      id: Number(c.id),
      nombre: String(c.nombre || ''),
      municipio: c.municipio || null,
      activo: Boolean(c.activo),
      latitud: c.latitud != null ? Number(c.latitud) : null,
      longitud: c.longitud != null ? Number(c.longitud) : null,
      portada: c.portada || null,
      sub: c.subCategorias || deducirSub(c.nombre),
    }));
  try {
    await AsyncStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), d }));
  } catch {
    /* lleno */
  }
  return d;
}

// obtenerComerciosOrdenados(19) de carruselComercios.js: solo se usa para saber si está abierto.
async function abiertosActivos(): Promise<Map<number, boolean | null>> {
  const { data, error } = await supabase
    .from('Comercios')
    .select(
      `id, nombre, municipio, activo, latitud, longitud,
      plan_id, plan_nivel, plan_nombre, permite_perfil, aparece_en_cercanos, permite_menu,
      permite_especiales, permite_ordenes, estado_propiedad, estado_verificacion,
      propietario_verificado, habilitado_por_admin,
      ComercioCategorias!inner ( idCategoria )`
    )
    .eq('activo', true)
    .eq('ComercioCategorias.idCategoria', ID_CATEGORIA_DIVERTIRSE)
    .limit(200);
  if (error) throw error;
  const lista = ((data || []) as any[]).filter((c) => resolverPlanComercio(c).aparece_en_cercanos);
  const ids = lista.map((c) => c.id);
  const mapa = new Map<number, boolean | null>();
  if (!ids.length) return mapa;
  const hoy = fechaISO(0);
  const [{ data: horarios }, especialesRes] = await Promise.all([
    supabase.from('Horarios').select('idComercio, diaSemana, apertura, cierre, cerrado').in('idComercio', ids),
    supabase
      .from('comercio_horario_especial')
      .select('comercio_id, fecha, cerrado, apertura, cierre, motivo')
      .in('comercio_id', ids)
      .eq('activo', true)
      .gte('fecha', hoy)
      .lte('fecha', hoy)
      .order('fecha'),
  ]);
  const especiales = (especialesRes.error ? [] : especialesRes.data || []) as any[];
  const { dia, hora } = ahoraPR();
  for (const c of lista) {
    const propios = ((horarios || []) as any[]).filter((h) => Number(h.idComercio) === Number(c.id));
    const e = especiales.find((x) => Number(x.comercio_id) === Number(c.id) && x.fecha === hoy);
    const conEspecial = e
      ? [
          ...propios.filter((h) => Number(h.diaSemana) !== Number(dia)),
          { idComercio: Number(c.id), diaSemana: dia, apertura: e.cerrado ? null : e.apertura, cierre: e.cerrado ? null : e.cierre, cerrado: !!e.cerrado },
        ]
      : propios;
    mapa.set(Number(c.id), propios.length ? Boolean((evaluarHorarioActual(conEspecial, dia, hora) as any).abierto) : null);
  }
  return mapa;
}

async function datos(): Promise<SitioDivertirse[]> {
  const [todos, ref, abiertoPorId] = await Promise.all([
    cargarTodos(),
    ubicacionSinPreguntar(),
    abiertosActivos().catch(() => new Map<number, boolean | null>()),
  ]);
  const conDist: SitioDivertirse[] = todos.map((c) => {
    const lat = Number(c.latitud);
    const lon = Number(c.longitud);
    const km =
      ref && c.latitud != null && c.longitud != null && Number.isFinite(lat) && Number.isFinite(lon)
        ? calcularDistanciaHaversineKm(ref.lat, ref.lon, lat, lon)
        : null;
    return { ...c, km, abierto: c.activo ? (abiertoPorId.get(c.id) ?? null) : null };
  });
  // Una por cadena: la más cercana
  const porNombre = new Map<string, SitioDivertirse>();
  for (const c of shuffleArray([...conDist]) as SitioDivertirse[]) {
    const k = norm(c.nombre);
    const p = porNombre.get(k);
    if (!p || (c.activo && !p.activo) || (c.activo === p.activo && c.km != null && (p.km == null || c.km < p.km))) {
      porNombre.set(k, c);
    }
  }
  const unicos = [...porNombre.values()];
  const grupo = (c: SitioDivertirse) => (c.activo ? (c.abierto === false ? 1 : 0) : 2);
  unicos.sort((a, b) => grupo(a) - grupo(b) || (ref ? (a.km ?? 1e9) - (b.km ?? 1e9) : 0));
  return unicos;
}

export type EstiloHoy = { fondo: string; tinta: string; etiqueta: string };
export type QueHacemosHoy = {
  titulo: string;
  detalle: string;
  icono: string;
  estilo: EstiloHoy;
  etiqueta: string;
  elegidos: SitioDivertirse[];
};

export const ICONO_SOL =
  'M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4';
export const ICONO_NUBE = 'M7 15a4 4 0 0 1 0-8a5 5 0 0 1 9.6-1.5A4 4 0 1 1 17 15H7M8 18l-1 3M12 18l-1 3M16 18l-1 3';
export const ICONO_LUNA = 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z';
const ESTILO: Record<'sol' | 'lluvia' | 'noche', EstiloHoy> = {
  sol: { fondo: '#fff4e0', tinta: '#a1520a', etiqueta: '#c2570c' },
  lluvia: { fondo: '#e8eef8', tinta: '#284b8f', etiqueta: '#284b8f' },
  noche: { fondo: '#ecebf7', tinta: '#3f3a8c', etiqueta: '#3f3a8c' },
};

/** Devuelve null cuando la sección no se enseña (igual que la web). */
export async function cargarQueHacemosHoy(): Promise<QueHacemosHoy | null> {
  const [lista, ref] = await Promise.all([datos().catch(() => [] as SitioDivertirse[]), ubicacionSinPreguntar()]);
  if (!lista.length) return null;
  const punto: Ref = ref || { lat: 18.22, lon: -66.43 }; // sin ubicación: centro de la isla
  let tiempo: Tiempo | null = null;
  try {
    tiempo = await obtenerTiempo(punto.lat, punto.lon);
  } catch {
    /* sin clima: se asume sol */
  }

  const ahoraMs = Date.now();
  const horaPR = ahoraPR().horas;
  const deDia = tiempo ? tiempo.deDia : horaPR >= 6 && horaPR < 18;
  const momento = deDia ? 'dia' : horaPR < 12 ? 'madrugada' : 'noche';
  const proximas = (tiempo?.horas || []).filter((h) => msDeHoraLocal(h.time) >= ahoraMs - 3600e3).slice(0, 8);
  const horaLluvia = proximas.find((h) => h.prob >= 50 || h.code >= 61);
  const probHoy = Number.isFinite(tiempo?.probLluviaHoy) ? Math.round(tiempo!.probLluviaHoy as number) : null;
  const grados = Number.isFinite(tiempo?.temp) ? ` · ${Math.round(tiempo!.temp)}°` : '';

  let adentro: boolean;
  let titulo: string;
  let detalle: string;
  let icono: string;
  let estilo: EstiloHoy;
  let etiqueta: string;
  if (momento === 'dia') {
    adentro = Boolean(tiempo?.lluviaAhora || horaLluvia);
    titulo = adentro
      ? tiempo?.lluviaAhora
        ? 'Está lloviendo'
        : `Lluvia desde las ${horaLocalTexto(horaLluvia!.time)}`
      : `Buen tiempo${grados}`;
    detalle = adentro ? 'Mejor algo bajo techo.' : 'Día perfecto pa’ estar afuera.';
    icono = adentro ? ICONO_NUBE : ICONO_SOL;
    estilo = adentro ? ESTILO.lluvia : ESTILO.sol;
    etiqueta = adentro ? 'Plan B bajo techo' : 'Pa’ aprovechar el sol';
  } else if (momento === 'noche') {
    adentro = true;
    titulo = tiempo?.lluviaAhora ? 'Está lloviendo' : `Ya es de noche${grados}`;
    detalle = 'Pa’ esta noche, algo bajo techo.';
    icono = tiempo?.lluviaAhora ? ICONO_NUBE : ICONO_LUNA;
    estilo = ESTILO.noche;
    etiqueta = 'Pa’ esta noche';
  } else {
    adentro = probHoy != null && probHoy >= 50;
    const maxima = Number.isFinite(tiempo?.max) ? ` · máx ${Math.round(tiempo!.max as number)}°` : '';
    titulo = `Pa’ más tarde${maxima}`;
    detalle =
      probHoy == null
        ? 'Planifica el día de hoy.'
        : adentro
          ? `${probHoy}% de lluvia hoy. Ten un Plan B bajo techo.`
          : `${probHoy}% de lluvia hoy. Pinta bueno pa’ salir.`;
    icono = ICONO_LUNA;
    estilo = ESTILO.noche;
    etiqueta = adentro ? 'Plan B bajo techo' : 'Pa’ cuando salga el sol';
  }

  const subs = adentro ? ADENTRO : AFUERA;
  const elegidos = lista.filter((c) => subs.includes(c.sub)).slice(0, 4);
  if (!elegidos.length) return null;
  return { titulo, detalle, icono, estilo, etiqueta, elegidos };
}
