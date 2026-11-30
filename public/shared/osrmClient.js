import { t } from '../js/i18n.js';

const LOCAL_OSRM_BASE = 'http://127.0.0.1:5000';
const REMOTE_OSRM_BASE = 'https://osrm.enpe-erre.com';

function resolveBaseUrl() {
  return window.location.hostname === 'localhost'
    ? LOCAL_OSRM_BASE
    : REMOTE_OSRM_BASE;
}

// Las páginas piden muchas distancias a la vez (ej. 600 lugares para enseñar
// los cercanos). En vez de mandar una pregunta por lugar, se juntan las que
// salen del mismo punto y se mandan en grupos de 100 con el servicio "table"
// de OSRM: una sola respuesta trae todas las distancias del grupo.
const GRUPO = 100;
const ESPERA_MS = 25;
const MAX_PARALELO = 3;
const cache = new Map();
const pendientes = new Map();
let enCurso = 0;
const colaGrupos = [];

const r5 = (n) => Number(n).toFixed(5);
const claveOrigen = (from) => `${r5(from.lng)},${r5(from.lat)}`;

function correrSiguiente() {
  while (enCurso < MAX_PARALELO && colaGrupos.length) {
    const tarea = colaGrupos.shift();
    enCurso += 1;
    tarea().finally(() => { enCurso -= 1; correrSiguiente(); });
  }
}

async function pedirGrupo(origen, items) {
  const coords = [origen, ...items.map((it) => it.destino)].join(';');
  const url = `${resolveBaseUrl()}/table/v1/driving/${coords}?sources=0&annotations=duration,distance`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Error OSRM: ${res.status}`);
    const data = await res.json();
    const dur = data.durations?.[0] || [];
    const dist = data.distances?.[0] || [];
    items.forEach((it, i) => {
      const d = dur[i + 1];
      const km = dist[i + 1];
      const r = (d == null || km == null) ? null : { distancia: km, duracion: d };
      cache.set(it.clave, r);
      it.resolvers.forEach((fn) => fn(r));
    });
  } catch (err) {
    console.warn('OSRM no respondió; se usa la distancia en línea recta.', err?.message || err);
    items.forEach((it) => it.resolvers.forEach((fn) => fn(null)));
  }
}

function despachar(origen) {
  const lote = pendientes.get(origen);
  pendientes.delete(origen);
  if (!lote) return;
  const items = [...lote.destinos.values()];
  for (let i = 0; i < items.length; i += GRUPO) {
    const grupo = items.slice(i, i + GRUPO);
    colaGrupos.push(() => pedirGrupo(origen, grupo));
  }
  correrSiguiente();
}

/**
 * Obtiene distancia y duración en vehículo desde OSRM.
 * @param {{ lat: number, lng: number }} from
 * @param {{ lat: number, lng: number }} to
 * @returns {Promise<{distancia: number, duracion: number} | null>}
 */
export function getDrivingDistance(from, to) {
  if (![from?.lat, from?.lng, to?.lat, to?.lng].every((n) => Number.isFinite(Number(n)))) {
    return Promise.resolve(null);
  }
  const origen = claveOrigen(from);
  const destino = `${r5(to.lng)},${r5(to.lat)}`;
  const clave = `${origen};${destino}`;
  if (cache.has(clave)) return Promise.resolve(cache.get(clave));

  return new Promise((resolve) => {
    let lote = pendientes.get(origen);
    if (!lote) {
      lote = { destinos: new Map() };
      pendientes.set(origen, lote);
      setTimeout(() => despachar(origen), ESPERA_MS);
    }
    const item = lote.destinos.get(destino) || { destino, clave, resolvers: [] };
    item.resolvers.push(resolve);
    lote.destinos.set(destino, item);
  });
}

export function formatTiempo(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'N/D';
  const totalMin = Math.round(seconds / 60);
  if (totalMin < 60) {
    return t(totalMin === 1 ? 'time.inMinute' : 'time.inMinutes', { n: totalMin });
  }

  const horas = Math.floor(totalMin / 60);
  const minutos = totalMin % 60;
  const horasTexto = t(horas === 1 ? 'time.inHour' : 'time.inHours', { n: horas });

  if (minutos === 0) return horasTexto;

  return t('time.inHoursMinutes', { h: horas, m: minutos });
}
