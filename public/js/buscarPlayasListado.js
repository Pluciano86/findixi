import { experienceListing, filterExperienceRows, filterExperienceDates } from '../shared/experienceListingFilter.js';
// listadoPlayas.js
import { crearTarjetaPlaya, pintarEstadoTarjeta, pintarReportesTarjeta } from "./tarjetaPlaya.js";
import { resumirPlayas, evaluarActividad, actividadesEnVivo, obtenerReportes } from "./estadoPlaya.js";
import { supabase } from '../shared/supabaseClient.js';
import { calcularTiemposParaLugares, calcularDistancia } from './distanciaLugar.js';
import { mostrarMensajeVacio, mostrarError, mostrarCargando } from './mensajesUI.js';
import { createGlobalBannerElement, destroyCarousel } from './bannerCarousel.js';
import { t } from './i18n.js';

const inputBuscar = document.getElementById("inputBuscar");
const chipsCosta = document.getElementById("chipsCosta");
const chipsActividades = document.getElementById("chipsActividades");
const btnBuenasAhora = document.getElementById("btnBuenasAhora");
const btnCercania = document.getElementById("btnCercania");
let ordenCercania = true;
const selectMunicipio = document.getElementById("selectMunicipio");
const contenedor = document.getElementById("contenedorPlayas");

// ---------- Estado de los filtros ----------
let costaSel = "";
const actsSel = new Set();
let buenasAhora = false;

const ORDEN_COSTAS = ["norte", "sur", "este", "oeste", "metro", "islas municipio", "islas"];
// Filtros de actividad (valores de la columna playas.actividades)
const ACTIVIDADES_FILTRO = [
  { clave: "nadar", emoji: "🏊" },
  { clave: "surf", emoji: "🏄" },
  { clave: "snorkel", emoji: "🤿" },
  { clave: "kayak", emoji: "🛶" },
  { clave: "paddle", emoji: "🏄‍♂️" },
  { clave: "ninos", emoji: "👨‍👩‍👧" },
  { clave: "tranquila", emoji: "😌" },
  { clave: "caminar", emoji: "🥾" },
  { clave: "atardecer", emoji: "🌅" },
  { clave: "acampar", emoji: "⛺" },
];
// Actividad del filtro → actividad con veredicto en vivo
const EN_VIVO = { nadar: "nadar", surf: "surfear", snorkel: "snorkel", kayak: "kayak", paddle: "paddle" };

const quitarAcentos = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

function actividadesDePlaya(p) {
  if (Array.isArray(p?.actividades) && p.actividades.length) return p.actividades;
  const out = [];
  if (p?.nadar) out.push("nadar");
  if (p?.surfear) out.push("surf");
  if ((p?.snorkeling ?? p?.snorkel) === true) out.push("snorkel");
  return out;
}

// Estado del mar y del tiempo por playa, guardado 10 minutos para no repetir consultas
const ESTADO_TTL = 10 * 60 * 1000;
const estadoCache = new Map();
async function obtenerEstados(playas) {
  const ahora = Date.now();
  const faltan = playas.filter((p) => {
    const c = estadoCache.get(p.id);
    return !c || ahora - c.t > ESTADO_TTL;
  });
  if (faltan.length) {
    const nuevos = await resumirPlayas(faltan);
    for (const [id, datos] of nuevos) estadoCache.set(id, { t: ahora, datos });
  }
  return new Map(playas.map((p) => [p.id, estadoCache.get(p.id)?.datos]).filter(([, d]) => d));
}

// Para "Buenas ahora": cuántas actividades están buenas (de noche se mira el mar como si fuera de día)
function puntajeAhora(p, datos) {
  if (!datos) return -1;
  const dia = datos.tiempo ? { ...datos, tiempo: { ...datos.tiempo, deDia: true } } : datos;
  const elegidas = [...actsSel].map((a) => EN_VIVO[a]).filter(Boolean);
  const evaluar = elegidas.length ? elegidas : actividadesEnVivo(p);
  const veredictos = evaluar.map((act) => evaluarActividad(p, act, dia));
  if (elegidas.length && veredictos.some((v) => v.estado !== "buena")) return -1;
  const buenas = veredictos.filter((v) => v.estado === "buena").length;
  return buenas > 0 ? buenas : -1;
}

// ---------- Pastillas ----------
function estiloPastilla(boton, activo) {
  boton.setAttribute("aria-pressed", activo ? "true" : "false");
  boton.style.background = activo ? "#3ea6c4" : "#fff";
  boton.style.color = activo ? "#fff" : "#1e6f86";
  boton.style.borderColor = activo ? "#3ea6c4" : "#d7edf3";
}

function crearPastilla(texto, activo, alTocar) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "shrink-0 inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-[15px] font-medium whitespace-nowrap transition";
  b.textContent = texto;
  estiloPastilla(b, activo);
  b.addEventListener("click", alTocar);
  return b;
}

function pintarBotonBuenas() {
  if (!btnBuenasAhora) return;
  btnBuenasAhora.setAttribute("aria-pressed", buenasAhora ? "true" : "false");
  btnBuenasAhora.style.background = buenasAhora ? "#22a052" : "#ecf8ef";
  btnBuenasAhora.style.color = buenasAhora ? "#fff" : "#166534";
  btnBuenasAhora.style.borderColor = buenasAhora ? "#22a052" : "#22a05266";
}

function renderChipsCosta() {
  if (!chipsCosta) return;
  const costas = [...new Set(todasLasPlayas.map((p) => p.costa).filter(Boolean))]
    .sort((a, b) => ORDEN_COSTAS.indexOf(quitarAcentos(a)) - ORDEN_COSTAS.indexOf(quitarAcentos(b)));
  // Nombres cortos para las pastillas ("Todas", "Islas")
  const etiqueta = (c) => (quitarAcentos(c).startsWith("islas") ? t("playas.costaIslasCorto") : traducirCosta(c));
  chipsCosta.replaceChildren(
    crearPastilla(t("playas.costaTodasCorto"), !costaSel, () => elegirCosta("")),
    ...costas.map((c) => crearPastilla(etiqueta(c), quitarAcentos(costaSel) === quitarAcentos(c), () => elegirCosta(c)))
  );
}

function renderChipsActividades() {
  if (!chipsActividades) return;
  chipsActividades.replaceChildren(
    ...ACTIVIDADES_FILTRO.map(({ clave, emoji }) =>
      crearPastilla(`${emoji} ${t(`playas.act.${clave}`)}`, actsSel.has(clave), () => {
        if (actsSel.has(clave)) actsSel.delete(clave);
        else actsSel.add(clave);
        renderChipsActividades();
        resetVisibleCount();
        renderizarPlayas();
      })
    )
  );
}

function elegirCosta(costa) {
  costaSel = costa;
  if (selectMunicipio) selectMunicipio.value = "";
  renderChipsCosta();
  cargarMunicipios();
  resetVisibleCount();
  renderizarPlayas();
}

let todasLasPlayas = [];
let usuarioLat = null;
let usuarioLon = null;
let renderID = 0;
const PAGE_SIZE = 20;
let visibleCount = PAGE_SIZE;
let verMasContainer = null;
const PLAYA_PLACEHOLDER =
  'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/imgPlayaNoDisponible.jpg';

const claseBaseContenedor = contenedor?.className || '';
function restaurarContenedor() {
  if (contenedor) {
    contenedor.className = claseBaseContenedor;
  }
}

function resetVisibleCount() {
  visibleCount = PAGE_SIZE;
}

function renderVerMasButton(debeMostrar) {
  if (!contenedor) return;
  if (!verMasContainer) {
    verMasContainer = document.createElement('div');
    verMasContainer.id = 'verMasResultados';
    verMasContainer.className = 'w-full flex justify-center my-6';
    contenedor.parentNode?.appendChild(verMasContainer);
  }
  verMasContainer.innerHTML = '';
  if (!debeMostrar) {
    verMasContainer.classList.add('hidden');
    return;
  }
  verMasContainer.classList.remove('hidden');
  const boton = document.createElement('button');
  boton.className =
    'px-4 py-2 rounded-full bg-[#023047] text-white text-sm font-semibold shadow hover:bg-[#023047] transition';
  boton.textContent = t('playas.verSiguientes');
  boton.addEventListener('click', () => {
    visibleCount += PAGE_SIZE;
    renderizarPlayas();
  });
  verMasContainer.appendChild(boton);
}

function ensureNoImageOverlay(wrapper, mostrar) {
  if (!wrapper) return;
  let overlay = wrapper.querySelector('.playa-no-image-overlay');
  if (!mostrar) {
    overlay?.remove();
    return;
  }
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className =
      'playa-no-image-overlay absolute inset-0 flex flex-col items-center justify-center text-center text-white font-semibold text-sm leading-tight';
    overlay.innerHTML = `
      <span style="text-shadow: 0 2px 4px rgba(0,0,0,0.85);">${t('playa.noImageTitle')}</span>
      <span style="text-shadow: 0 2px 4px rgba(0,0,0,0.85);">${t('playa.noImageSubtitle')}</span>
    `;
    wrapper.appendChild(overlay);
  } else {
    const spans = overlay.querySelectorAll('span');
    if (spans[0]) spans[0].textContent = t('playa.noImageTitle');
    if (spans[1]) spans[1].textContent = t('playa.noImageSubtitle');
  }
}

const cleanupCarousels = (container) => {
  if (!container) return;
  container
    .querySelectorAll(`[data-banner-carousel="true"]`)
    .forEach(destroyCarousel);
};

async function renderTopBannerPlayas() {
  const seccionFiltros = document.querySelector('section.p-4');
  if (!seccionFiltros) return;

  let topContainer = document.querySelector('[data-banner-slot="top-playas"]');
  if (!topContainer) {
    topContainer = document.createElement('div');
    topContainer.dataset.bannerSlot = 'top-playas';
    seccionFiltros.parentNode?.insertBefore(topContainer, seccionFiltros);
  } else {
    cleanupCarousels(topContainer);
    topContainer.innerHTML = '';
  }

  const banner = await createGlobalBannerElement({ intervalMs: 8000, slotName: 'banner-top' });
  if (banner) {
    topContainer.appendChild(banner);
    topContainer.classList.remove('hidden');
  } else {
    topContainer.classList.add('hidden');
  }
}

async function crearBannerElemento(slotName = 'banner-inline') {
  try {
    return await createGlobalBannerElement({ intervalMs: 8000, slotName });
  } catch (error) {
    console.error('Error creando banner global:', error);
    return null;
  }
}

async function inicializarPlayas({ lat, lon } = {}) {
  if (contenedor) {
    mostrarCargando(contenedor, 'Cargando playas...', '🏖️');
  }

  try {
    if (typeof lat === 'number' && typeof lon === 'number') {
      usuarioLat = lat;
      usuarioLon = lon;
    }
    // Sin ubicación, "Cerca de mí" empieza apagado (orden alfabético)
    if (typeof usuarioLat !== 'number' || typeof usuarioLon !== 'number') {
      ordenCercania = false;
      pintarBotonCercania();
    }

    await cargarPlayas();
    await renderizarPlayas();
  } catch (error) {
    console.error("❌ Error cargando playas:", error);
    if (contenedor) {
      mostrarError(contenedor, 'No pudimos cargar las playas.', '⚠️');
    }
  }
}

if ('geolocation' in navigator) {
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      await inicializarPlayas({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude
      });
    },
    async () => {
      await inicializarPlayas();
    }
  );
} else {
  inicializarPlayas();
}

async function cargarPlayas() {
  const { data: { user } } = await supabase.auth.getUser();
  console.log('User:', user?.id);

  let favoritosSet = new Set();
  if (user) {
    const { data: favoritosData, error: favoritosError } = await supabase
      .from('favoritosPlayas')
      .select('idplaya')
      .eq('idusuario', user.id);

    if (favoritosError) {
      console.error('❌ Error cargando favoritosPlayas:', favoritosError);
    } else {
      favoritosSet = new Set((favoritosData || []).map((fav) => fav.idplaya));
      console.log('IDs favoritos (playas):', Array.from(favoritosSet));
    }
  } else {
    console.log('Usuario no autenticado; marcando favoritos de playas en false.');
  }

  const { data, error } = await supabase.from("playas").select("*").or('activo.is.null,activo.eq.true');
  if (error) throw error;
  todasLasPlayas = (data || []).map((playa) => ({
    ...playa,
    favorito: user ? favoritosSet.has(playa.id) : false,
  }));
  console.log(
    'Primeros items con favorito (playas):',
    todasLasPlayas.slice(0, 5).map((p) => ({ id: p.id, favorito: p.favorito }))
  );

  const { data: imagenes, error: errorImg } = await supabase
    .from("imagenesPlayas")
    .select("imagen, idPlaya, portada")
    .eq("portada", true);

  if (errorImg) {
    console.error("❌ Error cargando portadas de playas:", errorImg);
  } else {
    todasLasPlayas.forEach(playa => {
      const img = imagenes?.find(i => i.idPlaya === playa.id);
      playa.portada = img?.imagen || null;
    });
  }

  cargarFiltros();
}

async function calcularTiemposParaListado(playas) {
  if (!Array.isArray(playas) || playas.length === 0) return playas;
  if (typeof usuarioLat !== 'number' || typeof usuarioLon !== 'number') return playas;

  const conCoords = playas.filter((p) =>
    !p?.bote &&
    Number.isFinite(Number(p.latitud)) &&
    Number.isFinite(Number(p.longitud))
  );

  if (conCoords.length === 0) return playas;

  await calcularTiemposParaLugares(conCoords, {
    lat: usuarioLat,
    lon: usuarioLon
  });

  return playas;
}

// Tiempo en carro (o acceso en bote) dentro de la tarjeta
function pintarTransporte(card, playa) {
  const nodo = card?.querySelector(".icon-transporte");
  if (!nodo) return;
  nodo.replaceChildren();
  let icono = "fas fa-car";
  let texto = "";
  if (playa?.bote) {
    icono = "fas fa-ship";
    texto = t('playas.accesoBote');
  } else {
    const puedeCalcular = typeof usuarioLat === "number"
      && typeof usuarioLon === "number"
      && Number.isFinite(Number(playa?.latitud))
      && Number.isFinite(Number(playa?.longitud));
    texto = playa?.tiempoVehiculo || (puedeCalcular ? t('playas.calculando') : "");
  }
  if (!texto) return;
  const fila = document.createElement("div");
  fila.className = "flex items-center justify-center gap-1 leading-tight";
  const i = document.createElement("i");
  i.className = icono;
  i.setAttribute("aria-hidden", "true");
  const span = document.createElement("span");
  span.textContent = texto;
  fila.append(i, span);
  nodo.appendChild(fila);
}

function renderizarTiempoEnTarjeta(playa) {
  if (!playa?.id) return;
  const card = contenedor?.querySelector(`[data-playa-id="${playa.id}"]`);
  pintarTransporte(card, playa);
}

inputBuscar.addEventListener("input", () => {
  resetVisibleCount();
  renderizarPlayas();
});
selectMunicipio.addEventListener("change", () => {
  resetVisibleCount();
  renderizarPlayas();
});
btnBuenasAhora?.addEventListener("click", () => {
  buenasAhora = !buenasAhora;
  pintarBotonBuenas();
  resetVisibleCount();
  renderizarPlayas();
});
// "Cerca de mí": ordena por distancia; si todavía no hay ubicación, se pide al tocarlo
function pintarBotonCercania() {
  if (!btnCercania) return;
  btnCercania.setAttribute("aria-pressed", ordenCercania ? "true" : "false");
  btnCercania.style.background = ordenCercania ? "#3ea6c4" : "#fff";
  btnCercania.style.color = ordenCercania ? "#fff" : "#1e6f86";
  btnCercania.style.borderColor = ordenCercania ? "#3ea6c4" : "#d7edf3";
}

btnCercania?.addEventListener("click", () => {
  resetVisibleCount();
  if (ordenCercania || (typeof usuarioLat === "number" && typeof usuarioLon === "number")) {
    ordenCercania = !ordenCercania;
    pintarBotonCercania();
    renderizarPlayas();
    return;
  }
  if (!("geolocation" in navigator)) return;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      usuarioLat = pos.coords.latitude;
      usuarioLon = pos.coords.longitude;
      ordenCercania = true;
      pintarBotonCercania();
      renderizarPlayas();
    },
    () => {},
    { enableHighAccuracy: false, timeout: 10000 }
  );
});
pintarBotonCercania();
pintarBotonBuenas();


async function renderizarPlayas() {
  const currentID = ++renderID;
  try {
    await renderTopBannerPlayas();
    if (currentID !== renderID) return;

    restaurarContenedor();
    cleanupCarousels(contenedor);
    contenedor.innerHTML = "";

    const texto = quitarAcentos(inputBuscar.value);
    const costa = costaSel;
    const municipio = selectMunicipio.value;

    let filtradas = filterExperienceRows(todasLasPlayas).filter((p) => {
      const coincideTexto = !texto || quitarAcentos(p.nombre).includes(texto) || quitarAcentos(p.municipio).includes(texto);
      const coincideCosta = !costa || quitarAcentos(p.costa) === quitarAcentos(costa);
      const coincideMunicipio = municipio ? p.municipio === municipio : true;
      const acts = actividadesDePlaya(p);
      const coincideActividades = [...actsSel].every((a) => acts.includes(a));
      return coincideTexto && coincideCosta && coincideMunicipio && coincideActividades;
    });

    // "Buenas ahora": solo las playas donde algo está bueno en este momento, las mejores primero
    let puntajes = null;
    if (buenasAhora && filtradas.length) {
      const estados = await obtenerEstados(filtradas);
      if (currentID !== renderID) return;
      puntajes = new Map(filtradas.map((p) => [p.id, puntajeAhora(p, estados.get(p.id))]));
      filtradas = filtradas.filter((p) => puntajes.get(p.id) > 0);
    }

    const totalFiltradas = filtradas.length;
    if (totalFiltradas === 0) {
      const filtrosActivos = [];
      if (texto) filtrosActivos.push(t('playas.filtroNombre', { valor: texto }));
      if (costa) filtrosActivos.push(t('playas.filtroCosta', { valor: traducirCosta(costa) }));
      if (municipio) filtrosActivos.push(t('playas.filtroMunicipio', { valor: municipio }));
      actsSel.forEach((a) => filtrosActivos.push(t(`playas.act.${a}`)));
      if (buenasAhora) filtrosActivos.push(t('playas.filtroBuenasAhora'));

      const mensaje =
        filtrosActivos.length > 0
          ? t('playas.sinResultadosConFiltros', { filtros: filtrosActivos.join(", ") })
          : t('playas.sinResultados');

      mostrarMensajeVacio(contenedor, mensaje, '🏖️');
      renderVerMasButton(false);
      return;
    }

    const ordenarPorCercania = ordenCercania;
    if (ordenarPorCercania && typeof usuarioLat === "number" && typeof usuarioLon === "number") {
      const conCoords = filtradas
        .filter((p) => Number.isFinite(Number(p.latitud)) && Number.isFinite(Number(p.longitud)))
        .map((p) => {
          const distanciaCampo = Number(p.distanciaLugar);
          const d = Number.isFinite(distanciaCampo)
            ? distanciaCampo
            : calcularDistancia(usuarioLat, usuarioLon, p.latitud, p.longitud);
          return { ...p, _distancia: d };
        })
        .sort((a, b) =>
          (puntajes ? (puntajes.get(b.id) || 0) - (puntajes.get(a.id) || 0) : 0) || a._distancia - b._distancia
        );

      const sinCoords = filtradas.filter(
        (p) => !Number.isFinite(Number(p.latitud)) || !Number.isFinite(Number(p.longitud))
      );

      filtradas = conCoords.slice(0, visibleCount);
      if (filtradas.length < visibleCount) {
        filtradas = filtradas.concat(sinCoords.slice(0, visibleCount - filtradas.length));
      }
    } else {
      // Sin cercanía: orden alfabético (con "Buenas ahora", las mejores primero)
      filtradas = filtradas.slice().sort((a, b) =>
        (puntajes ? (puntajes.get(b.id) || 0) - (puntajes.get(a.id) || 0) : 0) ||
        String(a.nombre || "").localeCompare(String(b.nombre || ""), "es", { sensitivity: "base" })
      );
      filtradas = filtradas.slice(0, visibleCount);
    }

    const cards = [];

    for (const playa of filtradas) {
      if (currentID !== renderID) return;
      const card = crearTarjetaPlaya(playa, { favorito: playa.favorito });
      pintarTransporte(card, playa);
      cards.push(card);
    }

    const fragment = document.createDocumentFragment();
    let cartasEnFila = 0;
    let totalFilas = 0;

    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      fragment.appendChild(card);
      cartasEnFila += 1;

      const esUltimaCarta = i === cards.length - 1;
      const filaCompleta = cartasEnFila === 2 || esUltimaCarta;

      if (filaCompleta) {
        totalFilas += 1;
        cartasEnFila = 0;

        const debeInsertarIntermedio = totalFilas % 4 === 0 && !esUltimaCarta;
        if (debeInsertarIntermedio) {
          const bannerIntermedio = await crearBannerElemento("banner-inline");
          if (currentID !== renderID) return;
          if (bannerIntermedio) fragment.appendChild(bannerIntermedio);
        }
      }
    }

    const debeAgregarFinal = totalFilas === 0 || totalFilas % 4 !== 0;
    if (debeAgregarFinal) {
      const bannerFinal = await crearBannerElemento("banner-bottom");
      if (currentID !== renderID) return;
      if (bannerFinal) fragment.appendChild(bannerFinal);
    }

    contenedor.appendChild(fragment);

    // Estado en vivo de todas las tarjetas visibles con 3 consultas en total
    const visibles = filtradas.slice();
    obtenerEstados(visibles)
      .then((estados) => {
        if (currentID !== renderID) return;
        for (const playa of visibles) {
          const card = contenedor.querySelector(`[data-playa-id="${playa.id}"]`);
          pintarEstadoTarjeta(card, playa, estados.get(playa.id));
        }
      })
      .catch(() => {});

    // Lo que reportó la gente (sargazo / aguas vivas) en las últimas horas: una sola consulta
    obtenerReportes(visibles.map((p) => p.id)).then((reportes) => {
      if (currentID !== renderID) return;
      for (const playa of visibles) {
        const card = contenedor.querySelector(`[data-playa-id="${playa.id}"]`);
        if (card && reportes[playa.id]) pintarReportesTarjeta(card, reportes[playa.id]);
      }
    });

    renderVerMasButton(totalFiltradas > visibleCount);

    if (typeof usuarioLat === "number" && typeof usuarioLon === "number") {
      const currentRenderId = renderID;
      calcularTiemposParaListado(filtradas).then((actualizadas) => {
        if (renderID !== currentRenderId) return;
        (actualizadas || []).forEach(renderizarTiempoEnTarjeta);
      });
    }
  } catch (error) {
    console.error("Error al renderizar playas:", error);
    mostrarError(contenedor, t('playas.errorCargar'), '⚠️');
  }
}

async function cargarFiltros() {
  renderChipsCosta();
  renderChipsActividades();
  cargarMunicipios();
}

function traducirCosta(costa) {
  const normalized = String(costa || '').trim().toLowerCase();
  const map = {
    'sur': t('playas.costaSur'),
    'este': t('playas.costaEste'),
    'metro': t('playas.costaMetro'),
    'norte': t('playas.costaNorte'),
    'oeste': t('playas.costaOeste'),
    'islas municipio': t('playas.costaIslas'),
    'islas': t('playas.costaIslas')
  };
  return map[normalized] || costa;
}

function cargarMunicipios() {
  const costaSeleccionada = costaSel;
  const municipiosUnicos = [...new Set(
    todasLasPlayas
      .filter(p => !costaSeleccionada || p.costa?.trim().toLowerCase() === costaSeleccionada.trim().toLowerCase())
      .map(p => p.municipio)
  )].sort();

  selectMunicipio.innerHTML = `<option value="">${t('playas.todosPueblos')}</option>`;
  municipiosUnicos.forEach(m => {
    const option = document.createElement("option");
    option.value = m;
    option.textContent = m;
    selectMunicipio.appendChild(option);
  });
}

window.addEventListener('lang:changed', () => {
  renderChipsCosta();
  renderChipsActividades();
  const todosMunicipios = selectMunicipio.querySelector('option[value=""]');
  if (todosMunicipios) todosMunicipios.textContent = t('playas.todosPueblos');
  const verMasBtn = document.querySelector('#verMasResultados button');
  if (verMasBtn) verMasBtn.textContent = t('playas.verSiguientes');
  document.querySelectorAll('.playa-no-image-overlay').forEach((overlay) => {
    const spans = overlay.querySelectorAll('span');
    if (spans[0]) spans[0].textContent = t('playa.noImageTitle');
    if (spans[1]) spans[1].textContent = t('playa.noImageSubtitle');
  });
  // Las tarjetas (actividades y estado del mar) se vuelven a pintar en el idioma nuevo
  if (todasLasPlayas.length) renderizarPlayas();
});
