// Listado de playas (admin): mismo estilo que el listado de lugares.
import { supabase } from '../shared/supabaseClient.js';

const $ = (id) => document.getElementById(id);
const SIN_FOTO = './img/default-playa.jpg';
const POR_PAGINA = 50;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const foto = (v) => { const t = String(v || '').trim(); return !t || t.endsWith('/') ? '' : t; };

const FILTROS = [
  ['todas', 'Todas', () => true],
  ['activas', 'Activas', (p) => p.activo !== false],
  ['sinfoto', 'Sin foto', (p) => p.activo !== false && !p.foto],
  ['sinrevisar', 'Sin revisar', (p) => p.activo !== false && !p.verificado_en],
  ['fe', 'En FE', (p) => p.activo !== false && p.experience_engine_enabled],
  ['bote', 'Solo en bote', (p) => p.activo !== false && p.bote],
  ['inactivas', 'Inactivas', (p) => p.activo === false],
];

let playas = [];
let filtro = new URLSearchParams(location.search).get('filtro') || 'todas';
let mostrados = POR_PAGINA;

async function cargar() {
  const [r, portadas] = await Promise.all([
    supabase.from('playas').select('id, nombre, municipio, costa, imagen, activo, verificado_en, experience_engine_enabled, bote').order('nombre'),
    supabase.from('imagenesPlayas').select('idPlaya, imagen').eq('portada', true),
  ]);
  if (r.error) { $('resumen').textContent = 'No se pudieron cargar las playas.'; console.error(r.error); return; }
  const porId = new Map((portadas.data || []).map((x) => [Number(x.idPlaya), x.imagen]));
  playas = (r.data || []).map((p) => ({ ...p, foto: foto(porId.get(Number(p.id))) || foto(p.imagen) }));
  const municipios = [...new Set(playas.map((p) => p.municipio).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  $('filtroMunicipio').innerHTML += municipios.map((m) => `<option>${esc(m)}</option>`).join('');
  const costas = [...new Set(playas.map((p) => p.costa).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  $('filtroCosta').innerHTML += costas.map((c) => `<option>${esc(c)}</option>`).join('');
  const act = playas.filter(FILTROS[1][2]).length;
  $('resumen').textContent = `${playas.length.toLocaleString('es-PR')} playas · ${act.toLocaleString('es-PR')} activas`;
  pintar();
}

const base = () => playas.filter((p) => (!$('filtroMunicipio').value || p.municipio === $('filtroMunicipio').value) && (!$('filtroCosta').value || p.costa === $('filtroCosta').value));

function filtrados() {
  const q = norm($('buscar').value.trim());
  const regla = (FILTROS.find(([k]) => k === filtro) || FILTROS[0])[2];
  return base().filter((p) => regla(p) && (!q || norm(`${p.nombre} ${p.municipio}`).includes(q)));
}

const etiqueta = (c, t) => `<span class="rounded-full px-2 py-0.5 ${c}">${esc(t)}</span>`;

function pintar() {
  const b = base();
  $('filtros').innerHTML = FILTROS.map(([k, t, regla]) => `<button type="button" class="filtro" data-filtro="${k}" aria-pressed="${k === filtro}">${t}<small>${b.filter(regla).length}</small></button>`).join('');
  const lista = filtrados();
  $('lista').innerHTML = lista.slice(0, mostrados).map((p) => {
    const chips = [p.activo === false ? etiqueta('bg-red-100 text-red-700', 'Inactiva') : etiqueta('bg-green-100 text-green-700', 'Activa')];
    chips.push(p.verificado_en ? etiqueta('bg-sky-100 text-sky-700', 'Revisada') : etiqueta('bg-slate-100 text-slate-600', 'Sin revisar'));
    if (p.experience_engine_enabled) chips.push(etiqueta('bg-indigo-100 text-indigo-700', 'En FE'));
    if (p.bote) chips.push(etiqueta('bg-cyan-100 text-cyan-700', 'Solo en bote'));
    if (!p.foto) chips.push(etiqueta('bg-slate-100 text-slate-600', 'Sin foto'));
    return `<a href="./playa.html?id=${p.id}" class="flex gap-3 items-center rounded-2xl bg-white border border-slate-200 p-2.5 shadow-sm hover:border-[#3ea6c4]">
      <img src="${esc(p.foto || SIN_FOTO)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${SIN_FOTO}'" class="w-20 h-16 rounded-xl object-cover bg-slate-100 shrink-0">
      <div class="min-w-0 flex-1">
        <p class="text-[15px] font-semibold text-[#023047] truncate">${esc(p.nombre)}</p>
        <p class="text-[12px] text-slate-500 truncate">${esc([p.municipio, p.costa ? `Costa ${p.costa}` : ''].filter(Boolean).join(' · '))}</p>
        <div class="mt-1 flex flex-wrap gap-1 text-[11px] font-medium">${chips.join('')}</div>
      </div>
      <i class="fas fa-chevron-right text-slate-300 text-[13px]"></i>
    </a>`;
  }).join('') || '<p class="text-center text-[14px] text-slate-500 py-10">No hay playas con estos filtros.</p>';
  $('verMas').classList.toggle('hidden', lista.length <= mostrados);
  $('verMas').textContent = `Ver más (${lista.length - mostrados} restantes)`;
}

$('filtros').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-filtro]');
  if (!b) return;
  filtro = b.dataset.filtro; mostrados = POR_PAGINA;
  history.replaceState(null, '', filtro === 'todas' ? location.pathname : `?filtro=${filtro}`);
  pintar();
});
let t = null;
$('buscar').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { mostrados = POR_PAGINA; pintar(); }, 200); });
['filtroMunicipio', 'filtroCosta'].forEach((i) => $(i).addEventListener('change', () => { mostrados = POR_PAGINA; pintar(); }));
$('verMas').addEventListener('click', () => { mostrados += POR_PAGINA; pintar(); });

cargar();
