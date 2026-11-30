// public/js/playasArea.js
// Carrusel de playas de un área (o de un pueblo) en "Descubre por Área".
// Usa la misma tarjeta del listado de playas, con el estado del mar y el tiempo de ahora.
import { supabase } from '../shared/supabaseClient.js';
import { crearTarjetaPlaya, pintarEstadoTarjeta } from './tarjetaPlaya.js';
import { resumirPlayas } from './estadoPlaya.js';
import { calcularDistanciaHaversineKm, calcularTiempoEnVehiculo } from '../shared/utils.js';
import { iniciarCarrusel } from './carruselUtil.js';
import { ubicacionSinPreguntar } from './carruselComercios.js';

const MAX = 10;

export async function renderPlayasArea(containerId, { municipios = [], seccionId = null } = {}) {
  const container = document.getElementById(containerId);
  const seccion = seccionId ? document.getElementById(seccionId) : null;
  if (!container) return;
  try {
    if (!municipios.length) { seccion?.classList.add('hidden'); return; }
    const [{ data: playas, error }, ref] = await Promise.all([
      supabase.from('playas').select('*').or('activo.is.null,activo.eq.true').in('municipio', municipios),
      ubicacionSinPreguntar(),
    ]);
    if (error) throw error;
    let lista = (playas || []).filter((p) => !p.bote);
    // Sin playas en ese pueblo (ej. pueblos sin costa): se esconde la sección
    if (!lista.length) { seccion?.classList.add('hidden'); container.innerHTML = ''; return; }
    seccion?.classList.remove('hidden');

    // Primero las más cercanas a la persona; si no sabemos dónde está, en orden variado
    lista = lista.map((p) => {
      const lat = Number(p.latitud), lon = Number(p.longitud);
      const km = ref && Number.isFinite(lat) && Number.isFinite(lon) ? calcularDistanciaHaversineKm(ref.lat, ref.lon, lat, lon) : null;
      return { ...p, km };
    });
    lista = ref ? lista.sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9)) : lista.sort(() => Math.random() - 0.5);
    lista = lista.slice(0, MAX);

    const { data: portadas } = await supabase
      .from('imagenesPlayas')
      .select('imagen, idPlaya, portada')
      .eq('portada', true)
      .in('idPlaya', lista.map((p) => p.id));
    for (const p of lista) p.portada = portadas?.find((i) => i.idPlaya === p.id)?.imagen || null;

    container.innerHTML = '<div class="swiper playasAreaSwiper w-full overflow-hidden px-1 pb-1"><div class="swiper-wrapper"></div></div>';
    const wrapper = container.querySelector('.swiper-wrapper');
    const tarjetas = new Map();
    for (const p of lista) {
      const card = crearTarjetaPlaya(p);
      card.classList.add('h-full');
      if (p.km != null) {
        const tr = card.querySelector('.icon-transporte');
        if (tr) tr.innerHTML = `<span class="inline-flex items-center gap-1"><i class="fas fa-car text-[12px]"></i>a ${calcularTiempoEnVehiculo(p.km).texto} aprox</span>`;
      }
      const slide = document.createElement('div');
      slide.className = 'swiper-slide !h-auto';
      slide.appendChild(card);
      wrapper.appendChild(slide);
      tarjetas.set(p.id, card);
    }
    iniciarCarrusel(container.querySelector('.playasAreaSwiper'), { slidesPerView: 1.5, spaceBetween: 10 });

    // El estado del mar llega después (sin detener la página)
    resumirPlayas(lista).then((estados) => {
      for (const p of lista) pintarEstadoTarjeta(tarjetas.get(p.id), p, estados.get(p.id));
    }).catch(() => {});
  } catch (err) {
    console.error('❌ Error cargando playas del área:', err);
    seccion?.classList.add('hidden');
  }
}
