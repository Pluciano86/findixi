// Imagen por defecto para playas sin foto, con el texto encima en el idioma activo.
// Una sola fuente para todas las páginas: listado, perfil, sliders, "cerca de mí" y FE.
import { t } from './i18n.js';
import { usarFotoGoogle } from './fotoGoogle.js';
import { fotoPequena } from './carruselUtil.js';

// Ancho de foto según el tamaño de la tarjeta (las chiquitas bajan mucho menos).
const ANCHO = { sm: 480, md: 600, lg: 1280 };

export const PLAYA_PLACEHOLDER =
  'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/imgPlayaNoDisponible.jpg';

const OVERLAY_CLASS = 'playa-no-image-overlay';

// Devuelve la URL real de la foto, o '' si no hay (o si ya es la imagen por defecto).
export function fotoPlaya(...fuentes) {
  for (const src of fuentes) {
    if (typeof src !== 'string') continue;
    const limpio = src.trim();
    if (!limpio || /imgPlayaNoDisponible/i.test(limpio)) continue;
    return limpio;
  }
  return '';
}

// Pone (o quita) el texto "Lo sentimos / Imagen no disponible" sobre la imagen.
// size: 'sm' para tarjetas pequeñas, 'md' para tarjetas normales, 'lg' para el perfil.
export function textoSinImagen(contenedor, mostrar, size = 'md') {
  if (!contenedor) return;
  let overlay = contenedor.querySelector(`:scope > .${OVERLAY_CLASS}`);
  if (!mostrar) { overlay?.remove(); return; }
  if (getComputedStyle(contenedor).position === 'static') contenedor.style.position = 'relative';
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.className = OVERLAY_CLASS;
    overlay.setAttribute('aria-hidden', 'true');
    const fs = size === 'sm' ? ['11px', '10px'] : size === 'lg' ? ['18px', '15px'] : ['14px', '12px'];
    overlay.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;color:#fff;font-weight:600;line-height:1.2;pointer-events:none;z-index:1;padding:4px';
    const a = document.createElement('span');
    const b = document.createElement('span');
    a.style.cssText = `font-size:${fs[0]};text-shadow:0 2px 4px rgba(0,0,0,.85)`;
    b.style.cssText = `font-size:${fs[1]};text-shadow:0 2px 4px rgba(0,0,0,.85)`;
    overlay.append(a, b);
    contenedor.appendChild(overlay);
  }
  traducir(overlay);
}

// Asigna la foto a un <img>; si no hay foto o falla al cargar, usa la imagen por defecto con el texto.
// Si se pasa el id de la playa y no hay foto propia, se intenta la foto de Google (cuando se vea).
export function aplicarFotoPlaya(img, src, size = 'md', idPlaya = null) {
  if (!img) return;
  const foto = fotoPlaya(src);
  const contenedor = img.parentElement;
  img.onerror = () => {
    img.onerror = null;
    img.src = PLAYA_PLACEHOLDER;
    textoSinImagen(contenedor, true, size);
  };
  img.src = foto ? fotoPequena(foto, ANCHO[size] || 600) : PLAYA_PLACEHOLDER;
  textoSinImagen(contenedor, !foto, size);
  if (!foto && idPlaya) usarFotoGoogle(img, 'p', idPlaya, size === 'lg' ? 1000 : 480);
}

function traducir(overlay) {
  const spans = overlay.querySelectorAll('span');
  if (spans[0]) spans[0].textContent = t('playa.noImageTitle');
  if (spans[1]) spans[1].textContent = t('playa.noImageSubtitle');
}

// Cuando cambian el idioma, se actualizan todos los textos que ya están en pantalla.
if (typeof window !== 'undefined' && !window.__playaSinImagenLang) {
  window.__playaSinImagenLang = true;
  window.addEventListener('lang:changed', () => {
    document.querySelectorAll(`.${OVERLAY_CLASS}`).forEach(traducir);
  });
}
