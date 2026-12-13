// Port de public/js/estadoPlaya.js: "Así está la playa ahora".
// Junta avisos del NWS, tiempo (Open-Meteo), mar (Open-Meteo Marine), reportes de la gente
// (sargazo / aguas vivas, función de Netlify playa-reportes) y lo que dice la ficha de la playa.
// Con eso dice para qué está buena la playa ahora mismo. Reglas fijas, sin IA.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DEFAULT_APP_BASE_URLS } from '@findixi/shared';

import { tp } from './perfilStrings';

export const ZONA_HORAS_UTC = -4; // Puerto Rico: UTC-4 todo el año (America/Puerto_Rico)
const ZONA = 'America/Puerto_Rico';

export type NivelAviso = 1 | 2 | 3;

export type AvisoTipo = { clave: string; regex: RegExp; nivel: NivelAviso; agua?: boolean };
export type Aviso = AvisoTipo & { evento: string; hasta: string | null };

export const AVISOS: AvisoTipo[] = [
  { clave: 'tsunami', regex: /tsunami/i, nivel: 3 },
  { clave: 'huracan', regex: /hurricane|storm surge/i, nivel: 3 },
  { clave: 'tormentaTropical', regex: /tropical storm/i, nivel: 3 },
  { clave: 'tormentaSevera', regex: /severe thunderstorm|tornado/i, nivel: 3 },
  { clave: 'corrientes', regex: /rip current|beach hazards/i, nivel: 2, agua: true },
  { clave: 'oleajeAlto', regex: /high surf/i, nivel: 2, agua: true },
  { clave: 'inundacionCostera', regex: /coastal flood/i, nivel: 2 },
  { clave: 'calor', regex: /heat/i, nivel: 2 },
  { clave: 'inundacionRepentina', regex: /flash flood/i, nivel: 2 },
  { clave: 'embarcaciones', regex: /small craft|gale|special marine|marine weather/i, nivel: 1 },
  { clave: 'inundacion', regex: /flood/i, nivel: 1 },
];

// Zona oficial de pronóstico del NWS por municipio costero.
export const ZONA_NWS: Record<string, string> = {
  'San Juan': 'PRZ001', Carolina: 'PRZ001', 'Toa Baja': 'PRZ001', 'Cataño': 'PRZ001',
  'Loíza': 'PRZ002', 'Río Grande': 'PRZ002', Luquillo: 'PRZ002', Fajardo: 'PRZ002',
  Ceiba: 'PRZ002', Naguabo: 'PRZ002', Humacao: 'PRZ002',
  Yabucoa: 'PRZ003', Maunabo: 'PRZ003', Patillas: 'PRZ003', Arroyo: 'PRZ003',
  Guayama: 'PRZ003', Salinas: 'PRZ003',
  Dorado: 'PRZ005', 'Vega Alta': 'PRZ005', 'Vega Baja': 'PRZ005', 'Manatí': 'PRZ005',
  Barceloneta: 'PRZ005', Arecibo: 'PRZ005',
  'Santa Isabel': 'PRZ007', 'Juana Díaz': 'PRZ007', Ponce: 'PRZ007', 'Peñuelas': 'PRZ007',
  Guayanilla: 'PRZ007', Yauco: 'PRZ007',
  Hatillo: 'PRZ008', Camuy: 'PRZ008', Quebradillas: 'PRZ008', Isabela: 'PRZ008',
  Aguadilla: 'PRZ008',
  Aguada: 'PRZ010', 'Rincón': 'PRZ010', 'Añasco': 'PRZ010', 'Mayagüez': 'PRZ010',
  'Cabo Rojo': 'PRZ011', Lajas: 'PRZ011', 'Guánica': 'PRZ011',
  Culebra: 'PRZ012', Vieques: 'PRZ013',
};

export const COLORES = {
  rojo: { fondo: '#fdecec', borde: '#dc2626', texto: '#991b1b' },
  ambar: { fondo: '#fff6e8', borde: '#f59e0b', texto: '#92400e' },
  verde: { fondo: '#ecf8ef', borde: '#22a052', texto: '#166534' },
};

export type PlayaEstadoInput = {
  id: number;
  municipio?: string | null;
  latitud?: number | string | null;
  longitud?: number | string | null;
  tipo_agua?: string | null;
  advertencias?: string | null;
  actividades?: unknown;
  nadar?: boolean | null;
  surfear?: boolean | null;
  snorkeling?: boolean | null;
  snorkel?: boolean | null;
};

export type Mar = {
  hora: string | null;
  pies: number;
  periodo: number | null;
  aguaF: number | null;
  tendencia: 'sube' | 'baja' | null;
};

export type HoraPronostico = { time: string; prob: number; code: number };

export type Tiempo = {
  hora: string | null;
  temp: number;
  sensacion: number;
  code: number;
  deDia: boolean;
  lluviaAhora: boolean;
  viento: number;
  rafagas: number;
  uvMax: number;
  probLluviaHoy: number;
  max: number;
  min: number;
  puestaSol: string | null;
  salidaSolManana: string | null;
  horas: HoraPronostico[];
};

export type ReporteInfo = { cantidad: number; ultimo: string };
export type ReportesPlaya = Record<string, ReporteInfo | undefined>;

export type DatosEstado = {
  mar: Mar | null;
  tiempo: Tiempo | null;
  avisos: Aviso[];
  avisosOk: boolean;
  reportes: ReportesPlaya;
};

export type Actividad = 'nadar' | 'surfear' | 'snorkel' | 'kayak' | 'paddle';
export type EstadoActividad = 'buena' | 'precaucion' | 'no';
export type VeredictoActividad = { act: Actividad; estado: EstadoActividad; motivo: string };

// ---------- utilidades ----------
async function pedirJSON<T = any>(url: string, opciones: RequestInit = {}, ms = 8000): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...opciones, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export function fechaDe(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  // Open-Meteo da hora local sin zona; el NWS la da con zona.
  const f = /[zZ]|[+-]\d\d:\d\d$/.test(iso) ? new Date(iso) : new Date(`${iso}:00-04:00`);
  return Number.isNaN(f.getTime()) ? null : f;
}

function horaPR(f: Date): { h: number; m: number; dia: number } {
  const local = new Date(f.getTime() + ZONA_HORAS_UTC * 3600 * 1000);
  return { h: local.getUTCHours(), m: local.getUTCMinutes(), dia: local.getUTCDay() };
}

// "3:05 p. m." (como Intl es con hour12 en America/Puerto_Rico)
export function formatoHora(iso: string | null | undefined): string {
  const f = fechaDe(iso);
  if (!f) return '';
  const { h, m } = horaPR(f);
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`;
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

export function formatoDiaHora(iso: string | null | undefined): string {
  const f = fechaDe(iso);
  if (!f) return '';
  return `${DIAS[horaPR(f).dia]}, ${formatoHora(iso)}`;
}

// Como Intl.RelativeTimeFormat('es', { numeric: 'auto' })
export function haceCuanto(iso: string | null | undefined): string {
  const f = fechaDe(iso);
  if (!f) return '';
  const minutos = Math.round((f.getTime() - Date.now()) / 60000);
  const rel = (n: number, uno: string, varios: string, ahora: string) => {
    if (n === 0) return ahora;
    const abs = Math.abs(n);
    const unidad = abs === 1 ? uno : varios;
    return n < 0 ? `hace ${abs} ${unidad}` : `dentro de ${abs} ${unidad}`;
  };
  if (Math.abs(minutos) < 60) return rel(minutos, 'minuto', 'minutos', 'este minuto');
  return rel(Math.round(minutos / 60), 'hora', 'horas', 'esta hora');
}

// Código de tiempo de la OMM (Open-Meteo) → clave de texto + icono (Font Awesome 6)
export function cielo(code: number, deDia: boolean): { clave: string; icono: string } {
  const c = Number(code);
  if (c >= 95) return { clave: 'tormenta', icono: 'cloud-bolt' };
  if (c >= 80) return { clave: 'aguaceros', icono: 'cloud-showers-heavy' };
  if (c >= 61) return { clave: 'lluvia', icono: 'cloud-rain' };
  if (c >= 51) return { clave: 'llovizna', icono: 'cloud-rain' };
  if (c >= 45) return { clave: 'neblina', icono: 'smog' };
  if (c === 3) return { clave: 'nublado', icono: 'cloud' };
  if (c >= 1) return { clave: 'parcial', icono: deDia ? 'cloud-sun' : 'cloud-moon' };
  return { clave: 'despejado', icono: deDia ? 'sun' : 'moon' };
}

const esLluvia = (code: unknown) => Number(code) >= 51;
const esTormenta = (code: unknown) => Number(code) >= 95;

// ---------- fuentes de datos ----------
async function obtenerMar(lat: string, lon: string): Promise<Mar | null> {
  const url =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}` +
    `&current=wave_height,wave_period,sea_surface_temperature` +
    `&hourly=wave_height&forecast_hours=7&cell_selection=sea&timezone=${encodeURIComponent(ZONA)}`;
  const j = await pedirJSON<any>(url);
  const c = j?.current || {};
  const altura = Number(c.wave_height);
  if (!Number.isFinite(altura)) return null;
  const serie = ((j?.hourly?.wave_height || []) as unknown[]).map(Number).filter(Number.isFinite);
  const despues = serie.length ? serie[serie.length - 1] : null;
  return {
    hora: c.time ?? null,
    pies: altura * 3.281,
    periodo: Number.isFinite(Number(c.wave_period)) && c.wave_period != null ? Number(c.wave_period) : null,
    aguaF:
      Number.isFinite(Number(c.sea_surface_temperature)) && c.sea_surface_temperature != null
        ? (Number(c.sea_surface_temperature) * 9) / 5 + 32
        : null,
    tendencia: despues == null ? null : despues - altura >= 0.3 ? 'sube' : altura - despues >= 0.3 ? 'baja' : null,
  };
}

async function obtenerTiempo(lat: string, lon: string): Promise<Tiempo> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,is_day,precipitation,wind_speed_10m,wind_gusts_10m` +
    `&hourly=precipitation_probability,weather_code&forecast_hours=12` +
    `&daily=sunrise,sunset,uv_index_max,precipitation_probability_max,temperature_2m_max,temperature_2m_min&forecast_days=2` +
    `&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=${encodeURIComponent(ZONA)}`;
  const j = await pedirJSON<any>(url);
  const c = j?.current || {};
  const d = j?.daily || {};
  const h = j?.hourly || {};
  const num = (v: unknown) => (v == null ? Number.NaN : Number(v));
  const horas: HoraPronostico[] = ((h.time || []) as string[]).map((time, i) => ({
    time,
    prob: num(h.precipitation_probability?.[i]),
    code: num(h.weather_code?.[i]),
  }));
  return {
    hora: c.time ?? null,
    temp: num(c.temperature_2m),
    sensacion: num(c.apparent_temperature),
    code: num(c.weather_code),
    deDia: c.is_day === 1,
    lluviaAhora: Number(c.precipitation) > 0.05 || esLluvia(c.weather_code),
    viento: num(c.wind_speed_10m),
    rafagas: num(c.wind_gusts_10m),
    uvMax: num(d.uv_index_max?.[0]),
    probLluviaHoy: num(d.precipitation_probability_max?.[0]),
    max: num(d.temperature_2m_max?.[0]),
    min: num(d.temperature_2m_min?.[0]),
    puestaSol: d.sunset?.[0] || null,
    salidaSolManana: d.sunrise?.[1] || null,
    horas,
  };
}

async function obtenerAvisos(lat: string, lon: string, municipio: string | null | undefined): Promise<Aviso[]> {
  const cabeceras: RequestInit = { headers: { Accept: 'application/geo+json' } };
  const zona = ZONA_NWS[String(municipio || '').trim()];
  const pedidos = [pedirJSON<any>(`https://api.weather.gov/alerts/active?point=${lat},${lon}`, cabeceras)];
  if (zona) pedidos.push(pedirJSON<any>(`https://api.weather.gov/alerts/active/zone/${zona}`, cabeceras));
  const respuestas = await Promise.allSettled(pedidos);
  if (respuestas.every((r) => r.status === 'rejected')) throw new Error('NWS no respondió');
  const vistos = new Set<string>();
  const avisos: Aviso[] = [];
  for (const r of respuestas) {
    if (r.status !== 'fulfilled') continue;
    for (const f of r.value?.features || []) {
      const evento = String(f?.properties?.event || '');
      const tipo = AVISOS.find((a) => a.regex.test(evento));
      if (!tipo || vistos.has(tipo.clave)) continue;
      vistos.add(tipo.clave);
      avisos.push({ ...tipo, evento, hasta: f.properties.ends || f.properties.expires || null });
    }
  }
  return avisos.sort((a, b) => b.nivel - a.nivel);
}

// ---------- reportes de la gente (sargazo / aguas vivas) ----------
// La web usa la ruta relativa /.netlify/functions/playa-reportes; la app la llama en el dominio público.
const REPORTES_URL = `${DEFAULT_APP_BASE_URLS.public}/.netlify/functions/playa-reportes`;
export const HORAS_REPORTES = 6;

export const TIPOS_REPORTE = [
  { tipo: 'sargazo', emoji: '🌿', clave: 'sargazo', boton: 'btnSargazo' },
  { tipo: 'aguas_vivas', emoji: '🪼', clave: 'aguasVivas', boton: 'btnAguasVivas' },
] as const;

export type TipoReporte = (typeof TIPOS_REPORTE)[number]['tipo'];

export async function obtenerReportes(ids: number[]): Promise<Record<string, ReportesPlaya>> {
  const lista = [...new Set((ids || []).filter((id) => id != null))].slice(0, 100);
  if (!lista.length) return {};
  try {
    const j = await pedirJSON<any>(`${REPORTES_URL}?ids=${lista.join(',')}`, {}, 6000);
    return (j?.data || {}) as Record<string, ReportesPlaya>;
  } catch {
    return {};
  }
}

export async function enviarReporte(id: number, tipo: TipoReporte): Promise<void> {
  const r = await fetch(REPORTES_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, tipo }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
}

// Recuerda en este teléfono que ya avisó (para no repetir el botón por 3 horas)
const claveAviso = (id: number, tipo: string) => `findixi:reporte:${id}:${tipo}`;

export async function yaAviso(id: number, tipo: string): Promise<boolean> {
  try {
    const t0 = Number(await AsyncStorage.getItem(claveAviso(id, tipo)));
    return Number.isFinite(t0) && t0 > 0 && Date.now() - t0 < 3 * 3600 * 1000;
  } catch {
    return false;
  }
}

export async function marcarAviso(id: number, tipo: string): Promise<void> {
  try {
    await AsyncStorage.setItem(claveAviso(id, tipo), String(Date.now()));
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

// ---------- reglas ----------
// ¿La ficha dice que el agua es protegida/tranquila? El modelo de olas es mar afuera.
export function aguaProtegida(playa: PlayaEstadoInput): boolean {
  const tipo = String(playa?.tipo_agua || '');
  if (/movid|picad|fuerte|brava|olas/i.test(tipo)) return false;
  return /tranquil|calm|pl[aá]cid|mans|quiet|protegid|piscina|bah[ií]a|laguna|llana/i.test(tipo);
}

function proximaLluvia(tiempo: Tiempo | null): { hora: string; tormenta: boolean } | null {
  if (!tiempo?.horas?.length) return null;
  const ahora = fechaDe(tiempo.hora)?.getTime() || Date.now();
  for (const h of tiempo.horas) {
    const f = fechaDe(h.time);
    if (!f || f.getTime() <= ahora) continue;
    if (esTormenta(h.code)) return { hora: h.time, tormenta: true };
    if (h.prob >= 50 || (esLluvia(h.code) && h.prob >= 30)) return { hora: h.time, tormenta: false };
  }
  return null;
}

export const ACTIVIDADES_EN_VIVO: Actividad[] = ['nadar', 'surfear', 'snorkel', 'kayak', 'paddle'];

// El DRNA declaró la playa no apta para bañistas (línea en advertencias).
export function aguaNoApta(playa: PlayaEstadoInput): boolean {
  return /\[DRNA calidad de agua\]/i.test(String(playa?.advertencias || ''));
}

export function evaluarActividad(
  playa: PlayaEstadoInput,
  act: Actividad,
  { mar, tiempo, avisos = [] }: Pick<DatosEstado, 'mar' | 'tiempo' | 'avisos'>
): VeredictoActividad {
  const r = (estado: EstadoActividad, motivo: string): VeredictoActividad => ({ act, estado, motivo });
  const grave = avisos.find((a) => a.nivel >= 3);
  if (aguaNoApta(playa)) {
    if (act === 'kayak' || act === 'paddle') return r('precaucion', 'motivo.aguaNoAptaRemar');
    return r('no', 'motivo.aguaNoApta');
  }
  const avisoAgua = avisos.find((a) => a.agua);
  const protegida = aguaProtegida(playa);
  const olas = mar?.pies;
  const olasCerca = olas != null && Number.isFinite(olas) ? (protegida ? olas * 0.5 : olas) : null;

  if (grave) return r('no', 'motivo.avisoGrave');
  if (tiempo && esTormenta(tiempo.code)) return r('no', 'motivo.tormenta');
  if (tiempo && !tiempo.deDia) return r('no', 'motivo.noche');

  if (act === 'nadar') {
    if (avisoAgua) return r(protegida ? 'precaucion' : 'no', 'motivo.corrientes');
    if (olasCerca == null) return r('precaucion', 'motivo.sinDatosMar');
    if (olasCerca > 6) return r('no', 'motivo.marFuerte');
    if (olasCerca >= 3) return r('precaucion', 'motivo.marMovido');
    return r('buena', protegida ? 'motivo.aguaProtegida' : 'motivo.marTranquilo');
  }
  if (act === 'surfear') {
    if (olas == null) return r('precaucion', 'motivo.sinDatosMar');
    if (olas > 10 || avisos.some((a) => a.clave === 'oleajeAlto')) return r('precaucion', 'motivo.soloExpertos');
    if (olas < 2) return r('no', 'motivo.sinOlas');
    if (olas < 3 || (mar?.periodo && mar.periodo < 7)) return r('precaucion', 'motivo.olasPequenas');
    return r('buena', 'motivo.buenasOlas');
  }
  const viento = tiempo?.viento ?? Number.NaN;
  if (act === 'kayak' || act === 'paddle') {
    const vientoMax = act === 'paddle' ? 12 : 15;
    if (avisoAgua && !protegida) return r('no', 'motivo.corrientes');
    if (olasCerca == null) return r('precaucion', 'motivo.sinDatosMar');
    if (olasCerca >= 3.5 || viento >= vientoMax + 6) return r('no', 'motivo.marMovidoRemar');
    if (olasCerca >= 2 || viento >= vientoMax) return r('precaucion', 'motivo.vientoRemar');
    return r('buena', 'motivo.aguaLlana');
  }
  // snorkel
  if (avisoAgua && !protegida) return r('no', 'motivo.corrientes');
  if (olasCerca == null) return r('precaucion', 'motivo.sinDatosMar');
  if (olasCerca >= 3.5 || viento >= 18) return r('no', 'motivo.pocaVisibilidad');
  if (olasCerca >= 2 || viento >= 12 || tiempo?.lluviaAhora) return r('precaucion', 'motivo.visibilidadRegular');
  return r('buena', 'motivo.aguaClara');
}

// Actividades con veredicto en vivo que tiene esta playa (columna actividades o, si no, nadar/surfear/snorkeling)
export function actividadesEnVivo(playa: PlayaEstadoInput): Actividad[] {
  const lista = Array.isArray(playa?.actividades) ? (playa.actividades as unknown[]) : [];
  const desdeColumna = lista
    .map((a) => (a === 'surf' ? 'surfear' : String(a)))
    .filter((a): a is Actividad => (ACTIVIDADES_EN_VIVO as string[]).includes(a));
  if (desdeColumna.length) return [...new Set(desdeColumna)];
  const out: Actividad[] = [];
  if (playa?.nadar) out.push('nadar');
  if (playa?.surfear) out.push('surfear');
  if ((playa?.snorkeling ?? playa?.snorkel) === true) out.push('snorkel');
  return out.length ? out : ['nadar'];
}

export function evaluarActividades(playa: PlayaEstadoInput, datos: DatosEstado): VeredictoActividad[] {
  return actividadesEnVivo(playa).map((act) => evaluarActividad(playa, act, datos));
}

export function frasesResumen(playa: PlayaEstadoInput, { mar, tiempo }: DatosEstado): string[] {
  const out: string[] = [];
  if (tiempo) {
    const lluvia = proximaLluvia(tiempo);
    if (tiempo.lluviaAhora) {
      out.push(tp(esTormenta(tiempo.code) ? 'estadoPlaya.frase.tormentaAhora' : 'estadoPlaya.frase.lluviaAhora'));
    } else if (lluvia) {
      out.push(
        tp(lluvia.tormenta ? 'estadoPlaya.frase.tormentaLuego' : 'estadoPlaya.frase.lluviaLuego', {
          hora: formatoHora(lluvia.hora),
        })
      );
    } else {
      out.push(tp('estadoPlaya.frase.sinLluvia'));
    }
    if (tiempo.rafagas >= 25 || tiempo.viento >= 18) out.push(tp('estadoPlaya.frase.vientoFuerte'));
    if (tiempo.sensacion >= 100) out.push(tp('estadoPlaya.frase.calor'));
    if (tiempo.deDia && tiempo.uvMax >= 8) out.push(tp('estadoPlaya.frase.sol'));
  }
  if (mar) {
    const pies = Math.max(1, Math.round(mar.pies));
    let f = tp(aguaProtegida(playa) ? 'estadoPlaya.frase.olasProtegida' : 'estadoPlaya.frase.olas', { pies });
    if (mar.tendencia) f += ` ${tp(mar.tendencia === 'sube' ? 'estadoPlaya.frase.olasSuben' : 'estadoPlaya.frase.olasBajan')}`;
    out.push(f);
  }
  return out;
}

/** Busca las condiciones del momento. Devuelve null si la playa no tiene coordenadas. */
export async function obtenerEstadoPlaya(playa: PlayaEstadoInput): Promise<DatosEstado | null> {
  const lat = Number(playa?.latitud);
  const lon = Number(playa?.longitud);
  if (playa?.latitud == null || playa?.longitud == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const latS = lat.toFixed(4);
  const lonS = lon.toFixed(4);
  const [mar, tiempo, avisos, reportes] = await Promise.allSettled([
    obtenerMar(latS, lonS),
    obtenerTiempo(latS, lonS),
    obtenerAvisos(latS, lonS, playa?.municipio),
    obtenerReportes([playa.id]),
  ]);
  return {
    mar: mar.status === 'fulfilled' ? mar.value : null,
    tiempo: tiempo.status === 'fulfilled' ? tiempo.value : null,
    avisos: avisos.status === 'fulfilled' ? avisos.value : [],
    avisosOk: avisos.status === 'fulfilled',
    reportes: reportes.status === 'fulfilled' ? reportes.value?.[String(playa.id)] || {} : {},
  };
}
