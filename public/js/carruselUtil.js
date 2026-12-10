// public/js/carruselUtil.js
// Ayudas comunes para los carruseles del inicio: fotos livianas y movimiento calmado.

const OBJ = '/storage/v1/object/public/';

// Pide la foto ya reducida (ej. 600 px de ancho) en vez del original grande.
// La achica el servidor (Netlify o Vercel) y no Supabase, que solo incluye
// 100 fotos transformadas al mes.
// Fotos de fuera que Netlify también puede achicar (deben estar en netlify.toml [images]).
const HOSTS_EXTERNOS = /^https:\/\/((upload|commons)\.wikimedia\.org|(www\.)?visitponce\.com)\//i;

// Fotos propias (Discover) ya guardadas en dos tamaños: la grande y una chiquita de 480 px en /t/.
// Usar la chiquita no cuesta nada en ningún servidor (no hay que transformar).
const PROPIA = /^(?:https:\/\/(?:test\.|www\.)?findixi\.com)?(\/img\/(?:playas|lugares)\/discover\/)(?!t\/)([^/?#]+\.webp)$/i;

// ¿En qué servidor está corriendo la página? Netlify hoy; Vercel cuando se publique findixi.com.
function servidor() {
  const h = location.hostname;
  if (h === 'localhost' || h === '127.0.0.1') return 'local';
  if (/(^|\.)netlify\.app$/i.test(h) || /^(test|comercio|administ)\.findixi\.com$/i.test(h)) return 'netlify';
  return 'vercel';
}
const ANCHOS_VERCEL = [320, 480, 600, 800, 1200]; // deben ser los mismos de vercel.json → images.sizes

export function fotoPequena(url, ancho = 600, calidad = 70) {
  const u = String(url || '');
  if (!u) return u;
  if (u.startsWith('/.netlify/images') || u.startsWith('/_vercel/image')) return u;
  const propia = u.match(PROPIA);
  if (propia) return ancho <= 600 ? `${propia[1]}t/${propia[2]}` : `${propia[1]}${propia[2]}`;
  if (!u.includes(OBJ) && !HOSTS_EXTERNOS.test(u)) return u;
  const donde = servidor();
  if (donde === 'local') return u;
  if (donde === 'vercel') {
    const w = ANCHOS_VERCEL.find((x) => x >= ancho) || ANCHOS_VERCEL[ANCHOS_VERCEL.length - 1];
    return `/_vercel/image?url=${encodeURIComponent(u)}&w=${w}&q=${calidad}`;
  }
  // fit=contain mantiene la proporción (no recorta la foto).
  return `/.netlify/images?url=${encodeURIComponent(u)}&w=${ancho}&q=${calidad}&fit=contain`;
}

// Inicia un Swiper que:
// - se mueve solo cada 5 s, pero se detiene del todo cuando la persona lo toca;
// - solo se mueve mientras está en pantalla;
// - muestra puntitos debajo para saber cuántas tarjetas hay.
export function iniciarCarrusel(swiperEl, { slidesPerView = 1.15, spaceBetween = 10 } = {}) {
  if (!swiperEl || typeof Swiper === 'undefined') return null;
  const total = swiperEl.querySelectorAll('.swiper-slide').length;
  const puede = total > 1;

  let puntos = null;
  if (puede) {
    puntos = document.createElement('div');
    puntos.className = 'carrusel-puntos';
    swiperEl.insertAdjacentElement('afterend', puntos);
  }

  const swiper = new Swiper(swiperEl, {
    loop: puede,
    autoplay: puede ? { delay: 5000, disableOnInteraction: true, pauseOnMouseEnter: true, waitForTransition: true } : false,
    speed: 600,
    slidesPerView,
    spaceBetween,
    grabCursor: true,
    threshold: 4,
    keyboard: { enabled: true, onlyInViewport: true },
    pagination: puntos ? { el: puntos, clickable: true, dynamicBullets: true, dynamicMainBullets: 3 } : false,
  });

  // Solo se mueve mientras está en pantalla (y si la persona no lo ha tocado).
  let tocado = false;
  swiper.on('touchStart', () => { tocado = true; swiper.autoplay?.stop(); });
  if (puede && 'IntersectionObserver' in window) {
    swiper.autoplay?.stop();
    new IntersectionObserver(([e]) => {
      if (tocado) return;
      if (e.isIntersecting) swiper.autoplay?.start();
      else swiper.autoplay?.stop();
    }, { threshold: 0.6 }).observe(swiperEl);
  }
  return swiper;
}

// Estilos de los puntitos y del texto que solo se ve en la tarjeta principal.
(function estilos() {
  if (document.getElementById('carrusel-util-css')) return;
  const s = document.createElement('style');
  s.id = 'carrusel-util-css';
  s.textContent = `
    .carrusel-puntos{position:relative!important;display:block;margin:10px auto 0;height:10px;font-size:0;white-space:nowrap;transform:none!important;left:auto!important;bottom:auto!important;top:auto!important}
    .carrusel-puntos .swiper-pagination-bullet{background:#023047;opacity:.25;width:7px;height:7px}
    .carrusel-puntos .swiper-pagination-bullet-active{opacity:.9}
    .swiper-slide .carrusel-info{transition:opacity .35s}
    .swiper-slide:not(.swiper-slide-active) .carrusel-info{opacity:0}
  `;
  document.head.appendChild(s);
})();
