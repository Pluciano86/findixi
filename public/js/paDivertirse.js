// public/js/paDivertirse.js
// "Pa' Divertirse": sección propia en el home y "¿Qué hacemos hoy?" (sol / Plan B bajo techo) en Lo de Hoy.
// - Primero los comercios activos (con foto, abiertos primero); después los "por reclamar", que no se abren
//   y llevan "Info sin verificar" (decisión de Peter).
// - Una tarjeta por cadena (la sucursal más cercana).
// - La lista se guarda 12 horas en el teléfono para no pedirla en cada visita (ahorro).
import { supabase } from '../shared/supabaseClient.js';
import { calcularDistanciaHaversineKm, shuffleArray } from '../shared/utils.js';
import { ubicacionSinPreguntar, obtenerComerciosOrdenados } from './carruselComercios.js';
import { fotoPequena } from './carruselUtil.js';
import { obtenerTiempo } from './estadoPlaya.js';

const ID_CATEGORIA = 19;
const BASE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/';
const CACHE = 'fx_divertirse_v2';
const MAX = 12;

// Tipo que ve la gente → subcategorías de la base
const TIPOS = [
  ['Todo', null],
  ['Acuáticos', ['Parques acuáticos']],
  ['Paintball', ['Paintball']],
  ['Go-karts', ['Go-karts']],
  ['Boleras', ['Boleras']],
  ['Trampolines', ['Trampolines']],
  ['Escape rooms', ['Escape rooms']],
  ['Aventura', ['Aventura', 'Tours', 'Haciendas y fincas']],
  ['Para niños', ['Para niños', 'Arcades', 'Mini golf']],
  ['Cines', ['Cines']],
];
const PLANES = [
  ['nenes', 'Con los nenes', ['Para niños', 'Parques acuáticos', 'Trampolines', 'Mini golf', 'Arcades', 'Cines', 'Boleras']],
  ['pareja', 'En pareja', ['Escape rooms', 'Boleras', 'Go-karts', 'Cines', 'Aventura', 'Tours', 'Mini golf', 'Haciendas y fincas']],
  ['corillo', 'Con el corillo', ['Paintball', 'Go-karts', 'Escape rooms', 'Aventura', 'Boleras', 'Parques acuáticos', 'Tours']],
  ['techo', 'Bajo techo', ['Boleras', 'Trampolines', 'Escape rooms', 'Arcades', 'Cines', 'Para niños']],
  ['cumple', 'Cumpleaños', ['Para niños', 'Trampolines', 'Boleras', 'Parques acuáticos', 'Paintball', 'Arcades']],
];
const AFUERA = ['Parques acuáticos', 'Paintball', 'Go-karts', 'Aventura', 'Tours', 'Haciendas y fincas', 'Mini golf'];
const ADENTRO = ['Boleras', 'Trampolines', 'Escape rooms', 'Arcades', 'Cines', 'Para niños'];

// Color e ícono de cada tipo (para los que todavía no tienen foto)
const ARTE = {
  'Parques acuáticos': ['#1f8fbf', 'M2 15c2 0 2-1.5 4-1.5S8 15 10 15s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M2 19c2 0 2-1.5 4-1.5S8 19 10 19s2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M8 11V5a2 2 0 0 1 4 0v6M12 6h4a2 2 0 0 1 2 2v3'],
  Paintball: ['#3f7d3a', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2'],
  'Go-karts': ['#b45309', 'M3 16h18M5 16l2-5h7l3 5M7 19a2 2 0 1 0 0-4a2 2 0 1 0 0 4M17 19a2 2 0 1 0 0-4a2 2 0 1 0 0 4M15 7l3-3v6'],
  Boleras: ['#264b8c', 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M9 8.5h.01M12.5 7.5h.01M11 11h.01'],
  Trampolines: ['#6b4bb3', 'M4 20h16M6 20l2-6h8l2 6M12 4a2 2 0 1 0 0 4a2 2 0 1 0 0-4M12 8v4M9 10l3 2 3-2'],
  'Escape rooms': ['#3b3f4a', 'M8 14a4 4 0 1 0 0-8a4 4 0 1 0 0 8M11 11h10M18 11v3M15 11v2'],
  'Para niños': ['#d9572b', 'M12 3a3 3 0 1 0 0 6a3 3 0 1 0 0-6M7 21v-5l-2-3 4-3h6l4 3-2 3v5M9 21h6'],
  Cines: ['#7a2e4d', 'M4 6h16v12H4zM8 6v12M16 6v12M4 10h4M16 10h4M4 14h4M16 14h4'],
  Arcades: ['#a1386b', 'M6 12h4M8 10v4M15 11h.01M18 13h.01M3 8h18v8H3z'],
  'Mini golf': ['#2f7d5a', 'M12 3v14M12 3l6 3-6 3M8 21a4 1.5 0 1 0 8 0a4 1.5 0 1 0-8 0'],
  Aventura: ['#2f6b5a', 'M3 20l6-10 4 6 3-4 5 8z'],
  Tours: ['#2f6b5a', 'M3 20l6-10 4 6 3-4 5 8z'],
  'Haciendas y fincas': ['#6b5a2f', 'M3 21h18M5 21V10l7-5 7 5v11M10 21v-5h4v5'],
};
const arteDe = (sub) => ARTE[sub] || ['#023047', 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z'];

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
// Muchos sitios llegaron sin subcategoría: se deduce por el nombre (solo para mostrar y filtrar).
const PISTAS = [
  [/trampol|altitude|formula fun|sky ?zone|jump/, 'Trampolines'],
  [/bowl|bolera|bolos|skipline/, 'Boleras'],
  [/escape/, 'Escape rooms'],
  [/paintball|airsoft/, 'Paintball'],
  [/kart|karting/, 'Go-karts'],
  [/cinema|cine |cines|theater|theatre/, 'Cines'],
  [/acuatic|water ?park|splash|cascadas|surf n fun/, 'Parques acuáticos'],
  [/arcade|game ?room|gamezone|chuck e/, 'Arcades'],
  [/mini ?golf|minigolf/, 'Mini golf'],
  [/kid|nino|playground|play ?land|indoor play/, 'Para niños'],
  [/zip|canopy|tirolesa|aventura|adventure|toro verde|kayak|atv|four ?track|cuatrimoto/, 'Aventura'],
  [/hacienda|finca|farm/, 'Haciendas y fincas'],
  [/tour/, 'Tours'],
];
const deducirSub = (nombre) => PISTAS.find(([re]) => re.test(norm(nombre) + ' '))?.[1] || '';
const fotoDe = (c) => {
  const p = String(c.portada || '').trim();
  if (!p) return null;
  return /^https?:\/\//.test(p) ? p : BASE + p.replace(/^\/+/, '');
};

/* ---------- Datos ---------- */
async function cargarTodos() {
  try {
    const g = JSON.parse(localStorage.getItem(CACHE) || 'null');
    if (g && Date.now() - g.t < 12 * 3600 * 1000 && Array.isArray(g.d)) return g.d;
  } catch (_) { /* sin caché */ }
  const { data, error } = await supabase
    .from('Comercios')
    .select('id, nombre, municipio, activo, latitud, longitud, portada, subCategorias, estado_listing, ComercioCategorias!inner(idCategoria)')
    .eq('ComercioCategorias.idCategoria', ID_CATEGORIA)
    .limit(800);
  if (error) throw error;
  const d = (data || [])
    .filter((c) => c.estado_listing !== 'archivado')
    .map(({ id, nombre, municipio, activo, latitud, longitud, portada, subCategorias }) => ({ id, nombre, municipio, activo, latitud, longitud, portada, sub: subCategorias || deducirSub(nombre) }));
  try { localStorage.setItem(CACHE, JSON.stringify({ t: Date.now(), d })); } catch (_) { /* lleno */ }
  return d;
}

let datosPromesa = null;
function datos() {
  if (!datosPromesa) {
    datosPromesa = (async () => {
      const [todos, ref, activos] = await Promise.all([
        cargarTodos(),
        ubicacionSinPreguntar(),
        obtenerComerciosOrdenados(ID_CATEGORIA).catch(() => []),
      ]);
      const abiertoPorId = new Map((activos || []).map((c) => [c.id, c.abierto]));
      const conDist = todos.map((c) => {
        const lat = Number(c.latitud), lon = Number(c.longitud);
        const km = ref && Number.isFinite(lat) && Number.isFinite(lon) ? calcularDistanciaHaversineKm(ref.lat, ref.lon, lat, lon) : null;
        return { ...c, km, abierto: c.activo ? (abiertoPorId.get(c.id) ?? null) : null };
      });
      // Una por cadena: la más cercana
      const porNombre = new Map();
      for (const c of shuffleArray([...conDist])) {
        const k = norm(c.nombre);
        const p = porNombre.get(k);
        if (!p || (c.activo && !p.activo) || (c.activo === p.activo && c.km != null && (p.km == null || c.km < p.km))) porNombre.set(k, c);
      }
      const unicos = [...porNombre.values()];
      const grupo = (c) => (c.activo ? (c.abierto === false ? 1 : 0) : 2);
      unicos.sort((a, b) => grupo(a) - grupo(b) || (ref ? (a.km ?? 1e9) - (b.km ?? 1e9) : 0));
      return unicos;
    })();
  }
  return datosPromesa;
}

/* ---------- Tarjetas ---------- */
function tarjeta(c) {
  const [tinte, icono] = arteDe(c.sub);
  const foto = c.activo ? fotoDe(c) : null;
  const estado = c.abierto === true ? ['Abierto hoy', '#15803d'] : c.abierto === false ? ['Cerrado ahora', '#b91c1c'] : null;
  const cerca = c.km != null ? ` · ${c.km < 1 ? 'aquí cerca' : `${Math.round(c.km)} km`}` : '';
  const arriba = foto
    ? `<img src="${esc(fotoPequena(foto, 600))}" alt="" loading="lazy" class="absolute inset-0 w-full h-full object-cover">`
    : `<div class="absolute inset-0 flex items-center justify-center" style="background:${tinte}"><svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.9)" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icono}"/></svg></div>`;
  const cuerpo = `
      <div class="relative h-[170px]">${arriba}
        ${estado ? `<span class="absolute left-3 top-3 text-white text-[12px] font-semibold rounded-full px-[10px] py-1" style="background:${estado[1]}">${estado[0]}</span>` : ''}
        ${c.sub ? `<span class="absolute right-3 top-3 bg-white/90 text-[#023047] text-[12px] font-semibold rounded-full px-[10px] py-1">${esc(c.sub)}</span>` : ''}
      </div>
      <div class="px-[14px] pt-3 pb-[14px] text-left">
        <h3 class="text-[17px] font-semibold leading-tight text-[#0f2a3a]">${esc(c.nombre)}</h3>
        <p class="mt-1 text-[13px] text-[#52677a]">${esc(c.municipio || '')}${cerca}</p>
        ${c.activo ? '' : '<p class="mt-1 text-[12px] text-[#8a6d1f]">Info sin verificar por el negocio</p>'}
      </div>`;
  const clase = 'flex-none w-[250px] rounded-[20px] overflow-hidden bg-white shadow-[0_12px_26px_-18px_rgba(2,48,71,0.6)] snap-start';
  return c.activo
    ? `<a href="perfilComercio.html?id=${encodeURIComponent(c.id)}" class="${clase} block">${cuerpo}</a>`
    : `<div class="${clase}">${cuerpo}</div>`;
}

function fila(c) {
  const [tinte, icono] = arteDe(c.sub);
  const foto = c.activo ? fotoDe(c) : null;
  const img = foto
    ? `<img src="${esc(fotoPequena(foto, 300))}" alt="" loading="lazy" class="w-[84px] h-[68px] object-cover rounded-xl flex-shrink-0">`
    : `<span class="w-[84px] h-[68px] rounded-xl flex-shrink-0 flex items-center justify-center" style="background:${tinte}"><svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.92)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icono}"/></svg></span>`;
  const linea = c.activo
    ? (c.abierto === true ? '<span class="text-[13px] text-[#15803d] font-medium">Abierto hoy</span>' : c.abierto === false ? '<span class="text-[13px] text-[#b91c1c]">Cerrado ahora</span>' : '')
    : '<span class="text-[12px] text-[#8a6d1f]">Info sin verificar por el negocio</span>';
  const dentro = `${img}<span class="flex flex-col min-w-0 text-left">
      <strong class="text-[16px] font-semibold leading-tight text-[#0f2a3a] truncate">${esc(c.nombre)}</strong>
      <span class="text-[13px] text-[#52677a] truncate">${esc([c.sub, c.municipio].filter(Boolean).join(' · '))}</span>${linea}</span>`;
  const clase = 'flex gap-3 items-center bg-white rounded-2xl p-2 border border-[#e3eaef]';
  return c.activo ? `<a href="perfilComercio.html?id=${encodeURIComponent(c.id)}" class="${clase}">${dentro}</a>` : `<div class="${clase}">${dentro}</div>`;
}

/* ---------- Home ---------- */
export async function montarHome(seccion) {
  if (!seccion) return;
  const lista = await datos().catch((e) => { console.warn('Pa\' Divertirse:', e); return []; });
  if (!lista.length) return;
  let tipo = 'Todo';
  let plan = null;
  seccion.innerHTML = `
    <div class="px-4 flex items-end justify-between gap-3">
      <div class="text-left">
        <h2 class="text-[28px] leading-none font-bold text-[#023047]">Pa' Divertirse</h2>
        <p class="text-[11px] tracking-[1.2px] uppercase text-[#c2570c] font-semibold mt-[6px]">Chequea lo que hay hoy y pa' el fin de semana</p>
      </div>
      <a href="listadoComercios.html?idCategoria=${ID_CATEGORIA}" class="text-[14px] font-medium text-[#1e6f86] pb-1 whitespace-nowrap">Ver todo</a>
    </div>
    <div data-tipos class="flex gap-2 overflow-x-auto px-4 mt-3 pb-1" style="scrollbar-width:none"></div>
    <div data-planes class="flex gap-2 overflow-x-auto px-4 mt-2 pb-1" style="scrollbar-width:none"></div>
    <div class="px-4 pt-3">
      <div data-lista class="flex gap-3 overflow-x-auto pb-3 snap-x snap-mandatory" style="scrollbar-width:none"></div>
    </div>`;
  const cTipos = seccion.querySelector('[data-tipos]');
  const cPlanes = seccion.querySelector('[data-planes]');
  const cLista = seccion.querySelector('[data-lista]');

  const pintar = () => {
    cTipos.innerHTML = TIPOS.map(([n]) => {
      const on = n === tipo;
      return `<button type="button" data-tipo="${esc(n)}" class="flex-none h-10 px-[14px] rounded-full text-[14px] font-medium border ${on ? 'bg-[#023047] text-white border-[#023047]' : 'bg-white text-[#023047] border-[#d7e2e8]'}">${esc(n)}</button>`;
    }).join('');
    cPlanes.innerHTML = PLANES.map(([k, n]) => {
      const on = k === plan;
      return `<button type="button" data-plan="${k}" class="flex-none h-[34px] px-3 rounded-[10px] text-[13px] font-medium border ${on ? 'bg-[#fff1e3] text-[#a64a08] border-[#f3b47a]' : 'bg-transparent text-[#52677a] border-dashed border-[#c3d0d8]'}">${esc(n)}</button>`;
    }).join('');
    const subsTipo = TIPOS.find(([n]) => n === tipo)?.[1];
    const subsPlan = PLANES.find(([k]) => k === plan)?.[2];
    const elegidos = lista
      .filter((c) => (!subsTipo || subsTipo.includes(c.sub)) && (!subsPlan || subsPlan.includes(c.sub)))
      .slice(0, MAX);
    cLista.innerHTML = elegidos.length
      ? elegidos.map(tarjeta).join('')
      : '<p class="w-full text-center text-[14px] text-[#52677a] bg-white rounded-2xl py-5">Todavía no hay sitios con ese plan. Prueba otro.</p>';
    cLista.scrollLeft = 0;
  };
  cTipos.addEventListener('click', (e) => { const b = e.target.closest('[data-tipo]'); if (b) { tipo = b.dataset.tipo; pintar(); } });
  cPlanes.addEventListener('click', (e) => { const b = e.target.closest('[data-plan]'); if (b) { plan = plan === b.dataset.plan ? null : b.dataset.plan; pintar(); } });
  pintar();
  seccion.classList.remove('hidden');
}

/* ---------- Lo de Hoy: ¿Qué hacemos hoy? ---------- */
export async function montarHoy(seccion) {
  if (!seccion) return;
  const [lista, ref] = await Promise.all([datos().catch(() => []), ubicacionSinPreguntar()]);
  if (!lista.length) return;
  const punto = ref || { lat: 18.22, lon: -66.43 }; // sin ubicación: centro de la isla
  let tiempo = null;
  try { tiempo = await obtenerTiempo(punto.lat, punto.lon); } catch (_) { /* sin clima: se asume sol */ }

  const ahora = new Date();
  const horaPR = Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Puerto_Rico' }).format(ahora));
  // Momento del día: de día se mira el cielo de ahora; de noche, algo bajo techo; de madrugada se planifica el día que empieza.
  const deDia = tiempo ? tiempo.deDia : horaPR >= 6 && horaPR < 18;
  const momento = deDia ? 'dia' : horaPR < 12 ? 'madrugada' : 'noche';
  const proximas = (tiempo?.horas || []).filter((h) => new Date(h.time) >= new Date(ahora.getTime() - 3600e3)).slice(0, 8);
  const horaLluvia = proximas.find((h) => h.prob >= 50 || h.code >= 61);
  const probHoy = Number.isFinite(tiempo?.probLluviaHoy) ? Math.round(tiempo.probLluviaHoy) : null;
  const hora12 = (iso) => new Date(iso).toLocaleTimeString('es-PR', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Puerto_Rico' });
  const grados = Number.isFinite(tiempo?.temp) ? ` · ${Math.round(tiempo.temp)}°` : '';

  const SOL = 'M12 7a5 5 0 1 0 0 10a5 5 0 1 0 0-10M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4';
  const NUBE = 'M7 15a4 4 0 0 1 0-8a5 5 0 0 1 9.6-1.5A4 4 0 1 1 17 15H7M8 18l-1 3M12 18l-1 3M16 18l-1 3';
  const LUNA = 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z';
  const ESTILO = {
    sol: { fondo: '#fff4e0', tinta: '#a1520a', etiqueta: '#c2570c' },
    lluvia: { fondo: '#e8eef8', tinta: '#284b8f', etiqueta: '#284b8f' },
    noche: { fondo: '#ecebf7', tinta: '#3f3a8c', etiqueta: '#3f3a8c' },
  };

  let adentro, titulo, detalle, iconoClima, estilo, etiqueta;
  if (momento === 'dia') {
    adentro = Boolean(tiempo?.lluviaAhora || horaLluvia);
    titulo = adentro ? (tiempo?.lluviaAhora ? 'Está lloviendo' : `Lluvia desde las ${hora12(horaLluvia.time)}`) : `Buen tiempo${grados}`;
    detalle = adentro ? 'Mejor algo bajo techo.' : 'Día perfecto pa’ estar afuera.';
    iconoClima = adentro ? NUBE : SOL;
    estilo = adentro ? ESTILO.lluvia : ESTILO.sol;
    etiqueta = adentro ? 'Plan B bajo techo' : 'Pa’ aprovechar el sol';
  } else if (momento === 'noche') {
    adentro = true;
    titulo = tiempo?.lluviaAhora ? 'Está lloviendo' : `Ya es de noche${grados}`;
    detalle = 'Pa’ esta noche, algo bajo techo.';
    iconoClima = tiempo?.lluviaAhora ? NUBE : LUNA;
    estilo = ESTILO.noche;
    etiqueta = 'Pa’ esta noche';
  } else {
    // Madrugada: se planifica el día que empieza con el pronóstico de hoy
    adentro = probHoy != null && probHoy >= 50;
    const maxima = Number.isFinite(tiempo?.max) ? ` · máx ${Math.round(tiempo.max)}°` : '';
    titulo = `Pa’ más tarde${maxima}`;
    detalle = probHoy == null
      ? 'Planifica el día de hoy.'
      : adentro ? `${probHoy}% de lluvia hoy. Ten un Plan B bajo techo.` : `${probHoy}% de lluvia hoy. Pinta bueno pa’ salir.`;
    iconoClima = LUNA;
    estilo = ESTILO.noche;
    etiqueta = adentro ? 'Plan B bajo techo' : 'Pa’ cuando salga el sol';
  }

  const subs = adentro ? ADENTRO : AFUERA;
  const elegidos = lista.filter((c) => subs.includes(c.sub)).slice(0, 4);
  if (!elegidos.length) return;
  const tinta = estilo.tinta;

  seccion.innerHTML = `
    <div class="bg-white rounded-[20px] p-4 shadow-[0_10px_24px_-18px_rgba(2,48,71,0.55)] flex flex-col gap-3">
      <div class="flex items-baseline justify-between gap-2">
        <h2 class="text-[22px] font-semibold text-[#023047]">¿Qué hacemos hoy?</h2>
        <a href="listadoComercios.html?idCategoria=${ID_CATEGORIA}" class="text-[14px] text-[#c2570c] font-medium">Ver más</a>
      </div>
      <div class="flex gap-3 items-center px-[14px] py-3 rounded-[14px]" style="background:${estilo.fondo}">
        <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="${tinta}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconoClima}"/></svg>
        <span class="flex flex-col"><span class="text-[16px] font-semibold" style="color:${tinta}">${esc(titulo)}</span><span class="text-[13px] text-[#3b4f5e]">${esc(detalle)}</span></span>
      </div>
      <p class="text-[12px] tracking-[1.3px] uppercase font-semibold" style="color:${estilo.etiqueta}">${esc(etiqueta)}</p>
      <div class="flex flex-col gap-[10px]">${elegidos.map(fila).join('')}</div>
    </div>`;
  seccion.classList.remove('hidden');
}

/* ---------- Arranque ---------- */
const home = document.getElementById('paDivertirseHome');
if (home) montarHome(home);
const hoy = document.getElementById('hoyDivertirse');
if (hoy) montarHoy(hoy);
