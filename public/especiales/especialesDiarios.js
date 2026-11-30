// Página de especiales de hoy: almuerzos / happy hours, buscador y filtros.
import { supabase } from '../shared/supabaseClient.js';
import { t, translateDom } from '../js/i18n.js';
import { especialesDeHoy, agruparPorNegocio, ordenarGrupos, tipoAhora, ahoraPR, esc, norm, precioTexto } from '../js/especialesHoy.js';

const $ = (i) => document.getElementById(i);
const params = new URLSearchParams(location.search);
let tipo = ['almuerzo', 'happyhour'].includes(params.get('tipo')) ? params.get('tipo') : tipoAhora();
let grupos = [];
const filtros = { cerca: true, abierto: false, pueblo: '', favoritos: false, texto: '' };
let favoritos = null; // Set de ids, se carga al usar el filtro

const perfil = (id) => `../perfilComercio.html?id=${id}`;

function pintarTabs() {
  document.querySelectorAll('[data-tipo]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tipo === tipo)));
  const ahora = tipoAhora();
  document.querySelectorAll('[data-ahora]').forEach((s) => s.classList.toggle('hidden', s.dataset.ahora !== ahora));
  $('fCerca').setAttribute('aria-pressed', String(filtros.cerca));
  $('fAbierto').setAttribute('aria-pressed', String(filtros.abierto));
  $('fFavoritos').setAttribute('aria-pressed', String(filtros.favoritos));
  $('fPuebloWrap').setAttribute('aria-pressed', String(Boolean(filtros.pueblo)));
  $('fPuebloTxt').textContent = filtros.pueblo || t('esp.pueblo');
}

function tarjeta(g) {
  const platos = g.especiales.filter((e) => e.tipo === tipo);
  const estado = g.abierto === true
    ? `<span class="shrink-0 rounded-full bg-[#e8f6ee] px-2 py-0.5 text-[11px] font-medium text-[#1f7a45]">${esc(t('esp.abiertoBadge'))}</span>`
    : g.abierto === false ? `<span class="shrink-0 rounded-full bg-[#fdecea] px-2 py-0.5 text-[11px] font-medium text-[#a3261b]">${esc(t('esp.cerradoBadge'))}</span>` : '';
  return `<section class="rounded-[18px] bg-white p-3.5 shadow-[0_1px_3px_rgba(2,48,71,.06)]">
    <a href="${perfil(g.comercio.id)}" class="flex items-center gap-2.5">
      ${g.comercio.logo ? `<img src="${esc(g.comercio.logo)}" alt="" loading="lazy" class="h-10 w-10 shrink-0 rounded-full bg-white object-contain shadow">`
        : '<span class="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#f1f5f8] text-[#9aaab6]"><i class="fas fa-store"></i></span>'}
      <span class="min-w-0 flex-1">
        <span class="block truncate text-[16px] font-semibold text-[#023047]">${esc(g.comercio.nombre)}</span>
        <span class="block text-[12px] text-[#4b6476]"><i class="fas fa-location-dot mr-1"></i>${esc(g.comercio.municipio)}${g.tiempo ? ` · <i class="fas fa-car mr-1"></i>${esc(g.tiempo)}` : ''}</span>
      </span>
      ${estado}
    </a>
    <div class="sin-barra -mx-3.5 mt-2.5 flex gap-2 overflow-x-auto px-3.5">
      ${platos.map((e) => `<a href="${perfil(g.comercio.id)}" class="w-[118px] shrink-0">
        ${e.foto ? `<img src="${esc(e.foto)}" alt="" loading="lazy" class="h-[84px] w-[118px] rounded-[10px] bg-[#f1e3cf] object-cover">`
          : '<span class="flex h-[84px] w-[118px] items-center justify-center rounded-[10px] bg-[#f1e3cf] text-[#c9a979]"><i class="fas fa-utensils"></i></span>'}
        <span class="mt-1 line-clamp-2 block text-[12.5px] font-medium leading-tight text-[#023047]">${esc(e.nombre)}</span>
        <span class="block text-[13px] font-semibold text-[#fb8500]">${esc(precioTexto(e.precio))}</span>
      </a>`).join('')}
    </div>
  </section>`;
}

function pintar() {
  pintarTabs();
  let lista = grupos.filter((g) => g.especiales.some((e) => e.tipo === tipo));
  const total = lista.length;
  if (filtros.abierto) lista = lista.filter((g) => g.abierto === true);
  if (filtros.pueblo) lista = lista.filter((g) => g.comercio.municipio === filtros.pueblo);
  if (filtros.favoritos && favoritos) lista = lista.filter((g) => favoritos.has(Number(g.comercio.id)));
  if (filtros.texto) {
    const q = norm(filtros.texto);
    lista = lista.filter((g) => norm(g.comercio.nombre).includes(q)
      || g.especiales.some((e) => e.tipo === tipo && (norm(e.nombre).includes(q) || norm(e.descripcion).includes(q))));
  }
  lista = filtros.cerca ? ordenarGrupos(lista) : [...lista].sort((a, b) => a.comercio.nombre.localeCompare(b.comercio.nombre));

  if (!lista.length) {
    const msg = total ? t('esp.sinResultados') : t(tipo === 'almuerzo' ? 'esp.vacioAlmuerzo' : 'esp.vacioHappy');
    $('lista').innerHTML = `<div class="rounded-[18px] bg-white p-6 text-center text-[15px] text-[#4b6476]">
      <i class="fas ${tipo === 'almuerzo' ? 'fa-utensils' : 'fa-martini-glass-citrus'} mb-2 text-[26px] text-[#fb8500]"></i><p>${esc(msg)}</p></div>`;
    return;
  }
  $('lista').innerHTML = lista.map(tarjeta).join('');
}

function pintarPueblos() {
  const pueblos = [...new Set(grupos.map((g) => g.comercio.municipio).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  $('fPueblo').innerHTML = `<option value="">${esc(t('esp.todosPueblos'))}</option>${pueblos.map((p) => `<option ${p === filtros.pueblo ? 'selected' : ''}>${esc(p)}</option>`).join('')}`;
}

async function cargarFavoritos() {
  if (favoritos) return true;
  const { data: { session } } = await supabase.auth.getSession();
  const uid = session?.user?.id;
  if (!uid) { location.href = `../logearse.html?returnTo=${encodeURIComponent(location.pathname + location.search)}`; return false; }
  const { data } = await supabase.from('favoritosusuarios').select('idcomercio').eq('idusuario', uid);
  favoritos = new Set((data || []).map((f) => Number(f.idcomercio)));
  return true;
}

// ---------- eventos ----------
document.querySelectorAll('[data-tipo]').forEach((b) => b.addEventListener('click', () => {
  tipo = b.dataset.tipo;
  history.replaceState(null, '', `?tipo=${tipo}`);
  pintar();
}));
$('fCerca').addEventListener('click', () => { filtros.cerca = !filtros.cerca; pintar(); });
$('fAbierto').addEventListener('click', () => { filtros.abierto = !filtros.abierto; pintar(); });
$('fPueblo').addEventListener('change', (e) => { filtros.pueblo = e.target.value; pintar(); });
$('fFavoritos').addEventListener('click', async () => {
  if (!filtros.favoritos && !(await cargarFavoritos())) return;
  filtros.favoritos = !filtros.favoritos;
  pintar();
});
let espera = null;
$('buscar').addEventListener('input', (e) => { clearTimeout(espera); espera = setTimeout(() => { filtros.texto = e.target.value.trim(); pintar(); }, 150); });
window.addEventListener('lang:changed', () => { translateDom(document.querySelector('main')); pintarPueblos(); pintar(); });

(async () => {
  translateDom(document.querySelector('main'));
  $('fechaHoy').textContent = ahoraPR().fechaBonita;
  pintarTabs();
  try {
    grupos = await agruparPorNegocio(await especialesDeHoy());
  } catch (e) {
    console.warn('[especiales]', e?.message || e);
    grupos = [];
  }
  pintarPueblos();
  pintar();
})();
