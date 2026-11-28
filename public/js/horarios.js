import { supabase } from '../shared/supabaseClient.js';
import { formatearHorario } from '../shared/utils.js';
import {
  evaluarHorarioActual,
  formato12Horas,
  minutosDesdeMedianoche,
  obtenerProximoDiaAbierto,
} from '../shared/pkg/perfil/comercio.js';
import { t } from './i18n.js';

const idComercio = new URLSearchParams(window.location.search).get('id');
const getDiasSemana = () => ([
  t('days.sunday'),
  t('days.monday'),
  t('days.tuesday'),
  t('days.wednesday'),
  t('days.thursday'),
  t('days.friday'),
  t('days.saturday'),
]);
const tituloHorario = document.getElementById('tituloHorario');
const tr = (key, fallback, vars) => {
  const v = t(key, vars);
  return v === key ? fallback : v;
};
const tablaHorarios = document.getElementById('tablaHorarios');
const seccionHorario = document.getElementById('seccionHorario');

function resolveStoreMode(comercio = {}) {
  const hasFisica = typeof comercio?.tiendaFisica === 'boolean';
  const hasOnline = typeof comercio?.tiendaOnline === 'boolean';
  const tiendaFisica = hasFisica ? comercio.tiendaFisica : true;
  const tiendaOnline = hasOnline ? comercio.tiendaOnline : false;
  return {
    tiendaFisica: tiendaFisica !== false,
    tiendaOnline: tiendaOnline === true,
  };
}

function isMissingStoreColumnsError(error) {
  if (!error) return false;
  const hayCodigo = String(error.code || '').toLowerCase();
  const detalle = `${error.message || ''} ${error.details || ''} ${error.hint || ''}`.toLowerCase();
  if (!/tiendafisica|tiendaonline/.test(detalle)) return false;
  return hayCodigo === '42703' || hayCodigo.startsWith('pgrst') || hayCodigo === '' || hayCodigo === '400';
}

async function cargarHorarios() {
  let comercio = null;
  let storeMode = window.__PERFIL_COMERCIO_STORE_MODE__ || null;

  if (storeMode) {
    const { data } = await supabase.from('Comercios').select('nombre').eq('id', idComercio).maybeSingle();
    comercio = data || null;
  } else {
    let lookup = await supabase
      .from('Comercios')
      .select('nombre,tiendaFisica,tiendaOnline')
      .eq('id', idComercio)
      .maybeSingle();

    if (isMissingStoreColumnsError(lookup.error)) {
      lookup = await supabase
        .from('Comercios')
        .select('nombre')
        .eq('id', idComercio)
        .maybeSingle();
    }

    comercio = lookup.data || null;
    storeMode = resolveStoreMode(comercio || {});
    window.__PERFIL_COMERCIO_STORE_MODE__ = storeMode;
  }

  if (storeMode?.tiendaFisica === false) {
    seccionHorario?.classList.add('hidden');
    tablaHorarios.innerHTML = '';
    return;
  }

  const { data: horarios, error } = await supabase
    .from('Horarios')
    .select('diaSemana, apertura, cierre, cerrado')
    .eq('idComercio', idComercio)
    .order('diaSemana', { ascending: true });

  if (!horarios || error) {
    console.error('No se pudieron cargar horarios', error);
    seccionHorario?.classList.add('hidden');
    return;
  }

  tituloHorario.textContent = tr('perfilComercio.horario', 'Horario');

  const horariosValidos = horarios.filter(
    (h) =>
      h &&
      h.diaSemana !== null &&
      h.diaSemana !== undefined &&
      h.diaSemana >= 0 &&
      h.diaSemana <= 6
  );

  if (!horariosValidos.length) {
    seccionHorario?.classList.add('hidden');
    tablaHorarios.innerHTML = '';
    return;
  }

  seccionHorario?.classList.remove('hidden');
  const now = new Date();
  const diaActual = now.getDay();
  const horaActual = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const resultado = evaluarHorarioActual(horariosValidos, diaActual, horaActual);
  const abierto = resultado.abierto;
  const cierreHoy = resultado.cierreHoy;

  // Detalle del status de hoy (siempre visible)
  let detalle = '';
  const hoyHorario = horariosValidos.find(h => h.diaSemana === diaActual);
  if (abierto) {
    if (cierreHoy) detalle = t('perfilComercio.cierraALas', { hora: formato12Horas(cierreHoy) });
  } else if (hoyHorario && !hoyHorario.cerrado && hoyHorario.apertura && horaActual < hoyHorario.apertura.slice(0, 5)) {
    detalle = t('perfilComercio.abreHoy', { hora: formato12Horas(hoyHorario.apertura.slice(0, 5)) });
  } else {
    const proximo = obtenerProximoDiaAbierto(horariosValidos, diaActual);
    if (proximo) {
      const diaTexto = (getDiasSemana()[proximo.diaSemana] || '').toLowerCase();
      const cuando = proximo.esManana ? t('perfilComercio.manana') : diaTexto;
      detalle = t('perfilComercio.abreDia', { dia: cuando, hora: formato12Horas(proximo.apertura) });
    }
  }
  const estadoTexto = abierto ? tr('perfilComercio.abiertoAhoraMin', 'Abierto ahora') : tr('perfilComercio.cerradoAhoraMin', 'Cerrado ahora');
  const c = abierto ? 'green' : 'red';

  tablaHorarios.innerHTML = horariosValidos
    .map(h => {
      const esHoy = h.diaSemana === diaActual;
      const dia = getDiasSemana()[h.diaSemana];
      const cerrado = h.cerrado;
      const horarioTexto = cerrado
        ? t('perfilComercio.cerrado')
        : (h.apertura && h.cierre
          ? String(formatearHorario(h.apertura, h.cierre, h.cerrado)).replace(' - ', ' – ')
          : t('perfilComercio.noDisponible'));

      if (esHoy) {
        return `
        <div class="rounded-xl bg-${c}-50 border border-${c}-200 px-3 py-2.5 my-1">
          <div class="flex items-center justify-between gap-2 text-[17px] font-semibold text-${c}-800">
            <span class="inline-flex items-center gap-2">${dia}<span class="text-[11px] font-bold uppercase tracking-wide bg-${c}-600 text-white rounded-full px-2 py-0.5">${tr('perfilComercio.hoy', 'Hoy')}</span></span>
            <span class="text-right">${horarioTexto}</span>
          </div>
          <div class="mt-1.5 flex justify-center items-center gap-1.5 text-[14px] font-semibold text-${c}-700 text-center">
            <span class="w-2 h-2 rounded-full bg-${c}-500 shrink-0"></span>${estadoTexto}${detalle ? ` · ${detalle}` : ''}
          </div>
        </div>`;
      }

      return `
        <div class="flex items-center justify-between gap-2 px-3 py-2 text-[17px] border-b border-gray-100 last:border-0">
          <span class="text-[#424242]">${dia}</span>
          <span class="text-right ${cerrado ? 'text-gray-400' : 'text-[#424242]'}">${horarioTexto}</span>
        </div>`;
    })
    .join('');
}

window.refreshHorarios = cargarHorarios;
window.addEventListener('lang:changed', cargarHorarios);

cargarHorarios();
setInterval(cargarHorarios, 30000); // Actualiza cada 30 segundos
