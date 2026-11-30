// Listado de eventos (admin): mismo estilo que Lugares y Playas.
// Filtros rápidos (próximos, esta semana, pasados…), sincronización con PRticket/Ticketera/Pietix
// y los eventos que ya pasaron se marcan inactivos (nunca se borran).
import { supabase } from '../shared/supabaseClient.js';

const $ = (id) => document.getElementById(id);
const POR_PAGINA = 40;
const SIN_FOTO = './img/default-lugar.jpg';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico', year: 'numeric', month: '2-digit', day: '2-digit' });
const hoyPR = (d = 0) => fmt.format(new Date(Date.now() + d * 86400000));
const HOY = hoyPR(0), EN_7 = hoyPR(7);

function fechaCorta(iso, horaTxt) {
  if (!iso) return '';
  const dia = iso === HOY ? 'Hoy' : iso === hoyPR(1) ? 'Mañana'
    : new Date(`${iso}T12:00:00`).toLocaleDateString('es-PR', { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '').replace(',', '');
  const m = String(horaTxt || '').match(/^(\d{1,2}):(\d{2})/);
  const h = m ? ` · ${((Number(m[1]) + 11) % 12) + 1}:${m[2]} ${Number(m[1]) >= 12 ? 'PM' : 'AM'}` : '';
  return dia + h;
}

const FILTROS = [
  ['proximos', 'Próximos', (e) => e.activo && e.proxima],
  ['semana', 'Esta semana', (e) => e.activo && e.proxima && e.proxima.fecha <= EN_7],
  ['sinfecha', 'Sin fecha', (e) => e.activo && !e.fechas.length],
  ['sinimagen', 'Sin imagen', (e) => e.activo && !e.imagen],
  ['pasados', 'Pasados', (e) => e.fechas.length && !e.proxima],
  ['inactivos', 'Inactivos', (e) => !e.activo],
  ['todos', 'Todos', () => true],
];

let eventos = [];
let municipios = new Map();
let categorias = new Map();
let filtro = new URLSearchParams(location.search).get('filtro') || 'proximos';
let mostrados = POR_PAGINA;

async function cargar() {
  const [r, m, c] = await Promise.all([
    supabase.from('eventos').select('id, nombre, imagen, activo, gratis, costo, categoria, created_at, eventos_municipios ( municipio_id, lugar, eventoFechas ( fecha, horainicio ) )').order('created_at', { ascending: false }),
    supabase.from('Municipios').select('id, nombre').order('nombre'),
    supabase.from('categoriaEventos').select('id, nombre').order('nombre'),
  ]);
  if (r.error) { $('resumen').textContent = 'No se pudieron cargar los eventos.'; console.error(r.error); return; }
  municipios = new Map((m.data || []).map((x) => [x.id, x.nombre]));
  categorias = new Map((c.data || []).map((x) => [x.id, x.nombre]));
  eventos = (r.data || []).map((e) => {
    const sedes = e.eventos_municipios || [];
    const fechas = sedes.flatMap((s) => (s.eventoFechas || []).map((f) => ({ ...f, municipio: municipios.get(s.municipio_id) || '', lugar: s.lugar || '' })))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.horainicio || '').localeCompare(String(b.horainicio || '')));
    const muniNombres = [...new Set(sedes.map((s) => municipios.get(s.municipio_id)).filter(Boolean))];
    return { ...e, activo: e.activo !== false, fechas, proxima: fechas.find((f) => f.fecha >= HOY) || null, municipiosTxt: muniNombres.length > 1 ? `${muniNombres.length} pueblos` : (muniNombres[0] || ''), municipiosIds: sedes.map((s) => s.municipio_id) };
  });
  // Primero los que vienen antes
  eventos.sort((a, b) => (a.proxima?.fecha || '9999').localeCompare(b.proxima?.fecha || '9999'));
  $('filtroMunicipio').innerHTML += [...municipios].map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('');
  $('filtroCategoria').innerHTML += [...categorias].map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('');
  const prox = eventos.filter(FILTROS[0][2]).length;
  $('resumen').textContent = `${eventos.length} eventos · ${prox} próximos`;
  pintar();
}

const base = () => eventos.filter((e) => (!$('filtroMunicipio').value || e.municipiosIds.includes(Number($('filtroMunicipio').value)))
  && (!$('filtroCategoria').value || String(e.categoria) === $('filtroCategoria').value));

function pintar() {
  const b = base();
  $('filtros').innerHTML = FILTROS.map(([k, t, regla]) => `<button type="button" class="filtro" data-filtro="${k}" aria-pressed="${k === filtro}">${t}<small>${b.filter(regla).length}</small></button>`).join('');
  const q = norm($('buscar').value.trim());
  const regla = (FILTROS.find(([k]) => k === filtro) || FILTROS[0])[2];
  const lista = b.filter((e) => regla(e) && (!q || norm(`${e.nombre} ${e.municipiosTxt} ${e.fechas.map((f) => f.lugar).join(' ')}`).includes(q)));
  const chip = (c, t) => `<span class="rounded-full px-2 py-0.5 ${c}">${esc(t)}</span>`;
  $('lista').innerHTML = lista.slice(0, mostrados).map((e) => {
    const chips = [e.activo ? chip('bg-green-100 text-green-700', 'Activo') : chip('bg-red-100 text-red-700', 'Inactivo')];
    if (e.fechas.length && !e.proxima) chips.push(chip('bg-slate-100 text-slate-600', 'Ya pasó'));
    if (!e.fechas.length) chips.push(chip('bg-amber-100 text-amber-700', 'Sin fecha'));
    if (e.gratis) chips.push(chip('bg-emerald-50 text-emerald-700', 'Gratis'));
    if (!e.imagen) chips.push(chip('bg-slate-100 text-slate-600', 'Sin imagen'));
    const f = e.proxima || e.fechas[e.fechas.length - 1];
    const cuando = f ? fechaCorta(f.fecha, f.horainicio) : 'Sin fecha';
    const mas = e.fechas.filter((x) => x.fecha >= HOY).length - 1;
    return `<a href="./evento.html?id=${e.id}" class="flex gap-3 items-center rounded-2xl bg-white border border-slate-200 p-2.5 shadow-sm hover:border-[#3ea6c4]">
      <img src="${esc(e.imagen || SIN_FOTO)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${SIN_FOTO}'" class="w-24 h-16 rounded-xl object-cover bg-slate-100 shrink-0">
      <div class="min-w-0 flex-1">
        <p class="text-[15px] font-semibold text-[#023047] truncate">${esc(e.nombre)}</p>
        <p class="text-[12px] text-slate-500 truncate"><b class="font-medium ${f?.fecha === HOY ? 'text-[#e76f00]' : 'text-slate-600'}">${esc(cuando)}</b>${mas > 0 ? ` (+${mas} fechas)` : ''}${e.municipiosTxt ? ` · ${esc(e.municipiosTxt)}` : ''}</p>
        <div class="mt-1 flex flex-wrap gap-1 text-[11px] font-medium">${chips.join('')}</div>
      </div>
      <i class="fas fa-chevron-right text-slate-300 text-[13px]"></i>
    </a>`;
  }).join('') || '<p class="text-center text-[14px] text-slate-500 py-10">No hay eventos con estos filtros.</p>';
  $('verMas').classList.toggle('hidden', lista.length <= mostrados);
  $('verMas').textContent = `Ver más (${lista.length - mostrados} restantes)`;
}

// Los eventos cuya última fecha ya pasó se marcan inactivos (se guarda el historial; nunca se borran)
async function desactivarPasados() {
  const ids = eventos.filter((e) => e.activo && e.fechas.length && !e.proxima).map((e) => e.id);
  if (!ids.length) return;
  const { error } = await supabase.from('eventos').update({ activo: false }).in('id', ids).eq('activo', true);
  if (error) { console.warn('No se pudieron desactivar los eventos pasados', error); return; }
  eventos.forEach((e) => { if (ids.includes(e.id)) e.activo = false; });
  pintar();
}

// ---------- sincronizar con PRticket, Ticketera y Pietix ----------
async function sincronizar() {
  if (!confirm('Esto busca eventos nuevos en PRticket, Ticketera y Pietix. Puede tardar varios minutos. ¿Continuar?')) return;
  const btn = $('btnSync');
  const html = btn.innerHTML;
  btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Buscando…';
  try {
    const antes = new Set(eventos.map((e) => e.id));
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) throw new Error('No hay sesión activa.');
    let respuesta = null, ultimoError = null;
    for (const url of ['/api/eventos-sync', '/.netlify/functions/eventos-sync']) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ sources: ['prticket', 'ticketera', 'pietix'] }) });
        if (r.status === 404) continue;
        respuesta = await r.json().catch(() => ({}));
        if (!r.ok || respuesta?.ok === false) throw new Error(respuesta?.error || `Error ${r.status}`);
        break;
      } catch (e) { ultimoError = e; }
    }
    if (!respuesta) throw ultimoError || new Error('No se encontró el servicio de sincronización.');
    await cargar();
    const nuevos = eventos.filter((e) => !antes.has(e.id)).length;
    alert(nuevos ? `Listo: ${nuevos} eventos nuevos.` : 'Listo: no hay eventos nuevos.');
  } catch (e) {
    alert(`No se pudo sincronizar.\n${e?.message || e}`);
  } finally {
    btn.disabled = false; btn.innerHTML = html;
  }
}

$('btnSync').addEventListener('click', sincronizar);
$('filtros').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-filtro]');
  if (!b) return;
  filtro = b.dataset.filtro; mostrados = POR_PAGINA;
  history.replaceState(null, '', filtro === 'proximos' ? location.pathname : `?filtro=${filtro}`);
  pintar();
});
let t = null;
$('buscar').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { mostrados = POR_PAGINA; pintar(); }, 200); });
['filtroMunicipio', 'filtroCategoria'].forEach((i) => $(i).addEventListener('change', () => { mostrados = POR_PAGINA; pintar(); }));
$('verMas').addEventListener('click', () => { mostrados += POR_PAGINA; pintar(); });

cargar().then(desactivarPasados);
