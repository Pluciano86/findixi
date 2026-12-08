import { fotoPequena } from './carruselUtil.js';
// public/js/cardComercioSlide.js
import { supabase } from "../shared/supabaseClient.js";
import { t, interpolate } from "./i18n.js";
import { resolverPlanComercio } from "../shared/planes.js";
import { registrarBasicClickIntent } from "../shared/basicClickIntentTracker.js";
import { formatearTelefonoDisplay } from "../shared/utils.js";

const CATEGORIA_KEY_BY_ES = {
  "Restaurantes": "categoria.restaurantes",
  "Coffee Shops": "categoria.coffeeShops",
  "Panaderías": "categoria.panaderias",
  "Panaderias": "categoria.panaderias",
  "Pubs": "categoria.pubs",
  "Food Trucks": "categoria.foodTrucks",
  "Postres": "categoria.postres",
  "Playgrounds": "categoria.playgrounds",
  "Discotecas": "categoria.discotecas",
  "Barras": "categoria.barras",
};
const NEARBY_NAME_LONG_THRESHOLD = 24;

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

function traducirCategoria(nombre) {
  const key = CATEGORIA_KEY_BY_ES[nombre];
  return key ? t(key) : nombre;
}

/**
 * 🔹 Tarjeta compacta para mostrar comercios en sliders tipo “Cercanos para Comer”
 * Muestra portada (desde Comercios.portada), logo, nombre, categoría, municipio y tiempo en vehículo.
 */
export function cardComercioSlide(comercio) {
  const {
    id,
    nombre,
    municipio,
    telefono,
    portada,
    logo,
    categorias,
    tiempoTexto,
  } = comercio;
  const telefonoDisplay = formatearTelefonoDisplay(telefono || "");
  const nombreTexto = String(nombre ?? "").trim();
  const nombreClass = nombreTexto.length > NEARBY_NAME_LONG_THRESHOLD ? "text-[12px]" : "text-[13px]";
  const categoriaPrincipal = categorias?.length > 0 ? traducirCategoria(categorias[0]) : "";
  const tiempoCorto = tiempoAproxSlide(tiempoTexto);

  // 🔹 Crear tarjeta
  const planInfo = resolverPlanComercio(comercio || {});
  const permitePerfil = planInfo.permite_perfil !== false;

  // Los "por reclamar" (no verificados) no abren nada: la tarjeta es solo informativa
  const sinVerificar = comercio.sinVerificar === true || comercio.activo === false;
  const card = document.createElement(sinVerificar ? "div" : "a");
  if (!sinVerificar) card.href = permitePerfil ? `perfilComercio.html?id=${id}` : "#";
  card.dataset.planBloqueado = permitePerfil ? "false" : "true";
  card.className =
    `block bg-white rounded-xl mb-1 overflow-hidden w-[160px] sm:w-[180px] relative my-[1px] shadow-[0_2px_5px_rgba(15,23,42,0.13)] ${permitePerfil && !sinVerificar ? '' : 'cursor-default'}`;

  // 🔹 Mismo estilo que las tarjetas del listado de comercios (en pequeño)
  card.innerHTML = `
    <div class="w-full h-24 relative bg-gray-200">
      <img src="${escSlide(fotoPequena(portada, 480) || "https://placehold.co/200x120?text=Portada")}" alt="Portada"
           class="w-full h-full object-cover" loading="lazy" />
      ${sinVerificar
        ? `<span class="absolute top-1.5 left-1.5 z-10 rounded-full bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-gray-600 border border-gray-200">Sin verificar</span>`
        : ""}
      <div class="absolute -bottom-7 left-1/2 -translate-x-1/2 w-16 h-16 bg-white rounded-full border-[3px] border-white shadow-[0px_-12px_9px_-5px_rgba(0,_0,_0,_0.35)] overflow-hidden z-10">
        <img src="${escSlide(fotoPequena(logo, 120) || "https://placehold.co/40x40?text=Logo")}" alt="Logo" class="w-full h-full object-contain bg-white" loading="lazy" />
      </div>
    </div>

    <div class="pt-8 px-2 pb-2.5 flex flex-col items-center text-center">
      <h3 class="h-9 w-full ${nombreClass} font-semibold leading-tight text-gray-900 overflow-hidden line-clamp-2">${escSlide(nombreTexto)}</h3>
      <div class="h-6 mt-1 w-full flex justify-center items-center">
        ${categoriaPrincipal
          ? `<span class="max-w-full truncate rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight" style="background:#f4f9fb;border-color:#d7edf3;color:#1e6f86">${escSlide(categoriaPrincipal)}</span>`
          : ""}
      </div>
      <span class="h-5 mt-0.5 max-w-full inline-flex items-center gap-1 text-[12px] font-medium text-[#3ea6c4]">
        <i class="fas fa-map-pin shrink-0"></i><span class="truncate">${escSlide(municipio || "—")}</span>
      </span>
      <span class="h-5 inline-flex items-center gap-1 text-[12px] font-medium text-[#9c9c9c] whitespace-nowrap ${tiempoCorto ? "" : "invisible"}">
        <i class="fas fa-car text-[10px]"></i>${escSlide(tiempoCorto)}
      </span>
      ${telefonoDisplay
        ? `<span class="mt-1.5 w-full h-8 inline-flex items-center justify-center gap-1 rounded-full bg-[#3ea6c4] text-white text-[12px] font-semibold whitespace-nowrap">
             <i class="fa-solid fa-phone text-[10px]"></i>${escSlide(telefonoDisplay)}
           </span>`
        : `<span class="mt-1.5 h-8"></span>`}
    </div>
  `;

  if (sinVerificar) return card;

  if (!permitePerfil) {
    card.setAttribute('aria-disabled', 'true');
    card.setAttribute('tabindex', '-1');

    let bubbleState = null;

    const escapeHtml = (value) =>
      String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/\"/g, '&quot;')
        .replace(/'/g, '&#39;');

    const ensureBubble = () => {
      let bubble = card.querySelector('.basic-plan-bubble');
      if (bubble) return bubble;

      bubble = document.createElement('div');
      bubble.className =
        'basic-plan-bubble absolute left-1/2 -translate-x-1/2 top-1 z-20 w-[92%] max-w-[200px] opacity-0 translate-y-2 pointer-events-none transition-all duration-200 ease-out';
      bubble.setAttribute('role', 'status');
      bubble.setAttribute('aria-live', 'polite');

      const box = document.createElement('div');
      box.className =
        'relative bg-white text-gray-800 border border-gray-200 rounded-2xl shadow-lg px-3 py-2 text-center';

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className =
        'absolute top-1 right-1 w-5 h-5 text-gray-400 hover:text-gray-600 rounded-full flex items-center justify-center';
      closeBtn.setAttribute('aria-label', t('popup.cerrar'));
      closeBtn.textContent = '×';
      closeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideBubble();
      });

      const iconWrap = document.createElement('div');
      iconWrap.className = 'mx-auto mb-1 flex h-6 w-6 items-center justify-center rounded-full bg-sky-100 text-sky-600';
      iconWrap.innerHTML = '<i class="fa-solid fa-circle-info text-[10px]"></i>';

      const title = document.createElement('div');
      title.dataset.basicTitle = 'true';
      title.className = 'font-semibold text-[11px] text-gray-900 leading-tight';
      title.textContent = t('card.noPerfilTitle');

      const msg = document.createElement('div');
      msg.dataset.basicMessage = 'true';
      msg.className = 'text-[10px] text-gray-600 leading-snug mt-1';
      msg.innerHTML = '';

      const caret = document.createElement('span');
      caret.className =
        'absolute left-1/2 -translate-x-1/2 -bottom-1.5 w-3 h-3 bg-white border-b border-r border-gray-200 rotate-45';

      box.appendChild(closeBtn);
      box.appendChild(iconWrap);
      box.appendChild(title);
      box.appendChild(msg);
      box.appendChild(caret);
      bubble.appendChild(box);

      bubble.addEventListener('click', (e) => {
        e.stopPropagation();
      });

      card.appendChild(bubble);
      return bubble;
    };

    const getNoProfileCopy = () => {
      const nombreComercio = comercio?.nombre || 'este comercio';
      const slug = String(planInfo?.slug || '').toLowerCase();
      const appHighlight = `<span class="text-[#f57c00] font-semibold">${escapeHtml(t('card.appName'))}</span>`;
      const planHighlight = `<span class="text-[#f57c00] font-semibold">${escapeHtml(t('card.basicPlanName'))}</span>`;
      const nombreHighlight = `<span class="text-sky-600 font-semibold">${escapeHtml(nombreComercio)}</span>`;
      if (slug === 'basic') {
        return {
          title: t('card.noPerfilTitleBasic'),
          message:
            `${interpolate(t('card.noPerfilBodyBasic'), { plan: planHighlight })}<br>` +
            `${interpolate(t('card.noPerfilBodyNotify'), { nombre: nombreHighlight })}`,
        };
      }

      return {
        title: t('card.noPerfilTitle'),
        message:
          `${interpolate(t('card.noPerfilBodyGeneric'), { app: appHighlight })}<br>` +
          `${interpolate(t('card.noPerfilBodyNotify'), { nombre: nombreHighlight })}`,
      };
    };

    const hydrateBubbleCopy = () => {
      const bubble = ensureBubble();
      const titleNode = bubble.querySelector('[data-basic-title="true"]');
      const messageNode = bubble.querySelector('[data-basic-message="true"]');
      const copy = getNoProfileCopy();

      if (titleNode) titleNode.textContent = copy.title;
      if (messageNode) messageNode.innerHTML = copy.message;
      return bubble;
    };

    const hideBubble = () => {
      const bubble = card.querySelector('.basic-plan-bubble');
      if (!bubble || !bubbleState?.visible) return;
      bubbleState.visible = false;
      bubble.classList.remove('opacity-100', 'translate-y-0', 'pointer-events-auto');
      bubble.classList.add('opacity-0', 'translate-y-2', 'pointer-events-none');
      if (bubbleState.timer) {
        clearTimeout(bubbleState.timer);
        bubbleState.timer = null;
      }
      if (bubbleState.outsideHandler) {
        document.removeEventListener('click', bubbleState.outsideHandler);
        bubbleState.outsideHandler = null;
      }
    };

    const showBubble = () => {
      const bubble = hydrateBubbleCopy();
      if (!bubbleState) bubbleState = {};

      bubbleState.visible = true;
      bubble.classList.remove('opacity-0', 'translate-y-2', 'pointer-events-none');
      bubble.classList.add('opacity-100', 'translate-y-0', 'pointer-events-auto');

      if (bubbleState.timer) clearTimeout(bubbleState.timer);
      bubbleState.timer = setTimeout(() => {
        hideBubble();
      }, 10000);

      if (!bubbleState.outsideHandler) {
        bubbleState.outsideHandler = (evt) => {
          if (!bubble.contains(evt.target)) {
            hideBubble();
          }
        };
        document.addEventListener('click', bubbleState.outsideHandler);
      }
    };

    card.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (bubbleState?.visible) {
        hideBubble();
        return;
      }

      registrarBasicClickIntent({
        idComercio: comercio?.id,
        metadata: {
          componente: "card_comercio_slide",
        },
      }).catch(() => {});

      showBubble();
    });
  }

  return card;
}

/**
 * 🔸 Cargar las categorías reales del comercio desde la relación ComercioCategorias → Categorias
 */
export async function cargarCategoriasComercio(idComercio) {
  try {
    const { data, error } = await supabase
      .from("ComercioCategorias")
      .select("Categorias (nombre)")
      .eq("idComercio", idComercio);

    if (error) throw error;

    return data?.map((c) => c.Categorias?.nombre).filter(Boolean) || [];
  } catch (err) {
    console.error("❌ Error cargando categorías del comercio:", err);
    return [];
  }
}
