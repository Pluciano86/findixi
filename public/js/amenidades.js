// js/amenidades.js
import { supabase } from '../shared/supabaseClient.js';
import { t, getLang } from './i18n.js';

const idComercio = new URLSearchParams(window.location.search).get('id');

const AMENIDAD_KEY_BY_ES = {
  'Wi-Fi': 'amenidad.wifi',
  'Pet Friendly': 'amenidad.petFriendly',
  'Estacionamiento': 'amenidad.estacionamiento',
  'Aire Acondicionado': 'amenidad.aireAcondicionado',
  'Baño': 'amenidad.bano',
  'Bano': 'amenidad.bano',
  'Accesible': 'amenidad.accesible',
  'Área para Niños': 'amenidad.areaNinos',
  'Area para Ninos': 'amenidad.areaNinos',
  'Area para Niños': 'amenidad.areaNinos',
  'TV': 'amenidad.tv',
  'Servicio de Mesa': 'amenidad.servicioMesa',
  'Barra': 'amenidad.barra',
  'Cervezas Artesanales': 'amenidad.cervezasArtesanales',
  'Música en Vivo': 'amenidad.musicaEnVivo',
  'Musica en Vivo': 'amenidad.musicaEnVivo',
  'Eventos Privados': 'amenidad.eventosPrivados',
  'Área al Aire Libre': 'amenidad.areaAireLibre',
  'Area al Aire Libre': 'amenidad.areaAireLibre',
  'Instagram Spot': 'amenidad.instagramSpot',
  'Terraza': 'amenidad.terraza',
  'Vista al Mar': 'amenidad.vistaMar',
};

// Nombres cortos (español) para que quepan en la cuadrícula de 4
const AMENIDAD_CORTA_ES = {
  'Estacionamiento': 'Parking',
  'Aire Acondicionado': 'A/C',
  'Pet Friendly': 'Mascotas',
  'Servicio de Mesa': 'Servicio a la mesa',
  'Cervezas Artesanales': 'Cerveza artesanal',
  'Área al Aire Libre': 'Al aire libre',
  'Area al Aire Libre': 'Al aire libre',
  'Área para Niños': 'Área de niños',
  'Area para Ninos': 'Área de niños',
  'Area para Niños': 'Área de niños',
  'Música en Vivo': 'Música en vivo',
  'Musica en Vivo': 'Música en vivo',
  'Eventos Privados': 'Eventos privados',
  'Vista al Mar': 'Vista al mar',
};

const tr = (key, fallback, vars) => {
  const v = t(key, vars);
  return v === key ? fallback : v;
};

function traducirAmenidad(nombre) {
  if (getLang() === 'es' && AMENIDAD_CORTA_ES[nombre]) return AMENIDAD_CORTA_ES[nombre];
  const key = AMENIDAD_KEY_BY_ES[nombre];
  if (!key) return nombre;
  return t(key);
}

async function cargarAmenidades() {
  const seccionAmenidades = document.getElementById('seccionAmenidades');
  const contenedor = document.getElementById('contenedorAmenidades');
  const titulo = document.getElementById('tituloAmenidades');
  if (!contenedor || !titulo) return;

  const { data: comercio, error: errorComercio } = await supabase
    .from('Comercios')
    .select('nombre')
    .eq('id', idComercio)
    .single();

  titulo.textContent = tr('perfilComercio.cuentaCon', 'Cuenta con');

  const { data: relaciones, error } = await supabase
    .from('comercioAmenidades')
    .select('idAmenidad')
    .eq('idComercio', idComercio);

  if (error || !relaciones) {
    contenedor.innerHTML = '';
    seccionAmenidades?.classList.add('hidden');
    return;
  }

  if (relaciones.length === 0) {
    contenedor.innerHTML = '';
    seccionAmenidades?.classList.add('hidden');
    return;
  }

  const ids = relaciones.map(r => r.idAmenidad);
  const { data: amenidades, error: errorAmenidades } = await supabase
    .from('Amenidades')
    .select('nombre, icono')
    .in('id', ids);

  if (errorAmenidades || !amenidades) {
    contenedor.innerHTML = '';
    seccionAmenidades?.classList.add('hidden');
    return;
  }

  if (!amenidades.length) {
    contenedor.innerHTML = '';
    seccionAmenidades?.classList.add('hidden');
    return;
  }

  seccionAmenidades?.classList.remove('hidden');
  // Iconos en círculos de 4 en 4; si son más de 8, se ven 7 y un "+N Ver más"
  const visibles = amenidades.length > 8 ? 7 : amenidades.length;
  const extra = amenidades.length - visibles;
  contenedor.innerHTML = amenidades.map((amenidad, i) => `
    <div class="flex flex-col items-center ${i >= visibles ? 'amenidad-extra hidden' : ''}">
      <div class="w-12 h-12 rounded-full bg-[#f4f9fb] border border-[#d7edf3] flex items-center justify-center">
        <i class="${amenidad.icono} text-[19px]" style="color: #3ea6c4;"></i>
      </div>
      <span class="mt-1.5 text-[12.5px] leading-tight text-center text-[#424242]">${traducirAmenidad(amenidad.nombre)}</span>
    </div>
  `).join('') + (extra > 0 ? `
    <button type="button" id="btnMasAmenidades" class="flex flex-col items-center">
      <div class="w-12 h-12 rounded-full bg-[#3ea6c4] text-white flex items-center justify-center text-[16px] font-bold">+${extra}</div>
      <span class="mt-1.5 text-[12.5px] font-semibold text-[#3ea6c4]">${tr('perfilComercio.verMas', 'Ver más')}</span>
    </button>` : '');

  document.getElementById('btnMasAmenidades')?.addEventListener('click', (e) => {
    contenedor.querySelectorAll('.amenidad-extra').forEach((el) => el.classList.remove('hidden'));
    e.currentTarget.remove();
  });
}

document.addEventListener('DOMContentLoaded', cargarAmenidades);
window.addEventListener('lang:changed', cargarAmenidades);
window.refreshAmenidades = cargarAmenidades;
