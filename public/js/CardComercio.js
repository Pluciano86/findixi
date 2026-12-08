// ✅ public/js/cardComercio.js
import { supabase } from '../shared/supabaseClient.js';
import { getPublicBase, calcularTiempoEnVehiculo, formatearTelefonoDisplay, formatearTelefonoHref } from '../shared/utils.js';
import { t, interpolate } from './i18n.js';
import { resolverPlanComercio } from '../shared/planes.js';
import { registrarBasicClickIntent } from '../shared/basicClickIntentTracker.js';

function resolveAppBase() {
  const isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  return isLocal ? '/public/' : '/';
}

function hasPlanData(comercio = {}) {
  const rawNivel =
    comercio.plan_nivel ??
    comercio.planNivel ??
    comercio.plan_level ??
    comercio.nivel_plan ??
    comercio.plan ??
    comercio.plan_slug ??
    comercio.plan_nombre;

  const tieneFlags = [
    comercio.permite_perfil,
    comercio.aparece_en_cercanos,
    comercio.permite_menu,
    comercio.permite_especiales,
    comercio.permite_ordenes,
  ].some((v) => typeof v === 'boolean');

  const tienePlan =
    rawNivel !== undefined &&
    rawNivel !== null &&
    rawNivel !== '' ||
    Boolean(comercio.plan_id || comercio.planId || comercio.plan_nombre);

  return Boolean(tieneFlags || tienePlan);
}

async function fetchPlanInfo(idComercio) {
  if (!idComercio || !supabase) return null;
  try {
    const { data, error } = await supabase
      .from('Comercios')
      .select(
        'id, plan_id, plan_nivel, plan_nombre, permite_perfil, aparece_en_cercanos, permite_menu, permite_especiales, permite_ordenes, estado_propiedad, estado_verificacion, propietario_verificado, habilitado_por_admin'
      )
      .eq('id', idComercio)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return resolverPlanComercio(data);
  } catch (err) {
    console.warn('No se pudo validar plan del comercio:', err?.message || err);
    return null;
  }
}

// Tiempo corto ("12 min", "1 h 10 min") para que quepa en la misma línea que el pueblo
function tiempoCortoComercio(minutos, textoLargo = '') {
  if (Number.isFinite(minutos) && minutos > 0) {
    const m = Math.round(minutos);
    if (m < 60) return `${m} min`;
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  const t = String(textoLargo || '').trim();
  if (!t || /^n\/?d$/i.test(t)) return '';
  return t.replace(/^a\s+/i, '').replace(/\s*minutos?/i, ' min').replace(/\s*horas?/i, ' h').replace(/\s+y\s+/i, ' ');
}

function escapeTexto(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function cardComercio(comercio) {
  const nombreSucursalRaw =
    comercio?.nombreSucursal ??
    comercio?.nombre_sucursal ??
    comercio?.sucursalNombre ??
    comercio?.sucursal_nombre;
  const nombreSucursal = typeof nombreSucursalRaw === 'string'
    ? nombreSucursalRaw.trim()
    : String(nombreSucursalRaw ?? '').trim();
  const esSucursal =
    comercio?.sucursal === true ||
    comercio?.esSucursal === true ||
    comercio?.es_sucursal === true;
  const mostrarSucursal = esSucursal && Boolean(nombreSucursal);

  const div = document.createElement('div');
  div.className = 'bg-white rounded-2xl shadow hover:shadow-lg overflow-hidden relative text-center transition flex flex-col w-full';
  // Un espacio dentro de otro negocio (la barra con su propio nombre) abre su perfil dentro del negocio
  const espacioId = Number(comercio?.espacio_id) || null;
  const extraPerfil = espacioId ? `&espacio=${espacioId}` : '';

  const planInfo = resolverPlanComercio(comercio || {});
  const permitePerfil = planInfo.permite_perfil !== false;
  const planExplicito = hasPlanData(comercio || {});
  const esBasicSinPerfil = !permitePerfil && String(planInfo?.slug || '').toLowerCase() === 'basic';
  const badgeSinPerfil = esBasicSinPerfil ? t('card.noPerfilBadgeBasic') : t('card.noPerfilBadge');

  // 🕒 Calcular tiempo estimado de llegada con i18n
  let minutosEstimados = null;
  if (Number.isFinite(comercio.distanciaKm)) {
    const { minutos } = calcularTiempoEnVehiculo(comercio.distanciaKm);
    minutosEstimados = minutos;
  } else if (Number.isFinite(comercio.tiempoVehiculo)) {
    minutosEstimados = Number(comercio.tiempoVehiculo);
  }

  let textoTiempoEstimado = '';
  if (Number.isFinite(minutosEstimados)) {
    if (minutosEstimados < 60) {
      textoTiempoEstimado = interpolate(t('card.minAway'), { min: Math.round(minutosEstimados) });
    } else {
      const h = Math.floor(minutosEstimados / 60);
      const m = Math.max(0, Math.round(minutosEstimados % 60));
      textoTiempoEstimado = interpolate(t('card.horasMinAway'), { h, m });
    }
  } else if (typeof comercio.tiempoTexto === 'string' && comercio.tiempoTexto.trim() !== '' && !/^n\/?d$/i.test(comercio.tiempoTexto.trim())) {
    textoTiempoEstimado = comercio.tiempoTexto;
  } else {
    // Sin ubicación no se pone "N/D": solo se muestra el pueblo
    textoTiempoEstimado = '';
  }

  // 🖼️ Imagen de portada y logo
  const fallbackPortada =
    'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/enpr/lugarnodisponible.jpg';
  const urlPortada =
    comercio?.portada && comercio.portada.trim() !== ''
      ? comercio.portada
      : fallbackPortada;

  const logoUrl = comercio.logo?.startsWith('http')
    ? comercio.logo
    : getPublicBase(`galeriacomercios/${comercio.logo || 'NoActivoLogo.png'}`);

  // ✅ Render dinámico
  const abiertoAhora = comercio.abierto_ahora === true;
  const nombreSeguro = escapeTexto(comercio.nombre || '');
  const puebloSeguro = escapeTexto(comercio.pueblo || '');
  const sucursalSegura = escapeTexto(nombreSucursal);

  const tiempoCorto = tiempoCortoComercio(minutosEstimados, textoTiempoEstimado);

  // ✅ Render (mismo estilo que las tarjetas de lugares y playas)
  div.innerHTML = `
  <div class="relative flex flex-col flex-1">
    ${comercio.favorito ? `
      <div class="absolute top-2 right-2 z-50 w-8 h-8 bg-white rounded-full shadow flex items-center justify-center">
        <i class="fas fa-heart text-red-600 text-sm"></i>
      </div>` : ''
    }

    <div class="w-full h-24 overflow-hidden bg-gray-200">
      <img src="${urlPortada}" alt="${nombreSeguro}" class="w-full h-full object-cover" loading="lazy" />
    </div>

    <a href="${permitePerfil ? `${resolveAppBase()}perfilComercio.html?id=${comercio.id}${extraPerfil}` : '#'}"
       data-plan-bloqueado="${permitePerfil ? 'false' : 'true'}"
       class="relative w-full flex flex-col items-center pt-10 no-underline ${permitePerfil ? '' : 'cursor-default'}">

      <img
        src="${logoUrl}"
        alt="Logo de ${nombreSeguro}"
        class="w-24 h-24 rounded-full absolute left-1/2 -top-12 transform -translate-x-1/2
               bg-white object-contain shadow-[0px_-17px_11px_-5px_rgba(0,_0,_0,_0.3)] border-4 border-white z-20"
        loading="lazy"
      />

      <div class="relative w-full px-2 flex flex-col items-center justify-start">
        <h3 class="relative z-30 text-lg font-semibold text-gray-900 leading-tight text-center"
            style="display:-webkit-box;-webkit-line-clamp:${mostrarSucursal ? 1 : 2};-webkit-box-orient:vertical;overflow:hidden">
          ${nombreSeguro}
        </h3>
        ${mostrarSucursal ? `<p class="text-sm text-gray-500 leading-tight truncate max-w-full">${sucursalSegura}</p>` : ''}
        ${espacioId && comercio.dentro_de ? `<p data-dentro-de class="text-[13px] text-gray-500 leading-tight truncate max-w-full">en ${escapeTexto(comercio.dentro_de)}</p>` : ''}
      </div>
    </a>

    ${
      !permitePerfil
        ? `<div class="absolute top-2 left-2 z-30 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded-full bg-gray-100 text-gray-600 border border-gray-200">
             ${badgeSinPerfil}
           </div>`
        : ''
    }

    <div data-info-card class="px-3 pb-3 flex flex-col items-center gap-1.5 flex-1">
      <p class="h-6 inline-flex items-center gap-1.5 text-[15px] font-semibold ${abiertoAhora ? 'text-green-700' : 'text-red-600'}">
        <i class="far fa-clock"></i>
        ${abiertoAhora ? t('card.abiertoAhora') : t('card.cerradoAhora')}
      </p>

      <div class="flex flex-col items-center gap-1 text-sm font-medium max-w-full">
        <span class="h-5 max-w-full inline-flex items-center gap-1 text-[#3ea6c4]"><i class="fas fa-map-pin shrink-0"></i><span class="truncate">${puebloSeguro}</span></span>
        <span data-tiempo class="h-5 ${tiempoCorto ? '' : 'hidden'} inline-flex items-center gap-1 text-[#9c9c9c] whitespace-nowrap"><i class="fas fa-car text-[12px]"></i><span data-tiempo-texto>${escapeTexto(interpolate(t('tiempo.aprox'), { t: tiempoCorto }))}</span></span>
      </div>

      ${
        comercio.telefono && comercio.telefono.trim() !== ''
          ? `<a href="${formatearTelefonoHref(comercio.telefono)}"
               class="mt-auto w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-[#3ea6c4] bg-[#3ea6c4] px-2 py-1.5 text-[15px] font-semibold text-white whitespace-nowrap hover:bg-[#3596b2]">
               <i class="fa-solid fa-phone text-[13px]"></i> ${formatearTelefonoDisplay(comercio.telefono)}
             </a>`
          : '<span class="mt-auto h-[38px]"></span>'
      }
    </div>
  </div>
`;

  if (!permitePerfil) {
    const link = div.querySelector('[data-plan-bloqueado=\"true\"]');
    if (link) {
      link.setAttribute('aria-disabled', 'true');
      link.setAttribute('tabindex', '-1');
      link.classList.add('pointer-events-none');
    }

    // bubble handled in shared click handler below
  }

  let bubbleState = null;

  const escapeHtml = (value) =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const ensureBubble = () => {
    let bubble = div.querySelector('.basic-plan-bubble');
    if (bubble) return bubble;

    bubble = document.createElement('div');
    bubble.className =
      'basic-plan-bubble absolute left-1/2 -translate-x-1/2 top-2 z-50 w-[90%] max-w-[230px] opacity-0 translate-y-2 pointer-events-none transition-all duration-200 ease-out';
    bubble.setAttribute('role', 'status');
    bubble.setAttribute('aria-live', 'polite');

    const box = document.createElement('div');
    box.className =
      'relative bg-white text-gray-800 border border-gray-200 rounded-2xl shadow-lg px-3 py-2.5 text-center';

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
    iconWrap.className = 'mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-full bg-sky-100 text-sky-600';
    iconWrap.innerHTML = '<i class="fa-solid fa-circle-info text-xs"></i>';

    const title = document.createElement('div');
    title.dataset.basicTitle = 'true';
    title.className = 'font-semibold text-[13px] text-gray-900 leading-tight';
    title.textContent = t('card.noPerfilTitle');

    const msg = document.createElement('div');
    msg.dataset.basicMessage = 'true';
    msg.className = 'text-[11px] text-gray-600 leading-snug mt-1';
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

    div.appendChild(bubble);
    return bubble;
  };

  const getNoProfileCopy = (info) => {
    const nombreComercio = comercio?.nombre || 'este comercio';
    const slug = String(info?.slug || '').toLowerCase();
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

  const hydrateBubbleCopy = (info) => {
    const bubble = ensureBubble();
    const titleNode = bubble.querySelector('[data-basic-title="true"]');
    const messageNode = bubble.querySelector('[data-basic-message="true"]');
    const copy = getNoProfileCopy(info);

    if (titleNode) titleNode.textContent = copy.title;
    if (messageNode) messageNode.innerHTML = copy.message;
    return bubble;
  };

  const hideBubble = () => {
    const bubble = div.querySelector('.basic-plan-bubble');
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

  const showBubble = (info = planInfo) => {
    const bubble = hydrateBubbleCopy(info);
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

  // Controlar navegación para evitar saltar al perfil en plan básico
  div.addEventListener('click', async (event) => {
    const telLink = event.target.closest('a[href^="tel:"]');
    if (telLink) return;
    const mapNavTrigger = event.target.closest('[data-map-nav-action="true"]');
    if (mapNavTrigger) return;

    if (bubbleState?.visible) {
      hideBubble();
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    let info = planExplicito ? planInfo : await fetchPlanInfo(comercio?.id);
    if (!info) {
      info = planInfo;
    }

    if (info?.permite_perfil) {
      window.location.href = `${resolveAppBase()}perfilComercio.html?id=${comercio.id}${extraPerfil}`;
      return;
    }

    registrarBasicClickIntent({
      idComercio: comercio?.id,
      metadata: {
        componente: 'card_comercio',
      },
    }).catch(() => {});

    showBubble(info);
  });

  return div;
}
