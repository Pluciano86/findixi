// public/js/feedComida.js
// Fotos de los platos de los restaurantes de un área, a pantalla completa,
// deslizando hacia arriba como en las redes sociales.
// Cada foto lleva el restaurante, si está abierto, la distancia y botones para el perfil y el menú.
import { supabase } from '../shared/supabaseClient.js';
import { resolverPlanComercio } from '../shared/planes.js';
import { urlMenuComercio } from '../shared/menuDestino.js';
import { obtenerComerciosOrdenados, lineaEstado } from './carruselComercios.js';
import { fotoPequena } from './carruselUtil.js';

const BASE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/';
const MAX_FOTOS = 60;
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mezclar = (a) => [...a].sort(() => Math.random() - 0.5);

async function cargarFotos(municipios) {
  const comercios = await obtenerComerciosOrdenados(1, municipios);
  if (!comercios.length) return { fotos: [], comercios };
  const ids = comercios.map((c) => c.id);
  const [{ data: imagenes }, { data: webs }] = await Promise.all([
    supabase.from('imagenesComercios').select('imagen, idComercio, logo').in('idComercio', ids),
    supabase.from('comercio_menu_web').select('comercio_id, modo, url').in('comercio_id', ids),
  ]);
  const logos = new Map();
  const porComercio = new Map();
  for (const r of imagenes || []) {
    if (!r?.imagen) continue;
    const id = Number(r.idComercio);
    if (r.logo === true) { if (!logos.has(id)) logos.set(id, r.imagen); continue; }
    if (!porComercio.has(id)) porComercio.set(id, []);
    porComercio.get(id).push(r.imagen);
  }
  const modoWeb = new Map((webs || []).filter((w) => w.url).map((w) => [Number(w.comercio_id), w.modo]));

  // En turnos: una foto de cada restaurante (los más cercanos y abiertos primero), así no se repite el mismo seguido.
  const colas = comercios
    .filter((c) => porComercio.has(Number(c.id)))
    .map((c) => ({ c, fotos: mezclar(porComercio.get(Number(c.id))) }));
  const fotos = [];
  while (fotos.length < MAX_FOTOS && colas.some((q) => q.fotos.length)) {
    for (const q of colas) {
      if (q.fotos.length && fotos.length < MAX_FOTOS) {
        fotos.push({ imagen: q.fotos.shift(), c: q.c, logo: logos.get(Number(q.c.id)) || '', modo: modoWeb.get(Number(q.c.id)) || null });
      }
    }
  }
  return { fotos, comercios };
}

// Una publicación: la foto (horizontal, a todo lo ancho) y debajo el restaurante y sus botones.
// Así caben 2 o 3 por pantalla, como en el inicio de Instagram.
function itemHTML({ imagen, c, logo, modo }, i) {
  const foto = fotoPequena(BASE + imagen, 800, 72);
  const lazy = i > 2 ? 'loading="lazy"' : '';
  const menu = resolverPlanComercio(c).permite_menu
    ? `<a href="${urlMenuComercio(c.id, modo, '/')}" class="inline-flex items-center gap-1.5 rounded-full bg-white text-[#023047] font-semibold text-[13px] px-3 py-1.5 shrink-0"><i class="fa-solid fa-utensils text-[11px]"></i>Menú</a>`
    : '';
  return `
    <article class="feed-item snap-start pb-3">
      <a href="perfilComercio.html?id=${c.id}" class="block w-full aspect-[3/2] bg-gray-900 overflow-hidden">
        <img src="${foto}" alt="Foto en ${esc(c.nombre)}" ${lazy} decoding="async" class="w-full h-full object-cover" />
      </a>
      <div class="flex items-center gap-3 px-3 pt-2.5 text-white text-left">
        <a href="perfilComercio.html?id=${c.id}" class="flex items-center gap-2.5 min-w-0 flex-1">
          ${logo ? `<img src="${fotoPequena(BASE + logo, 96)}" alt="" ${lazy} class="w-10 h-10 rounded-full bg-white p-[3px] object-contain shrink-0" />` : ''}
          <div class="min-w-0 leading-tight">
            <p class="text-[15px] font-semibold truncate">${esc(c.nombre)}</p>
            <p class="text-xs text-gray-300 truncate">${esc(c.municipio || '')}</p>
            ${lineaEstado(c)}
          </div>
        </a>
        ${menu}
      </div>
    </article>`;
}

let abierto = null;

function cerrar() {
  if (!abierto) return;
  abierto.remove();
  abierto = null;
  document.documentElement.style.overflow = '';
  document.body.style.overflow = '';
}

// titulo: ej. "Comida en el Área Sur"; municipios: nombres de los pueblos.
export async function abrirFeedComida({ municipios = [], titulo = 'Comida', verTodosHref = 'listadoComercios.html?idCategoria=1' } = {}) {
  cerrar();
  const capa = document.createElement('div');
  capa.className = 'fixed inset-0 bg-black flex justify-center';
  capa.style.zIndex = '10000'; // por encima del aviso "Findixi está creciendo" y del menú de abajo
  capa.setAttribute('role', 'dialog');
  capa.setAttribute('aria-modal', 'true');
  capa.setAttribute('aria-label', titulo);
  capa.innerHTML = `
    <div class="relative w-full max-w-md h-full flex flex-col">
      <div class="flex items-center justify-between px-4 py-3 text-white bg-black border-b border-white/10 shrink-0">
        <p class="text-base font-semibold truncate">${esc(titulo)}</p>
        <button type="button" class="feed-cerrar w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0" aria-label="Cerrar"><i class="fa-solid fa-xmark text-lg"></i></button>
      </div>
      <div class="feed-lista flex-1 min-h-0 w-full overflow-y-scroll snap-y snap-proximity pt-2" style="scrollbar-width:none">
        <div class="h-full flex items-center justify-center text-white/80 text-sm">Cargando fotos…</div>
      </div>
    </div>`;
  document.body.appendChild(capa);
  abierto = capa;
  document.documentElement.style.overflow = 'hidden';
  document.body.style.overflow = 'hidden';

  // El botón "atrás" del celular cierra las fotos en vez de salir de la página
  history.pushState({ feedComida: true }, '');
  const alVolver = () => { cerrar(); window.removeEventListener('popstate', alVolver); };
  window.addEventListener('popstate', alVolver);
  capa.querySelector('.feed-cerrar').addEventListener('click', () => history.back());

  const lista = capa.querySelector('.feed-lista');
  try {
    const { fotos } = await cargarFotos(municipios);
    if (abierto !== capa) return;
    if (!fotos.length) {
      lista.innerHTML = '<div class="h-full flex flex-col items-center justify-center gap-3 text-white/80 text-sm px-8 text-center">Todavía no hay fotos de comida en esta área.</div>';
      return;
    }
    lista.innerHTML = fotos.map(itemHTML).join('') + `
      <article class="snap-start flex flex-col items-center justify-center gap-4 text-white px-8 py-16 text-center">
        <i class="fa-solid fa-utensils text-3xl opacity-80"></i>
        <p class="text-lg font-semibold">¿Quieres ver todos los restaurantes?</p>
        <a href="${verTodosHref}" class="rounded-full bg-white text-[#023047] font-semibold text-sm px-6 py-2.5">Ver todos</a>
      </article>`;
  } catch (err) {
    console.error('❌ Error cargando fotos de comida:', err);
    if (abierto === capa) lista.innerHTML = '<div class="h-full flex items-center justify-center text-white/80 text-sm">No pudimos cargar las fotos. Inténtalo otra vez.</div>';
  }
}
