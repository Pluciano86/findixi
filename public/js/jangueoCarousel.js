// public/js/jangueoCarousel.js
// Carrusel "¿Nos fuimos pal Jangueo?": solo comercios de la categoría Jangueo (id 11).
// La lógica está en carruselComercios.js (cercanía, abiertos primero, una tarjeta por cadena).
import { renderCarruselComercios } from './carruselComercios.js';
import { t } from './i18n.js';

export function renderJangueoCarousel(containerId) {
  return renderCarruselComercios(containerId, {
    idCategoria: 11,
    claseSwiper: 'jangueo-swiper',
    textoVacio: t('home.noLugaresJangueoDisponibles'),
    textoError: t('home.errorCargarJangueo'),
  });
}
