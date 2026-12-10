import './fotoGoogle.js';
import { fotoPequena } from './carruselUtil.js';
import { experienceListing, filterExperienceRows, filterExperienceDates } from '../shared/experienceListingFilter.js';
import { supabase } from '../shared/supabaseClient.js';
import { mostrarMensajeVacio, mostrarError, mostrarCargando } from './mensajesUI.js';
import { calcularTiemposParaLugares } from './distanciaLugar.js';
import { createGlobalBannerElement, destroyCarousel } from './bannerCarousel.js';
import { t } from './i18n.js';
import { detectarMunicipioUsuario } from './detectarMunicipio.js';

function getAppBase() {
  const isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  return isLocal ? '/public/' : '/';
}

// 📍 Calcula distancia entre dos coordenadas (Haversine)
function calcularDistancia(lat1, lon1, lat2, lon2) {
  if (
    typeof lat1 !== 'number' ||
    typeof lon1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lon2 !== 'number'
  ) return Infinity;

  const R = 6371; // radio de la Tierra en km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // distancia en km
}

const contenedor = document.getElementById('lugaresContainer');
const inputBuscar = document.getElementById('searchInput');
const selectMunicipio = document.getElementById('selectMunicipio');
const btnCercania = document.getElementById('btnCercania');
const chipsCategorias = document.getElementById('chipsCategorias');
const chipsExtras = document.getElementById('chipsExtras');

// Estado de los filtros (mismo estilo que el listado de playas)
let categoriaSel = '';
let filtroAbierto = false;
let filtroGratis = false;
let filtroFavoritos = false;
let ordenCercania = false;

// Si se llega desde "Descubre por Área" (listadoLugares.html?idArea=3&idMunicipio=12)
const paramsUrl = new URLSearchParams(window.location.search);
let areaSel = Number.parseInt(paramsUrl.get('idArea'), 10);
if (!Number.isFinite(areaSel)) areaSel = null;
let areaNombre = '';
const municipioParam = Number.parseInt(paramsUrl.get('idMunicipio'), 10);

let lugares = [];
let latUsuario = null;
let lonUsuario = null;
let renderVersion = 0;
let municipioInicialDetectado = null;
let cargandoMunicipio = false;
const PLACEHOLDER_LUGAR =
  'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/imgagenLugarNoDisponible.jpg';

function normalizarTexto(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function resolverMunicipioSelectValue(rawMunicipio = '') {
  if (!rawMunicipio || !selectMunicipio) return '';
  const target = normalizarTexto(rawMunicipio);
  const options = Array.from(selectMunicipio.options || []);
  const found = options.find((opt) => normalizarTexto(opt.value) === target);
  return found?.value || '';
}

function esLugarGratis(lugar) {
  if (!lugar) return false;
  return (
    lugar.gratis === true ||
    lugar.gratis === 'true' ||
    lugar.gratis === 1 ||
    lugar.gratis === '1' ||
    String(lugar.precioEntrada || '').trim().toLowerCase() === 'gratis'
  );
}

function formatPrecioListado(lugar) {
  const mensajeFrontend = String(lugar?.fe_mensaje_admision || '').trim();
  if (mensajeFrontend) {
    if (mensajeFrontend.toUpperCase() === 'GRATIS') return t('area.gratis');
    return mensajeFrontend;
  }
  if (esLugarGratis(lugar)) return t('area.gratis');
  const raw = String(lugar?.precioEntrada || '').trim();
  if (!raw) return 'Precio no confirmado';
  const numeric = Number(raw.replace(/[^0-9.-]/g, ''));
  if (Number.isFinite(numeric) && numeric > 0) {
    return numeric.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  }
  if (Number.isFinite(numeric) && numeric <= 0) return 'Precio no confirmado';
  return raw;
}

function nivelCertezaHorario(lugar, horario) {
  if (!horario) return 'sin_datos';
  const certeza = normalizarTexto(lugar?.certeza_horario || '');
  const mensaje = normalizarTexto(lugar?.fe_mensaje_horario || '');
  if (
    mensaje.includes('no confirmado') ||
    certeza.includes('inferid') ||
    certeza.includes('no_confirmado') ||
    certeza.includes('conflicto')
  ) return 'tentativo';
  if (
    certeza.includes('municipal') ||
    certeza.includes('operador') ||
    certeza.includes('publicado')
  ) return 'confirmado';
  return 'sin_datos';
}

function resolverEstadoListado(lugar) {
  const estadoOperativo = normalizarTexto(lugar?.estado_operativo || '');
  if (lugar?.cerradoTemporalmente || estadoOperativo === 'temporarily_closed') {
    return {
      texto: lugar.fe_mensaje_estado || 'Posiblemente cerrado temporalmente',
      color: 'text-orange-600',
      icono: 'fa-solid fa-triangle-exclamation',
    };
  }
  if (lugar?.estado === 'siempre abierto' || lugar?.abiertoSiempre) {
    return { texto: 'Abierto siempre', color: 'text-blue-600', icono: 'fa-solid fa-infinity' };
  }
  if (lugar?.estadoHorarioNivel === 'confirmado') {
    return lugar.abiertoAhora
      ? { texto: 'Abierto ahora', color: 'text-green-600', icono: 'fa-regular fa-clock' }
      : { texto: 'Cerrado ahora', color: 'text-red-600', icono: 'fa-regular fa-clock' };
  }
  if (lugar?.estadoHorarioNivel === 'tentativo') {
    return lugar.abiertoAhora
      ? { texto: 'Posiblemente abierto · No confirmado', color: 'text-amber-600', icono: 'fa-regular fa-clock' }
      : { texto: 'Posiblemente cerrado · No confirmado', color: 'text-amber-600', icono: 'fa-regular fa-clock' };
  }
  return {
    texto: lugar?.fe_mensaje_horario || 'Horario no confirmado',
    color: 'text-gray-500',
    icono: 'fa-regular fa-clock',
  };
}

function esLugarTipoMall(lugar) {
  const nombre = normalizarTexto(lugar?.nombre || '');
  const categoria = normalizarTexto(lugar?.categoria || '');
  if (!nombre && !categoria) return false;
  return (
    /\bmall\b/.test(nombre) ||
    nombre.includes('shopping mall') ||
    categoria.includes('shopping_mall') ||
    categoria.includes('shopping mall')
  );
}

function dedupeKeyLugar(lugar) {
  const nombre = normalizarTexto(lugar?.nombre || '');
  const municipio = normalizarTexto(lugar?.municipio || '');
  const lat = Number(lugar?.latitud);
  const lon = Number(lugar?.longitud);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    return `${nombre}__${municipio}__${lat.toFixed(5)}__${lon.toFixed(5)}`;
  }
  const direccion = normalizarTexto(lugar?.direccion || '');
  return `${nombre}__${municipio}__${direccion}`;
}

function depurarLugaresListado(lista = []) {
  const seen = new Set();
  const filtrados = [];

  for (const lugar of lista) {
    if (esLugarTipoMall(lugar)) continue;
    const key = dedupeKeyLugar(lugar);
    if (seen.has(key)) continue;
    seen.add(key);
    filtrados.push(lugar);
  }

  return filtrados;
}

function buildNoImageOverlay() {
  return `
    <div class="playa-no-image-overlay absolute inset-0 flex flex-col items-center justify-center text-center text-white font-semibold text-sm leading-tight">
      <span style="text-shadow: 0 2px 4px rgba(0,0,0,0.85);">${t('playa.noImageTitle')}</span>
      <span style="text-shadow: 0 2px 4px rgba(0,0,0,0.85);">${t('playa.noImageSubtitle')}</span>
    </div>
  `;
}

function ensureNoImageOverlay(wrapper, mostrar) {
  if (!wrapper) return;
  let overlay = wrapper.querySelector('.playa-no-image-overlay');
  if (!mostrar) {
    overlay?.remove();
    return;
  }
  if (!overlay) {
    wrapper.insertAdjacentHTML('beforeend', buildNoImageOverlay());
  } else {
    const spans = overlay.querySelectorAll('span');
    if (spans[0]) spans[0].textContent = t('playa.noImageTitle');
    if (spans[1]) spans[1].textContent = t('playa.noImageSubtitle');
  }
}

const claseBaseContenedor = contenedor?.className || '';
function restaurarContenedor() {
  if (contenedor) {
    contenedor.className = claseBaseContenedor;
  }
}

const cleanupCarousels = (container) => {
  if (!container) return;
  container
    .querySelectorAll(`[data-banner-carousel="true"]`)
    .forEach(destroyCarousel);
};

async function renderTopBannerLugares() {
  const filtrosSection = document.querySelector('section.p-4');
  if (!filtrosSection) return;

  let topContainer = document.querySelector('[data-banner-slot="top-lugares"]');
  if (!topContainer) {
    topContainer = document.createElement('div');
    topContainer.dataset.bannerSlot = 'top-lugares';
    filtrosSection.parentNode?.insertBefore(topContainer, filtrosSection);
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

// Tarjeta del listado con el mismo estilo que la de playas (tarjetaPlaya.js):
// foto con etiqueta de estado encima, nombre, municipio, etiquetas y tiempo en carro.
// Todo el texto se pone con textContent.
const CATEGORIA_ICONO = {
  'naturaleza y aventura': 'fa-solid fa-leaf',
  'parques, plazas y paseos': 'fa-solid fa-tree',
  'museos y cultura': 'fa-solid fa-landmark',
  'monumentos y arte publico': 'fa-solid fa-monument',
  'historia y patrimonio': 'fa-solid fa-chess-rook',
  'sitios religiosos historicos': 'fa-solid fa-church',
  'recreacion y deportes': 'fa-solid fa-person-running',
  'rutas y experiencias': 'fa-solid fa-route',
};

// Nombre corto de la categoría para que quepa en la etiqueta
const CATEGORIA_CORTA = {
  'naturaleza y aventura': 'Naturaleza',
  'parques, plazas y paseos': 'Parques y plazas',
  'museos y cultura': 'Museos',
  'monumentos y arte publico': 'Monumentos',
  'historia y patrimonio': 'Historia',
  'sitios religiosos historicos': 'Religioso',
  'recreacion y deportes': 'Recreación',
  'rutas y experiencias': 'Rutas',
};

const ETIQUETA_ESTILO = {
  neutro: { fondo: '#f4f9fb', borde: '#d7edf3', texto: '#1e6f86' },
  buena: { fondo: '#ecf8ef', borde: '#22a05266', texto: '#166534' },
  precaucion: { fondo: '#fff6e8', borde: '#f59e0b66', texto: '#92400e' },
  gris: { fondo: '#f5f5f5', borde: '#e5e5e5', texto: '#6b7280' },
};

function nodo(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text != null) n.textContent = text;
  return n;
}

function iconoNodo(clase) {
  const i = nodo('i', clase);
  i.setAttribute('aria-hidden', 'true');
  return i;
}

function etiquetaLugar(texto, icono, estilo = 'neutro') {
  const e = ETIQUETA_ESTILO[estilo] || ETIQUETA_ESTILO.neutro;
  const c = nodo('span', 'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[13px] font-semibold leading-tight max-w-full');
  c.style.background = e.fondo;
  c.style.borderColor = e.borde;
  c.style.color = e.texto;
  if (icono) c.appendChild(iconoNodo(`${icono} text-[12px]`));
  const s = nodo('span', 'truncate', texto);
  c.appendChild(s);
  c.title = texto;
  return c;
}

// Estado del horario cuando es seguro (se muestra debajo del precio)
function pillEstadoLugar(lugar) {
  const estadoOperativo = normalizarTexto(lugar?.estado_operativo || '');
  if (lugar?.cerradoTemporalmente || estadoOperativo === 'temporarily_closed') {
    return { texto: 'Cerrado temporalmente', color: '#dc2626', icono: 'fa-solid fa-triangle-exclamation' };
  }
  if (lugar?.estado === 'siempre abierto' || lugar?.abiertoSiempre) {
    return { texto: 'Abierto siempre', color: '#1e6f86', icono: 'fa-solid fa-infinity' };
  }
  if (lugar?.estadoHorarioNivel === 'confirmado') {
    return lugar.abiertoAhora
      ? { texto: 'Abierto ahora', color: '#16803c', icono: 'fa-regular fa-clock' }
      : { texto: 'Cerrado ahora', color: '#dc2626', icono: 'fa-regular fa-clock' };
  }
  return null;
}

// Precio como etiqueta: verde si es gratis seguro, ámbar si no está confirmado
function etiquetaPrecioLugar(lugar) {
  const texto = String(formatPrecioListado(lugar) || '').trim();
  const n = normalizarTexto(texto);
  const sinConfirmar = n.includes('no confirmado') || n.includes('sin confirmar');
  if (!texto || n === 'precio no confirmado' || n.startsWith('precio no confirmado')) {
    return etiquetaLugar('Precio no confirmado', 'fa-solid fa-tag', 'gris');
  }
  if (n.startsWith('gratis') || n.startsWith('sin costo')) {
    return sinConfirmar
      ? etiquetaLugar('Gratis · sin confirmar', 'fa-solid fa-tag', 'precaucion')
      : etiquetaLugar('Gratis', 'fa-solid fa-tag', 'buena');
  }
  let corto = texto.split('·')[0].replace(/\s*\(.*$/, '').trim();
  if (/^(precio )?segun/.test(normalizarTexto(corto))) corto = 'Precio varía';
  else if (corto.length > 20) corto = 'Ver precio';
  return etiquetaLugar(corto, 'fa-solid fa-tag', sinConfirmar ? 'precaucion' : 'neutro');
}

function crearCardLugar(lugar) {
  const link = nodo('a', 'tarjeta-lugar block bg-white rounded-2xl shadow hover:shadow-lg transition overflow-hidden flex flex-col text-left no-underline w-full');
  link.href = `${getAppBase()}perfilLugar.html?id=${lugar.id}`;

  const portadaRaw = typeof lugar.portada === 'string' ? lugar.portada.trim() : '';
  const portadaUrl = portadaRaw || PLACEHOLDER_LUGAR;
  const usaPlaceholder = portadaUrl === PLACEHOLDER_LUGAR || /imgagenLugarNoDisponible/i.test(portadaUrl);

  // Foto
  const foto = nodo('div', 'relative w-full h-36 overflow-hidden bg-gray-200');
  foto.dataset.lugarImageWrap = '';
  const img = nodo('img', 'w-full h-full object-cover');
  img.alt = lugar?.nombre || '';
  img.loading = 'lazy';
  img.dataset.lugarImage = '';
  if (usaPlaceholder) img.dataset.gfoto = `l:${lugar.id}`;
  img.src = usaPlaceholder ? portadaUrl : fotoPequena(portadaUrl, 600);
  foto.appendChild(img);

  const sombra = nodo('div', 'absolute inset-x-0 bottom-0 h-10 pointer-events-none');
  sombra.style.background = 'linear-gradient(to top, rgba(0,0,0,.45), rgba(0,0,0,0))';
  sombra.style.zIndex = '2';
  foto.appendChild(sombra);

  const estado = pillEstadoLugar(lugar);

  if (lugar.favorito) {
    const fav = nodo('div', 'absolute top-2 right-2 w-8 h-8 bg-white rounded-full shadow flex items-center justify-center');
    fav.style.zIndex = '3';
    fav.appendChild(iconoNodo('fas fa-heart text-red-600 text-sm'));
    foto.appendChild(fav);
  }
  link.appendChild(foto);

  // Cuerpo
  const cuerpo = nodo('div', 'p-3 flex flex-col items-center text-center gap-1.5 flex-1');
  const nombre = nodo('h3', 'text-lg font-semibold text-gray-900 leading-tight', lugar?.nombre || '');
  nombre.style.display = '-webkit-box';
  nombre.style.webkitLineClamp = '2';
  nombre.style.webkitBoxOrient = 'vertical';
  nombre.style.overflow = 'hidden';
  nombre.style.minHeight = '2.5em';
  cuerpo.appendChild(nombre);

  const muni = nodo('p', 'h-5 flex items-center justify-center gap-1 text-sm text-[#3ea6c4] font-medium');
  if (lugar?.municipio) muni.append(iconoNodo('fas fa-map-pin'), nodo('span', null, lugar.municipio));
  cuerpo.appendChild(muni);

  // Filas de alto fijo para que todas las tarjetas queden alineadas:
  // 1) categoría principal (+N si tiene más), 2) precio, 3) horario.
  const categorias = Array.isArray(lugar.categorias) ? [...new Set(lugar.categorias.filter(Boolean))] : [];
  const filaCategoria = nodo('div', 'h-7 w-full flex flex-nowrap justify-center items-center gap-1 overflow-hidden');
  if (categorias.length) {
    const clave = normalizarTexto(categorias[0]);
    const chipCat = etiquetaLugar(CATEGORIA_CORTA[clave] || categorias[0], CATEGORIA_ICONO[clave] || 'fa-solid fa-location-dot', 'neutro');
    chipCat.classList.add('min-w-0');
    filaCategoria.appendChild(chipCat);
    if (categorias.length > 1) {
      const resto = categorias.slice(1).map((c) => CATEGORIA_CORTA[normalizarTexto(c)] || c);
      const mas = etiquetaLugar(`+${resto.length}`, null, 'neutro');
      mas.classList.add('shrink-0');
      mas.title = resto.join(', ');
      filaCategoria.appendChild(mas);
    }
  }
  cuerpo.appendChild(filaCategoria);

  const filaPrecio = nodo('div', 'h-7 w-full flex justify-center items-center overflow-hidden');
  filaPrecio.appendChild(etiquetaPrecioLugar(lugar));
  cuerpo.appendChild(filaPrecio);

  // Estado del horario debajo del precio: en color si es seguro; si no, se dice que no está confirmado
  const filaHorario = nodo('div', 'h-5 w-full flex justify-center items-center');
  const nota = nodo('span', 'inline-flex items-center gap-1 text-[13px] font-semibold whitespace-nowrap');
  if (estado) {
    nota.style.color = estado.color;
    nota.append(iconoNodo(`${estado.icono} text-[13px]`), document.createTextNode(estado.texto));
  } else {
    const nivel = lugar?.estadoHorarioNivel;
    const msg = String(lugar?.fe_mensaje_horario || '').trim();
    let texto = 'Horario no confirmado';
    if (/sin horario establecido/i.test(msg)) texto = 'Sin horario fijo';
    else if (nivel === 'tentativo') texto = lugar.abiertoAhora ? 'Quizás abierto · Confirma' : 'Quizás cerrado · Confirma';
    nota.classList.add('text-gray-500');
    nota.classList.replace('font-semibold', 'font-medium');
    nota.append(iconoNodo('fa-regular fa-clock text-[13px]'), document.createTextNode(texto));
  }
  filaHorario.appendChild(nota);
  cuerpo.appendChild(filaHorario);

  const transporte = nodo('div', 'mt-auto pt-1 text-sm text-[#9c9c9c] flex justify-center items-center gap-1');
  if (lugar.tiempoTexto) {
    transporte.append(iconoNodo('fas fa-car'), document.createTextNode(lugar.tiempoTexto));
  }
  cuerpo.appendChild(transporte);
  link.appendChild(cuerpo);

  ensureNoImageOverlay(foto, usaPlaceholder);
  img.addEventListener('error', () => {
    if (img.src !== PLACEHOLDER_LUGAR) img.src = PLACEHOLDER_LUGAR;
    ensureNoImageOverlay(foto, true);
  });

  return link;
}

async function cargarLugares({ municipioFiltro = null } = {}) {
  const { data: { user } } = await supabase.auth.getUser();
  console.log('User:', user?.id);

  let favoritosSet = new Set();
  if (user) {
    const { data: favoritosData, error: favoritosError } = await supabase
      .from('favoritosLugares')
      .select('idlugar')
      .eq('idusuario', user.id);

    if (favoritosError) {
      console.error('❌ Error cargando favoritosLugares:', favoritosError);
    } else {
      favoritosSet = new Set((favoritosData || []).map((fav) => fav.idlugar));
      console.log('IDs favoritos (lugares):', Array.from(favoritosSet));
    }
  } else {
    console.log('Usuario no autenticado; marcando favoritos de lugares en false.');
  }

  // PostgREST limita cada respuesta; paginar para no ocultar lugares
  // cuando el catálogo supera 1,000 registros.
  const pageSize = 1000;
  const data = [];
  let from = 0;

  while (true) {
    let query = supabase
      .from('LugaresTuristicos')
      .select('*')
      .eq('activo', true)
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (municipioFiltro) {
      query = query.eq('municipio', municipioFiltro);
    } else if (areaSel) {
      query = query.eq('idArea', areaSel);
    }

    const { data: page, error } = await query;
    if (error) throw error;

    data.push(...(page || []));
    if (!page || page.length < pageSize) break;
    from += pageSize;
  }

  const baseLugares = (data || []).map((lugar) => ({
    ...lugar,
    favorito: user ? favoritosSet.has(lugar.id) : false,
  }));
  const baseDepurada = depurarLugaresListado(baseLugares);
  console.log(
    'Primeros items con favorito (lugares):',
    baseDepurada.slice(0, 5).map((l) => ({ id: l.id, favorito: l.favorito }))
  );

  // Mostrar todos los lugares. Las coordenadas solo son necesarias para
  // calcular distancia/ruta; no deben decidir si el lugar aparece.
  lugares = baseDepurada;

  const { data: categoriasRel, error: errorCategoriasRel } = await supabase
    .from('lugarCategoria')
    .select('idLugar, categoria:categoriaLugares(idCategoria,nombre)');
  if (errorCategoriasRel) {
    console.error('❌ Error cargando categorías relacionadas:', errorCategoriasRel);
  }

  lugares.forEach(lugar => {
    const categoriasLugar = categoriasRel?.filter(c => c.idLugar === lugar.id) || [];
    const categoriasNombre = [
      lugar.categoria_principal,
      ...categoriasLugar.map(c => c.categoria?.nombre),
    ].map((categoria) => String(categoria || '').trim()).filter(Boolean);
    lugar.categorias = [...new Set(categoriasNombre)];
    lugar.idCategorias = categoriasLugar.map(c => c.categoria?.idCategoria).filter(Boolean);
  });

  // 🖼️ Intentar obtener imagen directamente desde la columna 'imagen' del lugar
const imagenDefault = PLACEHOLDER_LUGAR;

// 🔹 Buscar imágenes alternativas (solo si no hay imagen directa)
const { data: imagenes, error: errorImg } = await supabase
  .from('imagenesLugares')
  .select('imagen, idLugar, portada')
  .eq('portada', true);

if (errorImg) {
  console.error('Error cargando portadas:', errorImg);
}

// 🔹 Asignar imagen priorizando la columna 'imagen' del lugar
lugares.forEach(lugar => {
  if (lugar.imagen && lugar.imagen.trim() !== "") {
    // ✅ Usar la imagen directa de la tabla LugaresTuristicos
    lugar.portada = lugar.imagen;
  } else {
    // 🔄 Buscar en la tabla imagenesLugares (portada)
    const imgPortada = imagenes?.find(img => img.idLugar === lugar.id);
    lugar.portada = imgPortada?.imagen || imagenDefault;
  }
});

  if (latUsuario && lonUsuario) {
    lugares = await calcularTiemposParaLugares(lugares, { lat: latUsuario, lon: lonUsuario });
    ordenCercania = true;
  }

  const diaSemana = new Date().getDay();
  const { data: horarios, error: errorHorarios } = await supabase
    .from('horariosLugares')
    .select('idLugar, apertura, cierre, cerrado, abiertoSiempre, cerradoTemporalmente')
    .eq('diaSemana', diaSemana);
  if (errorHorarios) console.error('❌ Error cargando horarios:', errorHorarios);

  const ahora = new Date();
  const horaActual = ahora.getHours() + ahora.getMinutes() / 60;

  lugares.forEach(lugar => {
  const horario = horarios?.find(h => h.idLugar === lugar.id);
  if (horario) {
    lugar.estadoHorarioNivel = nivelCertezaHorario(lugar, horario);
    if (horario.cerradoTemporalmente) {
      lugar.estado = 'cerrado temporal';
      lugar.abiertoAhora = false;
    } else if (horario.abiertoSiempre) {
      lugar.estado = 'siempre abierto';
      lugar.abiertoAhora = true;
    } else if (horario.cerrado) {
      lugar.abiertoAhora = false;
    } else if (horario.apertura && horario.cierre) {
      // ✅ Validar que apertura y cierre existan antes de usar split
      const [hA, mA] = horario.apertura.split(':').map(Number);
      const [hC, mC] = horario.cierre.split(':').map(Number);
      const horaApertura = hA + mA / 60;
      const horaCierre = hC + mC / 60;
      lugar.abiertoAhora = horaActual >= horaApertura && horaActual < horaCierre;
    } else {
      // Si no hay hora definida
      lugar.abiertoAhora = null;
    }
  } else {
    lugar.estadoHorarioNivel = 'sin_datos';
    lugar.abiertoAhora = null;
  }
});

  await llenarSelects();
  await renderizarLugares();
}

async function renderizarLugares() {
  const currentRender = ++renderVersion;
  try {
    await renderTopBannerLugares();
    if (currentRender !== renderVersion) return;

    restaurarContenedor();
    cleanupCarousels(contenedor);
    contenedor.innerHTML = '';
    let filtrados = filterExperienceRows(lugares);

    // Buscar por nombre del lugar o del pueblo
    const texto = normalizarTexto(inputBuscar.value);
    if (texto) {
      filtrados = filtrados.filter((l) =>
        normalizarTexto(l.nombre).includes(texto) || normalizarTexto(l.municipio).includes(texto)
      );
    }

    if (categoriaSel) filtrados = filtrados.filter((l) => l.categorias?.includes(categoriaSel));

    const municipio = municipioActual();
    if (municipio) filtrados = filtrados.filter(l => l.municipio === municipio);

    // "Abierto ahora" solo cuenta los que tienen horario confirmado o están siempre abiertos
    if (filtroAbierto) {
      filtrados = filtrados.filter((l) =>
        l.abiertoSiempre || l.estado === 'siempre abierto' || (l.estadoHorarioNivel === 'confirmado' && l.abiertoAhora === true)
      );
    }
    if (filtroFavoritos) filtrados = filtrados.filter(l => l.favorito);
    if (filtroGratis) filtrados = filtrados.filter((l) => esLugarGratis(l) || /^(gratis|sin costo)/.test(normalizarTexto(l.fe_mensaje_admision)));

    if (ordenCercania) {
      filtrados.sort((a, b) => (a.minutosCrudos ?? Infinity) - (b.minutosCrudos ?? Infinity));
    } else {
      // Primero los lugares con foto y descripción; luego por nombre
      const calidad = (l) => (String(l.descripcion || '').trim() ? 1 : 0) + (l.portada && l.portada !== PLACEHOLDER_LUGAR ? 1 : 0);
      filtrados.sort((a, b) => calidad(b) - calidad(a) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
    }

    if (filtrados.length === 0) {
  contenedor.innerHTML = '';
  document.querySelectorAll('.mensaje-no-resultados, .sugerencias-cercanas').forEach(el => el.remove());

  const municipioActivo = municipioActual();
  const categoriaNombre = "Lugares de interés";

  // ✅ Asegurar contenedor de mensajes fuera del grid
  let mensajesContainer = document.getElementById('mensajesContainer');
  if (!mensajesContainer) {
    mensajesContainer = document.createElement('div');
    mensajesContainer.id = 'mensajesContainer';
    mensajesContainer.className = 'text-center mb-6';
    contenedor.parentNode.insertBefore(mensajesContainer, contenedor);
  }
  mensajesContainer.innerHTML = ''; // 🔹 limpiar mensajes previos

  // 🔹 Mensaje principal (sin mencionar el municipio)
  const mensajePrincipal = `No se encontraron ${categoriaNombre.toLowerCase()} en el municipio seleccionado.`;

  const mensajeBase = document.createElement("div");
  mensajeBase.className = "mensaje-no-resultados text-center mt-6 mb-4 px-4";
  mensajeBase.innerHTML = `<p class="text-gray-700 font-medium mb-3">${mensajePrincipal}</p>`;
  mensajesContainer.appendChild(mensajeBase);

  // 🔹 Mostrar chip con botón para quitar filtro
  if (municipioActivo) {
    const btnMunicipio = document.createElement("button");
    btnMunicipio.innerHTML = `✕ ${municipioActivo}`;
    btnMunicipio.className =
      "ml-2 bg-blue-100 text-blue-700 text-sm font-medium px-3 py-1 rounded-full hover:bg-blue-200 transition";
    btnMunicipio.addEventListener("click", () => {
      // ✅ Reiniciar filtro, limpiar mensajes y recargar lista completa
      selectMunicipio.value = "";
      const mensajesContainerExistente = document.getElementById('mensajesContainer');
      if (mensajesContainerExistente) mensajesContainerExistente.remove(); // 🚀 Elimina mensajes antes de recargar
      cargarLugares({ municipioFiltro: null }).catch((error) => {
        console.error('❌ Error recargando lugares tras limpiar municipio:', error);
      });
    });
    mensajeBase.appendChild(btnMunicipio);
  }

  try {
    let referencia = null;

    // 🧭 Coordenadas del usuario
    const coordsUsuario = await new Promise((resolve) => {
      if (!navigator.geolocation) return resolve(null);
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
        () => resolve(null)
      );
    });

    // 🗺️ Coordenadas del municipio seleccionado
    if (municipioActivo) {
      const { data: muni } = await supabase
        .from("Municipios")
        .select("latitud, longitud")
        .eq("nombre", municipioActivo)
        .maybeSingle();

      if (muni?.latitud && muni?.longitud) {
        referencia = { lat: parseFloat(muni.latitud), lon: parseFloat(muni.longitud) };
      } else if (coordsUsuario) {
        referencia = coordsUsuario;
      }
    } else {
      referencia = coordsUsuario;
    }

    // 🔍 Buscar lugares cercanos dentro de 25 km
    if (referencia) {
      const cercanos = lugares
        .filter((l) => {
          const lat = parseFloat(l.latitud);
          const lon = parseFloat(l.longitud);
          return lat && lon && calcularDistancia(referencia.lat, referencia.lon, lat, lon) <= 25;
        })
        .map((l) => ({
          ...l,
          distanciaKm: calcularDistancia(
            referencia.lat,
            referencia.lon,
            parseFloat(l.latitud),
            parseFloat(l.longitud)
          ),
        }))
        .sort((a, b) => a.distanciaKm - b.distanciaKm);

      if (cercanos.length > 0) {
        const bloqueCercanos = document.createElement("div");
        bloqueCercanos.className = "text-center mt-8 mb-4";
        bloqueCercanos.innerHTML = `
          <h3 class="text-lg font-semibold text-gray-800 mb-1">
            Lugares de interés cerca de <span class="text-[#3ea6c4]">${municipioActivo}</span>:
          </h3>
          <p class="text-sm text-gray-600 italic mb-4">Mostrando resultados cercanos...</p>
        `;
        mensajesContainer.appendChild(bloqueCercanos);

        cercanos.slice(0, 10).forEach((lugar) => {
          const card = crearCardLugar(lugar);
          contenedor.appendChild(card);
        });
      } else {
        const sinCercanos = document.createElement("p");
        sinCercanos.className = "text-gray-600 mt-4 italic";
        sinCercanos.textContent = `Tampoco se encontraron lugares de interés cercanos a ${municipioActivo || 'tu ubicación'}.`;
        mensajesContainer.appendChild(sinCercanos);
      }
    }
  } catch (error) {
    console.error("❌ Error mostrando lugares cercanos:", error.message);
  }

  const bannerFinal = await crearBannerElemento("banner-bottom");
  if (bannerFinal) contenedor.appendChild(bannerFinal);
  return;
}

    const fragment = document.createDocumentFragment();
    let cartasEnFila = 0;
    let totalFilas = 0;

    for (let i = 0; i < filtrados.length; i++) {
      const lugar = filtrados[i];
      const card = crearCardLugar(lugar);
      if (card instanceof HTMLElement) {
        fragment.appendChild(card);
        cartasEnFila += 1;

        const esUltimaCarta = i === filtrados.length - 1;
        const filaCompleta = cartasEnFila === 2 || esUltimaCarta;

        if (filaCompleta) {
          totalFilas += 1;
          cartasEnFila = 0;

          const debeInsertarIntermedio = totalFilas % 4 === 0 && !esUltimaCarta;
          if (debeInsertarIntermedio) {
            const bannerIntermedio = await crearBannerElemento('banner-inline');
            if (currentRender !== renderVersion) return;
            if (bannerIntermedio) fragment.appendChild(bannerIntermedio);
          }
        }
      }
    }

    const debeAgregarFinal = totalFilas === 0 || totalFilas % 4 !== 0;
    if (debeAgregarFinal) {
      const bannerFinal = await crearBannerElemento('banner-bottom');
      if (currentRender !== renderVersion) return;
      if (bannerFinal) fragment.appendChild(bannerFinal);
    }

    contenedor.appendChild(fragment);
  } catch (error) {
    console.error('❌ Error al renderizar lugares:', error);
    mostrarError(contenedor, 'No pudimos mostrar los lugares.', '⚠️');
  }
}

// ---------- Pastillas (mismo estilo que el listado de playas) ----------
function estiloPastilla(boton, activo, colores = {}) {
  const on = colores.on || '#3ea6c4';
  boton.setAttribute('aria-pressed', activo ? 'true' : 'false');
  boton.style.background = activo ? on : (colores.offFondo || '#fff');
  boton.style.color = activo ? '#fff' : (colores.offTexto || '#1e6f86');
  boton.style.borderColor = activo ? on : (colores.offBorde || '#d7edf3');
}

function crearPastilla(texto, icono, activo, alTocar) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[14px] font-medium whitespace-nowrap transition';
  if (icono) {
    const i = document.createElement('i');
    i.className = `${icono} text-[13px]`;
    i.setAttribute('aria-hidden', 'true');
    b.appendChild(i);
  }
  b.appendChild(document.createTextNode(texto));
  estiloPastilla(b, activo);
  b.addEventListener('click', alTocar);
  return b;
}

function categoriasOrdenadas() {
  // Las que tienen más lugares primero
  const conteo = new Map();
  for (const l of lugares) for (const c of new Set(l.categorias || [])) conteo.set(c, (conteo.get(c) || 0) + 1);
  return [...conteo.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
    .map(([nombre, cantidad]) => ({ nombre, cantidad }));
}

function etiquetaCategoria(nombre) {
  const clave = normalizarTexto(nombre);
  return { texto: CATEGORIA_CORTA[clave] || nombre, icono: CATEGORIA_ICONO[clave] || 'fa-solid fa-location-dot' };
}

// Una sola fila: "Todas" + las que quepan + "Ver más" (abre la lista completa)
function renderChipsCategorias() {
  if (!chipsCategorias) return;
  const cats = categoriasOrdenadas();
  if (categoriaSel && !cats.some((c) => c.nombre === categoriaSel)) categoriaSel = '';

  const todas = crearPastilla(t('listadoLugares.todas'), null, !categoriaSel, () => elegirCategoria(''));
  const chips = cats.map((c) => {
    const { texto, icono } = etiquetaCategoria(c.nombre);
    const b = crearPastilla(texto, icono, categoriaSel === c.nombre, () => elegirCategoria(categoriaSel === c.nombre ? '' : c.nombre));
    b.dataset.categoria = c.nombre;
    return b;
  });
  const verMas = crearPastilla('Ver más', 'fa-solid fa-chevron-down', false, abrirListaCategorias);
  verMas.dataset.verMas = '1';

  // Llenar la fila: se prueban en orden y se dejan las que caben junto a "Ver más"
  chipsCategorias.replaceChildren(todas, verMas);
  const cabe = () => chipsCategorias.scrollWidth <= chipsCategorias.clientWidth + 1;
  const visibles = [];
  for (const chip of chips) {
    chipsCategorias.insertBefore(chip, verMas);
    if (cabe()) visibles.push(chip);
    else chip.remove();
  }
  // Si la elegida quedó escondida, "Ver más" muestra su nombre y se marca activa
  const escondida = categoriaSel && !visibles.some((b) => b.dataset.categoria === categoriaSel);
  if (escondida) {
    const { texto, icono } = etiquetaCategoria(categoriaSel);
    verMas.replaceChildren();
    const i = document.createElement('i');
    i.className = `${icono} text-[13px]`;
    i.setAttribute('aria-hidden', 'true');
    const d = document.createElement('i');
    d.className = 'fa-solid fa-chevron-down text-[11px]';
    d.setAttribute('aria-hidden', 'true');
    verMas.append(i, document.createTextNode(texto), d);
    estiloPastilla(verMas, true);
    while (visibles.length && !cabe()) {
      visibles.pop().remove();
    }
  }
  // Si caben todas, "Ver más" sobra
  if (!escondida && visibles.length === chips.length) verMas.remove();
}

// Lista completa de categorías (sube desde abajo)
function abrirListaCategorias() {
  document.getElementById('hojaCategorias')?.remove();
  const fondo = document.createElement('div');
  fondo.id = 'hojaCategorias';
  fondo.className = 'fixed inset-0 z-[100] flex items-end justify-center';
  fondo.style.background = 'rgba(0,0,0,.45)';

  const hoja = document.createElement('div');
  hoja.className = 'w-full max-w-md bg-white rounded-t-3xl shadow-xl p-4 pb-6 max-h-[75vh] overflow-y-auto';
  hoja.setAttribute('role', 'dialog');
  hoja.setAttribute('aria-modal', 'true');

  const cabeza = document.createElement('div');
  cabeza.className = 'flex items-center justify-between mb-2';
  const titulo = document.createElement('h2');
  titulo.className = 'text-lg font-semibold text-gray-900';
  titulo.textContent = t('listadoLugares.categorias').replace(/:\s*$/, '');
  const cerrar = document.createElement('button');
  cerrar.type = 'button';
  cerrar.className = 'w-9 h-9 rounded-full bg-gray-100 text-gray-600 flex items-center justify-center';
  cerrar.setAttribute('aria-label', 'Cerrar');
  cerrar.innerHTML = '<i class="fa-solid fa-xmark" aria-hidden="true"></i>';
  cabeza.append(titulo, cerrar);
  hoja.appendChild(cabeza);

  const cerrarHoja = () => fondo.remove();
  const fila = (texto, icono, cantidad, activo, alTocar) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'w-full flex items-center gap-3 px-3 py-3 rounded-xl text-left text-[16px] font-medium';
    b.style.background = activo ? '#f4f9fb' : 'transparent';
    b.style.color = activo ? '#1e6f86' : '#374151';
    const ic = document.createElement('span');
    ic.className = 'w-9 h-9 rounded-full flex items-center justify-center shrink-0';
    ic.style.background = '#f4f9fb';
    ic.style.color = '#1e6f86';
    ic.innerHTML = `<i class="${icono || 'fa-solid fa-border-all'}" aria-hidden="true"></i>`;
    const nombre = document.createElement('span');
    nombre.className = 'flex-1';
    nombre.textContent = texto;
    b.append(ic, nombre);
    if (cantidad != null) {
      const n = document.createElement('span');
      n.className = 'text-sm text-gray-400';
      n.textContent = String(cantidad);
      b.appendChild(n);
    }
    if (activo) {
      const ok = document.createElement('i');
      ok.className = 'fa-solid fa-check text-[#3ea6c4]';
      ok.setAttribute('aria-hidden', 'true');
      b.appendChild(ok);
    }
    b.addEventListener('click', () => {
      cerrarHoja();
      alTocar();
    });
    return b;
  };

  hoja.appendChild(fila(t('listadoLugares.todas'), 'fa-solid fa-border-all', lugares.length, !categoriaSel, () => elegirCategoria('')));
  for (const c of categoriasOrdenadas()) {
    const { icono } = etiquetaCategoria(c.nombre);
    hoja.appendChild(fila(c.nombre, icono, c.cantidad, categoriaSel === c.nombre, () => elegirCategoria(c.nombre)));
  }

  fondo.appendChild(hoja);
  fondo.addEventListener('click', (e) => { if (e.target === fondo) cerrarHoja(); });
  cerrar.addEventListener('click', cerrarHoja);
  document.addEventListener('keydown', function esc(e) {
    if (e.key === 'Escape') { cerrarHoja(); document.removeEventListener('keydown', esc); }
  });
  document.body.appendChild(fondo);
}

// Volver a ver cuántas caben cuando cambia el ancho o terminan de cargar las letras
let resizeCategorias = null;
let anchoCategorias = 0;
const reajustarCategorias = () => {
  clearTimeout(resizeCategorias);
  resizeCategorias = setTimeout(() => {
    if (lugares.length) renderChipsCategorias();
  }, 150);
};
window.addEventListener('resize', reajustarCategorias);
document.fonts?.ready?.then(reajustarCategorias);
if (chipsCategorias && 'ResizeObserver' in window) {
  new ResizeObserver(([entrada]) => {
    const ancho = Math.round(entrada.contentRect.width);
    if (ancho && ancho !== anchoCategorias) {
      anchoCategorias = ancho;
      reajustarCategorias();
    }
  }).observe(chipsCategorias);
}

// El menú de ubicación mezcla áreas (valor "a:3") y pueblos (valor = nombre del pueblo)
function municipioActual() {
  const v = selectMunicipio?.value || '';
  return v && !v.startsWith('a:') ? v : '';
}

async function elegirUbicacion(valor) {
  const url = new URL(window.location.href);
  url.searchParams.delete('idMunicipio');
  if (valor.startsWith('a:')) {
    const n = Number.parseInt(valor.slice(2), 10);
    areaSel = Number.isFinite(n) ? n : null;
    areaNombre = selectMunicipio.selectedOptions?.[0]?.textContent || '';
  } else {
    areaSel = null;
    areaNombre = '';
  }
  if (areaSel) url.searchParams.set('idArea', String(areaSel));
  else url.searchParams.delete('idArea');
  window.history.replaceState({}, '', url);
  mostrarCargando(contenedor, 'Cargando lugares...', '📍');
  await cargarLugares({ municipioFiltro: municipioActual() || null });
}

function elegirCategoria(cat) {
  categoriaSel = cat;
  renderChipsCategorias();
  renderizarLugares();
}

function renderChipsExtras() {
  if (!chipsExtras) return;
  // Tres del mismo ancho en una sola línea
  const ajustar = (b) => {
    b.className = 'w-full min-w-0 inline-flex items-center justify-center gap-1 rounded-full border px-1.5 py-1.5 text-[13px] font-medium whitespace-nowrap transition';
    const texto = [...b.childNodes].find((n) => n.nodeType === 3);
    if (texto) {
      const s = document.createElement('span');
      s.className = 'truncate';
      s.textContent = texto.textContent;
      texto.replaceWith(s);
    }
    return b;
  };
  const abierto = crearPastilla(t('area.abierto'), 'fa-regular fa-clock', filtroAbierto, () => {
    filtroAbierto = !filtroAbierto;
    renderChipsExtras();
    renderizarLugares();
  });
  estiloPastilla(abierto, filtroAbierto, { on: '#22a052' });
  chipsExtras.replaceChildren(
    ajustar(abierto),
    ajustar(crearPastilla(t('area.gratis'), 'fa-solid fa-tag', filtroGratis, () => {
      filtroGratis = !filtroGratis;
      renderChipsExtras();
      renderizarLugares();
    })),
    ajustar(crearPastilla('Favoritos', 'fa-solid fa-heart', filtroFavoritos, () => {
      filtroFavoritos = !filtroFavoritos;
      renderChipsExtras();
      renderizarLugares();
    }))
  );
}

function pintarBotonCercania() {
  if (!btnCercania) return;
  estiloPastilla(btnCercania, ordenCercania);
}

async function llenarSelects() {
  renderChipsCategorias();
  renderChipsExtras();
  pintarBotonCercania();
}

inputBuscar.addEventListener('input', renderizarLugares);
selectMunicipio.addEventListener('change', async () => {
  if (cargandoMunicipio) return;
  cargandoMunicipio = true;
  try {
    await elegirUbicacion(selectMunicipio.value || '');
  } catch (error) {
    console.error('❌ Error recargando por municipio:', error);
  } finally {
    cargandoMunicipio = false;
  }
});

// "Por cercanía": ordena por tiempo en carro; si todavía no hay ubicación, se pide al tocarlo
btnCercania?.addEventListener('click', () => {
  if (ordenCercania || (typeof latUsuario === 'number' && typeof lonUsuario === 'number')) {
    ordenCercania = !ordenCercania;
    pintarBotonCercania();
    renderizarLugares();
    return;
  }
  if (!('geolocation' in navigator)) return;
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      latUsuario = pos.coords.latitude;
      lonUsuario = pos.coords.longitude;
      try {
        lugares = await calcularTiemposParaLugares(lugares, { lat: latUsuario, lon: lonUsuario });
      } catch (error) {
        console.error('❌ Error calculando distancias:', error);
      }
      ordenCercania = true;
      pintarBotonCercania();
      renderizarLugares();
    },
    () => {},
    { enableHighAccuracy: false, timeout: 10000 }
  );
});

async function inicializarLugares({ lat, lon } = {}) {
  if (contenedor) {
    mostrarCargando(contenedor, 'Cargando lugares...', '📍');
  }

  try {
    if (typeof lat === 'number' && typeof lon === 'number') {
      latUsuario = lat;
      lonUsuario = lon;
      municipioInicialDetectado = await detectarMunicipioUsuario({ lat, lon });
    }

    if (areaSel) {
      const { data: area } = await supabase.from('Area').select('nombre').eq('idArea', areaSel).maybeSingle();
      areaNombre = area?.nombre || '';
    }
    await cargarMunicipios();
    let municipioDefault = experienceListing?'':resolverMunicipioSelectValue(municipioInicialDetectado);
    if (areaSel) {
      municipioDefault = '';
      if (Number.isFinite(municipioParam)) {
        const { data: muni } = await supabase.from('Municipios').select('nombre').eq('id', municipioParam).maybeSingle();
        municipioDefault = resolverMunicipioSelectValue(muni?.nombre || '');
      }
    }
    if (municipioDefault) {
      selectMunicipio.value = municipioDefault;
    } else if (areaSel) {
      selectMunicipio.value = `a:${areaSel}`;
    }
    await cargarLugares({
      municipioFiltro: municipioDefault || null,
    });
  } catch (error) {
    console.error('❌ Error inicializando lugares:', error);
    if (contenedor) {
      mostrarError(contenedor, 'No pudimos cargar los lugares.', '⚠️');
    }
  }
}

if ('geolocation' in navigator) {
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      await inicializarLugares({
        lat: pos.coords.latitude,
        lon: pos.coords.longitude
      });
    },
    async () => {
      console.warn('❗ Usuario no permitió ubicación.');
      await inicializarLugares();
    }
  );
} else {
  inicializarLugares();
}

async function cargarMunicipios() {
  const [{ data: areas, error: errorAreas }, { data: municipios, error }] = await Promise.all([
    supabase.from('Area').select('idArea, nombre').order('nombre', { ascending: true }),
    supabase.from('Municipios').select('nombre').order('nombre', { ascending: true }),
  ]);
  if (errorAreas) console.error('❌ Error cargando áreas:', errorAreas);
  if (error) {
    console.error('❌ Error cargando municipios:', error);
    return;
  }

  // Todo Puerto Rico, luego las áreas y luego los pueblos
  selectMunicipio.innerHTML = '';
  const todo = document.createElement('option');
  todo.value = '';
  todo.textContent = 'Todo Puerto Rico';
  selectMunicipio.appendChild(todo);

  if (areas?.length) {
    const grupoAreas = document.createElement('optgroup');
    grupoAreas.label = 'Áreas';
    for (const a of areas) {
      const op = document.createElement('option');
      op.value = `a:${a.idArea}`;
      op.textContent = a.nombre;
      grupoAreas.appendChild(op);
    }
    selectMunicipio.appendChild(grupoAreas);
  }

  const grupoPueblos = document.createElement('optgroup');
  grupoPueblos.label = 'Municipios';
  (municipios || []).forEach((m) => {
    const option = document.createElement('option');
    option.value = m.nombre;
    option.textContent = m.nombre;
    grupoPueblos.appendChild(option);
  });
  selectMunicipio.appendChild(grupoPueblos);

  if (areaSel) selectMunicipio.value = `a:${areaSel}`;
}
