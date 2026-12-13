// Perfil de evento — consultas y lógica portadas de public/js/perfilEvento.js,
// public/js/guardarEvento.js y public/shared/eventoImage.js.
import { supabase } from '../../lib/supabase';

export type EventoPerfilFecha = {
  id: number;
  fecha: string;
  horainicio: string;
  mismahora: boolean;
  municipio_id: number | null;
  municipioNombre: string;
  lugar: string;
  direccion: string;
  enlaceboletos: string;
};

export type EventoBoleteria = {
  source: string;
  source_display: string;
  logo_key: string;
  url_evento: string;
};

export type EventoPerfil = {
  id: number;
  source: string;
  nombre: string;
  descripcion: string;
  costo: string;
  gratis: boolean;
  categoria: number | null;
  categoriaNombre: string;
  categoriaIcono: string;
  imagen: string;
  enlaceboletos: string;
  fechas: EventoPerfilFecha[];
  municipioIds: number[];
  boleterias: EventoBoleteria[];
};

export const BOLETERIA_BRAND: Record<string, { label: string; logo: string }> = {
  prticket: { label: 'PRticket', logo: 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/prtickets.png' },
  prtickets: { label: 'PRticket', logo: 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/prtickets.png' },
  ticketera: { label: 'Ticketera', logo: 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/ticketera.png' },
  pietix: { label: 'Pietix', logo: 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/pietix.png' },
};

const SEDES = `
  eventos_municipios (
    id,
    municipio_id,
    lugar,
    direccion,
    enlaceboletos,
    eventoFechas (id, fecha, horainicio, mismahora)
  )`;
const SELECT_BASE = `id, nombre, descripcion, costo, gratis, categoria, imagen, enlaceboletos, boletos_por_localidad, ${SEDES}`;
const SELECT_CON_SOURCE = `id, source, source_event_id, nombre, descripcion, costo, gratis, categoria, imagen, enlaceboletos, boletos_por_localidad, ${SEDES}`;

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v).trim());

export function normalizeText(value: unknown = ''): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

export async function fetchEventoPerfil(idEvento: number): Promise<EventoPerfil> {
  let { data: eventoRaw, error } = await supabase.from('eventos').select(SELECT_CON_SOURCE).eq('id', idEvento).maybeSingle();

  const errorLower = [error?.message, error?.details, error?.hint, error?.code].map((v) => String(v || '').toLowerCase()).join(' | ');
  const fallbackPorSchema = ['source', 'schema cache', 'does not exist', 'could not find'].some((k) => errorLower.includes(k));
  if (error && fallbackPorSchema) {
    const r = await supabase.from('eventos').select(SELECT_BASE).eq('id', idEvento).maybeSingle();
    eventoRaw = r.data ? ({ ...(r.data as object), source: '', source_event_id: '' } as typeof eventoRaw) : null;
    error = r.error;
  }
  if (error || !eventoRaw) throw new Error(error?.message || 'Evento no encontrado');

  const raw = eventoRaw as unknown as Record<string, unknown> & { eventos_municipios?: Array<Record<string, unknown>> };
  const sedes = Array.isArray(raw.eventos_municipios) ? raw.eventos_municipios : [];
  const municipioIds = Array.from(new Set(sedes.map((s) => Number(s.municipio_id)).filter((v) => Number.isFinite(v) && v > 0)));

  let municipioById = new Map<number, string>();
  if (municipioIds.length) {
    const { data } = await supabase.from('Municipios').select('id,nombre').in('id', municipioIds);
    municipioById = new Map(((data || []) as Array<{ id: number; nombre: string }>).map((m) => [Number(m.id), m.nombre || '']));
  }

  const fechas: EventoPerfilFecha[] = [];
  for (const sede of sedes) {
    const municipioId = Number(sede.municipio_id);
    const lista = Array.isArray(sede.eventoFechas) ? (sede.eventoFechas as Array<Record<string, unknown>>) : [];
    for (const item of lista) {
      fechas.push({
        id: Number(item.id) || 0,
        fecha: str(item.fecha),
        horainicio: str(item.horainicio),
        mismahora: Boolean(item.mismahora),
        municipio_id: Number.isFinite(municipioId) && municipioId > 0 ? municipioId : null,
        municipioNombre: municipioById.get(municipioId) || '',
        lugar: str(sede.lugar),
        direccion: str(sede.direccion),
        enlaceboletos: str(sede.enlaceboletos),
      });
    }
  }
  fechas.sort((a, b) => `${a.fecha} ${a.horainicio}`.localeCompare(`${b.fecha} ${b.horainicio}`));

  const categoriaId = Number(raw.categoria) || null;
  const [{ data: categoriaData }, { data: boleteriasData }] = await Promise.all([
    categoriaId
      ? supabase.from('categoriaEventos').select('id,nombre,icono').eq('id', categoriaId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from('eventos_boleterias')
      .select('source,source_display,logo_key,url_evento,prioridad,activo')
      .eq('evento_id', idEvento)
      .eq('activo', true)
      .order('prioridad', { ascending: true }),
  ]);
  const cat = categoriaData as { nombre?: string; icono?: string } | null;

  return {
    id: Number(raw.id),
    source: str(raw.source),
    nombre: str(raw.nombre),
    descripcion: String(raw.descripcion ?? ''),
    costo: str(raw.costo),
    gratis: raw.gratis === true,
    categoria: categoriaId,
    categoriaNombre: cat?.nombre || '',
    categoriaIcono: cat?.icono || '',
    imagen: str(raw.imagen),
    enlaceboletos: str(raw.enlaceboletos),
    fechas,
    municipioIds,
    boleterias: ((boleteriasData || []) as Array<Record<string, unknown>>).map((b) => ({
      source: str(b.source),
      source_display: str(b.source_display),
      logo_key: str(b.logo_key),
      url_evento: str(b.url_evento),
    })),
  };
}

// ---------------- Imagen (shared/eventoImage.js) ----------------

export function toHorizontalEventImage(url: string): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  const q = trimmed.search(/[?#]/);
  const base = q >= 0 ? trimmed.slice(0, q) : trimmed;
  const suffix = q >= 0 ? trimmed.slice(q) : '';
  const normalized = base
    .replace(/\/(?:xs|s|m)_poster\.(?:jpg|jpeg|png|webp)$/i, '/m_banner.jpg')
    .replace(/_poster\.(jpg|jpeg|png|webp)$/i, '_banner.jpg');
  return `${normalized}${suffix}`;
}

export function withVersion(url: string, versionKey: number | string): string {
  const clean = String(url || '').trim();
  if (!clean) return '';
  if (!versionKey) return clean;
  return clean.includes('?') ? `${clean}&v=${versionKey}` : `${clean}?v=${versionKey}`;
}

export function getPrimarySourceKey(evento: Pick<EventoPerfil, 'source' | 'boleterias'>): string {
  const direct = normalizeText(evento.source);
  if (direct) return direct;
  const first = evento.boleterias[0];
  return normalizeText(first?.logo_key || first?.source || '');
}

// ---------------- Lugar ----------------

function esLugarGenerico(valor = ''): boolean {
  const norm = normalizeText(valor).replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return !norm || ['multiple location', 'multiple locations', 'multiple'].includes(norm);
}

export function limpiarLugarMostrado(lugar = '', municipio = '', direccion = ''): string {
  const lugarTxt = String(lugar || '').trim();
  if (!esLugarGenerico(lugarTxt)) return lugarTxt;
  const direccionTxt = String(direccion || '').trim();
  if (direccionTxt && !esLugarGenerico(direccionTxt)) return direccionTxt;
  return String(municipio || '').trim();
}

export function limpiarDireccionMostrada(direccion = '', municipio = '', lugar = ''): string {
  const direccionTxt = String(direccion || '').trim();
  if (!direccionTxt) return '';
  const norm = normalizeText(direccionTxt);
  if (norm.startsWith('. -') || norm === '.' || norm === '-' || norm.includes('multiple location')) return '';
  const municipioNorm = normalizeText(municipio);
  const lugarNorm = normalizeText(lugar);
  if (municipioNorm && norm.includes(municipioNorm) && lugarNorm && norm === lugarNorm) return '';
  return direccionTxt;
}

export function construirTextoGps(lugar = '', municipio = '', direccion = ''): string {
  const lugarLimpio = limpiarLugarMostrado(lugar, municipio, direccion);
  const direccionLimpia = limpiarDireccionMostrada(direccion, municipio, lugarLimpio);
  const partes = [lugarLimpio, municipio, direccionLimpia].map((i) => String(i || '').trim()).filter(Boolean);
  if (!partes.length) return '';
  return `${partes.join(', ')}, Puerto Rico`;
}

export function lineaLugar(f: EventoPerfilFecha): string {
  const lugarTxt = limpiarLugarMostrado(f.lugar, f.municipioNombre, f.direccion) || '';
  return [lugarTxt, f.municipioNombre && f.municipioNombre !== lugarTxt ? f.municipioNombre : ''].filter(Boolean).join(' · ');
}

/** Coordenadas válidas = números de verdad y dentro de Puerto Rico. */
function coordsValidasPR(latRaw: unknown, lonRaw: unknown): { lat: number; lon: number } | null {
  if (latRaw == null || lonRaw == null || latRaw === '' || lonRaw === '') return null;
  const lat = Number(latRaw);
  const lon = Number(lonRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < 17.5 || lat > 18.7 || lon < -67.95 || lon > -65.2) return null;
  return { lat, lon };
}

const nombreLugarClave = (v = '') => normalizeText(v).replace(/[^a-z0-9]/g, '');

/** evento_localidades → Comercios del pueblo → LugaresTuristicos del pueblo (mismo orden que la web). */
export async function resolverCoordenadasEvento(
  municipioId: number | null,
  lugar: string,
  direccion: string
): Promise<{ lat: number; lon: number } | null> {
  if (!Number.isFinite(Number(municipioId)) || !municipioId || !lugar) return null;
  const lugarTxt = String(lugar).trim();
  const clave = nombreLugarClave(lugarTxt);
  try {
    const { data } = await supabase
      .from('evento_localidades')
      .select('latitud,longitud,direccion_formateada,nombre')
      .eq('municipio_id', Number(municipioId))
      .ilike('nombre', `%${lugarTxt}%`)
      .limit(5);
    const rows = (data || []) as Array<{ latitud: unknown; longitud: unknown; direccion_formateada?: string }>;
    if (rows.length) {
      const conCoords = rows.filter((r) => coordsValidasPR(r.latitud, r.longitud));
      const direccionNorm = normalizeText(direccion);
      const match =
        conCoords.find((r) => {
          const dirRow = normalizeText(r.direccion_formateada || '');
          return direccionNorm && dirRow && (dirRow.includes(direccionNorm) || direccionNorm.includes(dirRow));
        }) || conCoords[0];
      const coords = match && coordsValidasPR(match.latitud, match.longitud);
      if (coords) return coords;
    }
  } catch {
    // sigue con los otros caminos
  }

  if (clave.length < 4) return null;

  try {
    const { data } = await supabase
      .from('Comercios')
      .select('nombre,latitud,longitud,activo')
      .eq('idMunicipio', Number(municipioId))
      .ilike('nombre', `%${lugarTxt}%`)
      .limit(10);
    const lista = ((data || []) as Array<{ nombre: string; latitud: unknown; longitud: unknown; activo: boolean | null }>)
      .filter((c) => coordsValidasPR(c.latitud, c.longitud))
      .sort(
        (a, b) =>
          Number(nombreLugarClave(b.nombre) === clave) - Number(nombreLugarClave(a.nombre) === clave) ||
          Number(b.activo === true) - Number(a.activo === true)
      );
    if (lista[0]) return coordsValidasPR(lista[0].latitud, lista[0].longitud);
  } catch {
    // sigue
  }

  try {
    const { data } = await supabase
      .from('LugaresTuristicos')
      .select('nombre,latitud,longitud,idMunicipio')
      .eq('activo', true)
      .ilike('nombre', `%${lugarTxt}%`)
      .limit(10);
    const lista = ((data || []) as Array<{ latitud: unknown; longitud: unknown; idMunicipio: unknown }>)
      .filter((l) => Number(l.idMunicipio) === Number(municipioId) || l.idMunicipio == null)
      .filter((l) => coordsValidasPR(l.latitud, l.longitud));
    if (lista[0]) return coordsValidasPR(lista[0].latitud, lista[0].longitud);
  } catch {
    // sin coordenadas
  }
  return null;
}

// ---------------- Fechas y horas ----------------

const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const DIAS_LARGOS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
export const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export function fechaLocal(fechaISO = ''): Date | null {
  const [y, mo, d] = String(fechaISO || '').slice(0, 10).split('-').map(Number);
  if (!y || !mo || !d) return null;
  return new Date(y, mo - 1, d);
}

/** "Sáb 28 nov" */
export function fechaCorta(fechaISO = ''): string {
  const f = fechaLocal(fechaISO);
  if (!f) return '';
  return `${DIAS_CORTOS[f.getDay()]} ${f.getDate()} ${MESES_CORTOS[f.getMonth()]}`;
}

/** "8:00 PM" (formatearHora es-PR y luego a.m./p.m. → AM/PM) */
export function horaCorta(horaStr = ''): string {
  if (!horaStr) return '';
  const [hp, mp] = String(horaStr).split(':');
  const hour = Number(hp);
  const minute = Number(mp);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return '';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${hour >= 12 ? 'PM' : 'AM'}`;
}

/** 'hoy' | 'manana' | null */
export function etiquetaDia(fechaISO = ''): 'hoy' | 'manana' | null {
  const f = fechaLocal(fechaISO);
  if (!f) return null;
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const diff = Math.round((f.getTime() - hoy.getTime()) / 86400000);
  if (diff === 0) return 'hoy';
  if (diff === 1) return 'manana';
  return null;
}

/** "a 6 min aprox" */
export function tiempoAproxEvento(minutos: number): string {
  const total = Math.max(1, Math.round(Number(minutos)));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const corto = total < 60 ? `${total} min` : m ? `${h} h ${m} min` : `${h} h`;
  return `a ${corto} aprox`;
}

// ---------------- Precio ----------------

function normalizarMonto(texto = ''): string {
  const val = String(texto || '').trim();
  if (!val) return '';
  const sinSimbolo = val.replace(/^\s*\$\s*/, '');
  if (!val.startsWith('$') && /^[\d,.]+$/.test(sinSimbolo)) return `$${sinSimbolo}`;
  return val;
}

export function costoParaVista(evento: Pick<EventoPerfil, 'gratis' | 'costo'>): string {
  if (evento.gratis) return 'Gratis';
  const costoRaw = String(evento.costo ?? '').trim();
  if (!costoRaw) return '';
  const conSimbolo = /^[\d,.]+$/.test(costoRaw) && !costoRaw.startsWith('$') ? `$${costoRaw}` : costoRaw;
  if (conSimbolo.toLowerCase().startsWith('desde')) return `desde ${normalizarMonto(conSimbolo.replace(/^desde\s*:?/i, '').trim())}`;
  if (conSimbolo.toLowerCase().startsWith('costo')) return normalizarMonto(conSimbolo.replace(/^costo\s*:?/i, '').trim());
  return normalizarMonto(conSimbolo);
}

// ---------------- Descripción ----------------

export function partirDescripcion(texto: string): { primera: string; resto: string } | null {
  const limpia = String(texto || '')
    .replace(/[￼�​‌‍﻿]/g, '')
    .split(/(?<=[.!?])\s+/)
    .filter((f) => !/accesibilidad \(ada\)|event rules|reglas del evento|ada\/wh/i.test(f))
    .join(' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  if (!limpia) return null;
  let oraciones = limpia.split(/(?<=[.!?])\s+/);
  const esLogistica = (f: string) => /se llevar[aá]n? a cabo|evento (solo )?para mayores|mayores de \d+|^evento para/i.test(f);
  const logistica = oraciones.filter(esLogistica);
  oraciones = oraciones.filter((f) => !esLogistica(f)).concat(logistica);
  return { primera: oraciones[0] || limpia, resto: oraciones.slice(1).join(' ').trim() };
}

// ---------------- Calendario ----------------

/** La web descarga un .ics (2 horas); en la app se abre Google Calendar con los mismos datos. */
export function urlCalendario({ nombre, fecha, hora, lugar, url }: { nombre: string; fecha: string; hora: string; lugar: string; url: string }): string | null {
  const f = fechaLocal(fecha);
  if (!f) return null;
  const [hh, mm] = String(hora || '20:00').split(':').map((n) => Number(n) || 0);
  const inicio = new Date(f.getFullYear(), f.getMonth(), f.getDate(), hh, mm);
  const fin = new Date(inicio.getTime() + 2 * 3600 * 1000);
  const fmt = (d: Date) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
  const params = [
    'action=TEMPLATE',
    `text=${encodeURIComponent(nombre || 'Evento')}`,
    `dates=${fmt(inicio)}/${fmt(fin)}`,
    'ctz=America/Puerto_Rico',
    `location=${encodeURIComponent(lugar)}`,
    `details=${encodeURIComponent(url ? `Boletos: ${url}` : 'Visto en Findixi')}`,
  ];
  return `https://calendar.google.com/calendar/render?${params.join('&')}`;
}

// ---------------- Favorito ("Mi agenda": favoritosEventos) ----------------

/** Fecha de hoy en Puerto Rico (UTC-4, sin horario de verano). */
const hoyPR = () => new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);

export async function estaEventoGuardado(idEvento: number, userId: string): Promise<boolean> {
  const { data } = await supabase.from('favoritosEventos').select('idevento').eq('idusuario', userId).eq('idevento', idEvento).limit(1);
  return Array.isArray(data) && data.length > 0;
}

/** Guarda o quita. Devuelve el estado nuevo (true = guardado) o null si no se pudo. */
export async function alternarEventoGuardado(idEvento: number, userId: string, guardado: boolean, fechas: EventoPerfilFecha[]): Promise<boolean | null> {
  if (guardado) {
    const { error } = await supabase.from('favoritosEventos').delete().eq('idusuario', userId).eq('idevento', idEvento);
    return error ? null : false;
  }
  const hoy = hoyPR();
  const proxima = fechas.map((f) => f.fecha).filter((f) => f >= hoy).sort()[0] || null;
  const { error } = await supabase.from('favoritosEventos').insert({ idusuario: userId, idevento: idEvento, fecha: proxima });
  if (error && !/duplicate|23505/i.test(`${error.code} ${error.message}`)) return null;
  return true;
}
