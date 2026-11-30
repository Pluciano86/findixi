// Dashboard: "Necesita atención". Cuenta lo que hay que revisar y lleva directo al filtro de cada listado.
// Usa las mismas reglas que los listados (lugares, playas, eventos, banners) para que los números cuadren.
import { supabase } from '../shared/supabaseClient.js';

const cont = document.getElementById('atencionGrid');
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico', year: 'numeric', month: '2-digit', day: '2-digit' });
const HOY = fmt.format(new Date());
const EN_7 = fmt.format(new Date(Date.now() + 7 * 86400000));
const foto = (v) => { const t = String(v || '').trim(); return !t || t.endsWith('/') ? '' : t; };
const n = (x) => Number(x || 0).toLocaleString('es-PR');

const TARJETAS = [
  { id: 'moderacion', titulo: 'Solicitudes y disputas', sub: 'esperando respuesta', href: './adminModeracion.html', icono: 'fa-inbox', urgente: true },
  { id: 'borrarCuenta', titulo: 'Piden borrar su cuenta', sub: 'usuarios esperando', href: './usuarios.html?filtro=borrar', icono: 'fa-user-xmark', urgente: true },
  { id: 'bannersVencidos', titulo: 'Banners vencidos', sub: 'siguen activos', href: './adminBanners.html', icono: 'fa-rectangle-ad', urgente: true },
  { id: 'eventosSemana', titulo: 'Eventos esta semana', sub: 'en los próximos 7 días', href: './adminEventos.html?filtro=semana', icono: 'fa-calendar-week', info: true },
  { id: 'eventosSinFecha', titulo: 'Eventos sin fecha', sub: 'activos', href: './adminEventos.html?filtro=sinfecha', icono: 'fa-calendar-xmark' },
  { id: 'playasSinFoto', titulo: 'Playas sin foto', sub: 'activas', href: './adminPlayas.html?filtro=sinfoto', icono: 'fa-umbrella-beach' },
  { id: 'playasSinRevisar', titulo: 'Playas sin revisar', sub: 'activas', href: './adminPlayas.html?filtro=sinrevisar', icono: 'fa-clipboard-check' },
  { id: 'lugaresSinFoto', titulo: 'Lugares sin foto', sub: 'activos', href: './adminLugares.html?filtro=sinfoto', icono: 'fa-image' },
  { id: 'lugaresSinVerificar', titulo: 'Lugares sin verificar', sub: 'activos', href: './adminLugares.html?filtro=sinverificar', icono: 'fa-circle-question' },
];

function pintar(valores = {}) {
  cont.innerHTML = TARJETAS.map((t) => {
    const v = valores[t.id];
    const cargando = v === undefined;
    const error = v === null;
    const cero = v === 0;
    const color = t.info ? 'text-[#1e6f86]' : cero ? 'text-green-600' : t.urgente ? 'text-[#e76f00]' : 'text-[#023047]';
    const numero = cargando ? '<i class="fas fa-circle-notch fa-spin text-slate-300 text-[18px]"></i>'
      : error ? '<span class="text-slate-300">—</span>'
        : cero && !t.info ? '<i class="fas fa-check"></i>' : n(v);
    return `<a href="${t.href}" class="tarjeta flex flex-col gap-1 hover:border-[#3ea6c4] ${!cargando && !cero && t.urgente ? 'border-[#fb8500]/50 bg-[#fff8f0]' : ''}">
      <div class="flex items-center justify-between">
        <i class="fas ${t.icono} text-slate-400 text-[14px]"></i>
        <i class="fas fa-chevron-right text-slate-300 text-[11px]"></i>
      </div>
      <p class="text-[26px] font-semibold leading-none mt-1 ${color}">${numero}</p>
      <p class="text-[13px] font-medium text-slate-700 leading-tight">${t.titulo}</p>
      <p class="text-[11px] text-slate-400 leading-tight">${error ? 'No se pudo contar' : t.sub}</p>
    </a>`;
  }).join('');
}

async function contar(query) {
  const { count, error } = await query;
  if (error) { console.warn(error); return null; }
  return count ?? 0;
}

async function cargar() {
  pintar();
  const valores = {};
  const tareas = {
    moderacion: async () => {
      const [a, b] = await Promise.all([
        contar(supabase.from('solicitudes_cambio_comercio').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente')),
        contar(supabase.from('disputas_comercio').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente')),
      ]);
      return a === null && b === null ? null : (a || 0) + (b || 0);
    },
    borrarCuenta: () => contar(supabase.from('solicitudes_borrar_cuenta').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente')),
    bannersVencidos: () => contar(supabase.from('banners').select('id', { count: 'exact', head: true }).eq('activo', true).lt('fechaFin', HOY)),
    eventos: async () => {
      const { data, error } = await supabase.from('eventos').select('id, activo, eventos_municipios ( eventoFechas ( fecha ) )');
      if (error) throw error;
      let semana = 0, sinFecha = 0;
      (data || []).forEach((e) => {
        if (e.activo === false) return;
        const fechas = (e.eventos_municipios || []).flatMap((s) => (s.eventoFechas || []).map((f) => f.fecha)).sort();
        if (!fechas.length) { sinFecha += 1; return; }
        const prox = fechas.find((f) => f >= HOY);
        if (prox && prox <= EN_7) semana += 1;
      });
      return { eventosSemana: semana, eventosSinFecha: sinFecha };
    },
    playas: async () => {
      const [r, portadas] = await Promise.all([
        supabase.from('playas').select('id, imagen, activo, verificado_en'),
        supabase.from('imagenesPlayas').select('idPlaya, imagen').eq('portada', true),
      ]);
      if (r.error) throw r.error;
      const porId = new Map((portadas.data || []).map((x) => [Number(x.idPlaya), x.imagen]));
      const activas = (r.data || []).filter((p) => p.activo !== false);
      return {
        playasSinFoto: activas.filter((p) => !(foto(porId.get(Number(p.id))) || foto(p.imagen))).length,
        playasSinRevisar: activas.filter((p) => !p.verificado_en).length,
      };
    },
    lugaresSinFoto: () => contar(supabase.from('LugaresTuristicos').select('id', { count: 'exact', head: true }).not('activo', 'is', false).or('imagen.is.null,imagen.eq.,imagen.like.*/')),
    lugaresSinVerificar: () => contar(supabase.from('LugaresTuristicos').select('id', { count: 'exact', head: true }).not('activo', 'is', false).or('verification_status.is.null,verification_status.not.like.verificado*')),
  };
  await Promise.all(Object.entries(tareas).map(async ([clave, fn]) => {
    try {
      const r = await fn();
      if (r && typeof r === 'object') Object.assign(valores, r);
      else valores[clave] = r;
    } catch (e) {
      console.warn('Atención:', clave, e);
      if (clave === 'eventos') Object.assign(valores, { eventosSemana: null, eventosSinFecha: null });
      else if (clave === 'playas') Object.assign(valores, { playasSinFoto: null, playasSinRevisar: null });
      else valores[clave] = null;
    }
    pintar(valores);
  }));
}

if (cont) cargar();
