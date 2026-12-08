import { supabase } from '../shared/supabaseClient.js';
import {
  evaluarHorarioActual,
  formato12Horas,
  minutosDesdeMedianoche,
  obtenerProximoDiaAbierto,
} from '../shared/pkg/perfil/comercio.js';
import { t } from './i18n.js';
import { cargarHorariosEspeciales, aplicarEspecialHoy } from '../shared/horarioEspecial.js';
import { espacioActual } from './espacioActual.js';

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

const estadoBtn = document.getElementById('estadoPrincipal');
const estadoTextoEl = document.querySelector('#estadoPrincipalTexto span');
const estadoTextoWrap = document.getElementById('estadoPrincipalTexto');
const estadoDetalleEl = document.getElementById('estadoPrincipalDetalle');

const tr = (key, fallback, vars) => {
  const v = t(key, vars);
  return v === key ? fallback : v;
};

// Al tocar el status, baja al horario semanal
estadoBtn?.addEventListener('click', () => {
  document.getElementById('seccionHorario')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

async function verificarHorario() {
  if (!estadoBtn || !estadoTextoEl) return;
  const hoy = new Date();
  const diaSemana = hoy.getDay();
  const horaActual = hoy.toTimeString().slice(0, 5);
  const horaMinutos = minutosDesdeMedianoche(horaActual);

  const { data: horarios } = await supabase
    .from('Horarios')
    .select('diaSemana, apertura, cierre, cerrado')
    .eq('idComercio', idComercio);

  // Un espacio con horario propio (la barra) usa el suyo
  const esp = await espacioActual;
  const especiales = esp?.horarios ? [] : await cargarHorariosEspeciales(idComercio, 0);
  const horariosBase = (esp?.horarios || horarios || []).filter(
    (h) =>
      h &&
      h.diaSemana !== null &&
      h.diaSemana !== undefined &&
      h.diaSemana >= 0 &&
      h.diaSemana <= 6
  );

  const horariosValidos = aplicarEspecialHoy(horariosBase, especiales, idComercio, diaSemana);

  if (!horariosValidos.length || horaMinutos === null) {
    estadoBtn.classList.add('hidden');
    return;
  }

  estadoBtn.classList.remove('hidden');
  const hoyHorario = horariosValidos.find((h) => h.diaSemana === diaSemana);
  const estado = evaluarHorarioActual(horariosValidos, diaSemana, horaActual);
  const abierto = estado.abierto;
  let detalle = '';

  if (abierto) {
    if (estado.cierreHoy) detalle = t('perfilComercio.cierraALas', { hora: formato12Horas(estado.cierreHoy) });
  } else if (
    hoyHorario && !hoyHorario.cerrado && hoyHorario.apertura &&
    horaMinutos < minutosDesdeMedianoche(hoyHorario.apertura.slice(0, 5))
  ) {
    detalle = t('perfilComercio.abreHoy', { hora: formato12Horas(hoyHorario.apertura.slice(0, 5)) });
  } else {
    const proximo = obtenerProximoDiaAbierto(horariosValidos, diaSemana);
    if (proximo) {
      const diaTexto = (getDiasSemana()[proximo.diaSemana] || '').toLowerCase();
      const cuando = proximo.esManana ? t('perfilComercio.manana') : diaTexto;
      detalle = t('perfilComercio.abreDia', { dia: cuando, hora: formato12Horas(proximo.apertura) });
    }
  }

  estadoTextoEl.textContent = abierto ? t('perfilComercio.abiertoAhora') : t('perfilComercio.cerradoAhora');
  estadoTextoWrap.classList.toggle('text-green-600', abierto);
  estadoTextoWrap.classList.toggle('text-red-600', !abierto);
  if (estadoDetalleEl) {
    estadoDetalleEl.innerHTML = detalle
      ? `${detalle} <i class="fas fa-chevron-down text-[11px]"></i>`
      : `${tr('perfilComercio.verHorario', 'Ver horario')} <i class="fas fa-chevron-down text-[11px]"></i>`;
  }
}

window.refreshLogoHorario = verificarHorario;
window.addEventListener('lang:changed', verificarHorario);

verificarHorario();
setInterval(verificarHorario, 30000);
