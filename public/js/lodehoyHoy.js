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

/* ---------- Encabezado ---------- */
function pintarEncabezado() {
  const fecha = new Date().toLocaleDateString(locale(), { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' });
  const f = $('hoyFecha');
  if (f) f.textContent = fecha;
}

/* ---------- Eventos ---------- */
let eventosCache = null;

async function cargarEventos() {
  const { data, error } = await supabase
    .from('eventoFechas')
    .select('fecha, horainicio, eventos_municipios(lugar, municipio_id, enlaceboletos, eventos(id, nombre, imagen, activo))')
    .gte('fecha', fechaISO(0))
    .lte('fecha', fechaISO(6))
    .order('fecha', { ascending: true })
    .order('horainicio', { ascending: true })
    .limit(150);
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
      lugar: f.eventos_municipios.lugar,
      municipio: nombreMun.get(f.eventos_municipios.municipio_id) || '',
      boletos: urlSegura(f.eventos_municipios.enlaceboletos),
      fecha: f.fecha,
      hora: f.horainicio && !String(f.horainicio).startsWith('00:00') ? formatearHora(f.horainicio) : '',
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
    const img = el('img', 'w-full h-[200px] object-cover block');
    img.src = e.imagen; img.alt = e.nombre;
    img.onerror = () => img.remove();
    foto.append(img);
  }
  const badge = el('span', 'absolute left-3 top-3 bg-[#023047] text-white rounded-[10px] px-[10px] py-[6px] text-[13px] font-semibold leading-tight text-center');
  badge.append(el('span', 'block', t('hoy.hoyBadge')));
  if (e.hora) badge.append(el('span', 'block text-[18px]', e.hora));
  if (e.imagen) foto.append(badge);
  art.append(foto);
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

function pintarEventos(lista) {
  const sec = $('hoyEventos');
  const cont = $('hoyEventosContenido');
  if (!sec || !cont) return;
  cont.replaceChildren();
  if (!lista.length) { sec.classList.add('hidden'); return; }
  sec.classList.remove('hidden');
  const hoy = lista.filter((e) => e.fecha === fechaISO(0));
  const luego = lista.filter((e) => e.fecha !== fechaISO(0));
  if (hoy.length) {
    cont.append(tarjetaEventoGrande(hoy[0]));
    const masHoy = hoy.slice(1, 4);
    if (masHoy.length) {
      const filas = el('div', 'flex flex-col gap-[10px] mt-[10px]');
      masHoy.forEach((e) => filas.append(filaEvento(e)));
      cont.append(filas);
    }
  } else {
    cont.append(el('p', 'mt-2 text-[14px] text-[#52677a]', t('hoy.sinEventosHoy')));
  }
  // Si hoy hay pocos, se enseñan los que vienen
  const faltan = Math.max(0, 4 - Math.min(hoy.length, 4)) + (hoy.length ? 0 : 1);
  const proximos = luego.slice(0, Math.max(2, faltan));
  if (proximos.length) {
    const titulo = proximos.every((e) => e.fecha === fechaISO(1)) ? t('hoy.yManana') : t('hoy.proximos');
    cont.append(el('p', 'mt-5 mb-2 text-[13px] tracking-[1.2px] uppercase text-[#52677a] font-medium', titulo));
    const filas = el('div', 'flex flex-col gap-[10px]');
    proximos.forEach((e) => filas.append(filaEvento(e)));
    cont.append(filas);
  }
}

/* ---------- Playas ---------- */
async function cargarPlayas(ref) {
  const { data, error } = await supabase.from('playas').select('*').or('activo.is.null,activo.eq.true');
  if (error) throw error;
  // Solo playas con foto de verdad (Lo de Hoy entra por los ojos)
  const conFoto = (p) => /^https?:\/\//.test(String(p.imagen || '')) && !/NoDispon/i.test(String(p.imagen));
  const lista = (data || []).filter((p) => !p.bote && conFoto(p) && Number.isFinite(Number(p.latitud)) && Number.isFinite(Number(p.longitud)));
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
      const km = ref ? calcularDistanciaHaversineKm(ref.lat, ref.lon, Number(p.latitud), Number(p.longitud)) : null;
      return { p, e, km, puntos: (p.imagen ? 2 : 0) - (e.mar.pies || 0) + (km != null ? 3 / (1 + km / 25) : 0) };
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
  return elegidas;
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
  if (sub) sub.textContent = t('hoy.playasSub', { hora });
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
async function cargarAbiertos(ref) {
  const { dia, hora } = ahoraPR();
  const { data: hs, error } = await supabase
    .from('Horarios')
    .select('idComercio, diaSemana, apertura, cierre, cerrado')
    .in('diaSemana', [dia, (dia + 6) % 7])
    .eq('cerrado', false)
    .limit(5000);
  if (error) throw error;
  const porComercio = new Map();
  for (const h of hs || []) {
    const arr = porComercio.get(h.idComercio) || [];
    arr.push(h);
    porComercio.set(h.idComercio, arr);
  }
  const abiertos = [];
  for (const [id, hor] of porComercio) {
    const estado = evaluarHorarioActual(hor, dia, hora);
    if (estado.abierto) abiertos.push({ id, cierre: estado.cierreHoy || estado.horarioAyer?.cierre || null });
  }
  if (!abiertos.length) return [];
  const ids = abiertos.map((a) => a.id).slice(0, 400);
  const { data: cs, error: e2 } = await supabase
    .from('Comercios')
    .select('id, nombre, nombreSucursal, municipio, portada, logo, latitud, longitud, activo')
    .in('id', ids)
    .eq('activo', true);
  if (e2) throw e2;
  const cierre = new Map(abiertos.map((a) => [a.id, a.cierre]));
  return (cs || [])
    .map((c) => {
      const km = ref && Number.isFinite(Number(c.latitud)) ? calcularDistanciaHaversineKm(ref.lat, ref.lon, Number(c.latitud), Number(c.longitud)) : null;
      return { ...c, cierre: cierre.get(c.id), km };
    })
    .sort(() => Math.random() - 0.5)
    .sort((a, b) => (ref ? (a.km ?? 1e9) - (b.km ?? 1e9) : 0) || (b.portada ? 1 : 0) - (a.portada ? 1 : 0));
}

function pintarAbiertos(lista) {
  const sec = $('hoyAbierto');
  const cont = $('hoyAbiertoContenido');
  if (!sec || !cont) return;
  cont.replaceChildren();
  if (!lista.length) { sec.classList.add('hidden'); return; }
  sec.classList.remove('hidden');
  const principal = lista.find((c) => c.portada) || lista[0];
  const nombre = (c) => [c.nombre, c.nombreSucursal].filter(Boolean).join(' · ');
  const perfil = (c) => `perfilComercio.html?id=${encodeURIComponent(c.id)}`;

  const art = el('a', 'block relative rounded-[18px] overflow-hidden h-[230px] shadow-[0_10px_24px_-18px_rgba(2,48,71,0.55)] bg-[#023047]');
  art.href = perfil(principal);
  if (principal.portada) {
    const img = el('img', 'absolute inset-0 w-full h-full object-cover');
    img.src = fotoPequena(principal.portada, 800, 70); img.alt = nombre(principal);
    img.onerror = () => img.remove();
    art.append(img);
  }
  art.append(el('div', 'absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#023047]/90'));
  const estado = el('span', 'absolute left-3 top-3 inline-flex items-center gap-[6px] bg-white text-[#0b6b46] rounded-full px-[11px] py-[5px] text-[13px] font-semibold');
  estado.append(el('span', 'w-2 h-2 rounded-full bg-[#16a34a]'));
  estado.append(document.createTextNode(principal.cierre ? t('hoy.abiertoCierra', { hora: formato12Horas(principal.cierre) }) : t('hoy.abiertoAhora')));
  art.append(estado);
  const pie = el('div', 'absolute left-4 right-4 bottom-[14px] text-white flex items-end justify-between gap-[10px]');
  const txt = el('div', 'min-w-0');
  txt.append(el('h3', 'text-[22px] font-semibold leading-tight truncate', nombre(principal)));
  txt.append(el('p', 'text-[14px] text-[#d7e6ee]', principal.municipio || ''));
  pie.append(txt);
  pie.append(el('span', 'bg-[#fb8500] text-white rounded-full px-4 py-[10px] text-[14px] font-semibold whitespace-nowrap', t('pv.verPerfil')));
  art.append(pie);
  cont.append(art);

  const resto = lista.filter((c) => c !== principal).slice(0, 4);
  if (resto.length) {
    const filas = el('div', 'flex flex-col gap-[10px] mt-[10px]');
    for (const c of resto) {
      const a = el('a', 'flex items-center justify-between gap-3 bg-white rounded-2xl px-[14px] py-3 border border-[#e3eaef]');
      a.href = perfil(c);
      const izq = el('span', 'flex flex-col min-w-0');
      izq.append(el('strong', 'text-[16px] font-semibold truncate text-[#0f2a3a]', nombre(c)));
      izq.append(el('span', 'text-[13px] text-[#52677a]', c.municipio || ''));
      a.append(izq);
      a.append(el('span', 'text-[13px] text-[#0b6b46] font-semibold whitespace-nowrap', c.cierre ? t('hoy.hasta', { hora: formato12Horas(c.cierre) }) : t('hoy.abiertoAhora')));
      filas.append(a);
    }
    cont.append(filas);
  }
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

function repintar() {
  pintarEncabezado();
  if (datos.eventos) pintarEventos(datos.eventos);
  if (datos.playas) pintarPlayas(datos.playas);
  if (datos.abiertos) pintarAbiertos(datos.abiertos);
}

async function iniciar() {
  pintarEncabezado();
  vigilarPublicaciones();
  const ref = await ubicacionSinPreguntar().catch(() => null);
  const tareas = [
    cargarEventos().then((r) => { datos.eventos = r; pintarEventos(r); }),
    cargarPlayas(ref).then((r) => { datos.playas = r; pintarPlayas(r); }),
    cargarAbiertos(ref).then((r) => { datos.abiertos = r; pintarAbiertos(r); }),
  ];
  const res = await Promise.allSettled(tareas);
  res.forEach((r, i) => {
    if (r.status === 'rejected') {
      console.error('Lo de Hoy:', ['eventos', 'playas', 'abiertos'][i], r.reason);
      $(['hoyEventos', 'hoyPlayas', 'hoyAbierto'][i])?.classList.add('hidden');
    }
  });
  $('hoyCargando')?.classList.add('hidden');
}

window.addEventListener('lang:changed', repintar);
iniciar();
