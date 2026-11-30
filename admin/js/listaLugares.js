// Listado de lugares (admin): mismo estilo que el editor de comercio y de lugar.
// Filtros rápidos para encontrar lo que necesita atención (escondidos, sin foto, sin verificar…).
import { supabase } from '../shared/supabaseClient.js';

const $ = (id) => document.getElementById(id);
const SIN_FOTO = './img/default-lugar.jpg';
const POR_PAGINA = 50;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const foto = (v) => { const t = String(v || '').trim(); return !t || t.endsWith('/') ? '' : t; };

const FILTROS = [
  ['todos', 'Todos', () => true],
  ['publicados', 'Publicados', (l) => l.activo !== false && l.visible_publico],
  ['escondidos', 'Escondidos', (l) => l.activo !== false && !l.visible_publico],
  ['sinfoto', 'Sin foto', (l) => l.activo !== false && !foto(l.imagen)],
  ['sinverificar', 'Sin verificar', (l) => l.activo !== false && !String(l.verification_status || '').startsWith('verificado')],
  ['cerrados', 'Cerrados temporalmente', (l) => l.activo !== false && l.cerradoTemporalmente],
  ['inactivos', 'Inactivos', (l) => l.activo === false],
];

let lugares = [];
let filtro = new URLSearchParams(location.search).get('filtro') || 'todos';
let mostrados = POR_PAGINA;

async function cargar() {
  const todos = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await supabase.from('LugaresTuristicos')
      .select('id, nombre, municipio, imagen, activo, visible_publico, verification_status, categoria_principal, cerradoTemporalmente, ultimaActualizacion')
      .order('nombre').range(desde, desde + 999);
    if (error) { $('resumen').textContent = 'No se pudieron cargar los lugares.'; console.error(error); return; }
    todos.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  lugares = todos;
  const municipios = [...new Set(lugares.map((l) => l.municipio).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  $('filtroMunicipio').innerHTML += municipios.map((m) => `<option>${esc(m)}</option>`).join('');
  const cats = [...new Set(lugares.map((l) => l.categoria_principal).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  $('filtroCategoria').innerHTML += cats.map((c) => `<option>${esc(c)}</option>`).join('');
  const pub = lugares.filter(FILTROS[1][2]).length;
  $('resumen').textContent = `${lugares.length.toLocaleString('es-PR')} lugares · ${pub.toLocaleString('es-PR')} publicados`;
  pintar();
}

function filtrados() {
  const q = norm($('buscar').value.trim());
  const muni = $('filtroMunicipio').value;
  const cat = $('filtroCategoria').value;
  const regla = (FILTROS.find(([k]) => k === filtro) || FILTROS[0])[2];
  return lugares.filter((l) => regla(l)
    && (!muni || l.municipio === muni)
    && (!cat || l.categoria_principal === cat)
    && (!q || norm(`${l.nombre} ${l.municipio}`).includes(q)));
}

function pintarFiltros() {
  const base = lugares.filter((l) => (!$('filtroMunicipio').value || l.municipio === $('filtroMunicipio').value) && (!$('filtroCategoria').value || l.categoria_principal === $('filtroCategoria').value));
  $('filtros').innerHTML = FILTROS.map(([k, t, regla]) => `<button type="button" class="filtro" data-filtro="${k}" aria-pressed="${k === filtro}">${t}<small>${base.filter(regla).length.toLocaleString('es-PR')}</small></button>`).join('');
}

function etiqueta(clase, texto) { return `<span class="rounded-full px-2 py-0.5 ${clase}">${esc(texto)}</span>`; }

function pintar() {
  pintarFiltros();
  const lista = filtrados();
  const vista = lista.slice(0, mostrados);
  $('lista').innerHTML = vista.map((l) => {
    const chips = [];
    if (l.activo === false) chips.push(etiqueta('bg-red-100 text-red-700', 'Inactivo'));
    else if (l.visible_publico) chips.push(etiqueta('bg-green-100 text-green-700', 'Publicado'));
    else chips.push(etiqueta('bg-amber-100 text-amber-700', 'Escondido'));
    if (String(l.verification_status || '').startsWith('verificado')) chips.push(etiqueta('bg-sky-100 text-sky-700', 'Verificado'));
    if (!foto(l.imagen)) chips.push(etiqueta('bg-slate-100 text-slate-600', 'Sin foto'));
    if (l.cerradoTemporalmente) chips.push(etiqueta('bg-orange-100 text-orange-700', 'Cerrado temp.'));
    return `<a href="./lugar.html?id=${l.id}" class="flex gap-3 items-center rounded-2xl bg-white border border-slate-200 p-2.5 shadow-sm hover:border-[#3ea6c4]">
      <img src="${esc(foto(l.imagen) || SIN_FOTO)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${SIN_FOTO}'" class="w-20 h-16 rounded-xl object-cover bg-slate-100 shrink-0">
      <div class="min-w-0 flex-1">
        <p class="text-[15px] font-semibold text-[#023047] truncate">${esc(l.nombre)}</p>
        <p class="text-[12px] text-slate-500 truncate">${esc([l.categoria_principal, l.municipio].filter(Boolean).join(' · '))}</p>
        <div class="mt-1 flex flex-wrap gap-1 text-[11px] font-medium">${chips.join('')}</div>
      </div>
      <i class="fas fa-chevron-right text-slate-300 text-[13px]"></i>
    </a>`;
  }).join('') || '<p class="text-center text-[14px] text-slate-500 py-10">No hay lugares con estos filtros.</p>';
  $('verMas').classList.toggle('hidden', lista.length <= mostrados);
  $('verMas').textContent = `Ver más (${(lista.length - mostrados).toLocaleString('es-PR')} restantes)`;
}

$('filtros').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-filtro]');
  if (!b) return;
  filtro = b.dataset.filtro; mostrados = POR_PAGINA;
  history.replaceState(null, '', filtro === 'todos' ? location.pathname : `?filtro=${filtro}`);
  pintar();
});
let t = null;
$('buscar').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { mostrados = POR_PAGINA; pintar(); }, 200); });
['filtroMunicipio', 'filtroCategoria'].forEach((i) => $(i).addEventListener('change', () => { mostrados = POR_PAGINA; pintar(); }));
$('verMas').addEventListener('click', () => { mostrados += POR_PAGINA; pintar(); });

cargar();
