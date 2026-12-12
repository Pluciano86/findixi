// public/js/estadoPlaya.js
// "Así está la playa ahora": resumen en vivo al entrar al perfil de la playa.
// Reemplaza la franja de clima. Junta:
//   - avisos oficiales del Servicio Nacional de Meteorología (NWS): corrientes, oleaje,
//     calor, tormentas, inundaciones, huracanes, tsunami;
//   - el tiempo del momento y de las próximas horas (Open-Meteo);
//   - el oleaje y la temperatura del agua mar afuera (Open-Meteo Marine);
//   - lo que sabemos de la playa (actividades y tipo de agua de la ficha).
// Con eso dice para qué está buena la playa ahora mismo. No usa IA ni guarda nada:
// todo se calcula en el navegador con reglas fijas. Nunca dice que es "seguro"
// meterse al agua: describe condiciones y recomienda con precaución.
import { t as traducir, getLang } from "./i18n.js";

// Las horas en español terminan en "a. m."/"p. m.": evita el doble punto al final de la frase.
const t = (clave, vars) => String(traducir(clave, vars)).replace(/\.\.(?=\s|$)/g, ".");

const ZONA = "America/Puerto_Rico";
const ACENTO = "#3ea6c4";

// Avisos del NWS que importan en la playa. nivel 3 = no meterse al agua; 2 = aviso fuerte; 1 = informativo.
export const AVISOS = [
  { clave: "tsunami", regex: /tsunami/i, nivel: 3 },
  { clave: "huracan", regex: /hurricane|storm surge/i, nivel: 3 },
  { clave: "tormentaTropical", regex: /tropical storm/i, nivel: 3 },
  { clave: "tormentaSevera", regex: /severe thunderstorm|tornado/i, nivel: 3 },
  { clave: "corrientes", regex: /rip current|beach hazards/i, nivel: 2, agua: true },
  { clave: "oleajeAlto", regex: /high surf/i, nivel: 2, agua: true },
  { clave: "inundacionCostera", regex: /coastal flood/i, nivel: 2 },
  { clave: "calor", regex: /heat/i, nivel: 2 },
  { clave: "inundacionRepentina", regex: /flash flood/i, nivel: 2 },
  { clave: "embarcaciones", regex: /small craft|gale|special marine|marine weather/i, nivel: 1 },
  { clave: "inundacion", regex: /flood/i, nivel: 1 },
];

// Zona oficial de pronóstico del NWS por municipio costero. El punto de la playa
// suele caer en el agua (zona marina), así que sin esto se perderían avisos de
// playa como el de corrientes peligrosas, que el NWS emite por zona de tierra.
export const ZONA_NWS = {
  "San Juan": "PRZ001", "Carolina": "PRZ001", "Toa Baja": "PRZ001", "Cataño": "PRZ001",
  "Loíza": "PRZ002", "Río Grande": "PRZ002", "Luquillo": "PRZ002", "Fajardo": "PRZ002",
  "Ceiba": "PRZ002", "Naguabo": "PRZ002", "Humacao": "PRZ002",
  "Yabucoa": "PRZ003", "Maunabo": "PRZ003", "Patillas": "PRZ003", "Arroyo": "PRZ003",
  "Guayama": "PRZ003", "Salinas": "PRZ003",
  "Dorado": "PRZ005", "Vega Alta": "PRZ005", "Vega Baja": "PRZ005", "Manatí": "PRZ005",
  "Barceloneta": "PRZ005", "Arecibo": "PRZ005",
  "Santa Isabel": "PRZ007", "Juana Díaz": "PRZ007", "Ponce": "PRZ007", "Peñuelas": "PRZ007",
  "Guayanilla": "PRZ007", "Yauco": "PRZ007",
  "Hatillo": "PRZ008", "Camuy": "PRZ008", "Quebradillas": "PRZ008", "Isabela": "PRZ008",
  "Aguadilla": "PRZ008",
  "Aguada": "PRZ010", "Rincón": "PRZ010", "Añasco": "PRZ010", "Mayagüez": "PRZ010",
  "Cabo Rojo": "PRZ011", "Lajas": "PRZ011", "Guánica": "PRZ011",
  "Culebra": "PRZ012", "Vieques": "PRZ013",
};

const COLORES = {
  rojo: { fondo: "#fdecec", borde: "#dc2626", texto: "#991b1b" },
  ambar: { fondo: "#fff6e8", borde: "#f59e0b", texto: "#92400e" },
  verde: { fondo: "#ecf8ef", borde: "#22a052", texto: "#166534" },
};

let ultimo = null; // { contenedor, playa, datos } para repintar al cambiar idioma

// ---------- utilidades ----------
function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function icono(clase, color) {
  // "emoji:🛶" pinta un emoji en vez de un icono (para kayak y paddle, que no tienen icono propio)
  if (clase.startsWith("emoji:")) {
    const [emoji, ...resto] = clase.slice(6).split(" ");
    const span = el("span", `${resto.join(" ")} shrink-0 leading-none`, emoji);
    span.setAttribute("aria-hidden", "true");
    return span;
  }
  const i = el("i", `${clase} shrink-0`);
  if (color) i.style.color = color;
  i.setAttribute("aria-hidden", "true");
  return i;
}

async function pedirJSON(url, opciones = {}, ms = 8000) {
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

const usa12h = () => /^(es|en)/.test(getLang() || "es");

function fechaDe(iso) {
  if (!iso) return null;
  // Open-Meteo da hora local sin zona; el NWS la da con zona.
  const f = /[zZ]|[+-]\d\d:\d\d$/.test(iso) ? new Date(iso) : new Date(`${iso}:00-04:00`);
  return Number.isNaN(f.getTime()) ? null : f;
}

function formatoHora(iso) {
  const f = fechaDe(iso);
  if (!f) return "";
  try {
    return new Intl.DateTimeFormat(getLang() || "es", { hour: "numeric", minute: "2-digit", hour12: usa12h(), timeZone: ZONA }).format(f);
  } catch {
    return f.toISOString().slice(11, 16);
  }
}

function formatoDiaHora(iso) {
  const f = fechaDe(iso);
  if (!f) return "";
  try {
    return new Intl.DateTimeFormat(getLang() || "es", {
      weekday: "long", hour: "numeric", minute: "2-digit", hour12: usa12h(), timeZone: ZONA,
    }).format(f);
  } catch {
    return "";
  }
}

// Código de tiempo de la OMM (Open-Meteo) → clave de texto + icono
export function cielo(code, deDia) {
  const c = Number(code);
  if (c >= 95) return { clave: "tormenta", icono: "fa-solid fa-cloud-bolt" };
  if (c >= 80) return { clave: "aguaceros", icono: "fa-solid fa-cloud-showers-heavy" };
  if (c >= 61) return { clave: "lluvia", icono: "fa-solid fa-cloud-rain" };
  if (c >= 51) return { clave: "llovizna", icono: "fa-solid fa-cloud-rain" };
  if (c >= 45) return { clave: "neblina", icono: "fa-solid fa-smog" };
  if (c === 3) return { clave: "nublado", icono: "fa-solid fa-cloud" };
  if (c >= 1) return { clave: "parcial", icono: deDia ? "fa-solid fa-cloud-sun" : "fa-solid fa-cloud-moon" };
  return { clave: "despejado", icono: deDia ? "fa-solid fa-sun" : "fa-solid fa-moon" };
}

const esLluvia = (code) => Number(code) >= 51;
const esTormenta = (code) => Number(code) >= 95;

// ---------- fuentes de datos ----------
async function obtenerMar(lat, lon) {
  const url =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lon}` +
    `&current=wave_height,wave_period,sea_surface_temperature` +
    `&hourly=wave_height&forecast_hours=7&cell_selection=sea&timezone=${encodeURIComponent(ZONA)}`;
  const j = await pedirJSON(url);
  const c = j?.current || {};
  const altura = Number(c.wave_height);
  if (!Number.isFinite(altura)) return null;
  const serie = (j?.hourly?.wave_height || []).filter(Number.isFinite);
  const despues = serie.length ? serie[serie.length - 1] : null;
  return {
    hora: c.time,
    pies: altura * 3.281,
    periodo: Number.isFinite(Number(c.wave_period)) ? Number(c.wave_period) : null,
    aguaF: Number.isFinite(Number(c.sea_surface_temperature)) ? Number(c.sea_surface_temperature) * 9 / 5 + 32 : null,
    tendencia: despues == null ? null : despues - altura >= 0.3 ? "sube" : altura - despues >= 0.3 ? "baja" : null,
  };
}

export async function obtenerTiempo(lat, lon) {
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
  const horas = (h.time || []).map((time, i) => ({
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

async function obtenerAvisos(lat, lon, municipio) {
  const cabeceras = { headers: { Accept: "application/geo+json" } };
  const zona = ZONA_NWS[String(municipio || "").trim()];
  const pedidos = [pedirJSON(`https://api.weather.gov/alerts/active?point=${lat},${lon}`, cabeceras)];
  if (zona) pedidos.push(pedirJSON(`https://api.weather.gov/alerts/active/zone/${zona}`, cabeceras));
  const respuestas = await Promise.allSettled(pedidos);
  if (respuestas.every((r) => r.status === "rejected")) throw new Error("NWS no respondió");
  const vistos = new Set();
  const avisos = [];
  for (const r of respuestas) {
    if (r.status !== "fulfilled") continue;
    for (const f of r.value?.features || []) {
      const evento = f?.properties?.event || "";
      const tipo = AVISOS.find((a) => a.regex.test(evento));
      if (!tipo || vistos.has(tipo.clave)) continue;
      vistos.add(tipo.clave);
      avisos.push({ ...tipo, evento, hasta: f.properties.ends || f.properties.expires || null });
    }
  }
  return avisos.sort((a, b) => b.nivel - a.nivel);
}

// ---------- reportes de la gente (sargazo / aguas vivas) ----------
const REPORTES_URL = "/.netlify/functions/playa-reportes";
export const TIPOS_REPORTE = [
  { tipo: "sargazo", emoji: "🌿", clave: "sargazo", boton: "btnSargazo" },
  { tipo: "aguas_vivas", emoji: "🪼", clave: "aguasVivas", boton: "btnAguasVivas" },
];

// Devuelve { [idplaya]: { sargazo: {cantidad, ultimo}, aguas_vivas: {...} } } de las últimas horas
export async function obtenerReportes(ids) {
  const lista = [...new Set((ids || []).filter((id) => id != null))].slice(0, 100);
  if (!lista.length) return {};
  try {
    const j = await pedirJSON(`${REPORTES_URL}?ids=${lista.join(",")}`, {}, 6000);
    return j?.data || {};
  } catch {
    return {};
  }
}

async function enviarReporte(id, tipo) {
  const r = await fetch(REPORTES_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id, tipo }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// Recuerda en este navegador que ya avisó (para no repetir el botón por 3 horas)
const CLAVE_AVISO = (id, tipo) => `findixi:reporte:${id}:${tipo}`;
function yaAviso(id, tipo) {
  try {
    const t0 = Number(localStorage.getItem(CLAVE_AVISO(id, tipo)));
    return Number.isFinite(t0) && Date.now() - t0 < 3 * 3600 * 1000;
  } catch {
    return false;
  }
}
function marcarAviso(id, tipo) {
  try {
    localStorage.setItem(CLAVE_AVISO(id, tipo), String(Date.now()));
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

export function haceCuanto(iso) {
  const f = fechaDe(iso);
  if (!f) return "";
  const minutos = Math.round((f.getTime() - Date.now()) / 60000);
  try {
    const rtf = new Intl.RelativeTimeFormat(getLang() || "es", { numeric: "auto" });
    return Math.abs(minutos) < 60 ? rtf.format(minutos, "minute") : rtf.format(Math.round(minutos / 60), "hour");
  } catch {
    return "";
  }
}

// ---------- reglas ----------
// ¿La ficha dice que el agua es protegida/tranquila? El modelo de olas es mar afuera,
// así que en bahías y piscinas naturales el agua llega mucho más calmada.
export function aguaProtegida(playa) {
  const tipo = String(playa?.tipo_agua || "");
  if (/movid|picad|fuerte|brava|olas/i.test(tipo)) return false;
  return /tranquil|calm|pl[aá]cid|mans|quiet|protegid|piscina|bah[ií]a|laguna|llana/i.test(tipo);
}

function proximaLluvia(tiempo) {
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

// Veredicto por actividad: "buena" | "precaucion" | "no" + motivo (clave i18n).
// Actividades con veredicto en vivo: nadar, surfear, snorkel, kayak, paddle.
export const ACTIVIDADES_EN_VIVO = ["nadar", "surfear", "snorkel", "kayak", "paddle"];

// El DRNA declaró la playa no apta para bañistas (la vigilancia de playas pone esta línea en advertencias
// y la quita cuando el agua vuelve a estar bien).
export function aguaNoApta(playa) {
  return /\[DRNA calidad de agua\]/i.test(String(playa?.advertencias || ""));
}

export function evaluarActividad(playa, act, { mar, tiempo, avisos = [] }) {
  const r = (estado, motivo) => ({ act, estado, motivo });
  const grave = avisos.find((a) => a.nivel >= 3);
  // Calidad del agua manda sobre el mar: aunque esté llana, no es para meterse
  if (aguaNoApta(playa)) {
    if (act === "kayak" || act === "paddle") return r("precaucion", "motivo.aguaNoAptaRemar");
    return r("no", "motivo.aguaNoApta");
  }
  const avisoAgua = avisos.find((a) => a.agua);
  const protegida = aguaProtegida(playa);
  const olas = mar?.pies;
  const olasCerca = Number.isFinite(olas) ? (protegida ? olas * 0.5 : olas) : null;

  if (grave) return r("no", "motivo.avisoGrave");
  if (tiempo && esTormenta(tiempo.code)) return r("no", "motivo.tormenta");
  if (tiempo && !tiempo.deDia) return r("no", "motivo.noche");

  if (act === "nadar") {
    if (avisoAgua) return r(protegida ? "precaucion" : "no", "motivo.corrientes");
    if (olasCerca == null) return r("precaucion", "motivo.sinDatosMar");
    if (olasCerca > 6) return r("no", "motivo.marFuerte");
    if (olasCerca >= 3) return r("precaucion", "motivo.marMovido");
    return r("buena", protegida ? "motivo.aguaProtegida" : "motivo.marTranquilo");
  }
  if (act === "surfear") {
    if (olas == null) return r("precaucion", "motivo.sinDatosMar");
    if (olas > 10 || avisos.some((a) => a.clave === "oleajeAlto")) return r("precaucion", "motivo.soloExpertos");
    if (olas < 2) return r("no", "motivo.sinOlas");
    if (olas < 3 || (mar.periodo && mar.periodo < 7)) return r("precaucion", "motivo.olasPequenas");
    return r("buena", "motivo.buenasOlas");
  }
  if (act === "kayak" || act === "paddle") {
    // Kayak y paddle piden agua llana y poco viento (el paddle aún menos viento)
    const vientoMax = act === "paddle" ? 12 : 15;
    if (avisoAgua && !protegida) return r("no", "motivo.corrientes");
    if (olasCerca == null) return r("precaucion", "motivo.sinDatosMar");
    if (olasCerca >= 3.5 || tiempo?.viento >= vientoMax + 6) return r("no", "motivo.marMovidoRemar");
    if (olasCerca >= 2 || tiempo?.viento >= vientoMax) return r("precaucion", "motivo.vientoRemar");
    return r("buena", "motivo.aguaLlana");
  }
  // snorkel
  if (avisoAgua && !protegida) return r("no", "motivo.corrientes");
  if (olasCerca == null) return r("precaucion", "motivo.sinDatosMar");
  if (olasCerca >= 3.5 || tiempo?.viento >= 18) return r("no", "motivo.pocaVisibilidad");
  if (olasCerca >= 2 || tiempo?.viento >= 12 || tiempo?.lluviaAhora) return r("precaucion", "motivo.visibilidadRegular");
  return r("buena", "motivo.aguaClara");
}

// Actividades con veredicto en vivo que tiene esta playa (columna actividades o, si no, nadar/surfear/snorkeling)
export function actividadesEnVivo(playa) {
  const lista = Array.isArray(playa?.actividades) ? playa.actividades : [];
  const desdeColumna = lista.map((a) => (a === "surf" ? "surfear" : a)).filter((a) => ACTIVIDADES_EN_VIVO.includes(a));
  if (desdeColumna.length) return [...new Set(desdeColumna)];
  const out = [];
  if (playa?.nadar) out.push("nadar");
  if (playa?.surfear) out.push("surfear");
  if ((playa?.snorkeling ?? playa?.snorkel) === true) out.push("snorkel");
  return out.length ? out : ["nadar"];
}

export function evaluarActividades(playa, datos) {
  // En el perfil se muestran nadar/surfear/snorkel (las de siempre) más kayak/paddle si la ficha los tiene
  return actividadesEnVivo(playa).map((act) => evaluarActividad(playa, act, datos));
}

function frasesResumen(playa, { mar, tiempo }) {
  const out = [];
  if (tiempo) {
    const lluvia = proximaLluvia(tiempo);
    if (tiempo.lluviaAhora) {
      out.push(t(esTormenta(tiempo.code) ? "estadoPlaya.frase.tormentaAhora" : "estadoPlaya.frase.lluviaAhora"));
    } else if (lluvia) {
      out.push(t(lluvia.tormenta ? "estadoPlaya.frase.tormentaLuego" : "estadoPlaya.frase.lluviaLuego", { hora: formatoHora(lluvia.hora) }));
    } else {
      out.push(t("estadoPlaya.frase.sinLluvia"));
    }
    if (tiempo.rafagas >= 25 || tiempo.viento >= 18) out.push(t("estadoPlaya.frase.vientoFuerte"));
    if (tiempo.sensacion >= 100) out.push(t("estadoPlaya.frase.calor"));
    if (tiempo.deDia && tiempo.uvMax >= 8) out.push(t("estadoPlaya.frase.sol"));
  }
  if (mar) {
    const pies = Math.max(1, Math.round(mar.pies));
    let f = t(aguaProtegida(playa) ? "estadoPlaya.frase.olasProtegida" : "estadoPlaya.frase.olas", { pies });
    if (mar.tendencia) f += ` ${t(mar.tendencia === "sube" ? "estadoPlaya.frase.olasSuben" : "estadoPlaya.frase.olasBajan")}`;
    out.push(f);
  }
  return out;
}

// ---------- pintar ----------
function dato(clase, etiqueta, valor) {
  const card = el("div", "flex flex-col items-center justify-center rounded-xl bg-[#f4f9fb] border border-[#d7edf3] px-1 py-2 text-center");
  card.appendChild(icono(`${clase} text-base`, ACENTO));
  card.appendChild(el("p", "text-[10px] uppercase tracking-wide font-semibold text-[#3ea6c4] leading-tight mt-1", etiqueta));
  card.appendChild(el("p", "text-sm text-gray-800 font-medium leading-snug", valor));
  return card;
}

const ACT_ICONO = { nadar: "fa-solid fa-person-swimming", surfear: "fa-solid fa-water", snorkel: "fa-solid fa-mask", kayak: "emoji:🛶", paddle: "emoji:🏄‍♂️" };
const EST_ESTILO = {
  buena: { color: COLORES.verde, icono: "fa-solid fa-circle-check" },
  precaucion: { color: COLORES.ambar, icono: "fa-solid fa-circle-exclamation" },
  no: { color: COLORES.rojo, icono: "fa-solid fa-circle-xmark" },
};

function filaActividad({ act, estado, motivo }) {
  const est = EST_ESTILO[estado];
  const fila = el("div", "flex items-center gap-3 rounded-xl px-3 py-2 border");
  fila.style.background = est.color.fondo;
  fila.style.borderColor = `${est.color.borde}55`;
  fila.appendChild(icono(`${ACT_ICONO[act]} text-xl w-6 text-center`, est.color.borde));
  const textos = el("div", "min-w-0 flex-1");
  const linea = el("p", "text-sm font-semibold leading-tight");
  linea.style.color = est.color.texto;
  linea.textContent = `${t(`estadoPlaya.act.${act}`)} · ${t(`estadoPlaya.est.${estado}`)}`;
  textos.appendChild(linea);
  textos.appendChild(el("p", "text-xs text-gray-700 leading-snug", t(`estadoPlaya.${motivo}`)));
  fila.appendChild(textos);
  fila.appendChild(icono(`${est.icono} text-lg`, est.color.borde));
  return fila;
}

function seccionReportes(contenedor, playa, datos) {
  const caja = el("div", "space-y-2");
  const reportes = datos.reportes || {};
  const hay = TIPOS_REPORTE.filter((r) => reportes[r.tipo]?.cantidad > 0);
  if (hay.length) {
    caja.appendChild(el("p", "text-xs uppercase tracking-wide font-semibold text-gray-500", t("estadoPlaya.reportes.titulo", { horas: 6 })));
    for (const r of hay) {
      const info = reportes[r.tipo];
      const fila = el("div", "flex gap-3 items-center rounded-xl px-3 py-2 border-l-4");
      fila.style.background = COLORES.ambar.fondo;
      fila.style.borderLeftColor = COLORES.ambar.borde;
      fila.appendChild(el("span", "text-xl leading-none", r.emoji));
      const tx = el("div", "min-w-0");
      const h = el("p", "text-sm font-semibold leading-tight", t(`estadoPlaya.reportes.${r.clave}`));
      h.style.color = COLORES.ambar.texto;
      tx.appendChild(h);
      const detalle = t(info.cantidad === 1 ? "estadoPlaya.reportes.uno" : "estadoPlaya.reportes.varios", { n: info.cantidad, hace: haceCuanto(info.ultimo) });
      tx.appendChild(el("p", "text-xs text-gray-700 leading-snug mt-0.5", detalle));
      fila.appendChild(tx);
      caja.appendChild(fila);
    }
  }

  const avisar = el("div", "rounded-xl bg-[#f4f9fb] border border-[#d7edf3] px-3 py-2 space-y-2");
  avisar.appendChild(el("p", "text-sm font-medium text-gray-700", t("estadoPlaya.reportes.pregunta")));
  const botones = el("div", "flex flex-wrap gap-2");
  for (const r of TIPOS_REPORTE) {
    const b = el("button", "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-semibold transition");
    b.type = "button";
    const pintarBoton = (hecho) => {
      b.replaceChildren(el("span", "leading-none", hecho ? "✓" : r.emoji), document.createTextNode(t(hecho ? "estadoPlaya.reportes.gracias" : `estadoPlaya.reportes.${r.boton}`)));
      b.disabled = hecho;
      b.style.background = hecho ? "#ecf8ef" : "#fff";
      b.style.color = hecho ? "#166534" : "#1e6f86";
      b.style.borderColor = hecho ? "#22a05266" : "#d7edf3";
    };
    pintarBoton(yaAviso(playa?.id, r.tipo));
    b.addEventListener("click", async () => {
      if (b.disabled || playa?.id == null) return;
      b.disabled = true;
      try {
        await enviarReporte(playa.id, r.tipo);
        marcarAviso(playa.id, r.tipo);
        // Vuelve a leer los reportes para mostrar el aviso enseguida
        const nuevos = await obtenerReportes([playa.id]);
        datos.reportes = nuevos[playa.id] || datos.reportes;
        pintar(contenedor, playa, datos);
      } catch {
        b.disabled = false;
        b.title = t("estadoPlaya.reportes.error");
        b.style.borderColor = COLORES.rojo.borde;
      }
    });
    botones.appendChild(b);
  }
  avisar.appendChild(botones);
  avisar.appendChild(el("p", "text-[11px] text-gray-500", t("estadoPlaya.reportes.nota")));
  caja.appendChild(avisar);
  return caja;
}

function pintarCargando(contenedor) {
  contenedor.replaceChildren();
  const fila = el("div", "flex items-center gap-2 text-sm text-gray-500 py-2");
  fila.appendChild(icono("fa-solid fa-spinner fa-spin", ACENTO));
  fila.appendChild(document.createTextNode(t("estadoPlaya.cargando")));
  contenedor.appendChild(fila);
  contenedor.classList.remove("hidden");
}

function pintar(contenedor, playa, datos) {
  contenedor.replaceChildren();
  const { mar, tiempo, avisos } = datos;
  if (!mar && !tiempo && !avisos.length) {
    contenedor.classList.add("hidden");
    return;
  }

  // Encabezado
  const cab = el("div", "flex items-center justify-between gap-2");
  cab.appendChild(el("h2", "text-lg font-semibold text-gray-800 leading-tight", t("estadoPlaya.titulo")));
  const enVivo = el("span", "inline-flex items-center gap-1 text-[11px] font-semibold text-[#22a052] whitespace-nowrap");
  const punto = el("span", "inline-block w-2 h-2 rounded-full animate-pulse");
  punto.style.background = "#22a052";
  const hora = formatoHora(tiempo?.hora || mar?.hora);
  enVivo.append(punto, document.createTextNode(hora ? `${t("estadoPlaya.enVivo")} · ${hora}` : t("estadoPlaya.enVivo")));
  cab.appendChild(enVivo);
  contenedor.appendChild(cab);

  // Tiempo ahora: icono grande + temperatura + cielo
  if (tiempo && Number.isFinite(tiempo.temp)) {
    const ci = cielo(tiempo.code, tiempo.deDia);
    const fila = el("div", "flex items-center gap-4");
    fila.appendChild(icono(`${ci.icono} text-5xl`, tiempo.deDia ? "#f5b301" : "#64748b"));
    const col = el("div", "min-w-0");
    col.appendChild(el("p", "text-4xl font-light text-gray-900 leading-none", `${Math.round(tiempo.temp)}°F`));
    col.appendChild(el("p", "text-sm font-semibold text-gray-700 mt-1", t(`estadoPlaya.cielo.${ci.clave}`)));
    const extra = [];
    if (Number.isFinite(tiempo.sensacion) && Math.round(tiempo.sensacion) - Math.round(tiempo.temp) >= 3) {
      extra.push(t("estadoPlaya.sensacion", { temp: Math.round(tiempo.sensacion) }));
    }
    if (Number.isFinite(tiempo.min) && Number.isFinite(tiempo.max)) {
      extra.push(t("estadoPlaya.minMax", { min: Math.round(tiempo.min), max: Math.round(tiempo.max) }));
    }
    if (extra.length) col.appendChild(el("p", "text-xs text-gray-500", extra.join(" · ")));
    fila.appendChild(col);
    contenedor.appendChild(fila);
  }

  // Calidad del agua (DRNA): va primero porque cambia todo lo de abajo
  if (aguaNoApta(playa)) {
    const c = COLORES.rojo;
    const caja = el("div", "flex gap-3 items-start rounded-xl px-3 py-2 border-l-4");
    caja.style.background = c.fondo;
    caja.style.borderLeftColor = c.borde;
    caja.appendChild(icono("fa-solid fa-droplet-slash text-lg mt-0.5", c.borde));
    const tx = el("div", "min-w-0");
    const h = el("p", "text-sm font-semibold leading-tight", t("estadoPlaya.aguaNoApta.titulo"));
    h.style.color = c.texto;
    tx.appendChild(h);
    tx.appendChild(el("p", "text-xs text-gray-700 leading-snug mt-0.5", t("estadoPlaya.aguaNoApta.detalle")));
    caja.appendChild(tx);
    contenedor.appendChild(caja);
  }

  // Avisos oficiales
  for (const a of avisos) {
    const c = a.nivel >= 2 ? COLORES.rojo : COLORES.ambar;
    const caja = el("div", "flex gap-3 items-start rounded-xl px-3 py-2 border-l-4");
    caja.style.background = c.fondo;
    caja.style.borderLeftColor = c.borde;
    caja.appendChild(icono("fa-solid fa-triangle-exclamation text-lg mt-0.5", c.borde));
    const tx = el("div", "min-w-0");
    const h = el("p", "text-sm font-semibold leading-tight", t(`estadoPlaya.aviso.${a.clave}`));
    h.style.color = c.texto;
    tx.appendChild(h);
    const hasta = a.hasta ? formatoDiaHora(a.hasta) : "";
    tx.appendChild(el("p", "text-xs text-gray-700 leading-snug mt-0.5",
      hasta ? t("estadoPlaya.avisoFuenteHasta", { hasta }) : t("estadoPlaya.avisoFuente")));
    caja.appendChild(tx);
    contenedor.appendChild(caja);
  }

  // ¿Para qué está buena ahora?
  const acts = evaluarActividades(playa, datos);
  contenedor.appendChild(el("p", "text-xs uppercase tracking-wide font-semibold text-gray-500 pt-1", t("estadoPlaya.paraQue")));
  const wrap = el("div", "space-y-2");
  acts.forEach((a) => wrap.appendChild(filaActividad(a)));
  contenedor.appendChild(wrap);

  // Lo que reporta la gente + botones para avisar
  contenedor.appendChild(seccionReportes(contenedor, playa, datos));

  // Resumen en palabras
  const frases = frasesResumen(playa, datos);
  if (frases.length) contenedor.appendChild(el("p", "text-sm text-gray-800 leading-snug", frases.join(" ")));

  // Datos rápidos
  const grid = el("div", "grid grid-cols-3 gap-2");
  if (mar) {
    const olas = `${Math.max(1, Math.round(mar.pies))} ${t("estadoPlaya.pies")}`;
    grid.appendChild(dato("fa-solid fa-water", t("estadoPlaya.olas"), mar.periodo ? `${olas} · ${Math.round(mar.periodo)}s` : olas));
    if (mar.aguaF) grid.appendChild(dato("fa-solid fa-temperature-half", t("estadoPlaya.agua"), `${Math.round(mar.aguaF)}°F`));
  }
  if (tiempo) {
    if (Number.isFinite(tiempo.viento)) {
      const r = Number.isFinite(tiempo.rafagas) && tiempo.rafagas - tiempo.viento >= 8 ? `–${Math.round(tiempo.rafagas)}` : "";
      grid.appendChild(dato("fa-solid fa-wind", t("estadoPlaya.viento"), `${Math.round(tiempo.viento)}${r} mph`));
    }
    if (Number.isFinite(tiempo.probLluviaHoy)) {
      grid.appendChild(dato("fa-solid fa-umbrella", t("estadoPlaya.lluvia"), `${Math.round(tiempo.probLluviaHoy)}%`));
    }
    if (tiempo.deDia && Number.isFinite(tiempo.uvMax)) {
      grid.appendChild(dato("fa-solid fa-sun", t("estadoPlaya.uv"), String(Math.round(tiempo.uvMax))));
    }
    const sol = tiempo.deDia ? tiempo.puestaSol : tiempo.salidaSolManana;
    if (sol) {
      grid.appendChild(dato(tiempo.deDia ? "fa-solid fa-cloud-sun" : "fa-solid fa-sun",
        t(tiempo.deDia ? "estadoPlaya.puestaSol" : "estadoPlaya.salidaSol"), formatoHora(sol)));
    }
  }
  if (grid.childElementCount) contenedor.appendChild(grid);

  // Pie: fuentes y aclaración
  const pie = el("div", "text-[11px] text-gray-500 leading-snug space-y-1 pt-2 border-t border-gray-100");
  const fuentes = [];
  if (datos.avisosOk) fuentes.push(t("estadoPlaya.fuenteNws"));
  if (mar || tiempo) fuentes.push("Open-Meteo");
  pie.appendChild(el("p", "", `${t("estadoPlaya.fuentes")}: ${fuentes.join(", ")}`));
  pie.appendChild(el("p", "", t("estadoPlaya.aclaracion")));
  contenedor.appendChild(pie);

  contenedor.classList.remove("hidden");
}

/**
 * Busca las condiciones del momento y pinta el resumen dentro de `contenedor`.
 * Si no llega ningún dato, el resumen se esconde.
 */
export async function renderEstadoPlaya(contenedor, playa) {
  if (!contenedor) return;
  const lat = Number(playa?.latitud);
  const lon = Number(playa?.longitud);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    contenedor.classList.add("hidden");
    return;
  }
  pintarCargando(contenedor);
  const latS = lat.toFixed(4);
  const lonS = lon.toFixed(4);
  const [mar, tiempo, avisos, reportes] = await Promise.allSettled([
    obtenerMar(latS, lonS),
    obtenerTiempo(latS, lonS),
    obtenerAvisos(latS, lonS, playa?.municipio),
    obtenerReportes([playa?.id]),
  ]);
  const datos = {
    mar: mar.status === "fulfilled" ? mar.value : null,
    tiempo: tiempo.status === "fulfilled" ? tiempo.value : null,
    avisos: avisos.status === "fulfilled" ? avisos.value : [],
    avisosOk: avisos.status === "fulfilled",
    reportes: reportes.status === "fulfilled" ? reportes.value?.[playa?.id] || {} : {},
  };
  ultimo = { contenedor, playa, datos };
  pintar(contenedor, playa, datos);
  return datos;
}

window.addEventListener("lang:changed", () => {
  if (ultimo) pintar(ultimo.contenedor, ultimo.playa, ultimo.datos);
});

// ---------- versión en lote (listado de playas) ----------
// Con 3 consultas trae el estado de muchas playas a la vez: tiempo y olas de
// Open-Meteo (varias coordenadas por consulta) y todos los avisos del NWS para
// Puerto Rico, que se reparten por zona según el municipio.
const LOTE_MAX = 50;

function partes(lista, n) {
  const out = [];
  for (let i = 0; i < lista.length; i += n) out.push(lista.slice(i, i + n));
  return out;
}

async function lotePronostico(grupo) {
  const lat = grupo.map((p) => Number(p.latitud).toFixed(4)).join(",");
  const lon = grupo.map((p) => Number(p.longitud).toFixed(4)).join(",");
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
  const comoLista = (r) => (r.status === "fulfilled" ? (Array.isArray(r.value) ? r.value : [r.value]) : []);
  return { tiempo: comoLista(tiempo), mar: comoLista(mar) };
}

/**
 * Devuelve un Map id → { mar, tiempo, avisos } para las playas dadas.
 * Lo que no llegue queda en null; nunca lanza error.
 */
export async function resumirPlayas(playas) {
  const conCoords = (playas || []).filter(
    (p) => p?.id != null && Number.isFinite(Number(p.latitud)) && Number.isFinite(Number(p.longitud))
  );
  const resultado = new Map();
  if (!conCoords.length) return resultado;

  const [lotes, nws] = await Promise.all([
    Promise.all(partes(conCoords, LOTE_MAX).map(lotePronostico)),
    pedirJSON("https://api.weather.gov/alerts/active?area=PR", { headers: { Accept: "application/geo+json" } }).catch(() => null),
  ]);

  // Avisos por zona NWS (PRZ001…)
  const avisosPorZona = new Map();
  for (const f of nws?.features || []) {
    const evento = f?.properties?.event || "";
    const tipo = AVISOS.find((a) => a.regex.test(evento));
    if (!tipo) continue;
    for (const z of f.properties.affectedZones || []) {
      const zona = String(z).split("/").pop();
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
      const tiempo = c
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
      const mar = Number.isFinite(altura)
        ? { pies: altura * 3.281, periodo: Number.isFinite(Number(m.wave_period)) ? Number(m.wave_period) : null }
        : null;
      const zona = ZONA_NWS[String(playa.municipio || "").trim()];
      const avisos = (avisosPorZona.get(zona) || []).slice().sort((a, b) => b.nivel - a.nivel);
      resultado.set(playa.id, { mar, tiempo, avisos, avisosOk: Boolean(nws) });
    }
    i += LOTE_MAX;
  }
  return resultado;
}
