// Mi cuenta → Mi agenda (eventos guardados, cuándo avisar) y Shopping list (productos de tiendas).
// Los avisos los manda la función programada recordatorios-eventos (correo y notificación del celular).
import { supabase } from '../shared/supabaseClient.js';
import { activarPush, desactivarPush, pushDisponible, pushActivoAqui } from './pushAvisos.js';

const $ = (id) => document.getElementById(id);
const ZONA = 'America/Puerto_Rico';
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: ZONA });
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isLocal = ['127.0.0.1', 'localhost'].includes(location.hostname);
const base = isLocal ? '/public' : '';
const AVISOS = [['manana', 'Ese día por la mañana'], ['dia_antes', 'El día antes'], ['2h', '2 horas antes'], ['ninguno', 'Sin aviso']];
const SIN_FOTO = 'https://placehold.co/96x72/e2e8f0/94a3b8?text=%20';

let uid = null;
let agenda = [];
let diaSel = null;

function hora12(h) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(h || ''));
  if (!m || h.startsWith('00:00')) return '';
  const hh = Number(m[1]);
  return `${hh % 12 || 12}:${m[2]} ${hh < 12 ? 'am' : 'pm'}`;
}
const diaLargo = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-PR', { weekday: 'long', day: 'numeric', month: 'long' });

/* ---------- Agenda ---------- */
async function cargarAgenda() {
  const { data, error } = await supabase.from('favoritosEventos')
    .select('idevento, fecha, aviso, evento:eventos ( id, nombre, imagen, eventos_municipios ( lugar, Municipios ( nombre ), eventoFechas ( fecha, horainicio ) ) )')
    .eq('idusuario', uid);
  if (error) throw error;
  const h = hoy();
  agenda = (data || []).filter((x) => x.evento).map((x) => {
    const fechas = (x.evento.eventos_municipios || []).flatMap((s) => (s.eventoFechas || []).map((f) => ({ ...f, lugar: s.lugar, pueblo: s.Municipios?.nombre || '' })))
      .filter((f) => f.fecha >= h).sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.horainicio).localeCompare(String(b.horainicio)));
    const fecha = x.fecha && x.fecha >= h ? x.fecha : fechas[0]?.fecha || null;
    const sede = fechas.find((f) => f.fecha === fecha) || {};
    return { id: x.evento.id, nombre: x.evento.nombre, foto: x.evento.imagen, aviso: x.aviso || 'manana', fecha, fechas: [...new Set(fechas.map((f) => f.fecha))], hora: hora12(sede.horainicio), lugar: [sede.lugar, sede.pueblo].filter(Boolean).join(' · ') };
  }).filter((x) => x.fecha).sort((a, b) => a.fecha.localeCompare(b.fecha));
}

function pintarSemana() {
  const cont = $('agendaSemana');
  const dias = [...Array(7)].map((_, i) => new Date(Date.now() + i * 864e5).toLocaleDateString('en-CA', { timeZone: ZONA }));
  cont.innerHTML = dias.map((f) => {
    const d = new Date(`${f}T12:00:00`);
    const n = agenda.filter((x) => x.fecha === f).length;
    const on = diaSel === f;
    return `<button type="button" data-dia="${f}" class="rounded-xl border ${on ? 'border-[#023047] bg-[#023047] text-white' : 'border-slate-200 bg-white text-slate-500'} py-1.5 text-center text-[11px]">
      ${d.toLocaleDateString('es-PR', { weekday: 'short' }).replace('.', '')}
      <b class="block text-[16px] font-semibold ${on ? 'text-white' : 'text-[#0f2a3a]'}">${d.getDate()}</b>
      <span class="block h-[6px]">${n ? `<span class="inline-block w-[6px] h-[6px] rounded-full ${on ? 'bg-white' : 'bg-[#fb8500]'}"></span>` : ''}</span>
    </button>`;
  }).join('');
}

function pintarAgenda() {
  pintarSemana();
  const lista = diaSel ? agenda.filter((x) => x.fecha === diaSel) : agenda;
  if (!agenda.length) {
    $('agendaLista').innerHTML = `<div class="py-6 text-center"><i class="fa-regular fa-calendar text-[22px] text-slate-300"></i>
      <p class="mt-1.5 text-[13px] text-slate-500">Toca el ❤️ en un evento y te aparece aquí con su aviso.</p>
      <a href="${base}/listadoEventos.html" class="inline-block mt-2 text-[13px] font-medium text-[#1e6f86]">Ver eventos</a></div>`;
    return;
  }
  if (!lista.length) { $('agendaLista').innerHTML = '<p class="py-5 text-center text-[13px] text-slate-400">No tienes nada guardado para ese día.</p>'; return; }
  let html = '';
  let ultimo = '';
  for (const x of lista) {
    if (x.fecha !== ultimo) { ultimo = x.fecha; html += `<p class="mt-3 mb-1 text-[12px] uppercase tracking-wide text-slate-400">${esc(x.fecha === hoy() ? 'Hoy' : diaLargo(x.fecha))}</p>`; }
    html += `<div class="flex items-center gap-3 py-2 border-b border-slate-100" data-ev="${x.id}">
      <a href="${base}/perfilEvento.html?id=${x.id}" class="shrink-0"><img src="${esc(x.foto || SIN_FOTO)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${SIN_FOTO}'" class="w-14 h-11 rounded-xl object-cover bg-slate-100"></a>
      <div class="min-w-0 flex-1">
        <a href="${base}/perfilEvento.html?id=${x.id}" class="block text-[14px] font-medium text-slate-800 truncate">${esc(x.nombre)}</a>
        <span class="block text-[12px] text-slate-500 truncate">${esc([x.hora, x.lugar].filter(Boolean).join(' · '))}</span>
        <div class="mt-1 flex gap-1.5">
          ${x.fechas.length > 1 ? `<select data-campo="fecha" class="text-[12px] rounded-lg border border-slate-200 bg-white px-1.5 py-0.5">${x.fechas.map((f) => `<option value="${f}" ${f === x.fecha ? 'selected' : ''}>${esc(new Date(`${f}T12:00:00`).toLocaleDateString('es-PR', { weekday: 'short', day: 'numeric', month: 'short' }))}</option>`).join('')}</select>` : ''}
          <select data-campo="aviso" class="text-[12px] rounded-lg border border-slate-200 bg-white px-1.5 py-0.5" aria-label="Cuándo avisarme">${AVISOS.map(([v, t]) => `<option value="${v}" ${v === x.aviso ? 'selected' : ''}>🔔 ${t}</option>`).join('')}</select>
        </div>
      </div>
      <button type="button" data-quitar class="w-9 h-9 shrink-0 rounded-full text-[#e11d48] hover:bg-rose-50" aria-label="Quitar de mi agenda"><i class="fa-solid fa-heart"></i></button>
    </div>`;
  }
  $('agendaLista').innerHTML = html;
}

$('agendaSemana')?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-dia]');
  if (!b) return;
  diaSel = diaSel === b.dataset.dia ? null : b.dataset.dia;
  pintarAgenda();
});

$('agendaLista')?.addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-campo]');
  const fila = e.target.closest('[data-ev]');
  if (!sel || !fila) return;
  const item = agenda.find((x) => String(x.id) === fila.dataset.ev);
  const campo = sel.dataset.campo;
  const { error } = await supabase.from('favoritosEventos').update({ [campo]: sel.value }).eq('idusuario', uid).eq('idevento', item.id);
  if (error) { alert('No se pudo guardar el cambio.'); sel.value = item[campo]; return; }
  item[campo] = sel.value;
  if (campo === 'fecha') { await cargarAgenda(); pintarAgenda(); }
});

$('agendaLista')?.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-quitar]');
  const fila = e.target.closest('[data-ev]');
  if (!b || !fila) return;
  b.disabled = true;
  const { error } = await supabase.from('favoritosEventos').delete().eq('idusuario', uid).eq('idevento', Number(fila.dataset.ev));
  if (error) { b.disabled = false; return; }
  agenda = agenda.filter((x) => String(x.id) !== fila.dataset.ev);
  pintarAgenda();
});

/* ---------- Avisos: correo y notificación ---------- */
async function cargarAvisos() {
  const { data } = await supabase.from('avisos_usuario').select('correo, push').eq('idusuario', uid).maybeSingle();
  $('avisoCorreo').checked = data ? data.correo : true;
  $('avisoPush').checked = Boolean(data?.push) && await pushActivoAqui();
  const nota = $('avisoPushNota');
  const disp = pushDisponible();
  if (!disp.ok) { nota.textContent = disp.motivo; nota.classList.remove('hidden'); $('avisoPush').disabled = true; }
}

async function guardarAvisos(cambio) {
  await supabase.from('avisos_usuario').upsert({ idusuario: uid, correo: $('avisoCorreo').checked, push: $('avisoPush').checked, actualizado_en: new Date().toISOString(), ...cambio });
}

$('agendaAvisosBtn')?.addEventListener('click', () => $('agendaAvisos').classList.toggle('hidden'));
$('avisoCorreo')?.addEventListener('change', () => guardarAvisos({}));
$('avisoPush')?.addEventListener('change', async (e) => {
  const chk = e.target;
  const nota = $('avisoPushNota');
  chk.disabled = true;
  try {
    if (chk.checked) await activarPush(uid); else await desactivarPush(uid);
    nota.classList.add('hidden');
  } catch (err) {
    chk.checked = false;
    nota.textContent = err?.message || 'No se pudieron activar las notificaciones.';
    nota.classList.remove('hidden');
  }
  chk.disabled = false;
  await guardarAvisos({ push: chk.checked });
});

/* ---------- Shopping list ---------- */
let compras = [];
async function cargarCompras() {
  const { data, error } = await supabase.from('listaCompras').select('*').eq('idusuario', uid).order('creado_en', { ascending: false });
  if (error) throw error;
  compras = data || [];
  const ids = [...new Set(compras.map((c) => c.idcomercio))];
  const { data: cs } = ids.length ? await supabase.from('Comercios').select('id, nombre, logo').in('id', ids) : { data: [] };
  const tiendas = new Map((cs || []).map((c) => [c.id, c]));
  compras.forEach((c) => { c.tienda = tiendas.get(c.idcomercio); });
}

function pintarCompras() {
  const pend = compras.filter((c) => !c.comprado).length;
  $('comprasTotal').textContent = compras.length ? `${pend} por comprar` : '';
  if (!compras.length) {
    $('comprasLista').innerHTML = '<div class="py-6 text-center"><i class="fa-solid fa-bag-shopping text-[22px] text-slate-300"></i><p class="mt-1.5 text-[13px] text-slate-500">En las tiendas, toca "Añadir a mi shopping list" y te aparece aquí.</p></div>';
    return;
  }
  const grupos = new Map();
  compras.forEach((c) => { if (!grupos.has(c.idcomercio)) grupos.set(c.idcomercio, []); grupos.get(c.idcomercio).push(c); });
  $('comprasLista').innerHTML = [...grupos.entries()].map(([idc, items]) => `
    <p class="mt-3 mb-1 text-[12px] uppercase tracking-wide text-slate-400">${esc(items[0].tienda?.nombre || 'Tienda')}</p>
    ${items.sort((a, b) => a.comprado - b.comprado).map((c) => `<div class="flex items-center gap-3 py-2 border-b border-slate-100" data-compra="${c.id}">
      <input type="checkbox" data-hecho ${c.comprado ? 'checked' : ''} class="w-5 h-5 shrink-0 accent-[#0b6b46]" aria-label="Ya lo compré">
      <a href="${base}/tienda/tiendaComercio.html?idComercio=${idc}&producto=${c.idproducto}" class="flex items-center gap-3 min-w-0 flex-1">
        <img src="${esc(c.imagen || SIN_FOTO)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${SIN_FOTO}'" class="w-11 h-11 rounded-xl object-cover bg-slate-100 shrink-0 ${c.comprado ? 'opacity-50' : ''}">
        <span class="min-w-0"><span class="block text-[14px] truncate ${c.comprado ? 'line-through text-slate-400' : 'text-slate-800 font-medium'}">${esc(c.nombre)}</span>
        <span class="block text-[12px] text-slate-500 truncate">${esc([c.detalle, c.precio].filter(Boolean).join(' · '))}</span></span>
      </a>
      <button type="button" data-borrar class="w-9 h-9 shrink-0 rounded-full text-slate-400 hover:bg-slate-100" aria-label="Quitar de la lista"><i class="fa-solid fa-xmark"></i></button>
    </div>`).join('')}`).join('');
}

$('comprasLista')?.addEventListener('click', async (e) => {
  const fila = e.target.closest('[data-compra]');
  if (!fila) return;
  const c = compras.find((x) => String(x.id) === fila.dataset.compra);
  if (e.target.closest('[data-hecho]')) {
    const v = e.target.checked;
    const { error } = await supabase.from('listaCompras').update({ comprado: v }).eq('id', c.id);
    if (!error) c.comprado = v;
    pintarCompras();
  } else if (e.target.closest('[data-borrar]')) {
    const { error } = await supabase.from('listaCompras').delete().eq('id', c.id);
    if (!error) compras = compras.filter((x) => x !== c);
    pintarCompras();
  }
});

/* ---------- Arranque ---------- */
async function iniciar() {
  const { data } = await supabase.auth.getUser();
  uid = data?.user?.id || null;
  if (!uid) { $('agendaSec')?.classList.add('hidden'); $('comprasSec')?.classList.add('hidden'); return; }
  await Promise.allSettled([
    cargarAgenda().then(pintarAgenda).catch((e) => { console.warn('Agenda:', e); $('agendaLista').innerHTML = ''; }),
    cargarCompras().then(pintarCompras).catch((e) => { console.warn('Shopping list:', e); $('comprasSec').classList.add('hidden'); }),
    cargarAvisos().catch((e) => console.warn('Avisos:', e)),
  ]);
}
iniciar();
