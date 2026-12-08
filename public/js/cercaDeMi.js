import { obtenerClima } from './obtenerClima.js';
import { getDrivingDistance, formatTiempo } from '../shared/osrmClient.js';
import { formatearTelefonoDisplay, formatearTelefonoHref } from '../shared/pkg/utils/formatters.js';
// public/js/cercaDeMi.js
import { supabase } from '../shared/supabaseClient.js';
import { t, getLang } from './i18n.js';
import { fotoPlaya, PLAYA_PLACEHOLDER } from './playaSinImagen.js';
import { resolverPlanComercio } from '../shared/planes.js';
import { fetchCercanosParaCoordenadas } from './buscarComerciosListado.js';
import { mostrarPopupUbicacionDenegada, showPopupFavoritosVacios } from './popups.js';
import { requireAuthSilent, showAuthModal, ACTION_MESSAGES } from './authGuard.js';
import { showPopup as showPopupManager } from './popupManager.js';
import { calcularTiempoEnVehiculo, calcularDistanciaHaversineKm } from '../shared/utils.js';

const FALLBACK_USER_IMG = 'https://cdn-icons-png.flaticon.com/512/149/149071.png';
const USER_MARKER_Z_INDEX = 10000;

function getNavCopy() {
  const lang = String(getLang() || 'es').toLowerCase().split('-')[0];
  if (lang === 'es') {
    return {
      openGps: 'Abrir GPS',
      title: 'Elegir navegación',
      body: '¿Con qué app deseas abrir la ruta?',
      google: 'Google Maps',
      waze: 'Waze',
      cancel: 'Cancelar',
    };
  }
  return {
    openGps: 'Open GPS',
    title: 'Choose navigation',
    body: 'Which app do you want to use for directions?',
    google: 'Google Maps',
    waze: 'Waze',
    cancel: 'Cancel',
  };
}

function openWithFallback(nativeUrl, webUrl) {
  let hidden = false;
  const markHidden = () => {
    hidden = true;
  };
  const cleanup = () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', markHidden);
  };
  const onVisibility = () => {
    if (document.hidden) {
      hidden = true;
    }
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', markHidden);

  try {
    window.location.href = nativeUrl;
  } catch (_) {
    window.open(webUrl, '_blank', 'noopener');
    cleanup();
    return;
  }

  setTimeout(() => {
    cleanup();
    if (!hidden) {
      window.open(webUrl, '_blank', 'noopener');
    }
  }, 900);
}

function showNavigationPicker({ lat, lon }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

  const copy = getNavCopy();
  const destination = `${lat},${lon}`;
  const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  const googleNative = isIOS
    ? `comgooglemaps://?daddr=${destination}&directionsmode=driving`
    : `google.navigation:q=${destination}&mode=d`;
  const googleWeb = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=driving`;
  const wazeNative = `waze://?ll=${lat},${lon}&navigate=yes`;
  const wazeWeb = `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;

  showPopupManager({
    title: copy.title,
    message: copy.body,
    buttons: [
      {
        text: copy.cancel,
      },
      {
        text: copy.google,
        primary: true,
        onClick: () => openWithFallback(googleNative, googleWeb),
      },
      {
        text: copy.waze,
        primary: true,
        onClick: () => openWithFallback(wazeNative, wazeWeb),
      },
    ],
  });
}

function attachGpsAction(cardNode, comercio = {}) {
  const lat = Number(comercio.latitud ?? comercio.lat ?? comercio.latitude);
  const lon = Number(comercio.longitud ?? comercio.lon ?? comercio.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

  const hasGpsButton = cardNode.querySelector('[data-map-nav-action="true"]');
  if (hasGpsButton) return;

  const timeRow = Array.from(cardNode.querySelectorAll('div')).find((el) =>
    el.querySelector('i.fa-car, i.fas.fa-car')
  );
  if (!timeRow || !timeRow.parentElement) return;

  const copy = getNavCopy();
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.mapNavAction = 'true';
  button.className =
    'gps-open-btn mx-auto -mt-2 mb-3 inline-flex items-center justify-center gap-1 rounded-full border border-[#a8dcee] bg-[#edf9fd] px-3 py-1 text-sm font-medium text-[#3ea6c4] hover:bg-[#dff4fb] transition';
  button.innerHTML = `<i class="fas fa-location-arrow text-[#3ea6c4]"></i> ${copy.openGps}`;
  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    showNavigationPicker({ lat, lon });
  });

  timeRow.insertAdjacentElement('afterend', button);
}

function crearIconoUsuario(src, headingDeg = null) {
  const safeSrc = typeof src === 'string' && src.trim() ? src.trim() : FALLBACK_USER_IMG;
  const hasHeading = Number.isFinite(headingDeg);
  const pointer = hasHeading
    ? `
      <div style="
        position:absolute;
        inset:0;
        transform: rotate(${headingDeg}deg);
        transform-origin: 50% 50%;
        pointer-events:none;
      ">
        <div style="
          position:absolute;
          left:50%;
          top:-6px;
          transform: translateX(-50%);
          width:0;height:0;
          border-left:6px solid transparent;
          border-right:6px solid transparent;
          border-bottom:12px solid #2563eb;
          filter: drop-shadow(0 2px 3px rgba(0,0,0,0.35));
        "></div>
      </div>
    `
    : '';

  return L.divIcon({
    className: 'user-marker',
    html: `
      <div style="
        position: relative;
        width: 48px;
        height: 48px;
        overflow: visible;
      ">
        ${pointer}
        <div style="
          width: 48px;
          height: 48px;
          border-radius: 50%;
          overflow: hidden;
          border: 3px solid white;
          box-shadow: 0 0 10px rgba(0,0,0,0.3);
          background: white;
        ">
          <img src="${safeSrc}"
               style="width:100%;height:100%;object-fit:cover;"
               onerror="this.onerror=null;this.src='${FALLBACK_USER_IMG}'" />
        </div>
      </div>
    `,
    iconSize: [48, 48],
    iconAnchor: [24, 48],
    popupAnchor: [0, -40],
  });
}

async function obtenerImagenUsuario(idUsuario) {
  if (userIconSrc) return userIconSrc;
  if (!idUsuario) {
    userIconSrc = FALLBACK_USER_IMG;
    return userIconSrc;
  }

  try {
    const { data, error } = await supabase
      .from('usuarios')
      .select('imagen')
      .eq('id', idUsuario)
      .single();

    const imagenPerfil = typeof data?.imagen === 'string' ? data.imagen.trim() : '';
    if (error || !imagenPerfil) {
      userIconSrc = FALLBACK_USER_IMG;
      return userIconSrc;
    }

    userIconSrc = imagenPerfil;
    return userIconSrc;
  } catch (err) {
    userIconSrc = FALLBACK_USER_IMG;
    return userIconSrc;
  }
}
const PLACEHOLDER_LOGO =
  'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/enpr/imgLogoNoDisponible.jpg';

const CATEGORY_COLORS = {
  1: '#2563eb',
  2: '#16a34a',
  3: '#f97316',
  4: '#ec4899',
  5: '#9333ea',
  6: '#facc15',
  7: '#0ea5e9',
};

let map, markersLayer, userMarker;
let userLat = null;
let userLon = null;
let userAccuracyCircle = null;
let geoWatchId = null;


let siguiendoUsuario = true;
let ultimaPosicion = null;
let userIconSrc = null;
let userHeadingDeg = null;
let lastHeadingApplied = null;
let searchCenter = null;
let nearbyRequest = 0;
const mapStatus = document.getElementById('mapStatus');
let placeType = 'all';
let listMode = false;
let selectedPlaceKey = null;
let currentPlaces = [];
const placeKey = p => `${p.isBeach ? 'beach' : 'commerce'}:${p.id}`;
function syncPlaceControls() {
  document.querySelectorAll('[data-place-type]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.placeType === placeType)));
  $btnToggleFiltros.hidden = placeType === 'beach';
  if (placeType === 'beach') { $panelFiltros.classList.add('hidden'); $btnToggleFiltros.setAttribute('aria-expanded', 'false'); }
  $search.placeholder = 'Busca un comercio o una playa';
}
let promesaCategorias = Promise.resolve();
// Botones de categoría: qué tipo de lugar y qué categoría de comercio
const CHIPS = {
  todos: { tipo: 'all', categoria: '' },
  comida: { tipo: 'commerce', categoria: '1' },
  jangueo: { tipo: 'commerce', categoria: '11' },
  coffee: { tipo: 'commerce', categoria: '4' },
  playas: { tipo: 'beach', categoria: '' },
};
function chipActual() {
  const cat = $filtroCategoria?.value || '';
  return Object.keys(CHIPS).find((k) => CHIPS[k].tipo === placeType && CHIPS[k].categoria === cat) || (placeType === 'beach' ? 'playas' : null);
}
function syncChips() {
  const actual = chipActual();
  document.querySelectorAll('#chipsMapa [data-chip]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.chip === actual)));
}
async function elegirChip(clave) {
  const chip = CHIPS[clave];
  if (!chip) return;
  closeCommerce();
  placeType = chip.tipo;
  syncPlaceControls();
  await promesaCategorias;
  if (chip.categoria && !$filtroCategoria.querySelector(`option[value="${chip.categoria}"]`)) {
    const op = document.createElement('option'); op.value = chip.categoria; op.textContent = clave; $filtroCategoria.appendChild(op);
  }
  const cambiaCategoria = ($filtroCategoria.value || '') !== chip.categoria;
  $filtroCategoria.value = chip.categoria;
  syncChips();
  if (cambiaCategoria) loadNearby(); else aplicarFiltros();
}
function textoBotonLista() {
  const b = document.getElementById('togglePlaceList');
  if (b) b.innerHTML = listMode ? 'Ver mapa <i class="fa-solid fa-chevron-down" aria-hidden="true"></i>' : 'Ver lista <i class="fa-solid fa-chevron-up" aria-hidden="true"></i>';
  document.getElementById('hojaLugares')?.classList.toggle('en-lista', listMode);
}
// Las tarjetas de la hoja de abajo: los 10 más cercanos
function renderHoja() {
  const titulo = document.getElementById('hojaTitulo');
  const carrusel = document.getElementById('hojaCarrusel');
  if (!titulo || !carrusel) return;
  const n = currentPlaces.length;
  const que = placeType === 'beach' ? (n === 1 ? 'playa' : 'playas') : (n === 1 ? 'lugar' : 'lugares');
  titulo.textContent = n ? `${n} ${que} en esta zona` : 'Nada en esta zona todavía';
  carrusel.replaceChildren();
  currentPlaces.map((p) => ({ p, km: kmDesdeUsuario(p) }))
    .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9))
    .slice(0, 10)
    .forEach(({ p, km }) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'hoja-tarjeta';
      const img = document.createElement('img');
      img.src = p.portada || p.imagen || p.logo || PLACEHOLDER_LOGO;
      img.alt = '';
      img.loading = 'lazy';
      img.onerror = () => { img.onerror = null; img.src = PLACEHOLDER_LOGO; };
      const info = document.createElement('div');
      const nombre = document.createElement('strong'); nombre.textContent = p.nombre || '';
      const tipo = document.createElement('small'); tipo.className = 't-tipo';
      tipo.textContent = [p.isBeach ? 'Playa' : (obtenerCategoriasOriginales(p)[0] || ''), p.municipio || p.pueblo || ''].filter(Boolean).join(' · ');
      const linea = document.createElement('small'); linea.className = 't-linea';
      const open = p.abierto ?? p.abiertoAhora ?? p.abierto_ahora;
      if (!p.isBeach && (open === true || open === false)) {
        const o = document.createElement('b');
        o.textContent = open ? 'Abierto' : 'Cerrado';
        o.style.color = open ? '#15803d' : '#6b7280';
        linea.append(o);
      }
      if (km != null) {
        if (linea.childNodes.length) linea.append(document.createTextNode(' · '));
        linea.append(document.createTextNode(`🚗 ${calcularTiempoEnVehiculo(km).texto.replace(/^0 min$/, '1 min')}`));
      }
      info.append(nombre, tipo, linea);
      card.append(img, info);
      card.addEventListener('click', () => {
        const marker = markersLayer.getLayers().find((m) => m.placeKey === placeKey(p));
        if (!marker) return;
        const abrir = () => showCommerce(p, marker);
        if (typeof markersLayer.zoomToShowLayer === 'function') markersLayer.zoomToShowLayer(marker, abrir);
        else { map.setView(marker.getLatLng(), Math.max(map.getZoom(), 15)); abrir(); }
      });
      carrusel.append(card);
    });
}
// Distancia en km desde la persona (o desde el centro del mapa si no hay ubicación)
function kmDesdeUsuario(p) {
  const lat = Number(p.latitud ?? p.lat), lon = Number(p.longitud ?? p.lon);
  const oLat = Number.isFinite(userLat) ? userLat : map?.getCenter()?.lat;
  const oLon = Number.isFinite(userLon) ? userLon : map?.getCenter()?.lng;
  if (![lat, lon, oLat, oLon].every(Number.isFinite)) return null;
  return calcularDistanciaHaversineKm(oLat, oLon, lat, lon);
}
function renderPlaceList() {
  const list = document.getElementById('nearbyList');
  list.replaceChildren();
  if (!currentPlaces.length) { list.textContent = mapStatus.textContent; return; }
  // De la más cercana a la más lejana
  const ordenados = currentPlaces.map((p) => ({ p, km: kmDesdeUsuario(p) }))
    .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
  ordenados.forEach(({ p, km }) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'place-list-card';
    const photo = document.createElement('img'); photo.src = p.portada || p.imagen || p.logo || PLACEHOLDER_LOGO; photo.alt = ''; photo.loading = 'lazy';
    photo.onerror = () => { photo.hidden = true; };
    const text = document.createElement('span'); text.className = 'place-list-text';
    const nombre = document.createElement('strong'); nombre.textContent = p.nombre || '';
    const tipo = document.createElement('small'); tipo.className = 'place-list-tipo';
    tipo.textContent = [p.isBeach ? 'Playa' : (obtenerCategoriasOriginales(p)[0] || ''), p.municipio || p.pueblo || ''].filter(Boolean).join(' · ');
    const linea = document.createElement('small'); linea.className = 'place-list-linea';
    const open = p.abierto ?? p.abiertoAhora ?? p.abierto_ahora;
    if (!p.isBeach && open === true) { const o = document.createElement('b'); o.className = 'nearby-open'; o.textContent = 'Abierto'; linea.append(o); }
    else if (!p.isBeach && open === false) { const o = document.createElement('b'); o.className = 'nearby-closed'; o.textContent = 'Cerrado'; linea.append(o); }
    if (km != null) {
      if (linea.childNodes.length) linea.append(document.createTextNode(' · '));
      linea.append(document.createTextNode(`🚗 ${calcularTiempoEnVehiculo(km).texto.replace(/^0 min$/, '1 min')} · ${km < 10 ? km.toFixed(1) : Math.round(km)} km`));
    }
    text.append(nombre, tipo, linea);
    button.append(photo,text);
    button.onclick = () => {
      listMode = false; list.hidden = true; textoBotonLista();
      const marker = markersLayer.getLayers().find(m => m.placeKey === placeKey(p));
      if (marker) showCommerce(p,marker);
    };
    list.append(button);
  });
}
function saveMapView() {
  try { sessionStorage.setItem('findixi-map-view', JSON.stringify({center:map.getCenter(),zoom:map.getZoom(),placeType,search:$search.value,radioKm:$radio.value,category:$filtroCategoria.value,open:$filtroAbierto.checked,favorites:$filtroFavoritos.checked})); } catch {}
}
let beaches = [];
let beachesError = false;
async function loadBeaches() {
  try {
    const { data, error } = await supabase.from('playas')
      .select('id,nombre,municipio,imagen,latitud,longitud,acceso').or('activo.is.null,activo.eq.true').limit(1000);
    if (error) throw error;
    beaches = (data || []).filter(p => p.latitud != null && p.longitud != null &&
      Number(p.latitud) >= 17 && Number(p.latitud) <= 19 &&
      Number(p.longitud) >= -68 && Number(p.longitud) <= -65)
      .map(p => ({ ...p, isBeach: true, logo: fotoPlaya(p.imagen) || PLAYA_PLACEHOLDER }));
  } catch (error) { beachesError = true; console.warn('No se pudieron cargar las playas', error); }
  aplicarFiltros();
}
// Una vez por tipo (Todos / Comercios / Playas): si no hay nada a la vista, se aleja el mapa
// lo justo para enseñar los 3 más cercanos, en vez de decir que no hay nada.
const ajusteHecho = new Set();
function mostrarLoMasCercano() {
  const claveAjuste = `${placeType}:${$filtroCategoria?.value || ''}`;
  if (ajusteHecho.has(claveAjuste)) return false;
  const c = map.getCenter();
  const candidatos = [
    ...(placeType === 'commerce' ? [] : beaches),
    ...(placeType === 'beach' ? [] : comerciosOriginales),
  ].map((p) => ({ p, km: calcularDistanciaHaversineKm(c.lat, c.lng, Number(p.latitud), Number(p.longitud)) }))
    .filter((x) => Number.isFinite(x.km))
    .sort((a, b) => a.km - b.km)
    .slice(0, 3);
  if (!candidatos.length) return false;
  ajusteHecho.add(claveAjuste);
  const puntos = [[c.lat, c.lng], ...candidatos.map((x) => [Number(x.p.latitud), Number(x.p.longitud)])];
  map.once('moveend', () => aplicarFiltros());
  map.fitBounds(L.latLngBounds(puntos), { padding: [50, 50], maxZoom: 15 });
  setMapStatus(placeType === 'beach' ? 'Te enseñamos las playas más cercanas' : 'Te enseñamos lo más cercano');
  return true;
}
function renderPlaces(comercios) {
  const term = normalizarTextoPlano($search?.value || '');
  const visibleBeaches = placeType === 'commerce' ? [] : beaches.filter(p =>
    map.getBounds().contains([Number(p.latitud), Number(p.longitud)]) &&
    (!term || normalizarTextoPlano(`${p.nombre} ${p.municipio}`).includes(term)));
  const visibleComercios = placeType === 'beach' ? [] : comercios;
  currentPlaces = [...visibleComercios, ...visibleBeaches];
  const hayFiltros = term || (placeType !== 'beach' && ($filtroCategoria.value || $filtroAbierto.checked || $filtroFavoritos.checked));
  if (!currentPlaces.length && !hayFiltros && mostrarLoMasCercano()) return;
  renderMarkers(currentPlaces);
  const parts = [];
  if (placeType !== 'beach') parts.push(`${visibleComercios.length} comercios`);
  if (placeType !== 'commerce') parts.push(beachesError ? 'Playas no disponibles' : `${visibleBeaches.length} playas`);
  setMapStatus(visibleComercios.length || visibleBeaches.length || beachesError
    ? parts.join(' · ') + ' en esta zona'
    : (hayFiltros ? 'No encontramos coincidencias con estos filtros' : 'No hay lugares en esta zona todavía. Aleja el mapa para ver más.'));
  renderPlaceList();
  renderHoja();
  syncChips();
}
let viewportSearchTimer;
let loadedViewport = null;
function scheduleViewportSearch() {
  clearTimeout(viewportSearchTimer);
  if (!map._userMovedManually) return;
  viewportSearchTimer = setTimeout(() => {
    const center = map.getCenter();
    const threshold = Math.max(300, Math.min(1200, map.distance(map.getBounds().getSouthWest(), map.getBounds().getNorthEast()) * 0.2));
    if (loadedViewport && map.distance(center, loadedViewport.center) < threshold && map.getZoom() >= loadedViewport.zoom) {
      aplicarFiltros();
      return;
    }
    searchCenter = center;
    loadNearby({ background: true });
  }, 750);
}

function setMapStatus(message) {
  if (mapStatus) mapStatus.textContent = message;
}
let selectedMarker = null;
function closeCommerce() {
  document.getElementById('selectedCommerce').hidden = true;
  mapStatus.hidden = false;
  const hojaL = document.getElementById('hojaLugares'); if (hojaL) hojaL.hidden = false;
  selectedMarker?.getElement()?.classList.remove('place-selected');
  selectedPlaceKey = null;
  selectedMarker?.getElement()?.focus();
  selectedMarker = null;
}

function showCommerce(comercio, marker) {
  siguiendoUsuario = false;
  map._userMovedManually = true;
  selectedMarker?.getElement()?.classList.remove('place-selected');
  selectedPlaceKey = placeKey(comercio);
  selectedMarker = marker;
  marker.getElement()?.classList.add('place-selected');
  const content = document.getElementById('selectedCommerceContent');
  content.replaceChildren();
  content.classList.toggle('merchant-horizontal', !comercio.isBeach);
  content.classList.toggle('beach-horizontal', !!comercio.isBeach);
  if (!comercio.isBeach) {
    const cover = document.createElement('img');
    cover.className = 'nearby-cover';
    cover.src = comercio.portada || 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/enpr/lugarnodisponible.jpg';
    cover.alt = comercio.nombre || 'Portada del comercio';
    cover.onerror = () => { cover.hidden = true; };
    content.append(cover);
  }
  const summary = document.createElement('div');
  summary.className = 'nearby-summary';
  const img = document.createElement('img');
  img.src = comercio.logo || PLACEHOLDER_LOGO;
  img.alt = '';
  img.onerror = () => { img.onerror = null; img.src = PLACEHOLDER_LOGO; };
  const info = document.createElement('div');
  const title = document.createElement('h3');
  title.textContent = comercio.nombre || 'Comercio';
  title.style.fontWeight = '600';
  const detail = document.createElement('p');
  detail.textContent = comercio.municipio || comercio.pueblo || '';
  const status = document.createElement('p');
  const open = comercio.abierto ?? comercio.abiertoAhora ?? comercio.abierto_ahora;
  status.textContent = comercio.isBeach ? (comercio.acceso || 'Consulta los detalles de acceso en su perfil') : (open === true ? 'Abierto ahora' : 'Consulta el horario en el perfil');
  status.className = open === true ? 'nearby-open' : 'nearby-closed';
  if (!comercio.isBeach && open === false) status.textContent = 'Cerrado ahora';
  info.append(title, detail, status);
  if (comercio.isBeach) {
    status.textContent = 'Consultando clima actual…';
    obtenerClima(Number(comercio.latitud), Number(comercio.longitud)).then(weather => {
      if (!status.isConnected) return;
      if (weather?.iconoURL) { const icon = document.createElement('img'); icon.src = weather.iconoURL; icon.alt = ''; icon.className = 'map-weather-icon'; info.append(icon); }
      status.textContent = weather ? `${weather.temperatura} · ${weather.estado}` : 'Clima no disponible ahora';
    }).catch(() => { if (status.isConnected) status.textContent = 'Clima no disponible ahora'; });
  }
  if (!comercio.isBeach && comercio.telefono) {
    const phone = document.createElement('a');
    phone.className = 'nearby-phone';
    phone.href = formatearTelefonoHref(comercio.telefono);
    phone.textContent = '☎ ' + formatearTelefonoDisplay(comercio.telefono);
    info.append(phone);
  }
  {
    const travel = document.createElement('p');
    travel.className = 'nearby-travel';
    travel.textContent = userMarker ? 'Calculando tiempo de viaje…' : 'Activa tu ubicación para ver el tiempo de viaje';
    info.append(travel);
    if (userMarker && Number.isFinite(userLat) && Number.isFinite(userLon)) {
      getDrivingDistance({lat:userLat, lng:userLon}, {lat:marker.getLatLng().lat,lng:marker.getLatLng().lng})
        .then(route => {
          if (!travel.isConnected) return;
          travel.textContent = Number.isFinite(route?.duracion) && Number.isFinite(route?.distancia)
            ? `🚗 ${formatTiempo(route.duracion)} · ${(route.distancia / 1000).toFixed(1)} km · estimado`
            : 'Tiempo de viaje no disponible';
        }).catch(() => { if (travel.isConnected) travel.textContent = 'Tiempo de viaje no disponible'; });
    }
  }
  summary.append(img, info);
  const actions = document.createElement('div');
  actions.className = 'nearby-actions';
  const profile = document.createElement('a');
  profile.href = `${comercio.isBeach ? 'perfilPlaya' : 'perfilComercio'}.html?id=${encodeURIComponent(comercio.id)}`;
  profile.textContent = comercio.isBeach ? 'Ver playa' : 'Ver comercio';
  const gps = document.createElement('button');
  gps.type = 'button';
  gps.textContent = 'Cómo llegar';
  gps.onclick = () => showNavigationPicker({lat: marker.getLatLng().lat, lon: marker.getLatLng().lng});
  if (comercio.isBeach || resolverPlanComercio(comercio).permite_perfil) actions.append(profile);
  if (!comercio.isBeach) actions.append(gps);
  content.append(summary, actions);
  document.getElementById('selectedCommerce').hidden = false;
  mapStatus.hidden = false;
  const hojaL = document.getElementById('hojaLugares'); if (hojaL) hojaL.hidden = true;
  document.getElementById('closeCommerce').focus({preventScroll: true});
}



const $radio = document.getElementById('radioKm');
const $radioLabel = document.getElementById('radioKmLabel');
const $btnCentrarme = document.getElementById('btnCentrarme');
const $btnRecargar = document.getElementById('btnRecargar');
const $loader = document.getElementById('loader');
const $search = document.getElementById('searchNombre');
const $filtroAbierto = document.getElementById('filtroAbierto');
const $filtroActivos = document.getElementById('filtroActivos');
const $filtroFavoritos = document.getElementById('filtroFavoritos');
const $filtroCategoria = document.getElementById('filtroCategoria');
const $btnToggleFiltros = document.getElementById('btnToggleFiltros');
const $panelFiltros = document.getElementById('panelFiltros');
const $categoriaRow = document.getElementById('categoriaFiltrosRow');
const $geoFallbackPanel = document.getElementById('geoFallbackPanel');
const $geoFallbackStatus = document.getElementById('geoFallbackStatus');
const $fallbackMunicipioSelect = document.getElementById('fallbackMunicipioSelect');
const $btnFallbackApplyMunicipio = document.getElementById('btnFallbackApplyMunicipio');
const $btnFallbackRetryGeo = document.getElementById('btnFallbackRetryGeo');

let comerciosOriginales = [];
let searchDebounceId = null;
let favoritosUsuarioIds = new Set();
let favoritosPromise = null;
let selectedCategoryKeys = new Set();
let municipiosFallback = [];
let geoFallbackReady = false;



let selectedCategory = null;

// 🧩 Relación entre IDs y claves de categorías
const CATEGORY_ID_TO_KEY = {
  1: 'restaurantes',
  2: 'coffee-shops',
  3: 'panaderias',
  4: 'food-trucks',
  5: 'bares',
  6: 'dispensarios',
  11: 'bares', // Bares quedó unido dentro de Jangueo
};

// 🔧 Utilidades para normalizar y obtener categorías de los comercios
const _toArray = (v) => Array.isArray(v) ? v : (v == null ? [] : [v]);
const _norm = (s) => typeof s === 'string' ? s.trim().toLowerCase() : '';

function _keysFromNames(c) {
  const names = [
    c.categoria,
    c.categoria_nombre,
    c.categoriaPrincipal,
    ...(c.categoriasNombre || []),
  ].map(_norm).filter(Boolean);

  const keys = new Set();
  names.forEach(n => {
    CATEGORY_FILTERS.forEach(f => {
      const hit =
        n.includes(f.label.toLowerCase()) ||
        (f.matchers || []).some(m => n.includes(m.toLowerCase()));
      if (hit) keys.add(f.key);
    });
  });
  return keys;
}

function _keysFromIds(c) {
  const ids = _toArray(c.idCategoria);
  const keys = new Set();
  ids.forEach(id => {
    const num = Number(id);
    if (Number.isFinite(num) && CATEGORY_ID_TO_KEY[num]) {
      keys.add(CATEGORY_ID_TO_KEY[num]);
    }
  });
  return keys;
}

// 🔹 Obtiene todas las claves de categoría que aplican a un comercio
function getCategoryKeysFromComercio(c) {
  const keys = _keysFromNames(c);
  if (keys.size === 0) {
    _keysFromIds(c).forEach(k => keys.add(k));
  }
  return Array.from(keys);
}

// 🔹 Comprueba si el comercio coincide con las categorías seleccionadas
function comercioCoincideCategorias(comercio) {
  // Si no hay categorías seleccionadas, mostrar todo
  if (!selectedCategoryKeys.size) return true;

  // Normaliza los nombres de categoría del comercio
  const nombres = [
    comercio.categoria,
    comercio.categoria_nombre,
    comercio.categoriaNombre,
    comercio.categoriaPrincipal,
  ]
    .filter(Boolean)
    .map((x) => x.toLowerCase());

  // Compara con las categorías seleccionadas
  for (const catKey of selectedCategoryKeys) {
    const cat = CATEGORY_FILTERS.find((f) => f.key === catKey);
    if (!cat) continue;

    // Si alguna palabra clave de esa categoría aparece en el comercio, lo muestra
    const tieneCoincidencia = cat.matchers.some((matcher) =>
      nombres.some((n) => n.includes(matcher.toLowerCase()))
    );

    if (tieneCoincidencia) return true;
  }

  return false;
}

/*
// 🎯 Renderiza los botones de categorías
function renderCategoryButtons() {
  if (!$categoriaRow) return;
  $categoriaRow.innerHTML = '';

  // 🧩 Activar todas las categorías al inicio (solo la primera vez)
  if (selectedCategoryKeys.size === 0) {
    CATEGORY_FILTERS.forEach(cat => selectedCategoryKeys.add(cat.key));
  }

  const container = document.createElement('div');
  container.className = 'flex flex-wrap justify-center gap-3 mb-4 relative z-10';

  CATEGORY_FILTERS.forEach(cat => {
    const isActive = selectedCategoryKeys.has(cat.key);

    // 🔢 Conteo de comercios por categoría (según coincidencia flexible)
    const count = (comerciosOriginales || []).filter(c =>
      getCategoryKeysFromComercio(c).includes(cat.key)
    ).length;

    const btn = document.createElement('button');
    btn.dataset.key = cat.key;
    btn.className = `
      relative category-btn flex flex-col items-center justify-center w-16 text-[11px] font-light
      focus:outline-none transition-transform transform hover:scale-105 overflow-visible
    `;

    btn.innerHTML = `
      <div class="relative w-12 h-12 rounded-full overflow-visible shadow border-2 ${
        isActive ? 'border-[#3ea6c4]' : 'border-gray-300'
      } flex items-center justify-center">
        <img
          src="${cat.image}"
          alt="${cat.label}"
          class="w-full h-full object-cover rounded-full ${
            isActive ? 'opacity-100' : 'opacity-60 grayscale'
          }"
        />
        <div class="absolute -top-[0.12rem] -right-[5px] ${
          count > 0 ? 'bg-red-400 text-white' : 'bg-gray-300 text-gray-600'
        } text-[9px] font-light rounded-full w-4 h-4 flex items-center justify-center shadow-md ring-2 ring-white z-20">
          ${count}
        </div>
      </div>
      <span class="mt-1 text-[11px] ${
        isActive ? 'text-[#3ea6c4]' : 'text-gray-500'
      } block text-center">
        ${cat.label}
      </span>
    `;

    btn.addEventListener('click', () => {
      if (selectedCategoryKeys.has(cat.key)) {
        selectedCategoryKeys.delete(cat.key);
      } else {
        selectedCategoryKeys.add(cat.key);
      }

      renderCategoryButtons();
      aplicarFiltros();
    });

    container.appendChild(btn);
  });

  // 📊 Texto de cantidad seleccionada (centrado debajo)
  const info = document.createElement('div');
  info.className = 'text-center text-[12px] text-gray-500 w-full mt-2';
  const total = selectedCategoryKeys.size;
  info.textContent = `${total} ${
    total === 1 ? 'Categoría seleccionada' : 'Categorías seleccionadas para mostrar.'
  }`;

  // ✅ Contenedor principal
  const wrapper = document.createElement('div');
  wrapper.className = 'flex flex-col items-center w-full';
  wrapper.appendChild(container);
  wrapper.appendChild(info);

  $categoriaRow.innerHTML = '';
  $categoriaRow.appendChild(wrapper);
} */

// 📍 Filtra comercios según categoría visual
function filtrarPorCategoria(comercio) {
  if (!selectedCategory) return true;

  const nombreCategoria = (comercio.categoria || comercio.categoria_nombre || '').toLowerCase();
  const key = selectedCategory.toLowerCase();

  switch (key) {
    case 'restaurantes':
      return nombreCategoria.includes('restaurante');
    case 'food-trucks':
      return nombreCategoria.includes('food') || nombreCategoria.includes('truck');
    case 'coffee-shops':
      return nombreCategoria.includes('coffee') || nombreCategoria.includes('café');
    case 'panaderias':
      return nombreCategoria.includes('panader');
    case 'bares':
      return nombreCategoria.includes('bar') || nombreCategoria.includes('jangueo');
    case 'dispensarios':
      return nombreCategoria.includes('dispens');
    default:
      return true;
  }
}

function toggleLoader(show) {
  if (!$loader) return;
  $loader.classList.toggle('hidden', !show);
  $loader.classList.toggle('flex', show);
}

function togglePanelFiltros() {
  if (!$panelFiltros || !$btnToggleFiltros) return;
  const estabaOculto = $panelFiltros.classList.toggle('hidden');
  $btnToggleFiltros.setAttribute('aria-expanded', String(!estabaOculto));
  $btnToggleFiltros.classList.toggle('bg-gray-100', estabaOculto);
  $btnToggleFiltros.classList.toggle('bg-gray-200', !estabaOculto);
}

function stopGeoWatch() {
  if (geoWatchId === null || !navigator.geolocation) return;
  navigator.geolocation.clearWatch(geoWatchId);
  geoWatchId = null;
}

function setGeoFallbackStatus(message = '', tone = 'info') {
  if (!$geoFallbackStatus) return;
  const text = String(message || '').trim();
  if (!text) {
    $geoFallbackStatus.textContent = '';
    $geoFallbackStatus.classList.add('hidden');
    $geoFallbackStatus.classList.remove('text-amber-900', 'text-red-700', 'text-green-700');
    return;
  }

  $geoFallbackStatus.textContent = text;
  $geoFallbackStatus.classList.remove('hidden', 'text-amber-900', 'text-red-700', 'text-green-700');
  if (tone === 'error') {
    $geoFallbackStatus.classList.add('text-red-700');
  } else if (tone === 'success') {
    $geoFallbackStatus.classList.add('text-green-700');
  } else {
    $geoFallbackStatus.classList.add('text-amber-900');
  }
}

function hideGeoFallbackPanel() {
  if (!$geoFallbackPanel) return;
  $geoFallbackPanel.classList.add('hidden');
  setGeoFallbackStatus('');
}

function showGeoFallbackPanel(errorCode = null) {
  if (!$geoFallbackPanel) return;
  $geoFallbackPanel.classList.remove('hidden');

  if (errorCode === 1) {
    setGeoFallbackStatus(t('cerca.geoFallbackPermissionDenied'), 'error');
  } else if (errorCode === 3) {
    setGeoFallbackStatus(t('cerca.geoFallbackTimeout'), 'error');
  } else if (errorCode === 2) {
    setGeoFallbackStatus(t('cerca.geoFallbackPositionUnavailable'), 'error');
  } else {
    setGeoFallbackStatus(t('cerca.geoFallbackUnknownError'), 'error');
  }
}

async function cargarMunicipiosFallback({ force = false } = {}) {
  if (!$fallbackMunicipioSelect) return;
  if (geoFallbackReady && !force) return;
  const selectedBefore = String($fallbackMunicipioSelect.value || '').trim();

  try {
    const { data, error } = await supabase
      .from('Municipios')
      .select('id, nombre, latitud, longitud')
      .order('nombre');

    if (error) throw error;

    municipiosFallback = (Array.isArray(data) ? data : []).filter((item) => {
      const lat = Number(item?.latitud);
      const lon = Number(item?.longitud);
      return typeof item?.nombre === 'string' && item.nombre.trim() && Number.isFinite(lat) && Number.isFinite(lon);
    });

    $fallbackMunicipioSelect.innerHTML = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('cerca.geoFallbackMunicipioPlaceholder');
    $fallbackMunicipioSelect.appendChild(placeholder);

    municipiosFallback.forEach((municipio) => {
      const option = document.createElement('option');
      option.value = municipio.nombre;
      option.textContent = municipio.nombre;
      $fallbackMunicipioSelect.appendChild(option);
    });

    if (selectedBefore) {
      const hasSelected = municipiosFallback.some(
        (item) => String(item?.nombre || '').trim() === selectedBefore
      );
      if (hasSelected) {
        $fallbackMunicipioSelect.value = selectedBefore;
      }
    }

    geoFallbackReady = true;
  } catch (err) {
    console.error('⚠️ No se pudo cargar la lista de municipios para fallback:', err?.message || err);
    setGeoFallbackStatus(t('cerca.geoFallbackMunicipiosError'), 'error');
  }
}

function getCoordsFromMunicipioNombre(nombre = '') {
  const municipio = municipiosFallback.find(
    (item) => String(item?.nombre || '').trim().toLowerCase() === String(nombre || '').trim().toLowerCase()
  );
  if (!municipio) return null;
  const lat = Number(municipio.latitud);
  const lon = Number(municipio.longitud);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  return { lat, lon, nombre: municipio.nombre };
}

async function applyFallbackMunicipio() {
  const municipioNombre = String($fallbackMunicipioSelect?.value || '').trim();
  if (!municipioNombre) {
    setGeoFallbackStatus(t('cerca.geoFallbackSelectMunicipioRequired'), 'error');
    return;
  }

  const coords = getCoordsFromMunicipioNombre(municipioNombre);
  if (!coords) {
    setGeoFallbackStatus(t('cerca.geoFallbackMunicipioNoCoords'), 'error');
    return;
  }

  stopGeoWatch();
  siguiendoUsuario = false;
  map._userMovedManually = true;
  map._firstFix = false;
  map._comerciosCargados = false;

  if (userMarker) {
    userMarker.remove();
    userMarker = null;
  }
  if (userAccuracyCircle) {
    userAccuracyCircle.remove();
    userAccuracyCircle = null;
  }

  userLat = coords.lat;
  userLon = coords.lon;
  searchCenter = { lat: coords.lat, lng: coords.lon };
  map.setView([coords.lat, coords.lon], 12, { animate: true });
  await loadNearby();

  setGeoFallbackStatus(t('cerca.geoFallbackLoadedMunicipio', { municipio: coords.nombre }), 'success');
}

async function cargarCategoriasDropdown() {
  if (!$filtroCategoria) return;
  $filtroCategoria.innerHTML = `<option value="">${t('cerca.categoriasTodas')}</option>`;
  try {
    const { data, error } = await supabase
      .from('Categorias')
      .select('id, nombre, nombre_es, nombre_en, nombre_zh, nombre_fr, nombre_pt, nombre_de, nombre_it, nombre_ko, nombre_ja')
      .or('activa.is.null,activa.eq.true')
      .order('nombre');
    if (error) throw error;
    const lang = (getLang() || 'es').toLowerCase().split('-')[0];
    const nombreKey = `nombre_${lang}`;
    data?.forEach((categoria) => {
      if (categoria?.id == null) return;
      const traducido = categoria?.[nombreKey];
      const nombreFinal = traducido || categoria.nombre || `${t('cerca.categoriasTodas')} ${categoria.id}`;
      const option = document.createElement('option');
      option.value = categoria.id;
      option.textContent = nombreFinal;
      $filtroCategoria.appendChild(option);
    });
  } catch (err) {
    console.error('⚠️ No se pudieron cargar las categorías:', err?.message || err);
  }
}

function normalizarTextoPlano(valor) {
  if (valor == null) return '';
  return String(valor)
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const CATEGORY_FILTERS = [
  {
    key: 'restaurantes',
    label: 'Restaurantes',
    image:
      'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/categorias/RESTAURANTES.jpg',
    matchers: ['restaurante', 'restaurantes'],
  },
  {
    key: 'food-trucks',
    label: 'Food Trucks',
    image:
      'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/categorias/FOOD%20TRUCK.jpg',
    matchers: ['food truck', 'food trucks'],
  },
  {
    key: 'coffee-shops',
    label: 'Coffee Shops',
    image:
      'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/categorias/COFFE%20SHOP.jpg',
    matchers: ['coffee shop', 'coffee shops', 'café', 'cafe'],
  },
  {
    key: 'panaderias',
    label: 'Panaderías',
    image:
      'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/categorias/panaderias.jpg',
    matchers: ['panaderia', 'panaderías', 'panaderia'],
  },
  {
    key: 'bares',
    label: 'Jangueo',
    image:
      'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/categorias/Jangueo.jpg',
    matchers: ['bar', 'bares', 'jangueo'],
  },
  {
    key: 'dispensarios',
    label: 'Dispensarios',
    image:
      'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/categorias/Dispensario.jpg',
    matchers: ['dispensario', 'dispensarios'],
  },
];

const CATEGORY_FILTERS_MAP = CATEGORY_FILTERS.reduce((acc, filter) => {
  acc[filter.key] = {
    ...filter,
    normalizedMatchers: filter.matchers.map(normalizarTextoPlano),
  };
  return acc;
}, {});

function descomponerValoresMultiples(valor) {
  if (Array.isArray(valor)) return valor;
  if (valor === null || valor === undefined) return [];

  if (typeof valor === 'string') {
    const trimmed = valor.trim();
    if (!trimmed) return [];
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      const contenido = trimmed.slice(1, -1);
      if (!contenido) return [];
      return contenido.split(',').map(item => item.trim()).filter(Boolean);
    }
    if (trimmed.includes(',')) {
      return trimmed.split(',').map(item => item.trim()).filter(Boolean);
    }
    return [trimmed];
  }

  return [valor];
}

function normalizarId(valor) {
  if (valor === null || valor === undefined) return null;
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? valor : null;
  }
  const texto = String(valor).trim();
  if (!texto) return null;
  const num = Number(texto);
  if (!Number.isNaN(num) && Number.isFinite(num)) return num;
  return texto.toLowerCase();
}

function setTieneId(conjunto, valor) {
  if (!conjunto || conjunto.size === 0) return false;
  const key = normalizarId(valor);
  if (key === null || key === '') return false;
  if (conjunto.has(key)) return true;
  if (typeof key === 'number') return conjunto.has(String(key));
  const num = Number(key);
  return !Number.isNaN(num) && conjunto.has(num);
}

function extraerIdsCategoria(comercio = {}) {
  const ids = new Set();

  const agregarId = (valor) => {
    const key = normalizarId(valor);
    if (key !== null && key !== '') {
      ids.add(key);
    }
  };

  descomponerValoresMultiples(comercio.idCategoria).forEach(agregarId);
  descomponerValoresMultiples(comercio.categoriasId).forEach(agregarId);

  if (Array.isArray(comercio.categorias)) {
    comercio.categorias.forEach(item => {
      if (item === null || item === undefined) return;
      if (typeof item === 'number' || typeof item === 'string') {
        agregarId(item);
      } else if (typeof item === 'object') {
        if ('idCategoria' in item) agregarId(item.idCategoria);
        if ('id' in item) agregarId(item.id);
      }
    });
  }

  return Array.from(ids);
}

function obtenerCategoriasNormalizadas(comercio = {}) {
  const etiquetas = new Set();

  const agregar = (valor) => {
    if (typeof valor !== 'string') return;
    const limpio = normalizarTextoPlano(valor);
    if (limpio) etiquetas.add(limpio);
  };

  [
    comercio.categoria,
    comercio.nombreCategoria,
    comercio.categoriaNombre,
    comercio.categoriaPrincipal,
  ].forEach(agregar);

  if (Array.isArray(comercio.categoriasNombre)) {
    comercio.categoriasNombre.forEach(agregar);
  }

  if (Array.isArray(comercio.categorias)) {
    comercio.categorias.forEach(cat => {
      if (typeof cat === 'string') agregar(cat);
      else if (typeof cat?.nombre === 'string') agregar(cat.nombre);
    });
  }

  return Array.from(etiquetas);
}

function obtenerCategoriasOriginales(comercio = {}) {
  const etiquetas = new Set();

  const agregar = (valor) => {
    if (typeof valor !== 'string') return;
    const limpio = valor.trim();
    if (limpio) etiquetas.add(limpio);
  };

  [
    comercio.categoria,
    comercio.nombreCategoria,
    comercio.categoriaNombre,
    comercio.categoriaPrincipal,
  ].forEach(agregar);

  if (Array.isArray(comercio.categoriasNombre)) {
    comercio.categoriasNombre.forEach(agregar);
  }

  if (Array.isArray(comercio.categorias)) {
    comercio.categorias.forEach(cat => {
      if (typeof cat === 'string') agregar(cat);
      else if (typeof cat?.nombre === 'string') agregar(cat.nombre);
    });
  }

  return Array.from(etiquetas);
}

function aplicarFiltros() {
  if (!Array.isArray(comerciosOriginales) || !comerciosOriginales.length) {
    renderPlaces([]);
    return;
  }

  let resultado = comerciosOriginales.filter(c => {
    const lat = Number(c.latitud ?? c.lat ?? c.latitude);
    const lng = Number(c.longitud ?? c.lon ?? c.longitude);
    return Number.isFinite(lat) && Number.isFinite(lng) && map.getBounds().contains([lat, lng]);
  });

  // 🔍 Búsqueda por nombre o descripción
  const termino = normalizarTextoPlano($search?.value || '');
  if (termino) {
    resultado = resultado.filter(c => {
      const nombre = normalizarTextoPlano(c.nombre || '');
      const descripcion = normalizarTextoPlano(c.descripcion || '');
      return nombre.includes(termino) || descripcion.includes(termino);
    });
  }

  // 🎯 Nuevo filtro por categoría visual (botones)
  if (selectedCategory) {
    resultado = resultado.filter(filtrarPorCategoria);
  }

  // 🟩 Abierto ahora
  if ($filtroAbierto?.checked) {
    resultado = resultado.filter(c => c.abiertoAhora === true || c.abierto === true);
  }

  // 💜 Mis favoritos
  if ($filtroFavoritos?.checked && favoritosUsuarioIds.size > 0) {
    resultado = resultado.filter(c => setTieneId(favoritosUsuarioIds, c.id));
  }

  // ⚙️ (Si decides mantenerlo más adelante)
  if ($filtroActivos?.checked) {
    resultado = resultado.filter(c => c.activo === true || c.activoEnPeErre === true);
  }

  // 🗺️ Renderizar resultados en el mapa
  renderPlaces(resultado);
}

async function obtenerIdUsuarioActual() {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data?.session?.user?.id || null;
  } catch (err) {
    console.warn('⚠️ No se pudo obtener la sesión del usuario actual:', err?.message || err);
    return null;
  }
}

async function obtenerFavoritosUsuarioIds() {
  if (favoritosPromise) {
    try {
      const ids = await favoritosPromise;
      favoritosUsuarioIds = ids;
      return favoritosUsuarioIds;
    } catch (err) {
      favoritosPromise = null;
    }
  }

  favoritosPromise = (async () => {
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      const userId = sessionData?.session?.user?.id;
      if (!userId) return new Set();

      const { data, error } = await supabase
        .from('favoritosusuarios')
        .select('idcomercio')
        .eq('idusuario', userId);

      if (error) throw error;

      const ids = Array.isArray(data)
        ? data
            .map(reg => reg?.idcomercio)
            .filter(id => id !== null && id !== undefined)
        : [];

      const set = new Set();
      ids.forEach(id => {
        const num = Number(id);
        if (!Number.isNaN(num) && Number.isFinite(num)) {
          set.add(num);
          set.add(String(num));
        } else if (typeof id === 'string') {
          const limpio = id.trim();
          if (limpio) set.add(limpio);
        }
      });

      return set;
    } catch (err) {
      console.warn('⚠️ No se pudieron cargar favoritos del usuario:', err?.message || err);
      return new Set();
    }
  })();

  favoritosUsuarioIds = await favoritosPromise;
  return favoritosUsuarioIds;
}

function initMap() {
  // ✅ Crear mapa base (sin rotación CSS)
  map = L.map('map', {
    maxZoom: 22,     // 🔥 permite acercar más de lo normal
    minZoom: 6,
    zoomControl: true,
  }).setView([18.2208, -66.5901], 15); // Zoom inicial

  // ✅ Capa de mapa (Carto Voyager o OpenStreetMap)
  const basemap = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
    maxZoom: 22,
    maxNativeZoom: 20,
    attribution:
      '&copy; <a href="https://carto.com/">CartoDB</a> | &copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a> contributors',
  }).addTo(map);

  fetch('/.netlify/functions/carto-browser-config')
    .then(response => {
      if (!response.ok) throw new Error('Basemap configuration unavailable');
      return response.json();
    })
    .then(({ key }) => {
      if (typeof key !== 'string' || !key.trim()) return;
      basemap.setUrl('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=' + encodeURIComponent(key));
    })
    .catch(() => { /* Keep the existing basemap available, with CARTO notices intact. */ });

  // ✅ Capa para los marcadores
  markersLayer = (L.markerClusterGroup ? L.markerClusterGroup({
    maxClusterRadius: 55,
    showCoverageOnHover: false,
    iconCreateFunction: cluster => L.divIcon({
      className: 'nearby-cluster',
      html: String(cluster.getChildCount()),
      iconSize: [44, 44],
    }),
  }) : L.layerGroup()).addTo(map);

}

function updateRadioLabel() {
  if ($radio && $radioLabel) $radioLabel.textContent = `${$radio.value} km`;
}

function getComercioColor(comercio) {
  if (comercio.color_hex && /^#([0-9a-f]{6})$/i.test(comercio.color_hex)) {
    return comercio.color_hex;
  }
  if (comercio.idCategoria && CATEGORY_COLORS[comercio.idCategoria]) {
    return CATEGORY_COLORS[comercio.idCategoria];
  }
  return '#2563eb';
}


function createComercioIcon(comercio) {
  const logoURL =
    comercio.logo && comercio.logo.trim() !== '' ? comercio.logo.trim() : PLACEHOLDER_LOGO;

  return L.divIcon({
    className: 'comercio-marker',
    html: `
      <div style="
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 50px;
        height: 50px;
        background: white;
        border-radius: 50%;
        overflow: hidden;
        border: 2px solid ${getComercioColor(comercio)};
        box-shadow: 0 3px 8px rgba(0,0,0,0.25);
      ">
        <img
          src="${logoURL}"
          alt="Logo ${comercio.nombre}"
          style="width:100%;height:100%;object-fit:cover;"
          onerror="this.onerror=null;this.src='${PLACEHOLDER_LOGO}'"
        />
      </div>
      <div style="width:2px;height:10px;background:${getComercioColor(
        comercio
      )};margin:0 auto;border-radius:1px;"></div>
    `,
    iconSize: [50, 60],
    iconAnchor: [25, 60],
    popupAnchor: [0, -60],
  });
}

/* -------------------------- ENRIQUECEDORES -------------------------- */

async function renderMarkers(comercios = []) {
  markersLayer.clearLayers();
  if (!Array.isArray(comercios) || !comercios.length) return;

  comercios.forEach((comercio) => {
    const lat = Number(comercio.latitud ?? comercio.lat ?? comercio.latitude);
    const lon = Number(comercio.longitud ?? comercio.lon ?? comercio.longitude);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;

    if (selectedMarker && selectedPlaceKey === placeKey(comercio)) { markersLayer.addLayer(selectedMarker); return; }
    const marker = L.marker([lat, lon], {
      icon: comercio.isBeach ? L.divIcon({className: 'beach-marker', html: '<span aria-hidden="true">🏖</span>', iconSize: [42,42], iconAnchor: [21,42]}) : createComercioIcon(comercio),
      title: comercio.nombre || 'Comercio',
    });
    marker.placeKey = placeKey(comercio);
    marker.on('click', () => showCommerce(comercio, marker));
    markersLayer.addLayer(marker);
  });
  selectedMarker?.getElement()?.classList.add('place-selected');
}

/* ------------------------------ CARGA ------------------------------ */

async function loadNearby({ background = false } = {}) {
  if (typeof userLat !== 'number' || typeof userLon !== 'number') return;
  if (!background) closeCommerce();
  const request = ++nearbyRequest;
  const requestedZoom = map.getZoom();
  const center = searchCenter || { lat: userLat, lng: userLon };
  clearTimeout(viewportSearchTimer);
  if (!background) setMapStatus('Buscando comercios…');

  // El radio ahora está en kilómetros
  let radioKm = Math.max(1, Number($radio?.value ?? 8) || 8);
  if (!background) toggleLoader(true);

  const abiertoAhoraFiltro = $filtroAbierto?.checked ? true : null;
  const categoriaSeleccionada = ($filtroCategoria?.value ?? '').trim();
  const categoriaOpcional = categoriaSeleccionada ? Number(categoriaSeleccionada) || null : null;
  const incluirInactivos = false; // solo mostrar inactivos si se habilita explícitamente un filtro futuro

  try {
    const buscar = (km) => fetchCercanosParaCoordenadas({
      latitud: center.lat,
      longitud: center.lng,
      radioKm: km,
      categoriaOpcional,
      abiertoAhora: abiertoAhoraFiltro,
      incluirInactivos,
      throwOnError: true,
    });
    let lista = await buscar(radioKm);
    // Si no hay nada, se amplía el radio solo (hasta 80 km) para enseñar lo más cercano
    while (!lista.length && radioKm < 80 && request === nearbyRequest) {
      radioKm = Math.min(80, radioKm * 2);
      lista = await buscar(radioKm);
    }

    const favoritosIds = await obtenerFavoritosUsuarioIds();
    if (request !== nearbyRequest) return;

    const listaConFavoritos = lista.map((c) => {
      const esFavorito = favoritosIds.has(c.id) || favoritosIds.has(String(c.id));
      return { ...c, favorito: esFavorito };
    });

    loadedViewport = { center: { lat: center.lat, lng: center.lng }, zoom: requestedZoom };
    comerciosOriginales = listaConFavoritos;
    aplicarFiltros();
  } catch (err) {
    if (request !== nearbyRequest) return;
    comerciosOriginales = [];
    markersLayer.clearLayers();
    setMapStatus('No pudimos cargar los comercios. Mueve el mapa para volver a intentar.');

    console.error('❌ Error al cargar comercios cercanos:', err);
  } finally {
    if (request === nearbyRequest) toggleLoader(false);
  }
}

async function locateUser() {
  if (!map) return;
  if (!navigator.geolocation) {
    showGeoFallbackPanel();
    setGeoFallbackStatus(t('cerca.geoFallbackNoSupport'), 'error');
    cargarMunicipiosFallback();
    return;
  }
  if (geoWatchId !== null) {
    map._userMovedManually = false;
    siguiendoUsuario = true;
    if (typeof userLat === 'number' && typeof userLon === 'number') {
      map.setView([userLat, userLon], Math.max(15, map.getZoom() || 13), { animate: true });
    }
    return;
  }
  toggleLoader(true);

  const idUsuario = await obtenerIdUsuarioActual();
  const iconoUsuarioSrc = await obtenerImagenUsuario(idUsuario);
  const iconoUsuario = crearIconoUsuario(iconoUsuarioSrc, userHeadingDeg);

  siguiendoUsuario = true;
  ultimaPosicion = null;

  // marca si el usuario tocó el mapa (para no re-centrar a la fuerza)
  map._userMovedManually = false;

  // util distancia (metros)
  const getDistanceMeters = (p1, p2) => {
    const R = 6371e3, toRad = d => (d * Math.PI) / 180;
    const dLat = toRad(p2.lat - p1.lat);
    const dLon = toRad(p2.lon - p1.lon);
    const a = Math.sin(dLat/2)**2 +
      Math.cos(toRad(p1.lat)) * Math.cos(toRad(p2.lat)) * Math.sin(dLon/2)**2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const actualizarUbicacion = async (pos) => {
    try {
      userLat = pos.coords.latitude;
      userLon = pos.coords.longitude;
      if (!map || !Number.isFinite(userLat) || !Number.isFinite(userLon)) return;
    hideGeoFallbackPanel();

      // velocidad → mph
      const speed = pos.coords.speed || 0; // m/s
      const mph = speed * 2.23694;

      // distancia recorrida desde la última lectura
      const ahora = { lat: userLat, lon: userLon };
      const dist = ultimaPosicion ? getDistanceMeters(ultimaPosicion, ahora) : Infinity;
      ultimaPosicion = ahora;

      // heading (grados) si está disponible
      const headingRaw = pos.coords.heading;
      if (Number.isFinite(headingRaw)) {
        userHeadingDeg = headingRaw;
      }

      // crea/mueve el pin del usuario
      if (userMarker) {
        userMarker.setLatLng([userLat, userLon]);
        userMarker.setZIndexOffset(USER_MARKER_Z_INDEX);
        if (Number.isFinite(userHeadingDeg)) {
          if (lastHeadingApplied === null || Math.abs(userHeadingDeg - lastHeadingApplied) >= 5) {
            userMarker.setIcon(crearIconoUsuario(userIconSrc, userHeadingDeg));
            lastHeadingApplied = userHeadingDeg;
          }
        }
      } else {
        userMarker = L.marker([userLat, userLon], { icon: crearIconoUsuario(userIconSrc, userHeadingDeg) }).addTo(map);
        userMarker.setZIndexOffset(USER_MARKER_Z_INDEX);
        if (Number.isFinite(userHeadingDeg)) {
          lastHeadingApplied = userHeadingDeg;
        }
      }

      // 1) primera fijación: mostrar vista amplia (13) para ver varias cuadras/comercios
      if (!map._firstFix) {
        map._firstFix = true;
        map.setView([userLat, userLon], 13, { animate: true });
      } else {
        // 2) si aún no recorrió 3 m, no cambiamos el zoom (solo seguimos el pin)
        if (dist >= 3) {
          // 3) calcular zoom según velocidad
          let zoomDeseado = map.getZoom();

          // si el usuario acercó más, no lo alejamos
          const zActual = map.getZoom();
          if (zActual > zoomDeseado) zoomDeseado = zActual;

          // re-centrar solo si seguimos al usuario y no movió el mapa manualmente
          if (siguiendoUsuario && !map._userMovedManually) {
            map.setView([userLat, userLon], zoomDeseado, { animate: true });
          }
        } else {
          // menos de 3 m: mantener zoom actual; si seguimos, solo centrar suavemente
          if (siguiendoUsuario && !map._userMovedManually) {
            map.panTo([userLat, userLon], { animate: true });
          }
        }
      }

      // cargar comercios la primera vez
      if (!map._comerciosCargados) {
        map._comerciosCargados = true;
        await loadNearby();
      }

      // elimina círculo de precisión si existiera
      if (userAccuracyCircle) {
        userAccuracyCircle.remove();
        userAccuracyCircle = null;
      }

      // debug
      // console.log(`📍 ${userLat.toFixed(5)}, ${userLon.toFixed(5)} | ${mph.toFixed(1)} mph | dist ${Math.round(dist)} m`);
    } catch (err) {
      console.error('⚠️ Error actualizando ubicación:', err);
    } finally {
      toggleLoader(false);
    }
  };

  const handleError = (err) => {
    console.warn('⚠️ Error en seguimiento de ubicación:', err.message);
    const errorCode = Number(err?.code);
    if (err && err.code === err.PERMISSION_DENIED) {
      mostrarPopupUbicacionDenegada();
      stopGeoWatch();
    }
    showGeoFallbackPanel(errorCode);
    cargarMunicipiosFallback();
    toggleLoader(false);
  };

  // seguimiento continuo
  geoWatchId = navigator.geolocation.watchPosition(actualizarUbicacion, handleError, {
    enableHighAccuracy: true,
    maximumAge: 0,
    timeout: 10000,
  });


}

/* ------------------------------ INIT ------------------------------ */

(function init() {
  initMap();
  syncPlaceControls();
  document.getElementById('togglePlaceList').onclick = () => {
    listMode = !listMode; closeCommerce(); document.getElementById('nearbyList').hidden = !listMode;
    textoBotonLista(); renderPlaceList();
  };
  // Hoja de abajo: tocar o deslizar hacia arriba abre la lista; hacia abajo vuelve al mapa
  const hoja = document.getElementById('hojaLugares');
  document.getElementById('hojaAgarre')?.addEventListener('click', () => document.getElementById('togglePlaceList').click());
  let yInicio = null;
  hoja?.addEventListener('touchstart', (e) => { yInicio = e.touches[0].clientY; }, { passive: true });
  hoja?.addEventListener('touchend', (e) => {
    if (yInicio == null) return;
    const dy = e.changedTouches[0].clientY - yInicio;
    yInicio = null;
    if ((dy < -30 && !listMode) || (dy > 30 && listMode)) document.getElementById('togglePlaceList').click();
  }, { passive: true });
  // Botones de categoría sobre el mapa
  document.querySelectorAll('#chipsMapa [data-chip]').forEach((b) => b.addEventListener('click', () => elegirChip(b.dataset.chip)));
  window.addEventListener('pagehide', saveMapView);
  loadBeaches();
  document.querySelectorAll('[data-place-type]').forEach(button => button.addEventListener('click', () => {
    placeType = button.dataset.placeType;
    syncPlaceControls();
    document.querySelectorAll('[data-place-type]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    aplicarFiltros();
  }));
  map.on('dragstart', () => {
    map._userMovedManually = true;
    siguiendoUsuario = false;
    clearTimeout(viewportSearchTimer);
  });
  map.on('moveend', scheduleViewportSearch);
  map.on('zoomstart', () => { map._userMovedManually = true; siguiendoUsuario = false; });
  document.getElementById('centrarMapa').addEventListener('click', () => {
    searchCenter = null;
    clearTimeout(viewportSearchTimer);
    map._userMovedManually = false;
    siguiendoUsuario = true;
    if (typeof userLat === 'number' && typeof userLon === 'number') {
      map.setView([userLat, userLon], Math.max(15, map.getZoom() || 13), { animate: true });
      loadNearby();
    } else {
      locateUser();
    }
  });
  new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(document.getElementById('map'));
  document.getElementById('closeCommerce').addEventListener('click', closeCommerce);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeCommerce(); });
  updateRadioLabel();
  const categoriesReady = cargarCategoriasDropdown();
  promesaCategorias = categoriesReady;
  cargarMunicipiosFallback();

  $radio?.addEventListener('input', updateRadioLabel);
  $radio?.addEventListener('change', () => loadNearby());
  $btnCentrarme?.addEventListener('click', locateUser);
  $btnRecargar?.addEventListener('click', () => loadNearby());
  $btnFallbackApplyMunicipio?.addEventListener('click', () => applyFallbackMunicipio());
  $btnFallbackRetryGeo?.addEventListener('click', () => {
    stopGeoWatch();
    setGeoFallbackStatus(t('cerca.geoFallbackRetrying'), 'info');
    locateUser();
  });
  $btnToggleFiltros?.addEventListener('click', togglePanelFiltros);
  $filtroCategoria?.addEventListener('change', () => loadNearby());
  window.addEventListener('lang:changed', () => {
    const categoriesReady = cargarCategoriasDropdown();
    cargarMunicipiosFallback({ force: true });
  });

  if ($search) {
    $search.addEventListener('input', () => {
      if (searchDebounceId) clearTimeout(searchDebounceId);
      searchDebounceId = setTimeout(aplicarFiltros, 200);
    });
  }

  [$filtroAbierto, $filtroActivos, $filtroFavoritos].forEach(toggle => {
    if (toggle === $filtroFavoritos) {
      toggle?.addEventListener('change', async (e) => {
        if (e.target.checked) {
          const user = await requireAuthSilent('favoriteCommerce');
          if (!user) {
            e.target.checked = false;
            showAuthModal(ACTION_MESSAGES.favoriteCommerce, 'favoriteCommerce');
            aplicarFiltros();
            return;
          }
          const favoritosIds = await obtenerFavoritosUsuarioIds();
          if (!favoritosIds || favoritosIds.size === 0) {
            showPopupFavoritosVacios("comercio");
            desactivarSwitchFavoritos();
            aplicarFiltros();
            return;
          }
        }
        aplicarFiltros();
      });
    } else {
      toggle?.addEventListener('change', () => loadNearby());
    }
  });

 // renderCategoryButtons();

  let saved;
  try { saved = JSON.parse(sessionStorage.getItem('findixi-map-view')); } catch {}
  if (saved && Number.isFinite(saved.center?.lat) && Number.isFinite(saved.center?.lng) && Number.isFinite(saved.zoom)) {
    placeType = ['all','commerce','beach'].includes(saved.placeType) ? saved.placeType : 'all';
    $search.value = saved.search || ''; $radio.value = saved.radioKm || '8';
    $filtroAbierto.checked = !!saved.open; $filtroFavoritos.checked = !!saved.favorites;
    userLat = saved.center.lat; userLon = saved.center.lng; searchCenter = saved.center;
    map.setView(saved.center,saved.zoom); map._userMovedManually = true; siguiendoUsuario = false;
    syncPlaceControls(); updateRadioLabel();
    categoriesReady.then(() => { $filtroCategoria.value = saved.category || ''; loadNearby(); });
  } else locateUser();
})();

// Asegurar color blanco en popup al abrirlo
map?.on('popupopen', () => {
  document
    .querySelectorAll('.leaflet-popup-content .card-comercio a[href^="tel:"]')
    .forEach(el => (el.style.color = 'white'));
});
function desactivarSwitchFavoritos() {
  if ($filtroFavoritos) {
    $filtroFavoritos.checked = false;
  }
}
