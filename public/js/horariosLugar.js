import { supabase } from '../shared/supabaseClient.js';
import { formatearHorario } from '../shared/utils.js';

const diasSemana = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

function minutosDesdeMedianoche(horaStr) {
  if (!horaStr) return null;
  const [hora, minuto] = horaStr.split(':').map(Number);
  if (Number.isNaN(hora) || Number.isNaN(minuto)) return null;
  return hora * 60 + minuto;
}

function formato12Horas(horaStr) {
  if (!horaStr) return '--:--';
  const [hora, minutos] = horaStr.split(':').map(Number);
  if (Number.isNaN(hora) || Number.isNaN(minutos)) return '--:--';
  const ampm = hora >= 12 ? 'PM' : 'AM';
  const hora12 = hora % 12 === 0 ? 12 : hora % 12;
  return `${hora12}:${minutos.toString().padStart(2, '0')} ${ampm}`;
}

function obtenerProximoDiaAbierto(horarios, diaActual) {
  for (let i = 1; i <= 7; i++) {
    const diaSiguiente = (diaActual + i) % 7;
    const horario = horarios.find(h => h.diaSemana === diaSiguiente && !h.cerrado && !h.cerradoTemporalmente);
    if (horario) {
      return {
        dia: diasSemana[diaSiguiente],
        apertura: formato12Horas(horario.apertura?.slice(0, 5)),
        esManana: i === 1
      };
    }
  }
  return null;
}

function prepararEstadoActual(horarios) {
  const hoy = new Date();
  const diaActual = hoy.getDay();
  const horaActual = hoy.toTimeString().slice(0, 5);
  const minutosActuales = minutosDesdeMedianoche(horaActual);

  const hoyHorario = horarios.find(h => h.diaSemana === diaActual);
  const ayerHorario = horarios.find(h => h.diaSemana === (diaActual + 6) % 7);

  let abierto = false;
  let cierre = null;

  const estaDisponible = (horario) => horario && !horario.cerrado && !horario.cerradoTemporalmente &&
    !horario.abiertoSiempre && horario.apertura && horario.cierre;

  if (hoyHorario) {
    if (hoyHorario.abiertoSiempre && !hoyHorario.cerradoTemporalmente) {
      abierto = true;
    } else if (estaDisponible(hoyHorario)) {
      const aperturaMin = minutosDesdeMedianoche(hoyHorario.apertura.slice(0, 5));
      const cierreMin = minutosDesdeMedianoche(hoyHorario.cierre.slice(0, 5));
      if (aperturaMin !== null && cierreMin !== null) {
        if (aperturaMin < cierreMin) {
          abierto = minutosActuales >= aperturaMin && minutosActuales < cierreMin;
        } else {
          abierto = minutosActuales >= aperturaMin || minutosActuales < cierreMin;
        }
        if (abierto) cierre = hoyHorario.cierre;
      }
    }
  }

  if (!abierto && estaDisponible(ayerHorario)) {
    const aperturaMin = minutosDesdeMedianoche(ayerHorario.apertura.slice(0, 5));
    const cierreMin = minutosDesdeMedianoche(ayerHorario.cierre.slice(0, 5));
    if (aperturaMin !== null && cierreMin !== null && aperturaMin > cierreMin && minutosActuales < cierreMin) {
      abierto = true;
      cierre = ayerHorario.cierre;
    }
  }

  return { abierto, cierre, diaActual, horaActual };
}

function normalizarTexto(value = '') {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function nivelCertezaHorario(lugar, horarios) {
  if (!horarios?.length) return 'sin_datos';
  const certeza = normalizarTexto(lugar?.certeza_horario || '');
  const mensaje = normalizarTexto(lugar?.fe_mensaje_horario || '');
  if (
    mensaje.includes('no confirmado') ||
    certeza.includes('inferid') ||
    certeza.includes('no_confirmado') ||
    certeza.includes('conflicto')
  ) return 'tentativo';
  if (
    certeza.includes('municipal') ||
    certeza.includes('operador') ||
    certeza.includes('publicado')
  ) return 'confirmado';
  return 'sin_datos';
}

function actualizarResumenHorario({ estadoHorario, iconoEstado, textoEstado, titulo, detalle = '', color = 'gray' }) {
  const colores = {
    green: ['text-green-600', 'text-green-500'],
    red: ['text-red-600', 'text-red-500'],
    amber: ['text-amber-700', 'text-amber-600'],
    orange: ['text-orange-700', 'text-orange-600'],
    gray: ['text-gray-600', 'text-gray-400'],
    blue: ['text-blue-600', 'text-blue-500'],
  };
  const [textoColor, iconoColor] = colores[color] || colores.gray;
  // Sin la fuente debajo del estado ("Verificado nov 2026 (…)"): eso no le sirve al visitante aquí
  const sinFuente = (txt) => String(txt || '').split(' · ').filter((p) => !/^verificad/i.test(p.trim())).join(' · ');
  titulo = sinFuente(titulo);
  detalle = sinFuente(detalle);
  // Lo corto va grande ("Horario no confirmado"); lo demás pasa a la línea pequeña
  const [tituloCorto, ...restoTitulo] = String(titulo || '').split(' · ');
  if (restoTitulo.length) {
    detalle = [restoTitulo.join(' · '), detalle && detalle !== titulo ? detalle : ''].filter(Boolean).join(' · ');
    titulo = tituloCorto;
  }

  // Debajo del estado grande, solo la aclaración (ej. "Cierra a las 4:00 PM")
  if (estadoHorario) {
    estadoHorario.replaceChildren();
    if (detalle && detalle !== titulo) {
      const secundario = document.createElement('p');
      secundario.className = 'text-xs text-gray-500 leading-snug';
      secundario.textContent = detalle;
      estadoHorario.appendChild(secundario);
    }
  }
  if (iconoEstado && textoEstado) {
    iconoEstado.className = `fa-regular fa-clock ${iconoColor} text-2xl`;
    textoEstado.className = `text-lg ${textoColor} font-bold leading-tight`;
    textoEstado.textContent = titulo;
  }
}

export async function renderHorariosLugar(idLugar, nombreLugar = '', lugar = {}) {
  const tituloHorario = document.getElementById('tituloHorario');
  const estadoHorario = document.getElementById('estadoHorario');
  const tablaHorarios = document.getElementById('tablaHorarios');
  const iconoEstado = document.querySelector('#estadoHorarioContainer i');
  const textoEstado = document.querySelector('#estadoHorarioContainer p');

  if (tituloHorario) {
    tituloHorario.textContent = 'Horario de la semana';
  }

  const { data: horarios, error } = await supabase
    .from('horariosLugares')
    .select('diaSemana, apertura, cierre, cerrado, abiertoSiempre, cerradoTemporalmente')
    .eq('idLugar', idLugar)
    .order('diaSemana', { ascending: true });

  const estadoOperativo = normalizarTexto(lugar?.estado_operativo || '');
  const temporalmenteCerrado = lugar?.cerradoTemporalmente || estadoOperativo === 'temporarily_closed';
  const nivel = nivelCertezaHorario(lugar, horarios);

  if (error || nivel === 'sin_datos') {
    const mensaje = temporalmenteCerrado
      ? (lugar.fe_mensaje_estado || 'Posiblemente cerrado temporalmente')
      : (lugar.fe_mensaje_horario || 'Horario no confirmado · Confirma antes de ir');
    actualizarResumenHorario({
      estadoHorario,
      iconoEstado,
      textoEstado,
      titulo: mensaje,
      color: temporalmenteCerrado ? 'orange' : 'gray',
    });
    if (tablaHorarios) tablaHorarios.innerHTML = '';
    document.getElementById('bloqueSemana')?.classList.add('hidden');
    return;
  }

  const { abierto, cierre, diaActual, horaActual } = prepararEstadoActual(horarios);

  let mensajeEstado = '';
  const hoyHorario = horarios.find(h => h.diaSemana === diaActual);

  if (abierto && cierre) {
    const minutosRestantes = minutosDesdeMedianoche(cierre) - minutosDesdeMedianoche(horaActual);
    mensajeEstado = minutosRestantes > 0 && minutosRestantes <= 60
      ? `Cierra pronto · a las ${formato12Horas(cierre)}`
      : `Cierra a las ${formato12Horas(cierre)}`;
  } else if (hoyHorario && !hoyHorario.cerrado && !hoyHorario.cerradoTemporalmente && hoyHorario.apertura) {
    const aperturaMin = minutosDesdeMedianoche(hoyHorario.apertura.slice(0, 5));
    if (aperturaMin !== null && minutosDesdeMedianoche(horaActual) < aperturaMin) {
      mensajeEstado = `Abre hoy a las ${formato12Horas(hoyHorario.apertura.slice(0, 5))}`;
    } else {
      const proximo = obtenerProximoDiaAbierto(horarios, diaActual);
      if (proximo) {
        const cuando = proximo.esManana ? 'mañana' : proximo.dia;
        mensajeEstado = `Abre ${cuando} a las ${proximo.apertura}`;
      }
    }
  }

  let tituloEstado = abierto ? 'Abierto ahora' : 'Cerrado ahora';
  let colorEstado = abierto ? 'green' : 'red';
  let detalleEstado = mensajeEstado;

  if (temporalmenteCerrado) {
    tituloEstado = lugar.fe_mensaje_estado || 'Posiblemente cerrado temporalmente';
    colorEstado = 'orange';
    detalleEstado = 'Confirma antes de ir';
  } else if (nivel === 'tentativo') {
    tituloEstado = abierto ? 'Quizás abierto' : 'Quizás cerrado';
    colorEstado = 'amber';
    detalleEstado = 'Horario no confirmado · Confirma antes de ir';
  }

  actualizarResumenHorario({
    estadoHorario,
    iconoEstado,
    textoEstado,
    titulo: tituloEstado,
    detalle: detalleEstado,
    color: colorEstado,
  });

  if (tablaHorarios) {
    tablaHorarios.innerHTML = horarios
      .filter((h) => h.diaSemana !== null && h.diaSemana !== undefined)
      .map((h) => {
        const esHoy = h.diaSemana === diaActual;
        const cerrado = h.cerrado || h.cerradoTemporalmente;
        const abiertoSiempre = h.abiertoSiempre && !h.cerradoTemporalmente;
        const horarioTexto = abiertoSiempre
          ? 'Abierto las 24 horas'
          : formatearHorario(h.apertura, h.cierre, cerrado);

        const colorHoy = temporalmenteCerrado || nivel === 'tentativo'
          ? 'bg-amber-500'
          : abierto ? 'bg-green-500' : 'bg-red-500';
        const baseClases = esHoy
          ? `text-white ${colorHoy}`
          : 'text-gray-700';

        return `
          <div class="flex items-center justify-between gap-2 text-[14px] ${baseClases} ${esHoy ? 'font-semibold' : 'font-normal'} mb-1 rounded-lg px-2 py-1">
            <span>${diasSemana[h.diaSemana]}</span>
            <span class="text-right">${cerrado ? 'Cerrado' : horarioTexto}</span>
          </div>
        `;
      })
      .join('');
  }
}
