import { fotoPequena } from './carruselUtil.js';
// public/js/cardPlayaSlide.js
import { t } from "./i18n.js";
import { aplicarFotoPlaya, fotoPlaya, PLAYA_PLACEHOLDER } from "./playaSinImagen.js";

const PLACEHOLDER_PLAYA = PLAYA_PLACEHOLDER;

// "a 6 minutos" -> "a 6 min aprox"
function tiempoAproxSlide(texto) {
  const t0 = String(texto || '').trim();
  if (!t0 || /^n\/?[ad]$/i.test(t0)) return '';
  const lang = (localStorage.getItem('lang') || document.documentElement.lang || 'es').slice(0, 2);
  if (lang !== 'es') return t0;
  const corto = t0.replace(/^a\s+/i, '').replace(/\s*minutos?/i, ' min').replace(/\s*horas?/i, ' h').replace(/\s+y\s+/i, ' ').trim();
  return `a ${corto} aprox`;
}

function escSlide(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function cardPlayaSlide(playa) {
  const { id, nombre, municipio, tiempoTexto = "", imagen, clima = {} } = playa;

  // 🪶 Crear el enlace contenedor
  const card = document.createElement("a");
  card.href = `perfilPlaya.html?id=${id}`;
  card.className =
    "block w-40 shrink-0 rounded-xl overflow-hidden bg-white relative my-[1px] shadow-[0_2px_5px_rgba(15,23,42,0.13)] transition-transform hover:scale-[1.02] active:scale-[0.98]";

  // 🧩 Validar imagen
  const imagenURL = fotoPlaya(imagen) || PLACEHOLDER_PLAYA;

  // 🧱 Estructura HTML
  card.innerHTML = `
    <div class="w-full h-24 relative bg-gray-200 overflow-hidden">
      ${playa.favorito ? `
        <div class="absolute top-2 right-2 z-50">
          <div class="w-8 h-8 bg-white rounded-full shadow-md flex items-center justify-center">
            <div class="w-6 h-6 rounded-full border-2 border-red-600 flex items-center justify-center">
              <i class="fas fa-heart text-red-600 text-xs"></i>
            </div>
          </div>
        </div>` : ''
      }
      <img 
        src="${fotoPequena(imagenURL, 480)}" 
        alt="Imagen de ${nombre}" 
        class="w-full h-full object-cover" 
        loading="lazy"
        data-playa-img
      />
    </div>

    <div class="pt-2 px-2 pb-2.5 flex flex-col items-center text-center">
      <h3 class="h-9 w-full text-[13px] font-semibold leading-tight text-gray-900 overflow-hidden line-clamp-2">
        ${escSlide(nombre || t('area.playaSinNombre'))}
      </h3>
      <div class="h-6 mt-1 w-full flex justify-center items-center">
        ${clima.estado
          ? `<span class="max-w-full inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight truncate" style="background:#f4f9fb;border-color:#d7edf3;color:#1e6f86">
               ${clima.iconoURL ? `<img src="${clima.iconoURL}" alt="" class="w-4 h-4 shrink-0" />` : ""}<span class="truncate">${escSlide(clima.estado)}</span>
             </span>`
          : ""}
      </div>
      <span class="h-5 mt-0.5 max-w-full inline-flex items-center gap-1 text-[12px] font-medium text-[#3ea6c4]">
        <i class="fas fa-map-pin shrink-0"></i><span class="truncate">${escSlide(municipio || "")}</span>
      </span>
      <span class="h-5 inline-flex items-center gap-1 text-[12px] font-medium text-[#9c9c9c] whitespace-nowrap ${tiempoAproxSlide(tiempoTexto) ? "" : "invisible"}">
        <i class="fas fa-car text-[10px]"></i>${escSlide(tiempoAproxSlide(tiempoTexto))}
      </span>
    </div>
  `;

  aplicarFotoPlaya(card.querySelector("img[data-playa-img]"), imagen, "sm", id);
  return card;
}
