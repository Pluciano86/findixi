// Perfil del comercio:
//  - "En el mismo lugar": tarjetas de los otros negocios que quedan dentro (o del negocio que lo contiene),
//    con abierto/cerrado según su propio horario. Al tocar, abre ese perfil.
//  - "Cocina abierta hasta las 10:00 pm" cuando la cocina tiene otro horario.
import { supabase } from '../shared/supabaseClient.js';
import { evaluarHorarioActual, formato12Horas, minutosDesdeMedianoche } from '../shared/pkg/perfil/comercio.js';
import { cargarHorariosEspeciales, aplicarEspecialHoy } from '../shared/horarioEspecial.js';
import { espacioActual } from './espacioActual.js';

const idComercio = Number(new URLSearchParams(window.location.search).get('id'));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const hora12 = (h) => formato12Horas(h).replace(/\s?(AM|PM)$/, (m) => m.toLowerCase());
const LOGO_VACIO = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/logoNoActivo.png';

function ahoraPR() {
  const n = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' }));
  return { dia: n.getDay(), hora: `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}` };
}

// { abierto, texto } para una semana de horarios
function estadoDe(filas) {
  const { dia, hora } = ahoraPR();
  if (!filas?.length) return null;
  const r = evaluarHorarioActual(filas, dia, hora);
  if (r.abierto) return { abierto: true, texto: 'Abierto', cierre: r.cierreHoy };
  const hoy = filas.find((f) => Number(f.diaSemana) === dia);
  if (hoy && !hoy.cerrado && hoy.apertura && minutosDesdeMedianoche(hora) < minutosDesdeMedianoche(String(hoy.apertura).slice(0, 5))) {
    return { abierto: false, texto: `Cerrado · abre ${hora12(hoy.apertura)}`, apertura: hoy.apertura };
  }
  return { abierto: false, texto: 'Cerrado' };
}

async function horarioNegocio() {
  const { data } = await supabase.from('Horarios').select('diaSemana, apertura, cierre, cerrado').eq('idComercio', idComercio);
  const especiales = await cargarHorariosEspeciales(idComercio, 0).catch(() => []);
  return aplicarEspecialHoy(data || [], especiales, idComercio, ahoraPR().dia);
}

function tarjeta({ href, logo, nombre, linea, estado }) {
  const est = estado ? `<b class="font-semibold ${estado.abierto ? 'text-green-600' : 'text-red-600'}">${esc(estado.texto)}</b>` : '';
  return `<a href="${esc(href)}" class="flex items-center gap-3 rounded-2xl border border-[#d7edf3] bg-[#eef7fa] px-3 py-2.5 text-left no-underline active:scale-[.99] transition">
    <span class="w-12 h-12 shrink-0 rounded-full bg-white border border-gray-200 overflow-hidden flex items-center justify-center">
      <img src="${esc(logo || LOGO_VACIO)}" alt="" class="w-full h-full object-contain" loading="lazy">
    </span>
    <span class="flex-1 min-w-0">
      <span class="block text-[11px] font-semibold uppercase tracking-wide text-[#1e6f86]">En el mismo lugar</span>
      <span class="block text-[17px] font-semibold text-[#424242] leading-tight truncate">${esc(nombre)}</span>
      <span class="block text-[13px] text-gray-500 truncate">${esc(linea)}${linea && est ? ' · ' : ''}${est}</span>
    </span>
    <i class="fas fa-chevron-right text-[#1e6f86]" aria-hidden="true"></i>
  </a>`;
}

async function mismoLugar(espacio, semanaNegocio) {
  const [{ data: espacios }, { data: comercio }, { data: cats }] = await Promise.all([
    supabase.from('comercio_espacios').select('id, nombre, logo, idCategoria, subcategorias, horario_propio').eq('idComercio', idComercio).eq('activo', true).order('orden').order('id'),
    supabase.from('Comercios').select('id, nombre, logo, ComercioCategorias ( idCategoria )').eq('id', idComercio).maybeSingle(),
    supabase.from('Categorias').select('id, nombre'),
  ]);
  const otros = (espacios || []).filter((e) => e.id !== espacio?.id);
  if (!otros.length && !espacio) return;
  const nombreCat = (idc) => (cats || []).find((c) => c.id === idc)?.nombre || '';

  const propios = otros.filter((e) => e.horario_propio).map((e) => e.id);
  const { data: hx } = propios.length
    ? await supabase.from('horarios_extra').select('espacio_id, diaSemana, apertura, cierre, cerrado').eq('tipo', 'espacio').in('espacio_id', propios)
    : { data: [] };

  const filas = [];
  if (espacio && comercio) {
    const idCat = comercio.ComercioCategorias?.[0]?.idCategoria;
    filas.push(tarjeta({ href: `perfilComercio.html?id=${idComercio}`, logo: comercio.logo, nombre: comercio.nombre, linea: nombreCat(idCat), estado: estadoDe(semanaNegocio) }));
  }
  for (const e of otros) {
    const semana = e.horario_propio ? (hx || []).filter((h) => h.espacio_id === e.id) : semanaNegocio;
    filas.push(tarjeta({ href: `perfilComercio.html?id=${idComercio}&espacio=${e.id}`, logo: e.logo || comercio?.logo, nombre: e.nombre, linea: nombreCat(e.idCategoria), estado: estadoDe(semana) }));
  }

  const ancla = document.getElementById('mapasContainer')?.parentElement;
  if (!ancla) return;
  const cont = document.createElement('div');
  cont.id = 'mismoLugar';
  cont.className = 'px-4 mb-4 flex flex-col gap-2';
  cont.innerHTML = filas.join('');
  ancla.insertAdjacentElement('afterend', cont);
}

async function lineaCocina(semanaNegocio) {
  const { data } = await supabase.from('horarios_extra').select('diaSemana, apertura, cierre, cerrado').eq('idComercio', idComercio).eq('tipo', 'cocina');
  if (!data?.length) return;
  const negocio = estadoDe(semanaNegocio);
  if (!negocio?.abierto) return; // si el negocio está cerrado, la cocina no importa ahora
  const cocina = estadoDe(data);
  let texto, abierta = false;
  if (cocina?.abierto) { texto = `Cocina abierta hasta las ${hora12(cocina.cierre)}`; abierta = true; }
  else if (cocina?.apertura) texto = `Cocina abre a las ${hora12(cocina.apertura)}`;
  else texto = 'Cocina cerrada';
  const el = document.createElement('p');
  el.id = 'estadoCocina';
  el.className = `mt-1.5 inline-flex items-center justify-center gap-1.5 text-[16px] font-semibold ${abierta ? 'text-[#1e6f86]' : 'text-[#c2410c]'}`;
  el.innerHTML = `<i class="fas fa-utensils text-[14px]" aria-hidden="true"></i>${esc(texto)}`;
  const estado = document.getElementById('estadoPrincipal');
  if (!estado) return;
  const wrap = document.createElement('div');
  wrap.className = 'flex justify-center';
  wrap.appendChild(el);
  estado.insertAdjacentElement('afterend', wrap);
}

(async () => {
  if (!Number.isFinite(idComercio) || idComercio <= 0) return;
  try {
    const espacio = await espacioActual;
    const semanaNegocio = await horarioNegocio();
    await mismoLugar(espacio, semanaNegocio);
    if (!espacio || espacio.menu === 'mismo') await lineaCocina(semanaNegocio);
  } catch (e) {
    console.warn('Espacios del perfil no disponibles', e?.message || e);
  }
})();
