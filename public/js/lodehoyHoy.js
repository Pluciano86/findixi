// public/js/lodehoyHoy.js
// "Lo de Hoy" se llena solo: eventos de hoy (y los próximos días si hoy hay pocos),
// las playas con mejor mar ahora mismo (mezclando costas) y comercios abiertos en este momento.
// Las publicaciones de los comercios (lodehoy.js) salen arriba solo cuando existen.
import { supabase } from '../shared/supabaseClient.js';
import { t, getLang } from './i18n.js';
import { formatearHora } from '../shared/eventDateFormat.js';
import { crearTarjetaPlaya, pintarEstadoTarjeta } from './tarjetaPlaya.js';
import { resumirPlayas, evaluarActividad } from './estadoPlaya.js';
import { evaluarHorarioActual, formato12Horas } from '../shared/pkg/perfil/comercio.js';
import { ubicacionSinPreguntar } from './carruselComercios.js';
import { calcularDistanciaHaversineKm } from '../shared/utils.js';
import { fotoPequena } from './carruselUtil.js';
import { corazonEvento } from './guardarEvento.js';
import { aplicarEstiloImagenTarjeta } from './eventoImagenTarjeta.js';
import { toHorizontalEventImage } from '../shared/eventoImage.js';

const ZONA = 'America/Puerto_Rico';
const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text != null) n.textContent = text;
  return n;
}

function locale() {
  const l = getLang();
  return l === 'es' ? 'es-PR' : l;
}

function fechaISO(diasMas = 0) {
  return new Date(Date.now() + diasMas * 864e5).toLocaleDateString('en-CA', { timeZone: ZONA });
}

function ahoraPR() {
  const p = new Date(new Date().toLocaleString('en-US', { timeZone: ZONA }));
  return { dia: p.getDay(), hora: p.toTimeString().slice(0, 5) };
}

function urlSegura(u) {
  try {
    const url = new URL(String(u || ''), location.origin);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch { return null; }
}

/* ---------- Filtro de lugar (municipio o área) ---------- */
const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const geo = { municipios: [], areas: [] };
let lugar = (() => { try { return JSON.parse(localStorage.getItem('lodehoyLugar') || 'null'); } catch { return null; } })();

async function cargarGeo() {
  const [m, a] = await Promise.all([
    supabase.from('Municipios').select('*').order('nombre'),
    supabase.from('Area').select('*'),
  ]);
  geo.municipios = (m.data || []).map((x) => ({ ...x, n: norm(x.nombre) }));
  geo.areas = (a.data || []).map((x) => ({ id: x.idArea ?? x.id, nombre: x.nombre_es || x.nombre }))
    .filter((x) => x.id != null && x.nombre).sort((x, y) => x.nombre.localeCompare(y.nombre));
}

// Nombres (normalizados) de los municipios que entran en el filtro; null = toda la isla
function municipiosFiltro() {
  if (!lugar) return null;
  if (lugar.tipo === 'municipio') return new Set([norm(lugar.nombre)]);
  return new Set(geo.municipios.filter((m) => String(m.idArea) === String(lugar.id)).map((m) => m.n));
}
const entra = (municipio) => { const f = municipiosFiltro(); return !f || f.has(norm(municipio)); };
function nombreLugar() { return lugar?.nombre || ''; }

function centroMunicipio(nombre) {
  const m = geo.municipios.find((x) => x.n === norm(nombre));
  const lat = Number(m?.latitud ?? m?.lat), lon = Number(m?.longitud ?? m?.lng ?? m?.lon);
  return Number.isFinite(lat) && Number.isFinite(lon) && lat ? { lat, lon } : null;
}

function pintarSelectorLugar(alCambiar) {
  const sel = $('hoyLugar');
  if (!sel) return;
  sel.replaceChildren();
  const op = (value, text) => { const o = el('option', null, text); o.value = value; return o; };
  sel.append(op('', t('hoy.todaLaIsla')));
  const ga = el('optgroup'); ga.label = t('hoy.areas');
  geo.areas.forEach((a) => ga.append(op(`area:${a.id}`, a.nombre)));
  const gm = el('optgroup'); gm.label = t('hoy.municipios');
  geo.municipios.forEach((m) => gm.append(op(`municipio:${m.id}`, m.nombre)));
  if (geo.areas.length) sel.append(ga);
  sel.append(gm);
  sel.value = lugar ? `${lugar.tipo}:${lugar.id}` : '';
  if (sel.value === '' && lugar) lugar = null;
  sel.onchange = () => {
    const [tipo, id] = sel.value.split(':');
    const fuente = tipo === 'area' ? geo.areas : geo.municipios;
    const x = fuente.find((f) => String(f.id) === id);
    lugar = x ? { tipo, id: x.id, nombre: x.nombre } : null;
    try { localStorage.setItem('lodehoyLugar', JSON.stringify(lugar)); } catch { /* sin almacenamiento */ }
    alCambiar();
  };
}

/* ---------- Tarjeta grande que se desliza; las filas de abajo siguen a la que se ve ---------- */
function carruselConFilas(cont, items, grande, fila, maxGrandes = 8) {
  const grandes = items.slice(0, maxGrandes);
  const pista = el('div', 'hoy-scroller flex gap-3 overflow-x-auto');
  pista.style.scrollSnapType = 'x mandatory';
  grandes.forEach((it) => {
    const g = grande(it);
    g.classList.add('flex-shrink-0');
    g.style.width = '100%';
    g.style.scrollSnapAlign = 'start';
    pista.append(g);
  });
  cont.append(pista);
  const puntos = el('div', 'flex justify-center gap-[5px] mt-2');
  if (grandes.length > 1) {
    grandes.forEach(() => puntos.append(el('span', 'h-[6px] rounded-full transition-all')));
    cont.append(puntos);
  }
  const filas = el('div', 'flex flex-col gap-[10px] mt-[10px]');
  cont.append(filas);
  let actual = -1;
  const pintar = (k) => {
    if (k === actual) return;
    actual = k;
    [...puntos.children].forEach((p, i) => { p.className = `h-[6px] rounded-full transition-all ${i === k ? 'w-4 bg-[#023047]' : 'w-[6px] bg-[#c5d3dc]'}`; });
    filas.replaceChildren(...items.slice(k + 1, k + 4).map(fila));
  };
  pista.addEventListener('scroll', () => pintar(Math.round(pista.scrollLeft / Math.max(1, pista.clientWidth + 12))), { passive: true });
  pintar(0);
}

/* ---------- Encabezado ---------- */
function pintarEncabezado() {
  const fecha = new Date().toLocaleDateString(locale(), { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' });
  const f = $('hoyFecha');
  if (f) f.textContent = fecha;
}

/* ---------- Eventos ---------- */
let eventosCache = null;

async function cargarEventos() {
  // Los datos de la foto (fuente, enfoque) son para enseñarla igual que en el listado de eventos.
  const consulta = (camposEvento) => supabase
    .from('eventoFechas')
    .select(`fecha, horainicio, eventos_municipios(lugar, municipio_id, enlaceboletos, eventos(${camposEvento}))`)
    .gte('fecha', fechaISO(0))
    .lte('fecha', fechaISO(6))
    .order('fecha', { ascending: true })
    .order('horainicio', { ascending: true })
    .limit(150);
  let { data, error } = await consulta('id, nombre, imagen, activo, source, source_event_id, image_crop_mode, image_focus_x, image_focus_y, image_zoom');
  if (error) ({ data, error } = await consulta('id, nombre, imagen, activo'));
  if (error) throw error;
  const ids = [...new Set((data || []).map((f) => f.eventos_municipios?.municipio_id).filter(Boolean))];
  const { data: muns } = ids.length
    ? await supabase.from('Municipios').select('id, nombre').in('id', ids)
    : { data: [] };
  const nombreMun = new Map((muns || []).map((m) => [m.id, m.nombre]));
  const vistos = new Set();
  return (data || [])
    // Eventos en la isla (los virtuales/"online" no)
    .filter((f) => f.eventos_municipios?.eventos?.activo && !/online/i.test(`${f.eventos_municipios.lugar} ${f.eventos_municipios.eventos.nombre}`))
    .map((f) => ({
      id: f.eventos_municipios.eventos.id,
      nombre: f.eventos_municipios.eventos.nombre,
      imagen: f.eventos_municipios.eventos.imagen,
      foto: f.eventos_municipios.eventos,
      lugar: f.eventos_municipios.lugar,
      municipio: nombreMun.get(f.eventos_municipios.municipio_id) || '',
      boletos: urlSegura(f.eventos_municipios.enlaceboletos),
      fecha: f.fecha,
      hora: f.horainicio && !String(f.horainicio).startsWith('00:00') ? formatearHora(f.horainicio) : '',
      hora24: f.horainicio && !String(f.horainicio).startsWith('00:00') ? String(f.horainicio) : '',
    }))
    // Un mismo evento sale una sola vez (el día más cercano)
    .filter((e) => (vistos.has(e.id) ? false : (vistos.add(e.id), true)));
}

function etiquetaDia(fecha) {
  if (fecha === fechaISO(0)) return t('hoy.hoy');
  if (fecha === fechaISO(1)) return t('hoy.manana');
  return new Date(`${fecha}T12:00:00`).toLocaleDateString(locale(), { weekday: 'long' });
}

function filaEvento(e) {
  const a = el('a', 'flex gap-3 items-center bg-white rounded-2xl p-2 border border-[#e3eaef]');
  a.href = `perfilEvento.html?id=${encodeURIComponent(e.id)}`;
  if (e.imagen) {
    const img = el('img', 'w-[84px] h-[60px] object-cover rounded-xl flex-shrink-0');
    img.src = e.imagen; img.alt = ''; img.loading = 'lazy';
    img.onerror = () => img.replaceWith(cajaFecha(e.fecha));
    a.append(img);
  } else {
    a.append(cajaFecha(e.fecha));
  }
  const txt = el('span', 'flex flex-col min-w-0');
  txt.append(el('strong', 'text-[16px] font-semibold leading-tight truncate text-[#0f2a3a]', e.nombre));
  const det = [etiquetaDia(e.fecha), e.hora, e.municipio].filter(Boolean).join(' · ');
  txt.append(el('span', 'text-[13px] text-[#52677a] truncate', det.charAt(0).toUpperCase() + det.slice(1)));
  a.append(txt);
  return a;
}

function cajaFecha(fecha) {
  const d = new Date(`${fecha}T12:00:00`);
  const caja = el('span', 'w-[84px] h-[60px] rounded-xl flex-shrink-0 bg-[#ffe8d1] text-[#c2570c] flex flex-col items-center justify-center font-semibold leading-tight');
  caja.append(el('span', 'text-[12px] uppercase', d.toLocaleDateString(locale(), { weekday: 'short' }).replace('.', '')));
  caja.append(el('span', 'text-[20px]', String(d.getDate())));
  return caja;
}

function tarjetaEventoGrande(e) {
  const art = el('article', 'bg-white rounded-[18px] overflow-hidden shadow-[0_10px_24px_-18px_rgba(2,48,71,0.55)]');
  const foto = el('a', 'relative block');
  foto.href = `perfilEvento.html?id=${encodeURIComponent(e.id)}`;
  if (e.imagen) {
    // Igual que la tarjeta del listado de eventos: marco 7:4 con fondo borroso,
    // y los flyers verticales o cuadrados (como los de Instagram) se ven completos.
    const url = toHorizontalEventImage(e.imagen) || e.imagen;
    const marco = el('div', 'w-full overflow-hidden bg-gray-200 relative');
    marco.dataset.eventImageFrame = 'true';
    marco.style.aspectRatio = '7 / 4';
    const fondo = el('img', 'absolute inset-0 w-full h-full object-cover blur-xl scale-110');
    fondo.dataset.eventBgImage = 'true';
    fondo.src = url; fondo.alt = ''; fondo.setAttribute('aria-hidden', 'true');
    const caja = el('div', 'relative z-10 w-full h-full flex items-center justify-center overflow-hidden');
    const img = el('img', 'w-full h-full object-cover');
    img.dataset.eventMainImage = 'true';
    img.src = url; img.alt = e.nombre;
    img.onerror = () => marco.remove();
    caja.append(img);
    marco.append(fondo, caja);
    foto.append(marco);
    aplicarEstiloImagenTarjeta(foto, url, { ...e.foto, nombre: e.nombre });
  }
  const badge = el('span', 'absolute z-20 left-3 top-3 bg-[#023047] text-white rounded-[10px] px-[10px] py-[6px] text-[13px] font-semibold leading-tight text-center');
  badge.append(el('span', 'block', t('hoy.hoyBadge')));
  if (e.hora) badge.append(el('span', 'block text-[18px]', e.hora));
  if (e.imagen) foto.append(badge);
  art.classList.add('relative');
  art.append(foto, corazonEvento(e.id, { fecha: e.fecha }));
  const cuerpo = el('div', 'px-4 pt-3 pb-4');
  if (!e.imagen) cuerpo.append(el('p', 'text-[13px] font-semibold text-[#c2570c] uppercase', [t('hoy.hoyBadge'), e.hora].filter(Boolean).join(' · ')));
  cuerpo.append(el('h3', 'text-[20px] font-semibold leading-tight text-[#0f2a3a]', e.nombre));
  cuerpo.append(el('p', 'mt-1 text-[14px] text-[#52677a]', [e.lugar, e.municipio].filter(Boolean).join(' · ')));
  const botones = el('div', 'flex gap-2 mt-3');
  if (e.boletos) {
    const b = el('a', 'flex-1 text-center bg-[#fb8500] text-white rounded-full py-[11px] text-[15px] font-semibold', t('pv.boletos'));
    b.href = e.boletos; b.target = '_blank'; b.rel = 'noopener';
    botones.append(b);
  }
  const ver = el('a', 'flex-1 text-center bg-[#eef3f6] text-[#023047] rounded-full py-[11px] text-[15px] font-medium', t('hoy.verEvento'));
  ver.href = `perfilEvento.html?id=${encodeURIComponent(e.id)}`;
  botones.append(ver);
  cuerpo.append(botones);
  art.append(cuerpo);
  return art;
}

function minutosDe(hora24) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(hora24 || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Hoy: primero lo que empieza más pronto; a la misma hora, lo más cerca. Lo que empezó hace más de 2 horas va al final.
function ordenarEventosHoy(lista, ref) {
  const { hora } = ahoraPR();
  const ahora = minutosDe(hora);
  return lista
    .map((e) => {
      const ini = minutosDe(e.hora24);
      const c = ref ? centroMunicipio(e.municipio) : null;
      const km = c ? calcularDistanciaHaversineKm(ref.lat, ref.lon, c.lat, c.lon) : null;
      return { e, ini, km, paso: ini != null && ini < ahora - 120 };
    })
    .sort((a, b) => (a.paso - b.paso)
      || (Math.floor((a.ini ?? 1439) / 60) - Math.floor((b.ini ?? 1439) / 60))
      || ((a.km ?? 1e9) - (b.km ?? 1e9))
      || ((a.ini ?? 1439) - (b.ini ?? 1439)))
    .map((x) => x.e);
}

function pintarEventos(todos, ref) {
  const sec = $('hoyEventos');
  const cont = $('hoyEventosContenido');
  if (!sec || !cont) return;
  cont.replaceChildren();
  const lista = todos.filter((e) => entra(e.municipio));
  sec.classList.remove('hidden');
  const hoy = ordenarEventosHoy(lista.filter((e) => e.fecha === fechaISO(0)), ref);
  const luego = lista.filter((e) => e.fecha !== fechaISO(0));
  if (hoy.length) {
    carruselConFilas(cont, hoy, tarjetaEventoGrande, filaEvento);
  } else {
    cont.append(el('p', 'mt-2 text-[14px] text-[#52677a]', lugar ? t('hoy.sinEventosHoyEn', { lugar: nombreLugar() }) : t('hoy.sinEventosHoy')));
  }
  // Si hoy hay pocos, se enseñan los que vienen
  const proximos = luego.slice(0, hoy.length >= 4 ? 2 : 4);
  if (proximos.length) {
    const titulo = proximos.every((e) => e.fecha === fechaISO(1)) ? t('hoy.yManana') : t('hoy.proximos');
    cont.append(el('p', 'mt-5 mb-2 text-[13px] tracking-[1.2px] uppercase text-[#52677a] font-medium', titulo));
    const filas = el('div', 'flex flex-col gap-[10px]');
    proximos.forEach((e) => filas.append(filaEvento(e)));
    cont.append(filas);
  }
}

/* ---------- Playas ---------- */
let playasCache = null;
async function cargarPlayas() {
  if (!playasCache) {
    const { data, error } = await supabase.from('playas').select('*').or('activo.is.null,activo.eq.true');
    if (error) throw error;
    playasCache = data || [];
  }
  // Solo playas con foto de verdad (Lo de Hoy entra por los ojos)
  const conFoto = (p) => /^https?:\/\//.test(String(p.imagen || '')) && !/NoDispon/i.test(String(p.imagen));
  const todas = playasCache.filter((p) => !p.bote && conFoto(p) && Number.isFinite(Number(p.latitud)) && Number.isFinite(Number(p.longitud)));
  const enLugar = todas.filter((p) => entra(p.municipio));
  const lista = enLugar.length ? enLugar : todas;
  // Candidatas: con foto primero, mezcladas, hasta 12 por costa
  const porCosta = new Map();
  lista.sort(() => Math.random() - 0.5).sort((a, b) => (b.imagen ? 1 : 0) - (a.imagen ? 1 : 0));
  for (const p of lista) {
    const c = p.costa || 'otra';
    const arr = porCosta.get(c) || [];
    if (arr.length < 12) arr.push(p);
    porCosta.set(c, arr);
  }
  const candidatas = [...porCosta.values()].flat();
  const estados = await resumirPlayas(candidatas);
  const buenas = candidatas
    .map((p) => {
      const e = estados.get(p.id);
      if (!e?.mar || e.tiempo?.lluviaAhora || (e.avisos || []).some((a) => a.agua || a.nivel >= 3)) return null;
      const nadar = evaluarActividad(p, 'nadar', e);
      if (nadar.estado !== 'buena') return null;
      // Por recomendación (mar y tiempo), no por cercanía
      return { p, e, puntos: (p.imagen ? 2 : 0) - (e.mar.pies || 0) - ((e.tiempo?.probLluvia ?? 0) / 50) };
    })
    .filter(Boolean)
    .sort((a, b) => b.puntos - a.puntos);
  // Una por costa primero, luego las demás: máximo 6
  const elegidas = [];
  const costas = new Set();
  for (const b of buenas) if (!costas.has(b.p.costa) && elegidas.length < 6) { costas.add(b.p.costa); elegidas.push(b); }
  for (const b of buenas) if (!elegidas.includes(b) && elegidas.length < 6) elegidas.push(b);
  if (elegidas.length) {
    const { data: portadas } = await supabase
      .from('imagenesPlayas').select('imagen, idPlaya').eq('portada', true).in('idPlaya', elegidas.map((b) => b.p.id));
    for (const b of elegidas) b.p.portada = portadas?.find((i) => i.idPlaya === b.p.id)?.imagen || null;
  }
  elegidas.fueraDelLugar = Boolean(lugar) && !enLugar.length;
  if (lugar && enLugar.length && !elegidas.length) return cargarPlayasIsla();
  return elegidas;
}

// Si en el lugar escogido no hay playas buenas ahora, se enseñan las mejores de la isla
async function cargarPlayasIsla() {
  const guardado = lugar;
  lugar = null;
  try { const r = await cargarPlayas(); r.fueraDelLugar = true; return r; } finally { lugar = guardado; }
}

function pintarPlayas(elegidas) {
  const sec = $('hoyPlayas');
  const cont = $('hoyPlayasLista');
  if (!sec || !cont) return;
  cont.replaceChildren();
  if (!elegidas.length) { sec.classList.add('hidden'); return; }
  sec.classList.remove('hidden');
  const hora = new Date().toLocaleTimeString(locale(), { timeZone: ZONA, hour: 'numeric', minute: '2-digit' });
  const sub = $('hoyPlayasSub');
  if (sub) sub.textContent = elegidas.fueraDelLugar ? t('hoy.playasFuera', { lugar: nombreLugar() }) : t('hoy.playasSub', { hora });
  for (const { p, e } of elegidas) {
    const card = crearTarjetaPlaya(p);
    card.classList.add('flex-shrink-0');
    card.style.width = '250px';
    card.style.scrollSnapAlign = 'start';
    pintarEstadoTarjeta(card, p, e);
    cont.append(card);
  }
  // Temperatura del encabezado: la de las playas buenas
  const temps = elegidas.map((b) => b.e.tiempo?.temp).filter(Number.isFinite);
  const chip = $('hoyChipTemp');
  if (chip && temps.length) {
    chip.querySelector('span').textContent = t('hoy.chipTemp', { temp: Math.round(temps.reduce((s, x) => s + x, 0) / temps.length) });
    chip.classList.remove('hidden');
  }
  const chipMar = $('hoyChipMar');
  if (chipMar) {
    chipMar.querySelector('span').textContent = t('hoy.chipPlayas', { n: elegidas.length });
    chipMar.classList.remove('hidden');
  }
}

/* ---------- Comercios abiertos ---------- */
let abiertosCache = null;
async function cargarAbiertos() {
  const { dia, hora } = ahoraPR();
  // Solo los comercios activos (verificados): de los otros no sabemos el horario real
  const { data: cs, error: e1 } = await supabase
    .from('Comercios')
    .select('id, nombre, nombreSucursal, municipio, portada, logo, latitud, longitud, activo')
    .eq('activo', true)
    .limit(1000);
  if (e1) throw e1;
  if (!cs?.length) return [];
  const ids = cs.map((c) => c.id);
  const [{ data: hs, error }, { data: rel }, { data: cats }] = await Promise.all([
    supabase.from('Horarios').select('idComercio, diaSemana, apertura, cierre, cerrado')
      .in('idComercio', ids).in('diaSemana', [dia, (dia + 6) % 7]).eq('cerrado', false).limit(5000),
    supabase.from('ComercioCategorias').select('idComercio, idCategoria').in('idComercio', ids),
    supabase.from('Categorias').select('*'),
  ]);
  if (error) throw error;
  const porComercio = new Map();
  for (const h of hs || []) {
    const arr = porComercio.get(h.idComercio) || [];
    arr.push(h);
    porComercio.set(h.idComercio, arr);
  }
  const cierre = new Map();
  for (const [id, hor] of porComercio) {
    const estado = evaluarHorarioActual(hor, dia, hora);
    if (estado.abierto) cierre.set(id, estado.cierreHoy || estado.horarioAyer?.cierre || null);
  }
  const catActiva = new Map((cats || []).filter((c) => c.activa !== false).map((c) => [c.id, c]));
  const catsDe = new Map();
  for (const r of rel || []) {
    if (!catActiva.has(r.idCategoria)) continue;
    const arr = catsDe.get(r.idComercio) || [];
    arr.push(r.idCategoria);
    catsDe.set(r.idComercio, arr);
  }
  abiertosCache = { categorias: catActiva };
  return cs.filter((c) => cierre.has(c.id)).map((c) => ({ ...c, cierre: cierre.get(c.id), cats: catsDe.get(c.id) || [] }));
}

let categoriaAbierto = null;
function pintarAbiertos(todos, ref) {
  const sec = $('hoyAbierto');
  const cont = $('hoyAbiertoContenido');
  if (!sec || !cont) return;
  cont.replaceChildren();
  const enLugar = todos.filter((c) => entra(c.municipio));
  if (!todos.length) { sec.classList.add('hidden'); return; }
  sec.classList.remove('hidden');
  if (!enLugar.length) {
    cont.append(el('p', 'mt-2 text-[14px] text-[#52677a]', t('hoy.nadaAbiertoEn', { lugar: nombreLugar() })));
    return;
  }
  // Chips: solo las categorías que tienen algo abierto, la que más tiene primero
  const conteo = new Map();
  enLugar.forEach((c) => c.cats.forEach((id) => conteo.set(id, (conteo.get(id) || 0) + 1)));
  const catIds = [...conteo.keys()].sort((a, b) => conteo.get(b) - conteo.get(a));
  if (categoriaAbierto != null && !conteo.has(categoriaAbierto)) categoriaAbierto = null;
  const lang = getLang();
  const nombreCat = (id) => { const c = abiertosCache?.categorias.get(id); return c?.[`nombre_${lang}`] || c?.nombre_es || c?.nombre || ''; };
  const chips = el('div', 'hoy-scroller flex gap-2 overflow-x-auto pb-1 mb-3');
  const chip = (id, texto) => {
    const b = el('button', `flex-shrink-0 rounded-full px-[14px] py-[7px] text-[14px] font-medium border ${categoriaAbierto === id ? 'bg-[#023047] text-white border-[#023047]' : 'bg-white text-[#023047] border-[#dde6ec]'}`, texto);
    b.type = 'button';
    b.onclick = () => { categoriaAbierto = id; pintarAbiertos(todos, ref); };
    return b;
  };
  chips.append(chip(null, t('hoy.todas')));
  catIds.forEach((id) => chips.append(chip(id, nombreCat(id))));
  if (catIds.length > 1) cont.append(chips);

  const km = (c) => (ref && Number.isFinite(Number(c.latitud)) ? calcularDistanciaHaversineKm(ref.lat, ref.lon, Number(c.latitud), Number(c.longitud)) : null);
  const lista = enLugar
    .filter((c) => categoriaAbierto == null || c.cats.includes(categoriaAbierto))
    .map((c) => ({ ...c, km: km(c), azar: Math.random() }))
    .sort((a, b) => (ref ? (a.km ?? 1e9) - (b.km ?? 1e9) : 0) || (b.portada ? 1 : 0) - (a.portada ? 1 : 0) || a.azar - b.azar);
  // Las de foto van como tarjeta grande; las demás solo en filas
  const ordenada = [...lista.filter((c) => c.portada), ...lista.filter((c) => !c.portada)];

  const nombre = (c) => [c.nombre, c.nombreSucursal].filter(Boolean).join(' · ');
  const perfil = (c) => `perfilComercio.html?id=${encodeURIComponent(c.id)}`;
  const grande = (c) => {
    const art = el('a', 'block relative rounded-[18px] overflow-hidden h-[230px] shadow-[0_10px_24px_-18px_rgba(2,48,71,0.55)] bg-[#023047]');
    art.href = perfil(c);
    if (c.portada) {
      const img = el('img', 'absolute inset-0 w-full h-full object-cover');
      img.src = fotoPequena(c.portada, 800, 70); img.alt = nombre(c); img.loading = 'lazy';
      img.onerror = () => img.remove();
      art.append(img);
    }
    art.append(el('div', 'absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#023047]/90'));
    const estado = el('span', 'absolute left-3 top-3 inline-flex items-center gap-[6px] bg-white text-[#0b6b46] rounded-full px-[11px] py-[5px] text-[13px] font-semibold');
    estado.append(el('span', 'w-2 h-2 rounded-full bg-[#16a34a]'));
    estado.append(document.createTextNode(c.cierre ? t('hoy.abiertoCierra', { hora: formato12Horas(c.cierre) }) : t('hoy.abiertoAhora')));
    art.append(estado);
    const pie = el('div', 'absolute left-4 right-4 bottom-[14px] text-white flex items-end justify-between gap-[10px]');
    const txt = el('div', 'min-w-0');
    txt.append(el('h3', 'text-[22px] font-semibold leading-tight truncate', nombre(c)));
    txt.append(el('p', 'text-[14px] text-[#d7e6ee]', c.municipio || ''));
    pie.append(txt);
    pie.append(el('span', 'bg-[#fb8500] text-white rounded-full px-4 py-[10px] text-[14px] font-semibold whitespace-nowrap', t('pv.verPerfil')));
    art.append(pie);
    return art;
  };
  const fila = (c) => {
    const a = el('a', 'flex items-center justify-between gap-3 bg-white rounded-2xl px-[14px] py-3 border border-[#e3eaef]');
    a.href = perfil(c);
    const izq = el('span', 'flex flex-col min-w-0');
    izq.append(el('strong', 'text-[16px] font-semibold truncate text-[#0f2a3a]', nombre(c)));
    izq.append(el('span', 'text-[13px] text-[#52677a]', c.municipio || ''));
    a.append(izq);
    a.append(el('span', 'text-[13px] text-[#0b6b46] font-semibold whitespace-nowrap', c.cierre ? t('hoy.hasta', { hora: formato12Horas(c.cierre) }) : t('hoy.abiertoAhora')));
    return a;
  };
  const conFoto = ordenada.filter((c) => c.portada).length;
  carruselConFilas(cont, ordenada, grande, fila, Math.max(1, Math.min(8, conFoto)));
}

/* ---------- Publicaciones de comercios: solo si hay ---------- */
function vigilarPublicaciones() {
  const bloque = $('bloquePublicaciones');
  const lista = $('listaPublicaciones');
  if (!bloque || !lista) return;
  // Sale cuando llega la primera publicación y se queda (aunque un filtro deje la lista vacía)
  const revisar = () => { if (lista.childElementCount) bloque.classList.remove('hidden'); };
  new MutationObserver(revisar).observe(lista, { childList: true });
  revisar();
}

/* ---------- Arranque ---------- */
let datos = { eventos: null, playas: null, abiertos: null };
let refUsuario = null;

function repintar() {
  pintarEncabezado();
  if (datos.eventos) pintarEventos(datos.eventos, refUsuario);
  if (datos.playas) pintarPlayas(datos.playas);
  if (datos.abiertos) pintarAbiertos(datos.abiertos, refUsuario);
}

function fallo(i, err) {
  console.error('Lo de Hoy:', ['eventos', 'playas', 'abiertos'][i], err);
  $(['hoyEventos', 'hoyPlayas', 'hoyAbierto'][i])?.classList.add('hidden');
}

// Cambió el municipio/área: eventos y abiertos se filtran al momento; las playas se vuelven a evaluar
function cambiarLugar() {
  repintar();
  $('hoyPlayasLista')?.replaceChildren();
  cargarPlayas().then((r) => { datos.playas = r; pintarPlayas(r); }).catch((e) => fallo(1, e));
}

async function iniciar() {
  pintarEncabezado();
  vigilarPublicaciones();
  await cargarGeo().catch((e) => console.warn('Lo de Hoy: municipios', e));
  pintarSelectorLugar(cambiarLugar);
  refUsuario = await ubicacionSinPreguntar().catch(() => null);
  const tareas = [
    cargarEventos().then((r) => { datos.eventos = r; pintarEventos(r, refUsuario); }),
    cargarPlayas().then((r) => { datos.playas = r; pintarPlayas(r); }),
    cargarAbiertos().then((r) => { datos.abiertos = r; pintarAbiertos(r, refUsuario); }),
  ];
  const res = await Promise.allSettled(tareas);
  res.forEach((r, i) => { if (r.status === 'rejected') fallo(i, r.reason); });
  $('hoyCargando')?.classList.add('hidden');
}

window.addEventListener('lang:changed', () => { pintarSelectorLugar(cambiarLugar); repintar(); });
iniciar();
