import { supabase } from '../shared/supabaseClient.js';
import { t, getLang } from './i18n.js';
import { getEventoI18n } from '../shared/eventoI18n.js';
import { toHorizontalEventImage, withVersion } from '../shared/eventoImage.js';
import { getDrivingDistance, formatTiempo } from '../shared/osrmClient.js';
import { calcularDistanciaHaversineKm, calcularTiempoEnVehiculo } from '../shared/utils.js';

const params = new URLSearchParams(window.location.search);
const idEvento = Number(params.get('id'));

const BOLETERIA_BRAND = {
  prticket: {
    label: 'PRticket',
    logo: 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/prtickets.png'
  },
  prtickets: {
    label: 'PRticket',
    logo: 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/prtickets.png'
  },
  ticketera: {
    label: 'Ticketera',
    logo: 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/ticketera.png'
  },
  pietix: {
    label: 'Pietix',
    logo: 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/pietix.png'
  },
};

const loader = document.getElementById('loader');
const nombreEventoEl = document.getElementById('nombreEvento');
const categoriaEventoEl = document.getElementById('categoriaEvento');
const eventoImagenFrameEl = document.getElementById('eventoImagenFrame');
const cuandoTileEl = document.getElementById('cuandoTile');
const cuandoEtiquetaEl = document.getElementById('cuandoEtiqueta');
const cuandoDiaSemanaEl = document.getElementById('cuandoDiaSemana');
const cuandoDiaNumEl = document.getElementById('cuandoDiaNum');
const cuandoMesEl = document.getElementById('cuandoMes');
const precioDesdeEl = document.getElementById('precioDesde');
const precioNotaEl = document.getElementById('precioNota');
const precioBoleteriaEl = document.getElementById('precioBoleteria');
const cuandoHoraEl = document.getElementById('cuandoHora');
const cuandoMasEl = document.getElementById('cuandoMas');
const precioTextoEl = document.getElementById('precioTexto');
const btnComprarBoletosEl = document.getElementById('btnComprarBoletos');
const btnComprarTextoEl = document.getElementById('btnComprarTexto');
const btnCalendarioEventoEl = document.getElementById('btnCalendarioEvento');
const descripcionDestacadaEl = document.getElementById('descripcionDestacada');
const proximasFechasSectionEl = document.getElementById('proximasFechasSection');
const descripcionSectionEl = document.getElementById('descripcionSection');
const descripcionEventoEl = document.getElementById('descripcionEvento');
const toggleDescripcionEventoEl = document.getElementById('toggleDescripcionEvento');
const listaFechasEventoEl = document.getElementById('listaFechasEvento');
const boletosLinksEl = document.getElementById('boletosLinks');
const eventoImagenEl = document.getElementById('eventoImagen');
const eventoImagenBgEl = document.getElementById('eventoImagenBg');
const lugarEventoSectionEl = document.getElementById('lugarEventoSection');
const lugarEventoTextoEl = document.getElementById('lugarEventoTexto');
const direccionEventoTextoEl = document.getElementById('direccionEventoTexto');
const tiempoVehiculoEventoEl = document.getElementById('tiempoVehiculoEvento');
const btnEventoGoogleMapsEl = document.getElementById('btnEventoGoogleMaps');
const btnEventoWazeEl = document.getElementById('btnEventoWaze');
let userCoordsPromise = null;
let tiempoVehiculoRequestId = 0;

function scrollToProximasFechas() {
  if (!proximasFechasSectionEl) return;
  proximasFechasSectionEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function makeHintClickable(node) {
  if (!node) return;
  if (node.dataset.scrollBound === 'true') return;
  node.dataset.scrollBound = 'true';
  node.setAttribute('role', 'button');
  node.setAttribute('tabindex', '0');
  node.classList.add('cursor-pointer', 'underline', 'underline-offset-2', 'hover:text-slate-500');
  node.addEventListener('click', scrollToProximasFechas);
  node.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      scrollToProximasFechas();
    }
  });
}

function scrollToImagenEvento() {
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setTiempoVehiculoEvento(texto = '', visible = true) {
  if (!tiempoVehiculoEventoEl) return;
  if (!visible) {
    tiempoVehiculoEventoEl.classList.add('hidden');
    return;
  }
  tiempoVehiculoEventoEl.innerHTML = `<i class="fas fa-car"></i> ${texto || t('area.noDisponible')}`;
  tiempoVehiculoEventoEl.classList.remove('hidden');
}

function formatearTiempoVehiculoEvento(minutosCrudos = null) {
  const minutos = Number(minutosCrudos);
  if (!Number.isFinite(minutos) || minutos <= 0) return t('area.noDisponible');

  const total = Math.max(1, Math.round(minutos));
  const lang = (getLang?.() || localStorage.getItem('lang') || 'es').toLowerCase().split('-')[0];

  if (lang !== 'es') {
    return `a ${formatTiempo(total * 60)}`;
  }

  if (total < 60) {
    return `a ${total} minuto${total === 1 ? '' : 's'}`;
  }

  const horas = Math.floor(total / 60);
  const minutosRestantes = total % 60;
  const horasTexto = `${horas} hora${horas === 1 ? '' : 's'}`;
  if (!minutosRestantes) return `a ${horasTexto}`;
  return `a ${horasTexto} y ${minutosRestantes} minuto${minutosRestantes === 1 ? '' : 's'}`;
}

// "a 6 min aprox" (español) como en el resto de la app
function tiempoAproxEvento(minutos) {
  const total = Math.max(1, Math.round(Number(minutos)));
  const lang = (getLang?.() || localStorage.getItem('lang') || 'es').toLowerCase().split('-')[0];
  void lang;
  const h = Math.floor(total / 60);
  const m = total % 60;
  const corto = total < 60 ? `${total} min` : (m ? `${h} h ${m} min` : `${h} h`);
  return t('tiempo.aprox', { t: corto });
}

// Fecha corta: "Sáb 28 nov"
const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function fechaLocal(fechaISO = '') {
  const [y, mo, d] = String(fechaISO || '').slice(0, 10).split('-').map(Number);
  if (!y || !mo || !d) return null;
  return new Date(y, mo - 1, d);
}
function fechaCorta(fechaISO = '') {
  const f = fechaLocal(fechaISO);
  if (!f) return '';
  const lang = (getLang?.() || 'es').toLowerCase().split('-')[0];
  if (lang === 'es') return `${DIAS_CORTOS[f.getDay()]} ${f.getDate()} ${MESES_CORTOS[f.getMonth()]}`;
  try { return new Intl.DateTimeFormat(lang, { weekday: 'short', day: 'numeric', month: 'short' }).format(f); }
  catch { return `${DIAS_CORTOS[f.getDay()]} ${f.getDate()} ${MESES_CORTOS[f.getMonth()]}`; }
}
function horaCorta(horaStr = '') {
  const txt = formatearHora(horaStr);
  return txt ? String(txt).replace(/\s*a\.?\s*m\.?$/i, ' AM').replace(/\s*p\.?\s*m\.?$/i, ' PM') : '';
}
function etiquetaDia(fechaISO = '') {
  const f = fechaLocal(fechaISO);
  if (!f) return '';
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const diff = Math.round((f - hoy) / 86400000);
  if (diff === 0) return `<span class="rounded-full bg-green-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">${t('ev.hoy')}</span>`;
  if (diff === 1) return `<span class="rounded-full bg-[#3ea6c4] px-2 py-0.5 text-[10px] font-bold uppercase text-white">${t('ev.manana')}</span>`;
  return '';
}

// Archivo .ics para "Añadir a mi calendario" (duración estimada de 2 horas)
function descargarCalendario({ nombre = 'Evento', fecha = '', hora = '', lugar = '', url = '' }) {
  const f = fechaLocal(fecha);
  if (!f) return;
  const [hh, mm] = String(hora || '20:00').split(':').map((n) => Number(n) || 0);
  const inicio = new Date(f.getFullYear(), f.getMonth(), f.getDate(), hh, mm);
  const fin = new Date(inicio.getTime() + 2 * 3600 * 1000);
  const fmt = (d) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;
  const esc = (s) => String(s || '').replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, ' ');
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Findixi//Eventos//ES', 'BEGIN:VEVENT',
    `UID:findixi-${Date.now()}@findixi.com`,
    `DTSTART;TZID=America/Puerto_Rico:${fmt(inicio)}`,
    `DTEND;TZID=America/Puerto_Rico:${fmt(fin)}`,
    `SUMMARY:${esc(nombre)}`,
    `LOCATION:${esc(lugar)}`,
    `DESCRIPTION:${esc(url ? `Boletos: ${url}` : 'Visto en Findixi')}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${String(nombre).replace(/[^\w\s-]/g, '').trim().slice(0, 40) || 'evento'}.ics`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function mostrarLoader() {
  loader?.classList.remove('hidden');
  loader?.classList.add('flex');
}

function ocultarLoader() {
  loader?.classList.add('hidden');
  loader?.classList.remove('flex');
  // Se apagan las líneas grises de carga (lo que quede vacío se queda vacío).
  document.body.classList.remove('fx-cargando');
  eventoImagenFrameEl?.classList.add('fx-sk-listo');
}

function obtenerCoordenadasUsuario() {
  if (userCoordsPromise) return userCoordsPromise;
  userCoordsPromise = new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });
  return userCoordsPromise;
}

function normalizeText(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizarBoleteriaKey(value = '') {
  return normalizeText(value);
}

function capitalizarPalabra(texto = '') {
  if (!texto) return '';
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

function estilizarFechaExtendida(fechaLocale = '') {
  if (!fechaLocale) return '';
  const [primeraParte, ...resto] = fechaLocale.split(', ');
  const primera = capitalizarPalabra(primeraParte);
  let restoTexto = resto.join(', ');

  if (restoTexto) {
    restoTexto = restoTexto.replace(/ de ([a-záéíóúñ]+)/gi, (_, palabra) => ` de ${capitalizarPalabra(palabra)}`);
    restoTexto = restoTexto.replace(/\sde\s(\d{4})$/i, ' $1');
  }

  return restoTexto ? `${primera}, ${restoTexto}` : primera;
}

function getLocale() {
  const lang = (getLang?.() || localStorage.getItem('lang') || document.documentElement.lang || 'es')
    .toLowerCase()
    .split('-')[0];
  const map = {
    es: 'es-PR',
    en: 'en-US',
    fr: 'fr-FR',
    de: 'de-DE',
    pt: 'pt-PT',
    it: 'it-IT',
    zh: 'zh-CN',
    ko: 'ko-KR',
    ja: 'ja-JP'
  };
  return map[lang] || 'es-PR';
}

function formatearFecha(fechaISO = '') {
  const [year, month, day] = String(fechaISO).split('-').map(Number);
  if ([year, month, day].some((value) => Number.isNaN(value))) return t('area.sinFecha');
  const fecha = new Date(Date.UTC(year, month - 1, day));
  const base = fecha.toLocaleDateString(getLocale(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  });
  return estilizarFechaExtendida(base);
}

function formatearHora(horaStr = '') {
  if (!horaStr) return '';
  const [hourPart, minutePart] = String(horaStr).split(':');
  const hour = Number(hourPart);
  const minute = Number(minutePart);
  if (Number.isNaN(hour) || Number.isNaN(minute)) return '';
  const fecha = new Date(Date.UTC(1970, 0, 1, hour, minute));
  return fecha.toLocaleTimeString(getLocale(), {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZone: 'UTC',
  });
}

function obtenerPartesFecha(fechaISO = '') {
  const completa = formatearFecha(fechaISO);
  if (!completa || completa === t('area.sinFecha')) return null;
  const [weekday, resto] = completa.split(', ');
  return {
    weekday: weekday || completa,
    resto: resto || '',
  };
}

function sortFechas(a, b) {
  const keyA = `${a.fecha || ''} ${a.horainicio || ''}`;
  const keyB = `${b.fecha || ''} ${b.horainicio || ''}`;
  return keyA.localeCompare(keyB);
}

function getPrimarySourceKey(evento, boleterias = []) {
  const direct = normalizarBoleteriaKey(evento?.source || '');
  if (direct) return direct;
  const first = boleterias[0] || {};
  return normalizarBoleteriaKey(first.logo_key || first.source || '');
}

function applyEventImageStyle(sourceKey = '') {
  if (!eventoImagenEl || !eventoImagenBgEl) return;

  const source = normalizarBoleteriaKey(sourceKey);

  eventoImagenBgEl.style.objectFit = 'cover';
  eventoImagenBgEl.style.objectPosition = 'center center';
  eventoImagenBgEl.style.transform = 'scale(1.12)';
  eventoImagenBgEl.style.filter = 'blur(16px)';
  eventoImagenBgEl.style.opacity = '1';

  if (source === 'ticketera') {
    eventoImagenEl.style.objectFit = 'contain';
    eventoImagenEl.style.objectPosition = 'center center';
    eventoImagenEl.style.width = '100%';
    eventoImagenEl.style.height = 'auto';
    eventoImagenEl.style.maxWidth = 'none';
    eventoImagenEl.style.maxHeight = 'none';
    return;
  }

  if (source === 'prticket' || source === 'prtickets') {
    eventoImagenEl.style.objectFit = 'contain';
    eventoImagenEl.style.objectPosition = 'center center';
    eventoImagenEl.style.width = 'auto';
    eventoImagenEl.style.height = '100%';
    eventoImagenEl.style.maxWidth = 'none';
    eventoImagenEl.style.maxHeight = 'none';
    return;
  }

  if (source === 'pietix') {
    eventoImagenEl.style.objectFit = 'contain';
    eventoImagenEl.style.objectPosition = 'center center';
    eventoImagenEl.style.width = '100%';
    eventoImagenEl.style.height = '100%';
    eventoImagenEl.style.maxWidth = '100%';
    eventoImagenEl.style.maxHeight = '100%';
    return;
  }

  // Instagram y eventos sin boletería: el flyer se ve completo, sin cortar.
  // El marco toma la forma de la imagen (de horizontal hasta 4:5 vertical);
  // si es más alta que eso, se ve completa con el fondo borroso a los lados.
  eventoImagenEl.style.objectFit = 'contain';
  eventoImagenEl.style.objectPosition = 'center center';
  eventoImagenEl.style.width = '100%';
  eventoImagenEl.style.height = '100%';
  eventoImagenEl.style.maxWidth = '100%';
  eventoImagenEl.style.maxHeight = '100%';
  ajustarMarcoAImagen();
}

function ajustarMarcoAImagen() {
  if (!eventoImagenFrameEl || !eventoImagenEl) return;
  const aplicar = () => {
    const w = eventoImagenEl.naturalWidth;
    const h = eventoImagenEl.naturalHeight;
    if (!w || !h) return;
    const ratio = Math.min(1.9, Math.max(0.8, w / h));
    eventoImagenFrameEl.style.aspectRatio = String(ratio);
  };
  if (eventoImagenEl.complete) aplicar();
  eventoImagenEl.addEventListener('load', aplicar, { once: true });
}

// Tocar la imagen del evento la abre en grande.
function abrirImagenGrande() {
  const src = eventoImagenEl?.currentSrc || eventoImagenEl?.src || '';
  if (!src || /placehold\.co/.test(src)) return;
  let visor = document.getElementById('eventoImagenVisor');
  if (!visor) {
    visor = document.createElement('div');
    visor.id = 'eventoImagenVisor';
    visor.className = 'fixed inset-0 z-[12000] hidden items-center justify-center bg-black/90 p-3';
    visor.innerHTML = `
      <button type="button" class="absolute right-4 top-3 text-white text-5xl font-extralight leading-none" aria-label="Cerrar imagen">&times;</button>
      <img src="" alt="" class="max-h-[92vh] max-w-full object-contain rounded-lg shadow-2xl" />`;
    const cerrar = () => { visor.classList.add('hidden'); visor.classList.remove('flex'); document.body.style.overflow = ''; };
    visor.addEventListener('click', (e) => { if (e.target === visor || e.target.closest('button')) cerrar(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });
    document.body.appendChild(visor);
  }
  const img = visor.querySelector('img');
  img.src = src;
  img.alt = eventoImagenEl.alt || 'Imagen del evento';
  visor.classList.remove('hidden');
  visor.classList.add('flex');
  document.body.style.overflow = 'hidden';
}

if (eventoImagenFrameEl) {
  eventoImagenFrameEl.style.cursor = 'zoom-in';
  eventoImagenFrameEl.addEventListener('click', (e) => {
    if (e.target.closest('#btnFavoritoEvento')) return;
    abrirImagenGrande();
  });
}

function normalizarMonto(texto = '') {
  const val = String(texto || '').trim();
  if (!val) return '';
  const sinSimbolo = val.replace(/^\s*\$\s*/, '');
  const esNumero = /^[\d,.]+$/.test(sinSimbolo);
  if (!val.startsWith('$') && esNumero) return `$${sinSimbolo}`;
  return val;
}

function costoParaVista(evento = {}) {
  if (evento.gratis) return t('eventos.gratis');
  const costoRaw = evento.costo != null ? String(evento.costo).trim() : '';
  if (!costoRaw) return '';
  const costoConSimbolo = /^[\d,.]+$/.test(costoRaw) && !costoRaw.startsWith('$')
    ? `$${costoRaw}`
    : costoRaw;

  if (costoConSimbolo.toLowerCase().startsWith('desde')) {
    return `desde ${normalizarMonto(costoConSimbolo.replace(/^desde\s*:?/i, '').trim())}`;
  }
  if (costoConSimbolo.toLowerCase().startsWith('costo')) {
    const sinLabel = costoConSimbolo.replace(/^costo\s*:?/i, '').trim();
    return normalizarMonto(sinLabel);
  }
  return normalizarMonto(costoConSimbolo);
}

function construirTextoGps(lugar = '', municipio = '', direccion = '') {
  const lugarLimpio = limpiarLugarMostrado(lugar, municipio, direccion);
  const direccionLimpia = limpiarDireccionMostrada(direccion, municipio, lugarLimpio);
  const partes = [lugarLimpio, municipio, direccionLimpia].map((item) => String(item || '').trim()).filter(Boolean);
  if (!partes.length) return '';
  return `${partes.join(', ')}, Puerto Rico`;
}

function esLugarGenerico(valor = '') {
  const norm = normalizeText(valor).replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ').trim();
  return !norm || ['multiple location', 'multiple locations', 'multiple'].includes(norm);
}

function limpiarLugarMostrado(lugar = '', municipio = '', direccion = '') {
  const lugarTxt = String(lugar || '').trim();
  if (!esLugarGenerico(lugarTxt)) return lugarTxt;
  const direccionTxt = String(direccion || '').trim();
  if (direccionTxt && !esLugarGenerico(direccionTxt)) return direccionTxt;
  return String(municipio || '').trim();
}

function limpiarDireccionMostrada(direccion = '', municipio = '', lugar = '') {
  const direccionTxt = String(direccion || '').trim();
  if (!direccionTxt) return '';
  const norm = normalizeText(direccionTxt);
  if (norm.startsWith('. -') || norm === '.' || norm === '-' || norm.includes('multiple location')) return '';
  const municipioNorm = normalizeText(municipio || '');
  const lugarNorm = normalizeText(lugar || '');
  if (municipioNorm && norm.includes(municipioNorm) && lugarNorm && norm === lugarNorm) return '';
  return direccionTxt;
}

// Coordenadas válidas = números de verdad y dentro de Puerto Rico.
// (Antes un lugar sin coordenadas se leía como 0,0 —en medio del océano— y salían "3 h 40 min".)
function coordsValidasPR(latRaw, lonRaw) {
  if (latRaw == null || lonRaw == null || latRaw === '' || lonRaw === '') return null;
  const lat = Number(latRaw);
  const lon = Number(lonRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < 17.5 || lat > 18.7 || lon < -67.95 || lon > -65.2) return null;
  return { lat, lon };
}

const nombreLugarClave = (v = '') => normalizeText(v).replace(/[^a-z0-9]/g, '');

// Busca dónde queda el lugar del evento, en este orden:
// 1) la lista de lugares de eventos (evento_localidades) si ya tiene coordenadas,
// 2) un comercio de Findixi con ese nombre en el mismo pueblo (ej. "Costanera by Sazón"),
// 3) un lugar turístico de Findixi con ese nombre en el mismo pueblo.
async function resolverCoordenadasEvento(municipioId, lugar, direccion) {
  if (!Number.isFinite(Number(municipioId)) || !lugar) return null;
  const lugarTxt = String(lugar).trim();
  const clave = nombreLugarClave(lugarTxt);
  try {
    const { data } = await supabase
      .from('evento_localidades')
      .select('latitud,longitud,direccion_formateada,nombre')
      .eq('municipio_id', Number(municipioId))
      .ilike('nombre', `%${lugarTxt}%`)
      .limit(5);

    if (Array.isArray(data) && data.length) {
      const conCoords = data.filter((row) => coordsValidasPR(row?.latitud, row?.longitud));
      const direccionNorm = normalizeText(direccion || '');
      const match = conCoords.find((row) => {
        const dirRow = normalizeText(row?.direccion_formateada || '');
        return direccionNorm && dirRow && (dirRow.includes(direccionNorm) || direccionNorm.includes(dirRow));
      }) || conCoords[0];
      const coords = match && coordsValidasPR(match.latitud, match.longitud);
      if (coords) return coords;
    }
  } catch { /* sigue con los otros caminos */ }

  if (clave.length < 4) return null;

  try {
    const { data: comercios } = await supabase
      .from('Comercios')
      .select('nombre,latitud,longitud,activo')
      .eq('idMunicipio', Number(municipioId))
      .ilike('nombre', `%${lugarTxt}%`)
      .limit(10);
    const lista = (comercios || [])
      .filter((c) => coordsValidasPR(c.latitud, c.longitud))
      .sort((a, b) => (nombreLugarClave(b.nombre) === clave) - (nombreLugarClave(a.nombre) === clave) || (b.activo === true) - (a.activo === true));
    if (lista[0]) return coordsValidasPR(lista[0].latitud, lista[0].longitud);
  } catch { /* sigue */ }

  try {
    const { data: lugares } = await supabase
      .from('LugaresTuristicos')
      .select('nombre,latitud,longitud,idMunicipio')
      .eq('activo', true)
      .ilike('nombre', `%${lugarTxt}%`)
      .limit(10);
    const lista = (lugares || [])
      .filter((l) => Number(l.idMunicipio) === Number(municipioId) || l.idMunicipio == null)
      .filter((l) => coordsValidasPR(l.latitud, l.longitud));
    if (lista[0]) return coordsValidasPR(lista[0].latitud, lista[0].longitud);
  } catch { /* sin coordenadas */ }

  return null;
}

async function calcularTiempoVehiculoEvento(destinoLat, destinoLon) {
  const requestId = ++tiempoVehiculoRequestId;
  if (!Number.isFinite(destinoLat) || !Number.isFinite(destinoLon)) {
    setTiempoVehiculoEvento('', false);
    return;
  }

  const origen = await obtenerCoordenadasUsuario();
  if (requestId !== tiempoVehiculoRequestId) return;
  // Sin ubicación de la persona no se muestra la línea del tiempo
  if (!origen || !Number.isFinite(origen.lat) || !Number.isFinite(origen.lon)) {
    setTiempoVehiculoEvento('', false);
    return;
  }

  let minutosEstimados = null;
  const osrm = await getDrivingDistance(
    { lat: origen.lat, lng: origen.lon },
    { lat: destinoLat, lng: destinoLon }
  );

  if (osrm?.duracion != null) {
    minutosEstimados = Math.round(osrm.duracion / 60);
  } else {
    const distanciaKm = calcularDistanciaHaversineKm(origen.lat, origen.lon, destinoLat, destinoLon);
    if (Number.isFinite(distanciaKm) && distanciaKm >= 0) {
      const fallback = calcularTiempoEnVehiculo(distanciaKm);
      minutosEstimados = fallback?.minutos ?? null;
    }
  }

  if (requestId !== tiempoVehiculoRequestId) return;
  if (!Number.isFinite(Number(minutosEstimados)) || Number(minutosEstimados) <= 0) {
    setTiempoVehiculoEvento('', false);
    return;
  }
  setTiempoVehiculoEvento(tiempoAproxEvento(minutosEstimados));
}

async function cargarEvento() {
  if (!Number.isFinite(idEvento) || idEvento <= 0) {
    nombreEventoEl.textContent = 'Evento no encontrado';
    descripcionEventoEl.textContent = 'No se recibió un identificador válido del evento.';
    return;
  }

  mostrarLoader();

  try {
    const selectBase = `
        id,
        nombre,
        descripcion,
        costo,
        gratis,
        categoria,
        imagen,
        enlaceboletos,
        boletos_por_localidad,
        eventos_municipios (
          id,
          municipio_id,
          lugar,
          direccion,
          enlaceboletos,
          eventoFechas (id, fecha, horainicio, mismahora)
        )
      `;
    const selectConSource = `
        id,
        source,
        source_event_id,
        nombre,
        descripcion,
        costo,
        gratis,
        categoria,
        imagen,
        enlaceboletos,
        boletos_por_localidad,
        eventos_municipios (
          id,
          municipio_id,
          lugar,
          direccion,
          enlaceboletos,
          eventoFechas (id, fecha, horainicio, mismahora)
        )
      `;

    let eventoRaw = null;
    let eventoError = null;

    ({ data: eventoRaw, error: eventoError } = await supabase
      .from('eventos')
      .select(selectConSource)
      .eq('id', idEvento)
      .maybeSingle());

    const errorLower = [
      eventoError?.message,
      eventoError?.details,
      eventoError?.hint,
      eventoError?.code
    ]
      .map((v) => String(v || '').toLowerCase())
      .join(' | ');
    const fallbackPorSchema =
      errorLower.includes('source') ||
      errorLower.includes('source_event_id') ||
      errorLower.includes('schema cache') ||
      errorLower.includes('does not exist') ||
      errorLower.includes('could not find');

    if (eventoError && fallbackPorSchema) {
      console.warn('[perfilEvento] Fallback por esquema desactualizado:', eventoError);
      const { data: eventoBase, error: errorBase } = await supabase
        .from('eventos')
        .select(selectBase)
        .eq('id', idEvento)
        .maybeSingle();
      eventoRaw = eventoBase
        ? {
            ...eventoBase,
            source: '',
            source_event_id: '',
          }
        : null;
      eventoError = errorBase;
    }

    if (eventoError || !eventoRaw) {
      throw new Error(eventoError?.message || 'Evento no encontrado');
    }

    const municipioIds = Array.from(new Set(
      (eventoRaw.eventos_municipios || [])
        .map((sede) => Number(sede.municipio_id))
        .filter((value) => Number.isFinite(value) && value > 0)
    ));

    let municipioById = new Map();
    if (municipioIds.length) {
      const { data: municipiosRows } = await supabase
        .from('Municipios')
        .select('id,nombre')
        .in('id', municipioIds);
      municipioById = new Map((municipiosRows || []).map((item) => [Number(item.id), item.nombre || '']));
    }

    const fechas = [];
    for (const sede of eventoRaw.eventos_municipios || []) {
      const municipioNombre = municipioById.get(Number(sede.municipio_id)) || '';
      for (const item of sede.eventoFechas || []) {
        fechas.push({
          id: item.id,
          fecha: item.fecha,
          horainicio: item.horainicio,
          mismahora: item.mismahora ?? false,
          municipio_id: sede.municipio_id,
          municipioNombre,
          lugar: sede.lugar || '',
          direccion: sede.direccion || '',
          enlaceboletos: sede.enlaceboletos || ''
        });
      }
    }

    fechas.sort(sortFechas);

    const { data: categoriaData } = await supabase
      .from('categoriaEventos')
      .select('id,nombre,icono')
      .eq('id', eventoRaw.categoria)
      .maybeSingle();

    const { data: boleteriasData } = await supabase
      .from('eventos_boleterias')
      .select('source,source_display,logo_key,url_evento,prioridad,activo')
      .eq('evento_id', idEvento)
      .eq('activo', true)
      .order('prioridad', { ascending: true });

    const langNorm = (getLang?.() || localStorage.getItem('lang') || 'es').toLowerCase().split('-')[0];

    const eventoNormalizado = {
      ...eventoRaw,
      categoriaNombre: categoriaData?.nombre || '',
      categoriaIcono: categoriaData?.icono || '',
      fechas,
      eventoFechas: fechas,
      municipioIds,
      municipioNombre: municipioIds.length > 1
        ? t('evento.variosMunicipios')
        : (municipioById.get(municipioIds[0]) || ''),
      boleterias: (boleteriasData || []).map((item) => ({ ...item }))
    };

    const evento = langNorm !== 'es'
      ? await getEventoI18n(eventoNormalizado, langNorm).catch(() => eventoNormalizado)
      : eventoNormalizado;

    document.title = `${evento.nombre || 'Evento'} | Findixi`;
    nombreEventoEl.textContent = evento.nombre || 'Evento';

    const iconoCategoria = evento.categoriaIcono ? `<i class="fas ${evento.categoriaIcono}"></i>` : '';
    categoriaEventoEl.innerHTML = evento.categoriaNombre
      ? `<span class="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[14px] font-semibold" style="background:#f4f9fb;border-color:#d7edf3;color:#1e6f86">${iconoCategoria}${evento.categoriaNombre}</span>`
      : '';

    const imagenEvento = withVersion(
      toHorizontalEventImage(evento.imagen) || '',
      evento.id
    );
    eventoImagenEl.src = imagenEvento;
    eventoImagenBgEl.src = imagenEvento;
    eventoImagenEl.alt = evento.nombre || 'Evento';

    const sourceKey = getPrimarySourceKey(evento, evento.boleterias || []);
    applyEventImageStyle(sourceKey);

    const hoyISO = new Date().toISOString().slice(0, 10);
    const proxima = fechas.find((item) => item.fecha >= hoyISO) || fechas[0] || null;
    const fechaKey = (item, idx = 0) => `${item?.id || 0}|${item?.fecha || ''}|${item?.horainicio || ''}|${item?.municipio_id || ''}|${idx}`;
    let selectedFechaKey = proxima ? fechaKey(proxima, fechas.findIndex((it) => it === proxima)) : '';

    const actualizarLugarGpsDesdeFecha = async (fechaItem) => {
      if (!fechaItem) {
        lugarEventoSectionEl.classList.add('hidden');
        return;
      }
      lugarEventoSectionEl.classList.remove('hidden');
      const lugarTexto = limpiarLugarMostrado(fechaItem.lugar, fechaItem.municipioNombre, fechaItem.direccion) || t('area.noDisponible');
      const direccionTexto = limpiarDireccionMostrada(fechaItem.direccion, fechaItem.municipioNombre, lugarTexto);
      lugarEventoTextoEl.textContent = [lugarTexto, fechaItem.municipioNombre && fechaItem.municipioNombre !== lugarTexto ? fechaItem.municipioNombre : '']
        .filter(Boolean).join(' · ');
      direccionEventoTextoEl.textContent = '';
      direccionEventoTextoEl.classList.add('hidden');

      const coords = await resolverCoordenadasEvento(fechaItem.municipio_id, lugarTexto, direccionTexto || fechaItem.direccion);
      if (coords) {
        btnEventoGoogleMapsEl.href = `https://www.google.com/maps?q=${coords.lat},${coords.lon}`;
        btnEventoWazeEl.href = `https://waze.com/ul?ll=${coords.lat},${coords.lon}&navigate=yes`;
        await calcularTiempoVehiculoEvento(coords.lat, coords.lon);
      } else {
        const queryText = construirTextoGps(lugarTexto, fechaItem.municipioNombre, direccionTexto || fechaItem.direccion);
        const encoded = encodeURIComponent(queryText || `${evento.nombre || 'Evento'} Puerto Rico`);
        btnEventoGoogleMapsEl.href = `https://www.google.com/maps/search/?api=1&query=${encoded}`;
        btnEventoWazeEl.href = `https://waze.com/ul?q=${encoded}&navigate=yes`;
        setTiempoVehiculoEvento('', false);
      }
    };

    let fechaSeleccionada = proxima;
    const actualizarBloquePrincipal = async (fechaItem) => {
      fechaSeleccionada = fechaItem;
      if (!fechaItem) {
        cuandoDiaSemanaEl.textContent = '';
        cuandoDiaNumEl.textContent = '';
        cuandoMesEl.textContent = t('area.sinFecha');
        cuandoHoraEl.classList.add('hidden');
        cuandoEtiquetaEl.classList.add('hidden');
        btnCalendarioEventoEl?.classList.add('hidden');
        lugarEventoSectionEl.classList.add('hidden');
        return;
      }
      const etiqueta = etiquetaDia(fechaItem.fecha);
      cuandoEtiquetaEl.innerHTML = etiqueta;
      cuandoEtiquetaEl.classList.toggle('hidden', !etiqueta);
      const f = fechaLocal(fechaItem.fecha);
      const DIAS_LARGOS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
      const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      const langF = (getLang?.() || 'es').toLowerCase().split('-')[0];
      const fmtIdioma = (opts) => { try { return new Intl.DateTimeFormat(langF, opts).format(f); } catch { return ''; } };
      const esEs = langF === 'es';
      cuandoDiaSemanaEl.textContent = f ? (esEs ? DIAS_LARGOS[f.getDay()] : fmtIdioma({ weekday: 'long' })) : '';
      cuandoDiaNumEl.textContent = f ? String(f.getDate()) : '';
      cuandoMesEl.textContent = f ? (esEs ? MESES_LARGOS[f.getMonth()] : fmtIdioma({ month: 'long' })) : t('area.sinFecha');
      const hora = horaCorta(fechaItem.horainicio);
      cuandoHoraEl.innerHTML = hora ? `<i class="far fa-clock"></i>${hora}` : '';
      cuandoHoraEl.classList.toggle('hidden', !hora);
      cuandoHoraEl.classList.toggle('inline-flex', !!hora);
      btnCalendarioEventoEl?.classList.remove('hidden');
      btnCalendarioEventoEl?.classList.add('flex');
      await actualizarLugarGpsDesdeFecha(fechaItem);
    };

    // Varias funciones: "+N fechas" en el cuadro de Cuándo, que baja a la lista
    if (fechas.length > 1) {
      cuandoMasEl.innerHTML = `${t(fechas.length - 1 === 1 ? 'ev.masFecha' : 'ev.masFechas', { n: fechas.length - 1 })} <i class="fas fa-chevron-down text-[10px]"></i>`;
      cuandoMasEl.classList.remove('hidden');
      proximasFechasSectionEl.classList.remove('hidden');
      cuandoTileEl?.addEventListener('click', scrollToProximasFechas);
    } else {
      proximasFechasSectionEl.classList.add('hidden');
    }

    // ---- Sobre el evento: primera oración resaltada, el resto más suave ----
    const limpiarDescripcion = (txt) => String(txt || '')
      .replace(/[￼�​‌‍﻿]/g, '')
      .split(/(?<=[.!?])\s+/)
      .filter((f) => !/accesibilidad \(ada\)|event rules|reglas del evento|ada\/wh/i.test(f))
      .join(' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
    const descripcion = limpiarDescripcion(evento.descripcion);
    if (!descripcion) {
      descripcionSectionEl.classList.add('hidden');
    } else {
      descripcionSectionEl.classList.remove('hidden');
      let oraciones = descripcion.split(/(?<=[.!?])\s+/);
      // Frases de logística ("Este evento se llevará a cabo en la Sala…") van al final, no resaltadas
      const esLogistica = (f) => /se llevar[aá]n? a cabo|evento (solo )?para mayores|mayores de \d+|^evento para/i.test(f);
      const logistica = oraciones.filter(esLogistica);
      oraciones = oraciones.filter((f) => !esLogistica(f)).concat(logistica);
      const primera = oraciones[0] || descripcion;
      const resto = oraciones.slice(1).join(' ').trim();
      descripcionDestacadaEl.textContent = primera;
      descripcionEventoEl.textContent = resto;
      descripcionEventoEl.classList.toggle('hidden', !resto);
      let descripcionExpandida = false;
      const textoBoton = () => descripcionExpandida
        ? 'Leer menos <i class="fas fa-chevron-up text-[11px]"></i>'
        : 'Leer más <i class="fas fa-chevron-down text-[11px]"></i>';
      toggleDescripcionEventoEl.innerHTML = textoBoton();
      requestAnimationFrame(() => {
        const desborda = resto && descripcionEventoEl.scrollHeight > descripcionEventoEl.clientHeight + 2;
        toggleDescripcionEventoEl.classList.toggle('hidden', !desborda);
      });
      toggleDescripcionEventoEl.addEventListener('click', () => {
        descripcionExpandida = !descripcionExpandida;
        descripcionEventoEl.classList.toggle('line-clamp-3', !descripcionExpandida);
        toggleDescripcionEventoEl.innerHTML = textoBoton();
      });
    }

    const renderSelectorFechas = () => {
      if (!fechas.length) {
        listaFechasEventoEl.innerHTML = `<li class="text-center text-slate-500">${t('ev.sinFechas')}</li>`;
        return;
      }

      listaFechasEventoEl.innerHTML = fechas
        .map((item, idx) => {
          const key = fechaKey(item, idx);
          const isActive = key === selectedFechaKey;
          const lugarTxt = limpiarLugarMostrado(item.lugar, item.municipioNombre, item.direccion) || '';
          const lugarLinea = [lugarTxt, item.municipioNombre && item.municipioNombre !== lugarTxt ? item.municipioNombre : ''].filter(Boolean).join(' · ');
          return `
            <li>
              <button type="button" data-fecha-key="${key}"
                class="w-full rounded-xl border px-3 py-2.5 text-left transition ${isActive ? 'border-[#3ea6c4] bg-[#f4f9fb]' : 'border-gray-100 bg-white'}">
                <div class="flex items-center justify-between gap-2">
                  <span class="inline-flex items-center gap-2 text-[16px] font-semibold text-gray-900">${etiquetaDia(item.fecha)}${fechaCorta(item.fecha) || t('area.sinFecha')}</span>
                  <span class="text-[15px] font-semibold text-gray-700">${horaCorta(item.horainicio)}</span>
                </div>
                ${lugarLinea ? `<div class="mt-0.5 text-[13px] text-[#3ea6c4] truncate"><i class="fa-solid fa-map-pin mr-1"></i>${lugarLinea}</div>` : ''}
              </button>
            </li>`;
        })
        .join('');

      listaFechasEventoEl.querySelectorAll('button[data-fecha-key]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const key = btn.getAttribute('data-fecha-key');
          if (!key) return;
          selectedFechaKey = key;
          const index = fechas.findIndex((item, idx) => fechaKey(item, idx) === key);
          const fechaSeleccionada = index >= 0 ? fechas[index] : null;
          await actualizarBloquePrincipal(fechaSeleccionada);
          scrollToImagenEvento();
          renderSelectorFechas();
        });
      });
    };

    await actualizarBloquePrincipal(proxima);
    renderSelectorFechas();

    const precioBoletos = costoParaVista(evento);
    const esGratis = evento.gratis === true || /gratis/i.test(String(precioBoletos || ''));
    // Bloque BOLETOS con la misma forma que el de FECHA
    const montoMatch = String(precioBoletos || '').match(/\$?\s*([\d,]+)(?:\.(\d{1,2}))?/);
    const grande = 'text-[44px] font-extrabold leading-none';
    if (esGratis) {
      precioDesdeEl.textContent = t('ev.entrada');
      precioTextoEl.textContent = t('ev.gratis');
      precioTextoEl.className = `${grande} text-green-700 text-[38px]`;
      precioNotaEl.textContent = '';
      precioNotaEl.classList.add('hidden');
    } else if (precioBoletos && montoMatch) {
      precioDesdeEl.textContent = /desde/i.test(precioBoletos) ? t('ev.desde') : t('ev.precio');
      const centavos = montoMatch[2] ? montoMatch[2].padEnd(2, '0') : '';
      precioTextoEl.innerHTML = `$${montoMatch[1]}${centavos && centavos !== '00' ? `<span class="text-[24px] align-top">.${centavos}</span>` : ''}`;
      precioTextoEl.className = `${grande} text-gray-900`;
      precioNotaEl.textContent = t('ev.porBoleto');
      precioNotaEl.classList.remove('hidden');
    } else if (precioBoletos) {
      precioDesdeEl.textContent = t('ev.precio');
      precioTextoEl.textContent = precioBoletos;
      precioTextoEl.className = 'text-[20px] font-bold leading-tight text-gray-900';
      precioNotaEl.textContent = '';
      precioNotaEl.classList.add('hidden');
    } else {
      precioDesdeEl.textContent = t('ev.precio');
      precioTextoEl.textContent = t('ev.noConfirmado');
      precioTextoEl.className = 'text-[20px] font-bold leading-tight text-gray-400';
      precioNotaEl.textContent = '';
      precioNotaEl.classList.add('hidden');
    }

    const boleterias = (evento.boleterias || []).filter((item) => item.url_evento);
    if (!boleterias.length && evento.enlaceboletos) {
      boleterias.push({
        source: sourceKey || 'boleteria',
        source_display: 'Boletería',
        logo_key: sourceKey || 'boleteria',
        url_evento: evento.enlaceboletos,
      });
    }

    // Instagram no vende boletos: sale con su logo y la @cuenta, pero no en el botón de comprar
    const deCompra = boleterias.filter((b) => normalizarBoleteriaKey(b.logo_key || b.source || '') !== 'instagram');
    if (!boleterias.length) {
      btnComprarBoletosEl.classList.add('hidden');
      precioBoleteriaEl.classList.add('hidden');
    } else {
      if (deCompra.length) btnComprarBoletosEl.href = deCompra[0].url_evento;
      else btnComprarBoletosEl.classList.add('hidden');
      btnComprarTextoEl.textContent = esGratis ? t('ev.reservar') : t('ev.comprarBoletos');
      if (deCompra.length) {
        btnComprarBoletosEl.classList.remove('hidden');
        btnComprarBoletosEl.classList.add('flex');
      }
      precioBoleteriaEl.innerHTML = boleterias
        .map((item) => {
          const key = normalizarBoleteriaKey(item.logo_key || item.source || '');
          const brand = BOLETERIA_BRAND[key];
          const label = item.source_display || brand?.label || item.source || 'Boletería';
          const limpio = String(label).replace(/[<>&"]/g, '');
          const logo = key === 'instagram'
            ? `<span class="inline-flex items-center gap-1 text-[13px] font-semibold text-[#c13584]"><i class="fa-brands fa-instagram text-[15px]" aria-hidden="true"></i>${limpio}</span>`
            : brand?.logo
              ? `<img src="${brand.logo}" alt="${limpio}" class="h-4 w-auto object-contain" loading="lazy" />`
              : `<span class="text-[13px] font-semibold text-gray-600">${limpio}</span>`;
          // Instagram abre el perfil de la cuenta, no la publicación
          const cuentaIg = key === 'instagram' ? String(item.source_display || '').replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, '') : '';
          const href = cuentaIg ? `https://www.instagram.com/${cuentaIg}/` : item.url_evento;
          return `<a href="${href}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center" aria-label="${limpio}">${logo}</a>`;
        })
        .join('<span class="text-gray-300">·</span>');
      precioBoleteriaEl.classList.remove('hidden');
      precioBoleteriaEl.classList.add('inline-flex');
    }

    btnCalendarioEventoEl?.addEventListener('click', () => {
      const f = fechaSeleccionada || proxima;
      if (!f) return;
      descargarCalendario({
        nombre: evento.nombre,
        fecha: f.fecha,
        hora: String(f.horainicio || '').slice(0, 5),
        lugar: [limpiarLugarMostrado(f.lugar, f.municipioNombre, f.direccion), f.municipioNombre, 'Puerto Rico'].filter(Boolean).join(', '),
        url: deCompra[0]?.url_evento || boleterias[0]?.url_evento || '',
      });
    });

    // Para comer cerca del lugar del evento
    (async () => {
      const f = proxima;
      if (!f) return;
      const coords = await resolverCoordenadasEvento(
        f.municipio_id,
        limpiarLugarMostrado(f.lugar, f.municipioNombre, f.direccion),
        f.direccion
      );
      if (!coords) return;
      try {
        const { mostrarCercanosComida } = await import('./cercanosComida.js');
        await mostrarCercanosComida({ id: -1, latitud: coords.lat, longitud: coords.lon, nombre: evento.nombre });
      } catch (err) {
        console.warn('No se pudieron cargar restaurantes cercanos:', err);
      }
    })();
  } catch (error) {
    console.error('Error cargando perfil de evento:', error);
    nombreEventoEl.textContent = t('ev.noCargar');
    descripcionEventoEl.textContent = 'Intenta nuevamente en unos segundos.';
    listaFechasEventoEl.innerHTML = '';
    boletosLinksEl.innerHTML = '';
  } finally {
    ocultarLoader();
  }
}

document.addEventListener('DOMContentLoaded', cargarEvento);
