// Port de public/js/estadoPlaya.js (solo lo que usa Lo de Hoy):
// tiempo (Open-Meteo), mar (Open-Meteo Marine), avisos del NWS y el veredicto por actividad.
const ZONA = 'America/Puerto_Rico';

export type Aviso = { clave: string; regex: RegExp; nivel: number; agua?: boolean; evento?: string; hasta?: string | null };

export const AVISOS: Aviso[] = [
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

export type Tiempo = {
  hora?: string;
  temp: number;
  code: number;
  deDia: boolean;
  lluviaAhora: boolean;
  viento: number;
  rafagas: number;
  sensacion?: number;
  uvMax?: number;
  probLluviaHoy?: number;
  max?: number;
  min?: number;
  puestaSol?: string | null;
  salidaSolManana?: string | null;
  horas?: { time: string; prob: number; code: number }[];
};

export type Mar = { pies: number; periodo: number | null };

export type EstadoPlaya = { mar: Mar | null; tiempo: Tiempo | null; avisos: Aviso[]; avisosOk: boolean };

export type PlayaBase = {
  id: number;
  nombre?: string | null;
  municipio?: string | null;
  tipo_agua?: string | null;
  advertencias?: string | null;
  actividades?: unknown;
  nadar?: boolean | null;
  surfear?: boolean | null;
  snorkeling?: boolean | null;
  snorkel?: boolean | null;
  latitud?: number | string | null;
  longitud?: number | string | null;
};

export type Actividad = 'nadar' | 'surfear' | 'snorkel' | 'kayak' | 'paddle';
export type Veredicto = { act: Actividad; estado: 'buena' | 'precaucion' | 'no'; motivo: string };

async function pedirJSON(url: string, opciones: RequestInit = {}, ms = 8000): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...opciones, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}

// Código de tiempo de la OMM (Open-Meteo) → clave de texto + icono (FontAwesome 6)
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

export async function obtenerTiempo(lat: number, lon: number): Promise<Tiempo> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,apparent_temperature,weather_code,is_day,precipitation,wind_speed_10m,wind_gusts_10m` +
    `&hourly=precipitation_probability,weather_code&forecast_hours=12` +
    `&daily=sunrise,sunset,uv_index_max,precipitation_probability_max,temperature_2m_max,temperature_2m_min&forecast_days=2` +
    `&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=${encodeURIComponent(ZONA)}`;
  const j = await pedirJSON(url);
  const c = j?.current || {};
  const d = j?.daily || {};
  const h = j?.hourly || {};
  const horas = ((h.time || []) as string[]).map((time, i) => ({
    time,
    prob: Number(h.precipitation_probability?.[i]),
    code: Number(h.weather_code?.[i]),
  }));
  return {
    hora: c.time,
    temp: Number(c.temperature_2m),
    sensacion: Number(c.apparent_temperature),
    code: Number(c.weather_code),
    deDia: c.is_day === 1,
    lluviaAhora: Number(c.precipitation) > 0.05 || esLluvia(c.weather_code),
    viento: Number(c.wind_speed_10m),
    rafagas: Number(c.wind_gusts_10m),
    uvMax: Number(d.uv_index_max?.[0]),
    probLluviaHoy: Number(d.precipitation_probability_max?.[0]),
    max: Number(d.temperature_2m_max?.[0]),
    min: Number(d.temperature_2m_min?.[0]),
    puestaSol: d.sunset?.[0] || null,
    salidaSolManana: d.sunrise?.[1] || null,
    horas,
  };
}

// ¿La ficha dice que el agua es protegida/tranquila?
export function aguaProtegida(playa: PlayaBase): boolean {
  const tipo = String(playa?.tipo_agua || '');
  if (/movid|picad|fuerte|brava|olas/i.test(tipo)) return false;
  return /tranquil|calm|pl[aá]cid|mans|quiet|protegid|piscina|bah[ií]a|laguna|llana/i.test(tipo);
}

export const ACTIVIDADES_EN_VIVO: Actividad[] = ['nadar', 'surfear', 'snorkel', 'kayak', 'paddle'];

export function aguaNoApta(playa: PlayaBase): boolean {
  return /\[DRNA calidad de agua\]/i.test(String(playa?.advertencias || ''));
}

export function evaluarActividad(
  playa: PlayaBase,
  act: Actividad,
  { mar, tiempo, avisos = [] }: { mar: Mar | null; tiempo: Tiempo | null; avisos?: Aviso[] }
): Veredicto {
  const r = (estado: Veredicto['estado'], motivo: string): Veredicto => ({ act, estado, motivo });
  const grave = avisos.find((a) => a.nivel >= 3);
  if (aguaNoApta(playa)) {
    if (act === 'kayak' || act === 'paddle') return r('precaucion', 'motivo.aguaNoAptaRemar');
    return r('no', 'motivo.aguaNoApta');
  }
  const avisoAgua = avisos.find((a) => a.agua);
  const protegida = aguaProtegida(playa);
  const olas = mar?.pies;
  const olasCerca = Number.isFinite(olas) ? (protegida ? (olas as number) * 0.5 : (olas as number)) : null;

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
    if (olas == null || !Number.isFinite(olas)) return r('precaucion', 'motivo.sinDatosMar');
    if (olas > 10 || avisos.some((a) => a.clave === 'oleajeAlto')) return r('precaucion', 'motivo.soloExpertos');
    if (olas < 2) return r('no', 'motivo.sinOlas');
    if (olas < 3 || (mar?.periodo && mar.periodo < 7)) return r('precaucion', 'motivo.olasPequenas');
    return r('buena', 'motivo.buenasOlas');
  }
  const viento = tiempo?.viento;
  const vientoGte = (v: number) => Number.isFinite(viento) && (viento as number) >= v;
  if (act === 'kayak' || act === 'paddle') {
    const vientoMax = act === 'paddle' ? 12 : 15;
    if (avisoAgua && !protegida) return r('no', 'motivo.corrientes');
    if (olasCerca == null) return r('precaucion', 'motivo.sinDatosMar');
    if (olasCerca >= 3.5 || vientoGte(vientoMax + 6)) return r('no', 'motivo.marMovidoRemar');
    if (olasCerca >= 2 || vientoGte(vientoMax)) return r('precaucion', 'motivo.vientoRemar');
    return r('buena', 'motivo.aguaLlana');
  }
  // snorkel
  if (avisoAgua && !protegida) return r('no', 'motivo.corrientes');
  if (olasCerca == null) return r('precaucion', 'motivo.sinDatosMar');
  if (olasCerca >= 3.5 || vientoGte(18)) return r('no', 'motivo.pocaVisibilidad');
  if (olasCerca >= 2 || vientoGte(12) || tiempo?.lluviaAhora) return r('precaucion', 'motivo.visibilidadRegular');
  return r('buena', 'motivo.aguaClara');
}

export function actividadesEnVivo(playa: PlayaBase): Actividad[] {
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

const LOTE_MAX = 50;

function partes<T>(lista: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n));
  return out;
}

async function lotePronostico(grupo: PlayaBase[]): Promise<{ tiempo: any[]; mar: any[] }> {
  const lat = grupo.map((p) => Number(p.latitud).toFixed(4)).join(',');
  const lon = grupo.map((p) => Number(p.longitud).toFixed(4)).join(',');
  const [tiempo, mar] = await Promise.allSettled([
    pedirJSON(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        `&current=temperature_2m,weather_code,is_day,precipitation,wind_speed_10m,wind_gusts_10m` +
        `&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=${encodeURIComponent(ZONA)}`
    ),
    pedirJSON(
      `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}` +
        `&current=wave_height,wave_period&cell_selection=sea&timezone=${encodeURIComponent(ZONA)}`
    ),
  ]);
  const comoLista = (r: PromiseSettledResult<any>) =>
    r.status === 'fulfilled' ? (Array.isArray(r.value) ? r.value : [r.value]) : [];
  return { tiempo: comoLista(tiempo), mar: comoLista(mar) };
}

/** Map id → { mar, tiempo, avisos } para las playas dadas. Nunca lanza error. */
export async function resumirPlayas(playas: PlayaBase[]): Promise<Map<number, EstadoPlaya>> {
  const conCoords = (playas || []).filter(
    (p) => p?.id != null && Number.isFinite(Number(p.latitud)) && Number.isFinite(Number(p.longitud))
  );
  const resultado = new Map<number, EstadoPlaya>();
  if (!conCoords.length) return resultado;

  const [lotes, nws] = await Promise.all([
    Promise.all(partes(conCoords, LOTE_MAX).map(lotePronostico)),
    pedirJSON('https://api.weather.gov/alerts/active?area=PR', { headers: { Accept: 'application/geo+json' } }).catch(
      () => null
    ),
  ]);

  const avisosPorZona = new Map<string, Aviso[]>();
  for (const f of nws?.features || []) {
    const evento = f?.properties?.event || '';
    const tipo = AVISOS.find((a) => a.regex.test(evento));
    if (!tipo) continue;
    for (const z of f.properties.affectedZones || []) {
      const zona = String(z).split('/').pop() || '';
      const lista = avisosPorZona.get(zona) || [];
      if (!lista.some((a) => a.clave === tipo.clave)) {
        lista.push({ ...tipo, evento, hasta: f.properties.ends || f.properties.expires || null });
      }
      avisosPorZona.set(zona, lista);
    }
  }

  let i = 0;
  for (const lote of lotes) {
    for (let k = 0; k < Math.min(LOTE_MAX, conCoords.length - i); k++) {
      const playa = conCoords[i + k];
      const c = lote.tiempo[k]?.current;
      const m = lote.mar[k]?.current;
      const altura = Number(m?.wave_height);
      const tiempo: Tiempo | null = c
        ? {
            hora: c.time,
            temp: Number(c.temperature_2m),
            code: Number(c.weather_code),
            deDia: c.is_day === 1,
            lluviaAhora: Number(c.precipitation) > 0.05 || esLluvia(c.weather_code),
            viento: Number(c.wind_speed_10m),
            rafagas: Number(c.wind_gusts_10m),
          }
        : null;
      const mar: Mar | null = Number.isFinite(altura)
        ? { pies: altura * 3.281, periodo: Number.isFinite(Number(m.wave_period)) ? Number(m.wave_period) : null }
        : null;
      const zona = ZONA_NWS[String(playa.municipio || '').trim()];
      const avisos = (avisosPorZona.get(zona) || []).slice().sort((a, b) => b.nivel - a.nivel);
      resultado.set(Number(playa.id), { mar, tiempo, avisos, avisosOk: Boolean(nws) });
    }
    i += LOTE_MAX;
  }
  return resultado;
}
