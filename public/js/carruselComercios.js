// public/js/carruselComercios.js
// Carruseles del inicio (Comida y Jangueo):
// - solo comercios de la categoría real (sin adivinar por el texto viejo "categoria");
// - una tarjeta por cadena (la sucursal más cercana);
// - primero los abiertos y más cercanos; los cerrados al final;
// - la tarjeta dice "Abierto / Cerrado" y el tiempo en carro;
// - fotos livianas y movimiento calmado (carruselUtil.js).
import { supabase } from '../shared/supabaseClient.js';
import { resolverPlanComercio } from '../shared/planes.js';
import { shuffleArray, calcularTiempoEnVehiculo, calcularDistanciaHaversineKm } from '../shared/utils.js';
import { evaluarHorarioActual } from '../shared/pkg/perfil/comercio.js';
import { cargarHorariosEspeciales, aplicarEspecialHoy } from '../shared/horarioEspecial.js';
import { fotoPequena, iniciarCarrusel } from './carruselUtil.js';

const BASE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/';
const MAX_TARJETAS = 12;

const SELECT = `
  id, nombre, municipio, activo, latitud, longitud,
  plan_id, plan_nivel, plan_nombre, permite_perfil, aparece_en_cercanos, permite_menu,
  permite_especiales, permite_ordenes, estado_propiedad, estado_verificacion,
  propietario_verificado, habilitado_por_admin,
  ComercioCategorias!inner ( idCategoria )
`;

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// Ubicación sin molestar: solo si la persona ya dio permiso; si no, el centro de su municipio.
let ubicacionPromesa = null;
export function ubicacionSinPreguntar() {
  if (ubicacionPromesa) return ubicacionPromesa;
  ubicacionPromesa = (async () => {
    try {
      const permiso = await navigator.permissions?.query({ name: 'geolocation' });
      if (permiso?.state === 'granted') {
        const pos = await new Promise((ok) =>
          navigator.geolocation.getCurrentPosition(
            (p) => ok({ lat: p.coords.latitude, lon: p.coords.longitude }),
            () => ok(null),
            { timeout: 6000, maximumAge: 10 * 60 * 1000 }
          )
        );
        if (pos) return pos;
      }
    } catch (_) { /* sin API de permisos */ }
    try {
      const municipio = localStorage.getItem('municipioUsuario');
      if (municipio) {
        const { data } = await supabase.from('Municipios').select('latitud, longitud').eq('nombre', municipio).maybeSingle();
        if (data?.latitud != null && data?.longitud != null) return { lat: Number(data.latitud), lon: Number(data.longitud) };
      }
    } catch (_) { /* sin municipio */ }
    return null;
  })();
  return ubicacionPromesa;
}

function horaPR() {
  const ahora = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' }));
  return { dia: ahora.getDay(), hora: `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}` };
}

async function cargarComercios(idCategoria, municipios = null) {
  let q = supabase
    .from('Comercios')
    .select(SELECT)
    .eq('activo', true)
    .eq('ComercioCategorias.idCategoria', idCategoria);
  if (Array.isArray(municipios) && municipios.length) q = q.in('municipio', municipios);
  const { data, error } = await q.limit(200);
  if (error) throw error;
  return (data || []).filter((c) => resolverPlanComercio(c).aparece_en_cercanos);
}

async function marcarAbiertos(lista) {
  const ids = lista.map((c) => c.id);
  if (!ids.length) return lista;
  const [{ data: horarios }, especiales] = await Promise.all([
    supabase.from('Horarios').select('idComercio, diaSemana, apertura, cierre, cerrado').in('idComercio', ids),
    cargarHorariosEspeciales(ids, 0),
  ]);
  const { dia, hora } = horaPR();
  return lista.map((c) => {
    const propios = (horarios || []).filter((h) => Number(h.idComercio) === Number(c.id));
    const conEspecial = aplicarEspecialHoy(propios, especiales, c.id, dia);
    return { ...c, abierto: propios.length ? evaluarHorarioActual(conEspecial, dia, hora).abierto : null };
  });
}

function ordenar(lista, ref) {
  const conDist = lista.map((c) => {
    const lat = Number(c.latitud), lon = Number(c.longitud);
    const km = ref && Number.isFinite(lat) && Number.isFinite(lon) ? calcularDistanciaHaversineKm(ref.lat, ref.lon, lat, lon) : null;
    return { ...c, km };
  });
  // Una tarjeta por cadena: la sucursal más cercana (o una al azar si no sabemos dónde está la persona).
  const porNombre = new Map();
  for (const c of shuffleArray([...conDist])) {
    const k = norm(c.nombre);
    const previo = porNombre.get(k);
    if (!previo || (c.km != null && (previo.km == null || c.km < previo.km))) porNombre.set(k, c);
  }
  const unicos = [...porNombre.values()];
  const grupo = (c) => (c.abierto === true ? 0 : c.abierto == null ? 1 : 2);
  if (ref) return unicos.sort((a, b) => grupo(a) - grupo(b) || (a.km ?? 1e9) - (b.km ?? 1e9));
  return unicos.sort((a, b) => grupo(a) - grupo(b));
}

// Para otras vistas (ej. el feed de fotos de comida): comercios con abierto/cerrado y distancia, ya ordenados.
export async function obtenerComerciosOrdenados(idCategoria, municipios = null) {
  const [comercios, ref] = await Promise.all([cargarComercios(idCategoria, municipios), ubicacionSinPreguntar()]);
  return ordenar(await marcarAbiertos(comercios), ref);
}

export { lineaEstado };

function lineaEstado(c) {
  const partes = [];
  if (c.abierto === true) partes.push('<span class="inline-flex items-center gap-1 text-[#7ee2a0] font-semibold"><span class="w-1.5 h-1.5 rounded-full bg-[#4ade80]"></span>Abierto</span>');
  else if (c.abierto === false) partes.push('<span class="text-gray-300">Cerrado</span>');
  if (c.km != null) {
    const { texto } = calcularTiempoEnVehiculo(c.km);
    partes.push(`<span class="inline-flex items-center gap-1 text-gray-200"><i class="fas fa-car text-[10px]"></i>${esc(texto.replace(/^0 min$/, '1 min'))}</span>`);
  }
  return partes.length ? `<p class="text-[11px] leading-tight flex items-center gap-2 mt-0.5">${partes.join('<span class="text-gray-400">·</span>')}</p>` : '';
}

// municipios (opcional): solo comercios de esos pueblos (ej. la página de un área).
export async function renderCarruselComercios(containerId, { idCategoria, claseSwiper, textoVacio, textoError, municipios = null, nota = '' }) {
  const container = document.getElementById(containerId);
  if (!container) return;
  try {
    const [comercios, ref] = await Promise.all([cargarComercios(idCategoria, municipios), ubicacionSinPreguntar()]);
    const lista = ordenar(await marcarAbiertos(comercios), ref);
    if (!lista.length) {
      container.innerHTML = `<p class="text-gray-500 text-center">${textoVacio}</p>`;
      return 0;
    }

    const ids = lista.map((c) => c.id);
    const { data: imagenes, error } = await supabase
      .from('imagenesComercios')
      .select('imagen, idComercio, logo, portada')
      .in('idComercio', ids);
    if (error) throw error;
    const media = new Map();
    for (const r of imagenes || []) {
      if (!r?.imagen) continue;
      const m = media.get(Number(r.idComercio)) || { portada: null, primera: null, logo: null };
      if (r.logo === true) m.logo = m.logo || r;
      else { m.primera = m.primera || r; if (r.portada === true) m.portada = m.portada || r; }
      media.set(Number(r.idComercio), m);
    }

    const tarjetas = lista
      .map((c) => ({ c, m: media.get(Number(c.id)) }))
      .filter(({ m }) => m && (m.portada || m.primera))
      .slice(0, MAX_TARJETAS);
    if (!tarjetas.length) {
      container.innerHTML = `<p class="text-gray-500 text-center">${textoVacio}</p>`;
      return 0;
    }

    container.innerHTML = `${nota ? `<p class="text-sm text-gray-500 -mt-2 mb-3">${nota}</p>` : ''}
      <div class="swiper ${claseSwiper}">
        <div class="swiper-wrapper">
          ${tarjetas.map(({ c, m }, i) => {
            const foto = fotoPequena(BASE + (m.portada || m.primera).imagen, 640);
            const logo = m.logo ? fotoPequena(BASE + m.logo.imagen, 96) : '';
            return `
            <div class="swiper-slide">
              <a href="perfilComercio.html?id=${c.id}" class="block relative w-full aspect-[3/2] overflow-hidden rounded-xl bg-gray-100 shadow">
                <img src="${foto}" alt="${esc(c.nombre)}" ${i > 1 ? 'loading="lazy"' : ''} decoding="async" class="w-full h-full object-cover" />
                <div class="carrusel-info absolute bottom-0 left-0 w-full px-2.5 pb-2 pt-8 flex items-end bg-gradient-to-t from-black/85 via-black/40 to-transparent">
                  ${logo ? `<img src="${logo}" alt="" loading="lazy" class="w-10 h-10 rounded-full border border-white mr-2 p-[3px] object-contain bg-white shrink-0" />` : ''}
                  <div class="leading-tight text-white text-left min-w-0">
                    <p class="text-[15px] font-semibold truncate">${esc(c.nombre)}</p>
                    <p class="text-xs text-gray-200 truncate">${esc(c.municipio || '')}</p>
                    ${lineaEstado(c)}
                  </div>
                </div>
              </a>
            </div>`;
          }).join('')}
        </div>
      </div>`;

    iniciarCarrusel(container.querySelector(`.${claseSwiper}`), { slidesPerView: 1.2, spaceBetween: 10 });
    return tarjetas.length;
  } catch (err) {
    console.error('❌ Error cargando carrusel:', err);
    container.innerHTML = `<p class="text-red-500 text-center">${textoError}</p>`;
  }
}

