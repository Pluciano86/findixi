// Datos de "Lo de Hoy" (port de public/js/lodehoyHoy.js): lugar, eventos, playas buenas y comercios abiertos.
import { calcularDistanciaHaversineKm, evaluarHorarioActual } from '@findixi/shared';

import { supabase } from '../../lib/supabase';
import { getJsonStorageValue, setJsonStorageValue } from '../../lib/storage';
import { ahoraPR, fechaISO } from './prTime';
import type { Ref } from './location';
import { evaluarActividad, resumirPlayas, type EstadoPlaya, type PlayaBase } from './weather';

export const norm = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/* ---------- Lugar (municipio o área) ---------- */
export type Municipio = { id: number; nombre: string; idArea: number | null; n: string; lat: number | null; lon: number | null };
export type Area = { id: number | string; nombre: string };
export type Geo = { municipios: Municipio[]; areas: Area[] };
export type Lugar = { tipo: 'area' | 'municipio'; id: number | string; nombre: string };

const LUGAR_KEY = 'lodehoyLugar';

export async function leerLugarGuardado(): Promise<Lugar | null> {
  const v = await getJsonStorageValue<Lugar | null>(LUGAR_KEY, null).catch(() => null);
  return v && (v.tipo === 'area' || v.tipo === 'municipio') ? v : null;
}

export async function guardarLugar(lugar: Lugar | null): Promise<void> {
  await setJsonStorageValue(LUGAR_KEY, lugar).catch(() => undefined);
}

export async function cargarGeo(): Promise<Geo> {
  const [m, a] = await Promise.all([
    supabase.from('Municipios').select('*').order('nombre'),
    supabase.from('Area').select('*'),
  ]);
  const municipios: Municipio[] = ((m.data || []) as any[]).map((x) => {
    const lat = Number(x.latitud ?? x.lat);
    const lon = Number(x.longitud ?? x.lng ?? x.lon);
    return {
      id: Number(x.id),
      nombre: String(x.nombre || ''),
      idArea: x.idArea != null ? Number(x.idArea) : null,
      n: norm(x.nombre),
      lat: Number.isFinite(lat) && lat ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
    };
  });
  const areas: Area[] = ((a.data || []) as any[])
    .map((x) => ({ id: x.idArea ?? x.id, nombre: x.nombre_es || x.nombre }))
    .filter((x) => x.id != null && x.nombre)
    .sort((x, y) => String(x.nombre).localeCompare(String(y.nombre)));
  return { municipios, areas };
}

/** Nombres normalizados de los municipios del filtro; null = toda la isla. */
export function municipiosFiltro(lugar: Lugar | null, geo: Geo): Set<string> | null {
  if (!lugar) return null;
  if (lugar.tipo === 'municipio') return new Set([norm(lugar.nombre)]);
  return new Set(geo.municipios.filter((m) => String(m.idArea) === String(lugar.id)).map((m) => m.n));
}

export function hacerEntra(lugar: Lugar | null, geo: Geo) {
  const f = municipiosFiltro(lugar, geo);
  return (municipio: unknown) => !f || f.has(norm(municipio));
}

export function centroMunicipio(geo: Geo, nombre: string): Ref | null {
  const m = geo.municipios.find((x) => x.n === norm(nombre));
  return m && m.lat != null && m.lon != null ? { lat: m.lat, lon: m.lon } : null;
}

function urlSegura(u: unknown): string | null {
  const s = String(u || '').trim();
  return /^https?:\/\/\S+$/i.test(s) ? s : null;
}

/* ---------- Eventos ---------- */
export type EventoHoy = {
  id: number;
  nombre: string;
  imagen: string | null;
  lugar: string;
  municipio: string;
  boletos: string | null;
  fecha: string;
  hora: string;
  hora24: string;
};

export async function cargarEventos(formatearHora: (h: string) => string): Promise<EventoHoy[]> {
  const consulta = (camposEvento: string) =>
    supabase
      .from('eventoFechas')
      .select(`fecha, horainicio, eventos_municipios(lugar, municipio_id, enlaceboletos, eventos(${camposEvento}))`)
      .gte('fecha', fechaISO(0))
      .lte('fecha', fechaISO(6))
      .order('fecha', { ascending: true })
      .order('horainicio', { ascending: true })
      .limit(150);
  let { data, error } = await consulta(
    'id, nombre, imagen, activo, source_event_id, image_crop_mode, image_focus_x, image_focus_y, image_zoom'
  );
  if (error) ({ data, error } = await consulta('id, nombre, imagen, activo'));
  if (error) throw error;
  const filas = (data || []) as any[];
  const ids = [...new Set(filas.map((f) => f.eventos_municipios?.municipio_id).filter(Boolean))];
  const { data: muns } = ids.length
    ? await supabase.from('Municipios').select('id, nombre').in('id', ids)
    : { data: [] as any[] };
  const nombreMun = new Map(((muns || []) as any[]).map((m) => [m.id, m.nombre as string]));
  const vistos = new Set<number>();
  return filas
    .filter(
      (f) =>
        f.eventos_municipios?.eventos?.activo &&
        !/online/i.test(`${f.eventos_municipios.lugar} ${f.eventos_municipios.eventos.nombre}`)
    )
    .map((f) => {
      const em = f.eventos_municipios;
      const conHora = f.horainicio && !String(f.horainicio).startsWith('00:00');
      return {
        id: Number(em.eventos.id),
        nombre: String(em.eventos.nombre || ''),
        imagen: em.eventos.imagen ? String(em.eventos.imagen) : null,
        lugar: String(em.lugar || ''),
        municipio: nombreMun.get(em.municipio_id) || '',
        boletos: urlSegura(em.enlaceboletos),
        fecha: String(f.fecha),
        hora: conHora ? formatearHora(String(f.horainicio)) : '',
        hora24: conHora ? String(f.horainicio) : '',
      } as EventoHoy;
    })
    .filter((e) => (vistos.has(e.id) ? false : (vistos.add(e.id), true)));
}

function minutosDe(hora24: string): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hora24 || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Hoy: primero lo que empieza más pronto; a la misma hora, lo más cerca. Lo que empezó hace más de 2 horas va al final.
export function ordenarEventosHoy(lista: EventoHoy[], ref: Ref | null, geo: Geo): EventoHoy[] {
  const ahora = minutosDe(ahoraPR().hora) ?? 0;
  return lista
    .map((e) => {
      const ini = minutosDe(e.hora24);
      const c = ref ? centroMunicipio(geo, e.municipio) : null;
      const km = c && ref ? calcularDistanciaHaversineKm(ref.lat, ref.lon, c.lat, c.lon) : null;
      return { e, ini, km, paso: ini != null && ini < ahora - 120 ? 1 : 0 };
    })
    .sort(
      (a, b) =>
        a.paso - b.paso ||
        Math.floor((a.ini ?? 1439) / 60) - Math.floor((b.ini ?? 1439) / 60) ||
        (a.km ?? 1e9) - (b.km ?? 1e9) ||
        (a.ini ?? 1439) - (b.ini ?? 1439)
    )
    .map((x) => x.e);
}

/* ---------- Mi agenda (favoritosEventos), como guardarEvento.js ---------- */
export async function cargarEventosGuardados(userId: string): Promise<Set<number>> {
  const { data } = await supabase.from('favoritosEventos').select('idevento').eq('idusuario', userId);
  return new Set(((data || []) as any[]).map((r) => Number(r.idevento)));
}

async function proximaFecha(idEvento: number): Promise<string | null> {
  const { data } = await supabase
    .from('eventos')
    .select('eventos_municipios(eventoFechas(fecha))')
    .eq('id', idEvento)
    .maybeSingle();
  const hoy = fechaISO(0);
  const fechas = (((data as any)?.eventos_municipios || []) as any[])
    .flatMap((s) => ((s.eventoFechas || []) as any[]).map((f) => String(f.fecha)))
    .filter((f) => f >= hoy)
    .sort();
  return fechas[0] || null;
}

/** Guarda o quita el evento. Devuelve el estado nuevo o null si no se pudo. */
export async function alternarEventoGuardado(
  userId: string,
  idEvento: number,
  guardado: boolean,
  fecha: string | null
): Promise<boolean | null> {
  let error: any = null;
  if (guardado) {
    ({ error } = await supabase.from('favoritosEventos').delete().eq('idusuario', userId).eq('idevento', idEvento));
  } else {
    const f = fecha && fecha >= fechaISO(0) ? fecha : await proximaFecha(idEvento);
    ({ error } = await supabase.from('favoritosEventos').insert({ idusuario: userId, idevento: idEvento, fecha: f }));
    if (error && /duplicate|23505/i.test(`${error.code} ${error.message}`)) error = null;
  }
  if (error) return null;
  return !guardado;
}

/* ---------- Playas ---------- */
export type PlayaHoy = PlayaBase & {
  id: number;
  nombre: string;
  municipio: string;
  imagen: string | null;
  costa: string | null;
  bote?: boolean | null;
  portada?: string | null;
};
export type PlayaElegida = { p: PlayaHoy; e: EstadoPlaya; puntos: number };
export type PlayasResultado = { elegidas: PlayaElegida[]; fueraDelLugar: boolean };

let playasCache: PlayaHoy[] | null = null;

function mezclar<T>(lista: T[]): T[] {
  const arr = [...lista];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export async function cargarPlayas(lugar: Lugar | null, geo: Geo): Promise<PlayasResultado> {
  if (!playasCache) {
    const { data, error } = await supabase.from('playas').select('*').or('activo.is.null,activo.eq.true');
    if (error) throw error;
    playasCache = (data || []) as PlayaHoy[];
  }
  const entra = hacerEntra(lugar, geo);
  // Solo playas con foto de verdad (Lo de Hoy entra por los ojos)
  const conFoto = (p: PlayaHoy) => /^https?:\/\//.test(String(p.imagen || '')) && !/NoDispon/i.test(String(p.imagen));
  const todas = playasCache.filter(
    (p) => !p.bote && conFoto(p) && Number.isFinite(Number(p.latitud)) && Number.isFinite(Number(p.longitud))
  );
  const enLugar = todas.filter((p) => entra(p.municipio));
  const lista = (enLugar.length ? enLugar : todas).map((p) => ({ ...p }));
  // Candidatas: con foto primero, mezcladas, hasta 12 por costa
  const porCosta = new Map<string, PlayaHoy[]>();
  const ordenadas = mezclar(lista).sort((a, b) => (b.imagen ? 1 : 0) - (a.imagen ? 1 : 0));
  for (const p of ordenadas) {
    const c = p.costa || 'otra';
    const arr = porCosta.get(c) || [];
    if (arr.length < 12) arr.push(p);
    porCosta.set(c, arr);
  }
  const candidatas = [...porCosta.values()].flat();
  const estados = await resumirPlayas(candidatas);
  const buenas = candidatas
    .map((p) => {
      const e = estados.get(Number(p.id));
      if (!e?.mar || e.tiempo?.lluviaAhora || (e.avisos || []).some((a) => a.agua || a.nivel >= 3)) return null;
      const nadar = evaluarActividad(p, 'nadar', e);
      if (nadar.estado !== 'buena') return null;
      // Por recomendación (mar y tiempo), no por cercanía
      const prob = Number((e.tiempo as any)?.probLluvia);
      return { p, e, puntos: (p.imagen ? 2 : 0) - (e.mar.pies || 0) - (Number.isFinite(prob) ? prob : 0) / 50 };
    })
    .filter((x): x is PlayaElegida => Boolean(x))
    .sort((a, b) => b.puntos - a.puntos);
  // Una por costa primero, luego las demás: máximo 6
  const elegidas: PlayaElegida[] = [];
  const costas = new Set<string | null>();
  for (const b of buenas) {
    if (!costas.has(b.p.costa) && elegidas.length < 6) {
      costas.add(b.p.costa);
      elegidas.push(b);
    }
  }
  for (const b of buenas) if (!elegidas.includes(b) && elegidas.length < 6) elegidas.push(b);
  if (elegidas.length) {
    const { data: portadas } = await supabase
      .from('imagenesPlayas')
      .select('imagen, idPlaya')
      .eq('portada', true)
      .in(
        'idPlaya',
        elegidas.map((b) => b.p.id)
      );
    for (const b of elegidas) {
      b.p.portada = ((portadas || []) as any[]).find((i) => i.idPlaya === b.p.id)?.imagen || null;
    }
  }
  // Si en el lugar escogido no hay playas buenas ahora, se enseñan las mejores de la isla
  if (lugar && enLugar.length && !elegidas.length) {
    const isla = await cargarPlayas(null, geo);
    return { elegidas: isla.elegidas, fueraDelLugar: true };
  }
  return { elegidas, fueraDelLugar: Boolean(lugar) && !enLugar.length };
}

/* ---------- Comercios abiertos ---------- */
export type ComercioAbierto = {
  id: number;
  nombre: string;
  nombreSucursal: string | null;
  municipio: string | null;
  portada: string | null;
  logo: string | null;
  latitud: number | null;
  longitud: number | null;
  cierre: string | null;
  cats: number[];
};
export type AbiertosResultado = { comercios: ComercioAbierto[]; categorias: Map<number, any> };

export async function cargarAbiertos(): Promise<AbiertosResultado> {
  const { dia, hora } = ahoraPR();
  // Solo los comercios activos (verificados): de los otros no sabemos el horario real
  const { data: cs, error: e1 } = await supabase
    .from('Comercios')
    .select('id, nombre, nombreSucursal, municipio, portada, logo, latitud, longitud, activo')
    .eq('activo', true)
    .limit(1000);
  if (e1) throw e1;
  if (!cs?.length) return { comercios: [], categorias: new Map() };
  const ids = (cs as any[]).map((c) => c.id);
  const [{ data: hs, error }, { data: rel }, { data: cats }] = await Promise.all([
    supabase
      .from('Horarios')
      .select('idComercio, diaSemana, apertura, cierre, cerrado')
      .in('idComercio', ids)
      .in('diaSemana', [dia, (dia + 6) % 7])
      .eq('cerrado', false)
      .limit(5000),
    supabase.from('ComercioCategorias').select('idComercio, idCategoria').in('idComercio', ids),
    supabase.from('Categorias').select('*'),
  ]);
  if (error) throw error;
  const porComercio = new Map<number, any[]>();
  for (const h of (hs || []) as any[]) {
    const arr = porComercio.get(h.idComercio) || [];
    arr.push(h);
    porComercio.set(h.idComercio, arr);
  }
  const cierre = new Map<number, string | null>();
  for (const [id, hor] of porComercio) {
    const estado = evaluarHorarioActual(hor, dia, hora) as any;
    if (estado.abierto) cierre.set(id, estado.cierreHoy || estado.horarioAyer?.cierre || null);
  }
  const catActiva = new Map<number, any>(
    ((cats || []) as any[]).filter((c) => c.activa !== false).map((c) => [c.id, c])
  );
  const catsDe = new Map<number, number[]>();
  for (const r of (rel || []) as any[]) {
    if (!catActiva.has(r.idCategoria)) continue;
    const arr = catsDe.get(r.idComercio) || [];
    arr.push(r.idCategoria);
    catsDe.set(r.idComercio, arr);
  }
  const comercios = (cs as any[])
    .filter((c) => cierre.has(c.id))
    .map((c) => ({
      id: Number(c.id),
      nombre: String(c.nombre || ''),
      nombreSucursal: c.nombreSucursal || null,
      municipio: c.municipio || null,
      portada: c.portada || null,
      logo: c.logo || null,
      latitud: c.latitud != null ? Number(c.latitud) : null,
      longitud: c.longitud != null ? Number(c.longitud) : null,
      cierre: cierre.get(c.id) ?? null,
      cats: catsDe.get(c.id) || [],
    }));
  return { comercios, categorias: catActiva };
}
