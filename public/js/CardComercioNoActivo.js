import { calcularTiempoEnVehiculo, formatearTelefonoDisplay, formatearTelefonoHref } from '../shared/utils.js';
import { t } from './i18n.js';

function resolveAppBase() {
  const isLocal = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  return isLocal ? '/public/' : '/';
}

function toFiniteNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function buildReclamarPerfilUrl(comercio = {}) {
  const params = new URLSearchParams({
    claim: '1',
    source: 'noactivo_card',
  });

  const comercioId = toFiniteNumber(comercio?.id);
  if (Number.isFinite(comercioId)) params.set('comercioId', String(comercioId));

  const nombre = String(comercio?.nombre || '').trim();
  if (nombre) params.set('nombre', nombre);

  const municipio = String(comercio?.municipio || comercio?.pueblo || '').trim();
  if (municipio) params.set('municipio', municipio);
  const idMunicipio = toFiniteNumber(comercio?.idMunicipio);
  if (Number.isFinite(idMunicipio)) params.set('idMunicipio', String(idMunicipio));

  const lat = toFiniteNumber(comercio?.latitud);
  const lon = toFiniteNumber(comercio?.longitud);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    params.set('lat', String(lat));
    params.set('lon', String(lon));
  }

  const placeId = String(
    comercio?.google_place_id_posible_match ||
      comercio?.google_place_id ||
      comercio?.place_id ||
      ''
  ).trim();
  if (placeId) params.set('placeId', placeId);

  const telefono = String(comercio?.telefono || '').trim();
  if (telefono) params.set('telefono', telefono);

  const direccion = String(comercio?.direccion || '').trim();
  if (direccion) params.set('direccion', direccion);

  const portada = String(comercio?.portada || '').trim();
  if (portada) params.set('portada', portada);

  const logo = String(comercio?.logo || '').trim();
  if (logo) params.set('logo', logo);

  return `${resolveAppBase()}registroComercio.html?${params.toString()}`;
}

function escapeTexto(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Comercio que todavía no ha reclamado su perfil: misma forma que las demás tarjetas,
// sin el letrero grande; solo una etiqueta pequeña de "Sin verificar".
export function cardComercioNoActivo(comercio) {
  const div = document.createElement('div');
  div.className = 'bg-white rounded-2xl shadow overflow-hidden relative text-center flex flex-col w-full';

  let textoTiempoEstimado = comercio.tiempoVehiculo || comercio.tiempoTexto || '';
  if (!textoTiempoEstimado && Number.isFinite(comercio.distanciaKm)) {
    const { minutos, texto } = calcularTiempoEnVehiculo(comercio.distanciaKm);
    textoTiempoEstimado = minutos < 60 ? `a ${minutos} minutos` : `a ${texto}`;
  }
  if (/^n\/?d$/i.test(String(textoTiempoEstimado).trim())) textoTiempoEstimado = '';
  // Corto para que quepa con el pueblo en una línea
  textoTiempoEstimado = String(textoTiempoEstimado).replace(/^a\s+/i, '').replace(/\s*minutos?/i, ' min').replace(/\s*horas?/i, ' h').replace(/\s+y\s+/i, ' ').trim();

  const logoUrl =
    'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/logoNoActivo.png';
  const reclamarPerfilUrl = buildReclamarPerfilUrl(comercio);
  const nombreSeguro = escapeTexto(comercio.nombre || '');
  const puebloSeguro = escapeTexto(comercio.pueblo || '');
  const tieneTelefono = comercio.telefono && comercio.telefono.trim() && comercio.telefono.toLowerCase() !== 'null';

  div.innerHTML = `
    <div class="relative flex flex-col flex-1">
      <div class="w-full h-24 bg-gradient-to-br from-gray-100 to-gray-200"></div>
      <span class="absolute top-2 left-2 z-30 inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white/90 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
        <i class="fa-regular fa-circle-question text-[10px]"></i> Sin verificar
      </span>

      <div class="relative w-full flex flex-col items-center pt-10">
        <img src="${logoUrl}" alt=""
          class="w-24 h-24 rounded-full absolute left-1/2 -top-12 transform -translate-x-1/2
                 bg-white object-contain shadow-[0px_-17px_11px_-5px_rgba(0,_0,_0,_0.3)] border-4 border-white z-20" />
        <div class="relative w-full px-2 flex items-start justify-center">
          <h3 class="relative z-30 text-lg font-semibold text-gray-700 leading-tight text-center"
              style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
            ${nombreSeguro}
          </h3>
        </div>
      </div>

      <div data-info-card class="px-3 pb-3 flex flex-col items-center gap-1.5 flex-1">
        <p class="h-5 mt-1 flex items-center justify-center gap-1 text-sm font-medium whitespace-nowrap max-w-full">
          <span class="h-5 max-w-full inline-flex items-center gap-1 text-[#3ea6c4]"><i class="fas fa-map-pin shrink-0"></i><span class="truncate">${puebloSeguro}</span></span>
          <span data-tiempo class="h-5 ${textoTiempoEstimado ? '' : 'hidden'} inline-flex items-center gap-1 text-[#9c9c9c] whitespace-nowrap"><i class="fas fa-car text-[12px]"></i><span data-tiempo-texto>${escapeTexto(t('tiempo.aprox', { t: textoTiempoEstimado }))}</span></span>
        </div>

        <a href="${reclamarPerfilUrl}" class="h-5 text-[12px] font-semibold text-[#1e6f86] underline leading-5">
          ¿Es tuyo? Reclámalo
        </a>

        ${
          tieneTelefono
            ? `<a href="${formatearTelefonoHref(comercio.telefono)}"
                 class="mt-auto w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-[#3ea6c4] bg-[#3ea6c4] px-2 py-1.5 text-[15px] font-semibold text-white whitespace-nowrap">
                 <i class="fa-solid fa-phone text-[13px]"></i> ${formatearTelefonoDisplay(comercio.telefono)}
               </a>`
            : '<span class="mt-auto h-[38px]"></span>'
        }
      </div>
    </div>
  `;

  return div;
}
