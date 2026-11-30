// public/js/listadoArea.js
// "Descubre por Área": portada del área, pueblos como botones y secciones
// (lugares, playas, eventos, comida y jangueo) que se cargan a la vez.
// Al tocar un pueblo, toda la página se filtra a ese pueblo sin recargar.
import { supabase } from '../shared/supabaseClient.js';
import { renderEventosCarousel } from './eventosCarousel.js';
import { renderCarruselComercios } from './carruselComercios.js';
import { renderPlayasArea } from './playasArea.js';
import { fotoPequena } from './carruselUtil.js';
import { abrirFeedComida } from './feedComida.js';
import { t } from './i18n.js';

const $ = (id) => document.getElementById(id);
const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const estado = { idArea: null, idMunicipio: null, area: null, municipios: [] };

function leerParametros() {
  const p = new URLSearchParams(location.search);
  const idArea = parseInt(p.get('idArea'), 10);
  const idMunicipio = parseInt(p.get('idMunicipio'), 10);
  return { idArea: Number.isFinite(idArea) ? idArea : null, idMunicipio: Number.isFinite(idMunicipio) ? idMunicipio : null };
}

// Sin área: la página se abre desde "Descubre lo que hay en tu Área" del inicio.
function volverAlInicio() {
  location.replace('index.html#areasSection');
}

function municipioActual() {
  return estado.municipios.find((m) => Number(m.id) === Number(estado.idMunicipio)) || null;
}

function pintarPortada() {
  const muni = municipioActual();
  const foto = muni?.imagen || estado.area?.imagen || '';
  const img = $('areaHeroImg');
  if (img) {
    if (foto) { img.src = fotoPequena(foto, 900, 75); img.classList.remove('hidden'); }
    else img.classList.add('hidden');
  }
  $('areaHeroTitulo').textContent = muni ? muni.nombre : `Área ${estado.area?.nombre || ''}`;
  $('areaHeroSub').textContent = muni
    ? `Área ${estado.area?.nombre || ''}`
    : `${estado.municipios.length} pueblos para descubrir`;
  document.title = `${muni ? muni.nombre : `Área ${estado.area?.nombre || ''}`} · Findixi`;
}

function pintarPueblos() {
  const fila = $('chipsPueblos');
  if (!fila) return;
  const boton = (texto, id) => {
    const activo = id === null ? !estado.idMunicipio : Number(estado.idMunicipio) === Number(id);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'shrink-0 inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[14px] font-medium whitespace-nowrap transition';
    b.style.background = activo ? '#3ea6c4' : '#fff';
    b.style.color = activo ? '#fff' : '#1e6f86';
    b.style.borderColor = activo ? '#3ea6c4' : '#d7edf3';
    b.setAttribute('aria-pressed', activo ? 'true' : 'false');
    b.textContent = texto;
    b.addEventListener('click', () => elegirPueblo(id));
    return b;
  };
  fila.replaceChildren(boton('Todos', null), ...estado.municipios.map((m) => boton(m.nombre, m.id)));
  const activo = fila.querySelector('[aria-pressed="true"]');
  if (activo) fila.scrollLeft = Math.max(0, activo.offsetLeft - fila.clientWidth / 2 + activo.offsetWidth / 2);
}

function cargarSecciones() {
  const { idArea, idMunicipio } = estado;
  const muni = municipioActual();
  const nombres = muni ? [muni.nombre] : estado.municipios.map((m) => m.nombre);
  const donde = muni ? muni.nombre : `el área ${estado.area?.nombre || ''}`;
  window.filtrosArea = { idArea, idMunicipio, layout: 'index' };
  const nombreArea = estado.area?.nombre || 'área';
  $('tituloPlayas').textContent = muni ? `Playas de ${muni.nombre}` : /^islas/i.test(nombreArea) ? `Playas de las ${nombreArea}` : `Playas del ${nombreArea}`;

  // Todo a la vez (antes se cargaba una sección detrás de otra)
  window.dispatchEvent(new CustomEvent('areaCargada', { detail: { idArea, idMunicipio, ocultarDistancia: true } }));
  renderPlayasArea('playasCarousel', { municipios: nombres, seccionId: 'seccionPlayas' });
  renderEventosCarousel('eventosCarousel', { idArea, idMunicipio, layout: 'index' });
  // Si el pueblo no tiene, se muestran los del área con una nota
  const conRespaldo = async (id, opciones, queNo) => {
    const n = await renderCarruselComercios(id, { ...opciones, municipios: nombres });
    if (n === 0 && muni) {
      await renderCarruselComercios(id, {
        ...opciones,
        municipios: estado.municipios.map((m) => m.nombre),
        nota: `Todavía no hay ${queNo} en ${esc(muni.nombre)}. Estos son del Área ${esc(estado.area?.nombre || '')}:`,
      });
    }
  };
  conRespaldo('comidaCarousel', {
    idCategoria: 1, claseSwiper: 'comida-area-swiper',
    textoVacio: `Todavía no hay restaurantes verificados en ${esc(donde)}.`,
    textoError: t('home.errorCargarRestaurantes'),
  }, 'restaurantes verificados');
  conRespaldo('jangueoCarousel', {
    idCategoria: 11, claseSwiper: 'jangueo-area-swiper',
    textoVacio: `Todavía no hay lugares de jangueo verificados en ${esc(donde)}.`,
    textoError: t('home.errorCargarJangueo'),
  }, 'lugares de jangueo verificados');
}

function elegirPueblo(id) {
  estado.idMunicipio = id;
  const p = new URLSearchParams();
  p.set('idArea', String(estado.idArea));
  if (id) p.set('idMunicipio', String(id));
  history.replaceState(null, '', `${location.pathname}?${p}`);
  pintarPortada();
  pintarPueblos();
  cargarSecciones();
}

async function iniciar() {
  const { idArea, idMunicipio } = leerParametros();
  if (!idArea) return volverAlInicio();
  estado.idArea = idArea;
  estado.idMunicipio = idMunicipio;

  const [{ data: area }, { data: municipios }] = await Promise.all([
    supabase.from('Area').select('idArea, nombre, imagen').eq('idArea', idArea).maybeSingle(),
    supabase.from('Municipios').select('id, nombre, imagen').eq('idArea', idArea).order('nombre'),
  ]);
  if (!area) return volverAlInicio();
  estado.area = area;
  estado.municipios = municipios || [];
  if (estado.idMunicipio && !municipioActual()) estado.idMunicipio = null;

  pintarPortada();
  pintarPueblos();
  cargarSecciones();
}

iniciar();

// "Ver más platos": fotos de los platos del área (o del pueblo) deslizando hacia arriba
document.getElementById('btnFeedComida')?.addEventListener('click', () => {
  const muni = municipioActual();
  abrirFeedComida({
    municipios: muni ? [muni.nombre] : estado.municipios.map((m) => m.nombre),
    titulo: muni ? `Comida en ${muni.nombre}` : `Comida en el Área ${estado.area?.nombre || ''}`,
  });
});

window.addEventListener('lang:changed', () => {
  if (estado.area) cargarSecciones();
});
