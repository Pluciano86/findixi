import { supabase } from '../shared/supabaseClient.js';
import { perfilUsuario } from '../shared/perfilUsuario.js';

const CAROUSEL_ATTR = 'data-banner-carousel';
const CAROUSEL_TIMER_ATTR = 'data-carousel-timer-id';
const CAROUSEL_SLOT_ATTR = 'data-banner-slot';

const SLOT_WRAPPER_CLASSES = {
  'banner-top': 'w-full my-4 px-4 md:px-6 max-w-6xl mx-auto',
  'banner-inline': 'w-full my-4 col-span-full',
  'banner-bottom': 'w-full my-4 col-span-full px-4 md:px-6 max-w-6xl mx-auto'
};

const FALLBACK_WRAPPER_CLASS = 'w-full my-4 col-span-full';

let bannersCache = null;
let bannersPromise = null;
let loaderLocks = 0;

async function withLoader(asyncFn) {
  const canShow = typeof mostrarLoader === 'function';
  const canHide = typeof ocultarLoader === 'function';

  if (canShow) {
    loaderLocks += 1;
    if (loaderLocks === 1) {
      await mostrarLoader();
    }
  }

  try {
    return await asyncFn();
  } finally {
    if (canHide && loaderLocks > 0) {
      loaderLocks -= 1;
      if (loaderLocks === 0) {
        await ocultarLoader();
      }
    }
  }
}

function inferMedia(item) {
  const normalizeUrl = (url) => (typeof url === 'string' && url.trim().length ? url.trim() : null);

  const imagenUrl = normalizeUrl(item.imagenurl);
  const videoUrl = normalizeUrl(item.videourl);

  let mediaType = null;
  let mediaUrl = null;

  if (videoUrl) {
    mediaType = 'video';
    mediaUrl = videoUrl;
  } else if (imagenUrl) {
    mediaType = 'image';
    mediaUrl = imagenUrl;
  }

  if (!mediaUrl) return null;

  const idComercio = typeof item.idComercio === 'number' ? item.idComercio : null;
  const urlExterna = normalizeUrl(item.urlExterna);

  return {
    id: item.id,
    mediaType,
    mediaUrl,
    idComercio,
    urlExterna,
    titulo: item.titulo ?? ''
  };
}

// ---------- ¿De qué pueblo es esta visita? ----------
// Los banners de "toda la isla" salen siempre. Los de un área o un pueblo salen cuando sabemos
// dónde está la persona: la página lo dice (window.__findixiBannerContexto o la URL),
// su ubicación (solo si ya dio permiso; nunca se pregunta por esto) o el pueblo de su perfil.
let municipiosPromise = null;
function cargarMunicipios() {
  if (!municipiosPromise) {
    municipiosPromise = supabase.from('Municipios').select('id, nombre, idArea, latitud, longitud')
      .then(({ data }) => data || [])
      .catch(() => []);
  }
  return municipiosPromise;
}

async function ubicacionSiYaDioPermiso() {
  try {
    const permiso = await navigator.permissions?.query({ name: 'geolocation' });
    if (permiso?.state !== 'granted') return null;
    return await new Promise((ok) => navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }),
      () => ok(null),
      { timeout: 3000, maximumAge: 15 * 60 * 1000 },
    ));
  } catch { return null; }
}

let contextoPromise = null;
const SIN_CONTEXTO = { idMunicipio: null, idArea: null };
// Nunca puede trancar la página: si en 2.5 s no sabemos el pueblo, salen los de Todo PR.
function contextoBanners() {
  if (contextoPromise) return contextoPromise;
  const limite = new Promise((ok) => setTimeout(() => ok(SIN_CONTEXTO), 2500));
  contextoPromise = Promise.race([buscarContexto().catch(() => SIN_CONTEXTO), limite]);
  return contextoPromise;
}

function buscarContexto() {
  return (async () => {
    const municipios = await cargarMunicipios();
    const porId = (id) => municipios.find((m) => Number(m.id) === Number(id)) || null;
    const conArea = (m) => (m ? { idMunicipio: Number(m.id), idArea: m.idArea != null ? Number(m.idArea) : null } : null);

    const dado = window.__findixiBannerContexto;
    if (dado?.idMunicipio) return conArea(porId(dado.idMunicipio)) || { idMunicipio: Number(dado.idMunicipio), idArea: dado.idArea ?? null };
    if (dado?.idArea) return { idMunicipio: null, idArea: Number(dado.idArea) };

    const q = new URLSearchParams(location.search);
    const idMun = q.get('idMunicipio') || q.get('municipio_id');
    if (idMun && porId(idMun)) return conArea(porId(idMun));
    if (q.get('idArea')) return { idMunicipio: null, idArea: Number(q.get('idArea')) };

    const pos = await ubicacionSiYaDioPermiso();
    if (pos) {
      let mejor = null, dist = Infinity;
      for (const m of municipios) {
        const la = Number(m.latitud), lo = Number(m.longitud);
        if (!Number.isFinite(la) || !Number.isFinite(lo)) continue;
        const d = (la - pos.lat) ** 2 + ((lo - pos.lon) * Math.cos((pos.lat * Math.PI) / 180)) ** 2;
        if (d < dist) { dist = d; mejor = m; }
      }
      // Solo si está en Puerto Rico (a menos de ~40 km del pueblo más cercano)
      if (mejor && Math.sqrt(dist) * 111 < 40) return conArea(mejor);
    }

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.user?.id) {
        const { data: u } = await perfilUsuario(session.user.id);
        if (u?.municipio && porId(u.municipio)) return conArea(porId(u.municipio));
      }
    } catch { /* sin perfil */ }
    return SIN_CONTEXTO;
  })();
}

async function fetchGlobalBanners() {
  if (bannersCache) return bannersCache;
  if (bannersPromise) return bannersPromise;

  bannersPromise = withLoader(async () => {
    const [{ data, error }, ctx] = await Promise.all([
      supabase
        .from('banners')
        .select('id, titulo, descripcion, tipo, idArea, idMunicipio, imagenurl, videourl, activo, fechaInicio, fechaFin, created_at, urlExterna, idComercio')
        .in('tipo', ['global', 'area', 'municipio'])
        .eq('activo', true),
      contextoBanners(),
    ]);

    if (error) {
      console.error('Error obteniendo banners:', error);
      return [];
    }

    // Fechas en hora de Puerto Rico (el banner dura todo su último día)
    const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Puerto_Rico' });
    const aplica = (b) => {
      if (b.tipo === 'global') return true;
      if (b.tipo === 'municipio') return ctx.idMunicipio != null && Number(b.idMunicipio) === ctx.idMunicipio;
      if (b.tipo === 'area') return ctx.idArea != null && Number(b.idArea) === ctx.idArea;
      return false;
    };
    const cercania = { municipio: 0, area: 1, global: 2 };

    const normalized = (data ?? [])
      .filter((banner) => {
        const inicio = banner.fechaInicio ? String(banner.fechaInicio).slice(0, 10) : null;
        const fin = banner.fechaFin ? String(banner.fechaFin).slice(0, 10) : null;
        if (inicio && inicio > hoy) return false;
        if (fin && fin < hoy) return false;
        return aplica(banner);
      })
      // Primero los del pueblo, luego los del área, luego los de toda la isla
      .sort((a, b) => (cercania[a.tipo] ?? 3) - (cercania[b.tipo] ?? 3))
      .map(inferMedia)
      .filter(Boolean);

    bannersCache = normalized;
    return normalized;
  }).finally(() => {
    bannersPromise = null;
  });

  return bannersPromise;
}

function createMediaElement(banner) {
  if (banner.mediaType === 'video') {
    const video = document.createElement('video');
    video.src = banner.mediaUrl;
    video.muted = true;
    video.loop = true;
    video.autoplay = true;
    video.playsInline = true;
    video.className = 'w-full h-full object-cover';
    video.setAttribute('aria-hidden', 'true');
    return video;
  }

  const img = document.createElement('img');
  img.src = banner.mediaUrl;
  img.alt = banner.titulo || 'Banner';
  img.className = 'w-full h-full object-cover';
  return img;
}

function renderSlide(frame, banner) {
  if (!(frame instanceof HTMLElement)) return;

  const slide = document.createElement('div');
  slide.className = 'relative w-full h-full';

  const mediaElement = createMediaElement(banner);
  slide.appendChild(mediaElement);

  if (banner.idComercio != null || banner.urlExterna) {
    slide.classList.add('cursor-pointer');
    slide.addEventListener('click', () => {
      if (banner.idComercio != null) {
        window.location.href = `perfilComercio.html?id=${banner.idComercio}`;
      } else if (banner.urlExterna) {
        window.open(banner.urlExterna, '_blank', 'noopener');
      }
    });
  }

  frame.replaceChildren(slide);
}

function createCarouselWrapper(slotName, customClassName) {
  const wrapper = document.createElement('div');
  wrapper.setAttribute(CAROUSEL_ATTR, 'true');
  if (slotName) {
    wrapper.setAttribute(CAROUSEL_SLOT_ATTR, slotName);
  }

  const resolvedClass = customClassName
    || SLOT_WRAPPER_CLASSES[slotName]
    || FALLBACK_WRAPPER_CLASS;

  wrapper.className = resolvedClass;

  const frame = document.createElement('div');
  frame.className = 'relative aspect-[8/3] overflow-hidden rounded-lg bg-black/5';
  wrapper.appendChild(frame);

  return { wrapper, frame };
}

export function destroyCarousel(element) {
  if (!element) return;
  const timerId = Number(element.getAttribute(CAROUSEL_TIMER_ATTR));
  if (!Number.isNaN(timerId) && timerId) {
    clearInterval(timerId);
  }
  element.removeAttribute(CAROUSEL_TIMER_ATTR);
}

function removeExistingCarousels(container) {
  if (!container) return;
  const existing = container.querySelectorAll(`[${CAROUSEL_ATTR}="true"]`);
  existing.forEach(carousel => {
    destroyCarousel(carousel);
    carousel.remove();
  });
}

export function startCarousel(slotName, banners, options = {}) {
  if (!Array.isArray(banners) || banners.length === 0) {
    return null;
  }

  const { intervalMs = 8000, wrapperClassName } = options;
  const { wrapper, frame } = createCarouselWrapper(slotName, wrapperClassName);

  // 🚀 Iniciar en un índice random
  let currentIndex = Math.floor(Math.random() * banners.length);
  renderSlide(frame, banners[currentIndex]);

  if (banners.length > 1) {
    const timerId = window.setInterval(() => {
      currentIndex = (currentIndex + 1) % banners.length;
      renderSlide(frame, banners[currentIndex]);
    }, intervalMs);

    wrapper.setAttribute(CAROUSEL_TIMER_ATTR, String(timerId));
  }

  return { element: wrapper };
}

export async function createGlobalBannerElement(options = {}) {
  const {
    intervalMs = 8000,
    slotName = 'banner-inline',
    wrapperClassName
  } = options;

  const banners = await fetchGlobalBanners();
  if (!Array.isArray(banners) || banners.length === 0) return null;

  // 👆 ahora usamos startCarousel que ya arranca en random
  const result = startCarousel(slotName, banners, { intervalMs, wrapperClassName });
  return result?.element ?? null;
}

export async function insertGlobalBannerCarousels(container, options = {}) {
  const target = container instanceof HTMLElement ? container : null;
  if (!target) return;

  removeExistingCarousels(target);

  const banners = await fetchGlobalBanners();
  if (!Array.isArray(banners) || banners.length === 0) return;

  const { frequency = 8, intervalMs = 8000 } = options;

  const originalChildren = Array.from(target.children);

  const createAndInsert = (referenceNode, slotName) => {
    const result = startCarousel(slotName, banners, { intervalMs });
    if (!result?.element) return;

    if (referenceNode) {
      target.insertBefore(result.element, referenceNode);
    } else {
      target.appendChild(result.element);
    }
  };

  createAndInsert(originalChildren[0] || null, 'banner-top');

  if (originalChildren.length >= frequency && frequency > 0) {
    for (let index = frequency; index < originalChildren.length; index += frequency) {
      createAndInsert(originalChildren[index] || null, 'banner-inline');
    }
  }

  if (originalChildren.length > 0) {
    createAndInsert(null, 'banner-bottom');
  }
}