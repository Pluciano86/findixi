// public/js/comidaCarousel.js
// Carrusel "¡Aquí sí, se come Brutal!": solo comercios de la categoría Restaurantes.
// La lógica está en carruselComercios.js (cercanía, abiertos primero, una tarjeta por cadena).
import { renderCarruselComercios } from './carruselComercios.js';
import { t } from './i18n.js';

export function renderComidaCarousel(containerId) {
  return renderCarruselComercios(containerId, {
    idCategoria: 1,
    claseSwiper: 'comida-swiper',
    textoVacio: t('home.noRestaurantesDisponibles'),
    textoError: t('home.errorCargarRestaurantes'),
  });
}
