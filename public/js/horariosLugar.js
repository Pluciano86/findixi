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

// Horario de la semana como lista de tramos por día: {0:[["11:00","17:00"]], ...}
// Primero horario_semanal (permite dos tramos, ej. 9–12:30 y 1:30–5); si no hay, las filas de horariosLugares.
function semanaDesde(lugar, filas) {
  const hs = lugar?.horario_semanal;
  if (hs && typeof hs === 'object' && Object.keys(hs).length) {
    const sem = {};
    for (let d = 0; d < 7; d++) {
      const tramos = Array.isArray(hs[d]) ? hs[d] : Array.isArray(hs[String(d)]) ? hs[String(d)] : [];
      sem[d] = tramos.filter((t) => Array.isArray(t) && t[0] && t[1]).map((t) => [String(t[0]).slice(0, 5), String(t[1]).slice(0, 5)]);
    }
    return sem;
  }
  if (!filas?.length) return null;
  const sem = {};
  for (let d = 0; d < 7; d++) sem[d] = [];
  for (const f of filas) {
    if (f.diaSemana == null || f.cerrado || f.cerradoTemporalmente) continue;
    if (f.abiertoSiempre) { sem[f.diaSemana] = [['00:00', '24:00']]; continue; }
    if (f.apertura && f.cierre) sem[f.diaSemana].push([f.apertura.slice(0, 5), f.cierre.slice(0, 5)]);
  }
  return sem;
}

function estadoSemana(sem, ahora = new Date()) {
  const dia = ahora.getDay();
  const min = ahora.getHours() * 60 + ahora.getMinutes();
  const m = (h) => minutosDesdeMedianoche(h === '24:00' ? '23:59' : h) + (h === '24:00' ? 1 : 0);
  for (const [a, c] of sem[dia] || []) {
    const ai = m(a), ci = m(c);
    if (ai < ci ? (min >= ai && min < ci) : (min >= ai || min < ci)) return { abierto: true, cierre: c, dia };
  }
  // Tramo que empezó ayer y pasa de la medianoche
  for (const [a, c] of sem[(dia + 6) % 7] || []) {
    const ai = m(a), ci = m(c);
    if (ai > ci && min < ci) return { abierto: true, cierre: c, dia };
  }
  const luego = (sem[dia] || []).find(([a]) => m(a) > min);
  if (luego) return { abierto: false, abre: luego[0], cuando: 'hoy', dia };
  for (let i = 1; i <= 7; i++) {
    const d = (dia + i) % 7;
    if ((sem[d] || []).length) return { abierto: false, abre: sem[d][0][0], cuando: i === 1 ? 'mañana' : diasSemana[d].toLowerCase(), dia };
  }
  return { abierto: false, dia };
}

const hora12 = (h) => (h === '24:00' ? '12:00 AM' : formato12Horas(h));
const textoTramos = (tramos) => (tramos?.length
  ? tramos.map(([a, c]) => (a === '00:00' && c === '24:00' ? 'Abierto 24 horas' : `${hora12(a)} – ${hora12(c)}`)).join('<br>')
  : 'Cerrado');

export async function renderHorariosLugar(idLugar, nombreLugar = '', lugar = {}) {
  const estadoHorario = document.getElementById('estadoHorario');
  const tablaHorarios = document.getElementById('tablaHorarios');
  const iconoEstado = document.querySelector('#estadoHorarioContainer i');
  const textoEstado = document.querySelector('#estadoHorarioContainer p');
  const bloqueSemana = document.getElementById('bloqueSemana');
  const titulo = document.getElementById('tituloHorario');
  if (titulo) titulo.textContent = 'Horario de la semana';

  const { data: filas } = await supabase
    .from('horariosLugares')
    .select('diaSemana, apertura, cierre, cerrado, abiertoSiempre, cerradoTemporalmente')
    .eq('idLugar', idLugar)
    .order('diaSemana', { ascending: true });

  const estadoOperativo = normalizarTexto(lugar?.estado_operativo || '');
  const temporalmenteCerrado = lugar?.cerradoTemporalmente || estadoOperativo === 'temporarily_closed';
  const certeza = normalizarTexto(lugar?.certeza_horario || '');
  const sinConfirmar = /no_?confirmad|inferid|conflicto|no confirmado/.test(certeza + ' ' + normalizarTexto(lugar?.fe_mensaje_horario || ''));
  const siempre = [true, 'true'].includes(lugar?.abiertoSiempre);
  const sem = siempre ? Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [['00:00', '24:00']]])) : semanaDesde(lugar, filas);
  const conHorario = sem && Object.values(sem).some((t) => t.length);

  if (temporalmenteCerrado) {
    actualizarResumenHorario({ estadoHorario, iconoEstado, textoEstado, titulo: 'Cerrado temporalmente', detalle: 'Confirma antes de ir', color: 'orange' });
    bloqueSemana?.classList.add('hidden');
    return;
  }
  if (!conHorario) {
    actualizarResumenHorario({ estadoHorario, iconoEstado, textoEstado, titulo: 'Horario no confirmado', detalle: 'Confirma antes de ir', color: 'gray' });
    if (tablaHorarios) tablaHorarios.innerHTML = '';
    bloqueSemana?.classList.add('hidden');
    return;
  }

  const est = estadoSemana(sem);
  let detalle = '';
  if (siempre) detalle = 'Abierto las 24 horas';
  else if (est.abierto && est.cierre) detalle = `Cierra a las ${hora12(est.cierre)}`;
  else if (est.abre) detalle = `Abre ${est.cuando} a las ${hora12(est.abre)}`;
  const detalleArriba = sinConfirmar ? [detalle, 'Horario sin confirmar'].filter(Boolean).join(' · ') : detalle;
  const c = est.abierto ? 'green' : 'red';
  actualizarResumenHorario({ estadoHorario, iconoEstado, textoEstado, titulo: est.abierto ? 'Abierto ahora' : 'Cerrado ahora', detalle: detalleArriba, color: c });

  bloqueSemana?.classList.remove('hidden');
  if (!tablaHorarios) return;
  // Igual que en los restaurantes: hoy resaltado con su estado; los demás días en lista
  const orden = [1, 2, 3, 4, 5, 6, 0];
  tablaHorarios.innerHTML = orden.map((d) => {
    const tramos = sem[d] || [];
    const texto = textoTramos(tramos);
    if (d === est.dia) {
      return `
        <div class="rounded-xl bg-${c}-50 border border-${c}-200 px-3 py-2.5 my-1">
          <div class="flex items-center justify-between gap-2 text-[16px] font-semibold text-${c}-800">
            <span class="inline-flex items-center gap-2">${diasSemana[d]}<span class="text-[11px] font-bold uppercase tracking-wide bg-${c}-600 text-white rounded-full px-2 py-0.5">Hoy</span></span>
            <span class="text-right whitespace-nowrap leading-snug">${texto}</span>
          </div>
          <div class="mt-1.5 flex justify-center items-center gap-1.5 text-[14px] font-semibold text-${c}-700 text-center">
            <span class="w-2 h-2 rounded-full bg-${c}-500 shrink-0"></span>${est.abierto ? 'Abierto ahora' : 'Cerrado ahora'}${detalle ? ` · ${detalle}` : ''}
          </div>
        </div>`;
    }
    return `
        <div class="flex items-center justify-between gap-2 px-3 py-2 text-[16px] border-b border-gray-100 last:border-0">
          <span class="text-[#424242]">${diasSemana[d]}</span>
          <span class="text-right whitespace-nowrap leading-snug ${tramos.length ? 'text-[#424242]' : 'text-gray-400'}">${texto}</span>
        </div>`;
  }).join('');
  if (sinConfirmar) tablaHorarios.insertAdjacentHTML('beforeend', '<p class="text-xs text-gray-500 text-center mt-2">Horario sin confirmar · Confirma antes de ir</p>');
}
