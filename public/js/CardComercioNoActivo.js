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

// Comercio que todavía no ha reclamado su perfil: tarjeta gris y apagada para que se note
// que no está activo, con invitación a reclamarlo. Mantiene data-info-card para alinear filas.
export function cardComercioNoActivo(comercio) {
  const div = document.createElement('div');
  div.className = 'bg-gray-50 rounded-2xl shadow-sm border border-gray-200 overflow-hidden relative text-center flex flex-col w-full';

  let textoTiempoEstimado = comercio.tiempoVehiculo || comercio.tiempoTexto || '';
  if (!textoTiempoEstimado && Number.isFinite(comercio.distanciaKm)) {
    const { minutos, texto } = calcularTiempoEnVehiculo(comercio.distanciaKm);
    textoTiempoEstimado = minutos < 60 ? `a ${Math.max(1, minutos)} minutos` : `a ${texto}`;
  }
  if (/^n\/?d$/i.test(String(textoTiempoEstimado).trim())) textoTiempoEstimado = '';
  // Formato corto: "10 min", "1 h 5 min"
  textoTiempoEstimado = String(textoTiempoEstimado).replace(/^a\s+/i, '').replace(/\s*minutos?/i, ' min').replace(/\s*horas?/i, ' h').replace(/\s+y\s+/i, ' ').trim();
  if (/^0\s*min$/i.test(textoTiempoEstimado)) textoTiempoEstimado = '1 min';
  if (!/\d/.test(textoTiempoEstimado)) textoTiempoEstimado = '';

  const logoUrl =
    'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/logoNoActivo.png';
  const reclamarPerfilUrl = buildReclamarPerfilUrl(comercio);
  const nombreSeguro = escapeTexto(comercio.nombre || '');
  const puebloSeguro = escapeTexto(comercio.pueblo || '');
  const tieneTelefono = comercio.telefono && comercio.telefono.trim() && comercio.telefono.toLowerCase() !== 'null';

  div.innerHTML = `
    <div class="relative flex flex-col flex-1">
      <div class="w-full h-24 bg-[repeating-linear-gradient(135deg,#eceff1_0,#eceff1_10px,#e3e7ea_10px,#e3e7ea_20px)]"></div>
      <span class="absolute top-2 left-2 z-30 inline-flex items-center gap-1 rounded-full border border-gray-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-gray-500">
        <i class="fa-regular fa-circle-question text-[10px]"></i> Sin verificar
      </span>

      <div class="relative w-full flex flex-col items-center pt-10">
        <img src="${logoUrl}" alt=""
          class="w-[76px] h-[76px] rounded-full absolute left-1/2 -top-10 -translate-x-1/2 bg-white object-contain border-4 border-gray-100 opacity-70 z-20" />
        <div class="relative w-full px-2 flex items-start justify-center">
          <h3 class="relative z-30 text-lg font-semibold text-gray-500 leading-tight text-center"
              style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">
            ${nombreSeguro}
          </h3>
        </div>
      </div>

      <div data-info-card class="px-3 pb-3 flex flex-col items-center gap-1.5 flex-1 min-w-0">
        <div class="mt-1 flex flex-col items-center gap-0.5 text-sm max-w-full text-gray-500">
          <span class="inline-flex items-center gap-1 min-w-0 max-w-full"><i class="fas fa-map-pin shrink-0"></i><span class="truncate">${puebloSeguro}</span></span>
          <span data-tiempo data-tiempo-reserva class="${textoTiempoEstimado ? '' : 'invisible'} inline-flex items-center gap-1 text-gray-400 whitespace-nowrap"><i class="fas fa-car text-[12px]"></i><span data-tiempo-texto>${textoTiempoEstimado ? escapeTexto(t('tiempo.aprox', { t: textoTiempoEstimado })) : '&nbsp;'}</span></span>
        </div>

        <a href="${reclamarPerfilUrl}" class="mt-1 w-full rounded-xl border border-dashed border-[#3ea6c4] bg-white px-2 py-1.5 leading-tight">
          <span class="block text-[11px] text-gray-500">¿Eres el dueño?</span>
          <span class="block text-[13px] font-bold text-[#1e6f86]">Reclama tu comercio</span>
        </a>

        ${
          tieneTelefono
            ? `<a href="${formatearTelefonoHref(comercio.telefono)}"
                 class="mt-auto w-full inline-flex items-center justify-center gap-1.5 rounded-full border border-gray-300 bg-white px-2 py-1.5 text-[15px] font-semibold text-gray-600 whitespace-nowrap">
                 <i class="fa-solid fa-phone text-[13px]"></i> ${formatearTelefonoDisplay(comercio.telefono)}
               </a>`
            : '<span class="mt-auto h-[38px]"></span>'
        }
      </div>
    </div>
  `;

  return div;
}
