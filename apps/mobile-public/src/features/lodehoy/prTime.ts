// Fechas y horas en Puerto Rico (America/Puerto_Rico = UTC-4 todo el año, sin horario de verano).
// Se calcula a mano para no depender del soporte de zonas horarias de Intl en el teléfono.
const OFFSET_MS = 4 * 3600 * 1000;

export const DIAS_LARGOS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_CORTOS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Un Date cuyos campos UTC son la hora de Puerto Rico de ese instante. */
export function enPR(ms: number = Date.now()): Date {
  return new Date(ms - OFFSET_MS);
}

/** 'YYYY-MM-DD' de Puerto Rico, hoy + dias. */
export function fechaISO(diasMas = 0): string {
  const d = enPR(Date.now() + diasMas * 864e5);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** Día de la semana (0 = domingo) y hora 'HH:MM' de Puerto Rico ahora. */
export function ahoraPR(): { dia: number; hora: string; horas: number } {
  const d = enPR();
  return { dia: d.getUTCDay(), hora: `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`, horas: d.getUTCHours() };
}

function partesFecha(fecha: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(fecha || ''));
  if (!m) return null;
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

/** Día de la semana de una fecha 'YYYY-MM-DD'. */
export function diaSemanaDe(fecha: string): number {
  const p = partesFecha(fecha);
  if (!p) return 0;
  return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
}

export function diaLargo(fecha: string): string {
  return DIAS_LARGOS[diaSemanaDe(fecha)];
}

/** "sáb" (como toLocaleDateString('es-PR', { weekday: 'short' }) sin el punto). */
export function diaCorto(fecha: string): string {
  return DIAS_CORTOS[diaSemanaDe(fecha)];
}

export function numeroDia(fecha: string): number {
  return partesFecha(fecha)?.d ?? 0;
}

/** "sábado, 13 de diciembre" (encabezado de Lo de Hoy). */
export function fechaEncabezado(): string {
  const d = enPR();
  return `${DIAS_LARGOS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}

/** "7:30 p. m." como Intl es-PR { hour: 'numeric', minute: '2-digit' }. */
export function hora12es(horas: number, minutos: number): string {
  const h12 = horas % 12 === 0 ? 12 : horas % 12;
  return `${h12}:${pad2(minutos)} ${horas >= 12 ? 'p. m.' : 'a. m.'}`;
}

/** Hora de Puerto Rico de un instante ISO ("7:30 p. m."). */
export function formatHoraPR(value: string | null | undefined): string {
  if (!value) return '';
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) return '';
  const d = enPR(ms);
  return hora12es(d.getUTCHours(), d.getUTCMinutes());
}

/** Hora actual de Puerto Rico ("7:30 p. m."). */
export function horaAhoraPR(): string {
  const d = enPR();
  return hora12es(d.getUTCHours(), d.getUTCMinutes());
}

/** Hora local de Puerto Rico sin zona ("2026-12-13T15:00", la de Open-Meteo) → "3:00 p. m.". */
export function horaLocalTexto(iso: string): string {
  const m = /T(\d{2}):(\d{2})/.exec(String(iso || ''));
  if (!m) return '';
  return hora12es(Number(m[1]), Number(m[2]));
}

/** Instante (ms) de una hora local de Puerto Rico sin zona. */
export function msDeHoraLocal(iso: string): number {
  if (!iso) return NaN;
  const conZona = /[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : `${iso.length === 16 ? `${iso}:00` : iso}-04:00`;
  return new Date(conZona).getTime();
}

/** "7:30pm" como formatearHora() de shared/eventDateFormat.js (es-PR). */
export function formatearHoraEvento(horaStr: string | null | undefined): string {
  if (!horaStr) return '';
  const [hp, mp] = String(horaStr).split(':');
  const h = Number(hp);
  const m = Number(mp);
  if (Number.isNaN(h) || Number.isNaN(m)) return '';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${pad2(m)}${h >= 12 ? 'pm' : 'am'}`;
}

/** Inicio de la ventana de "Lo de Hoy" para los Me gusta: hoy 5:00 a. m. de PR (o ayer si aún no son las 5). */
export function inicioVentanaLoDeHoyISO(): string {
  const d = enPR();
  const diaMs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - (d.getUTCHours() < 5 ? 864e5 : 0);
  const x = new Date(diaMs);
  return `${x.getUTCFullYear()}-${pad2(x.getUTCMonth() + 1)}-${pad2(x.getUTCDate())}T05:00:00-04:00`;
}
