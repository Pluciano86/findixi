// Especiales de hoy (almuerzos y happy hours): datos compartidos por el banner del Inicio,
// la página de especiales y el perfil del negocio.
import { supabase } from '../shared/supabaseClient.js';
import { calcularTiempoEnVehiculo, calcularDistanciaHaversineKm } from '../shared/utils.js';
import { evaluarHorarioActual } from '../shared/pkg/perfil/comercio.js';
import { cargarHorariosEspeciales, aplicarEspecialHoy } from '../shared/horarioEspecial.js';
import { ubicacionSinPreguntar } from './carruselComercios.js';

const BUCKET = 'galeriacomercios';
export const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

// Hora y fecha de Puerto Rico
export function ahoraPR() {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' }));
  return {
    fecha: new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date()),
    dia: d.getDay(),
    minutos: d.getHours() * 60 + d.getMinutes(),
    hora: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
    fechaBonita: d.toLocaleDateString('es-PR', { weekday: 'long', day: 'numeric', month: 'long' }),
    diaNombre: d.toLocaleDateString('es-PR', { weekday: 'long' }),
  };
}
// Almuerzo de 2:00 AM a 3:30 PM; después, happy hour
export const tipoAhora = () => {
  const m = ahoraPR().minutos;
  return m >= 120 && m < 930 ? 'almuerzo' : 'happyhour';
};

export const urlStorage = (ruta) => (!ruta ? '' : /^https?:/i.test(ruta) ? ruta : supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl);
export const precioTexto = (p) => (Number.isFinite(Number(p)) && p !== null && p !== '' ? `$${Number(p).toFixed(2)}` : '');

// Especiales que salen HOY (todas las semanas en este día, o con la fecha de hoy)
export async function especialesDeHoy({ idComercio = null } = {}) {
  const { fecha, dia } = ahoraPR();
  let q = supabase.from('especialesDia')
    .select('id, nombre, descripcion, precio, tipo, diasemana, imagen, permanente, fecha, idcomercio')
    .eq('activo', true).eq('diasemana', dia)
    .or(`permanente.eq.true,fecha.is.null,fecha.eq.${fecha}`)
    .order('id');
  if (idComercio) q = q.eq('idcomercio', idComercio);
  const { data, error } = await q.limit(500);
  if (error) throw error;
  const filas = data || [];
  // Fotos viejas guardadas aparte
  const sinFoto = filas.filter((e) => !e.imagen).map((e) => e.id);
  if (sinFoto.length) {
    const { data: imgs } = await supabase.from('imgEspeciales').select('idEspecial, imagen').in('idEspecial', sinFoto);
    const mapa = new Map((imgs || []).map((i) => [Number(i.idEspecial), i.imagen]));
    filas.forEach((e) => { if (!e.imagen && mapa.has(Number(e.id))) e.imagen = mapa.get(Number(e.id)); });
  }
  return filas.map((e) => ({ ...e, foto: urlStorage(e.imagen) }));
}

// Agrupa por negocio, con datos del negocio, si está abierto y la distancia
export async function agruparPorNegocio(filas) {
  const ids = [...new Set(filas.map((e) => Number(e.idcomercio)).filter(Boolean))];
  if (!ids.length) return [];
  const { dia, hora } = ahoraPR();
  const [{ data: comercios }, { data: horarios }, especialesHorario, ref] = await Promise.all([
    supabase.from('Comercios').select('id, nombre, nombreSucursal, municipio, logo, latitud, longitud, activo').in('id', ids),
    supabase.from('Horarios').select('idComercio, diaSemana, apertura, cierre, cerrado').in('idComercio', ids),
    cargarHorariosEspeciales(ids, 0).catch(() => []),
    ubicacionSinPreguntar().catch(() => null),
  ]);
  const grupos = [];
  for (const c of comercios || []) {
    if (c.activo === false) continue;
    const propios = (horarios || []).filter((h) => Number(h.idComercio) === Number(c.id));
    const abierto = propios.length ? evaluarHorarioActual(aplicarEspecialHoy(propios, especialesHorario, c.id, dia), dia, hora).abierto : null;
    const lat = Number(c.latitud), lon = Number(c.longitud);
    const km = ref && Number.isFinite(lat) && Number.isFinite(lon) ? calcularDistanciaHaversineKm(ref.lat, ref.lon, lat, lon) : null;
    grupos.push({
      comercio: { id: c.id, nombre: c.nombre || c.nombreSucursal || 'Negocio', municipio: c.municipio || '', logo: urlStorage(c.logo) },
      abierto,
      km,
      tiempo: km != null ? calcularTiempoEnVehiculo(km).texto : '',
      especiales: filas.filter((e) => Number(e.idcomercio) === Number(c.id)),
    });
  }
  return grupos;
}

export const ordenarGrupos = (grupos) => {
  const g = (x) => (x.abierto === true ? 0 : x.abierto == null ? 1 : 2);
  return [...grupos].sort((a, b) => g(a) - g(b) || (a.km ?? 1e9) - (b.km ?? 1e9) || a.comercio.nombre.localeCompare(b.comercio.nombre));
};
