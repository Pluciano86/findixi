// Horarios especiales por fecha (feriados, cierres, horario distinto). Tabla: comercio_horario_especial.
import { supabase } from './supabaseClient.js';

const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico', year: 'numeric', month: '2-digit', day: '2-digit' });

// Fecha de Puerto Rico como 'YYYY-MM-DD' (hoy + dias).
export function fechaPR(dias = 0) {
  return fmt.format(new Date(Date.now() + dias * 86400000));
}

// Trae los horarios especiales activos desde hoy hasta hoy+dias para uno o varios comercios.
export async function cargarHorariosEspeciales(ids, dias = 0) {
  const lista = [...new Set((Array.isArray(ids) ? ids : [ids]).map(Number).filter(Number.isFinite))];
  if (!lista.length) return [];
  try {
    const { data, error } = await supabase
      .from('comercio_horario_especial')
      .select('comercio_id, fecha, cerrado, apertura, cierre, motivo')
      .in('comercio_id', lista)
      .eq('activo', true)
      .gte('fecha', fechaPR(0))
      .lte('fecha', fechaPR(dias))
      .order('fecha');
    if (error) throw error;
    return data || [];
  } catch (e) {
    console.warn('No se pudieron cargar horarios especiales', e?.message || e);
    return [];
  }
}

// Reemplaza la fila de hoy del horario regular por el horario especial de hoy (si hay).
export function aplicarEspecialHoy(horarios = [], especiales = [], idComercio, diaActual) {
  const hoy = fechaPR(0);
  const e = especiales.find((x) => Number(x.comercio_id) === Number(idComercio) && x.fecha === hoy);
  if (!e) return horarios;
  const resto = horarios.filter((h) => !(Number(h.idComercio ?? idComercio) === Number(idComercio) && Number(h.diaSemana) === Number(diaActual)));
  return [...resto, {
    idComercio: Number(idComercio),
    diaSemana: Number(diaActual),
    apertura: e.cerrado ? null : e.apertura,
    cierre: e.cerrado ? null : e.cierre,
    cerrado: !!e.cerrado,
    especial: e,
  }];
}
