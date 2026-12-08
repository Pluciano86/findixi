// public/js/cercanosComida.js
import { cardComercioSlide, cargarCategoriasComercio } from './cardComercioSlide.js';
import { supabase } from '../shared/supabaseClient.js';
import { getPublicBase, calcularTiempoEnVehiculo } from '../shared/utils.js';
import { getDrivingDistance, formatTiempo } from '../shared/osrmClient.js';
import { calcularDistancia } from './distanciaLugar.js';
import { resolverPlanComercio } from '../shared/planes.js';

let ultimoCercanos = null;
const nombreClave = (v = '') => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

function renderizarCercanos(cercanos) {
  const container = document.getElementById('cercanosComidaContainer');
  const slider = document.getElementById('sliderCercanosComida');
  if (!container || !slider) return;

  const traducidos = cercanos.map((c) => ({
    ...c,
    tiempoTexto: c.minutosCrudos != null ? formatTiempo(c.minutosCrudos * 60) : c.tiempoTexto,
    tiempoVehiculo: c.minutosCrudos != null ? formatTiempo(c.minutosCrudos * 60) : c.tiempoVehiculo,
  }));

  if (traducidos.length > 0) {
    slider.innerHTML = `
      <div class="swiper cercanosSwiper w-full overflow-hidden px-1 py-[6px]">
        <div class="swiper-wrapper"></div>
      </div>
    `;

    const wrapper = slider.querySelector(".swiper-wrapper");
    for (const c of traducidos) {
      const slide = document.createElement("div");
      slide.className = "swiper-slide";
      slide.appendChild(cardComercioSlide(c));
      wrapper.appendChild(slide);
    }

    container.classList.remove("hidden");
    const swiperEl = slider.querySelector(".cercanosSwiper");
    const totalSlides = swiperEl.querySelectorAll('.swiper-slide').length;
    new Swiper(swiperEl, {
      slidesPerView: 2.3,
      spaceBetween: 1,
      loop: totalSlides > 3,
      autoplay: { delay: 3000, disableOnInteraction: false },
      speed: 900,
    });
  } else {
    console.info('ℹ️ No hay comercios cercanos para mostrar.');
    container.classList.add('hidden');
  }
}

export async function mostrarCercanosComida(comercioOrigen) {
  const origenCoords = { lat: comercioOrigen.latitud, lon: comercioOrigen.longitud };

  if (!origenCoords.lat || !origenCoords.lon) {
    console.warn('⚠️ Comercio origen sin coordenadas.');
    return;
  }

  try {
    // 🔹 Categorías válidas para mostrar en “Cercanos para Comer”
    const { data: categorias, error: errorCat } = await supabase
      .from('Categorias')
      .select('id, nombre')
      .in('nombre', ['Restaurantes', 'Coffee Shops', 'Food Trucks', 'Panaderías']);

    if (errorCat) throw errorCat;
    const categoriasValidas = categorias?.map(c => c.id) || [];

    // 🔹 Comercios en ~11 km alrededor: los activos y también los "por reclamar" (no verificados).
    //    Nunca los archivados. Se piden por zona para no traer toda la isla.
    const { data: comercios, error } = await supabase
      .from('Comercios')
      .select(`
        id,
        nombre,
        municipio,
        telefono,
        latitud,
        longitud,
        activo,
        estado_listing,
        logo,
        portada,
        idMunicipio,
        plan_id,
        plan_nivel,
        plan_nombre,
        permite_perfil,
        aparece_en_cercanos,
        permite_menu,
        permite_especiales,
        permite_ordenes,
        estado_propiedad,
        estado_verificacion,
        propietario_verificado,
        ComercioCategorias ( idCategoria )
      `)
      .gte('latitud', origenCoords.lat - 0.1).lte('latitud', origenCoords.lat + 0.1)
      .gte('longitud', origenCoords.lon - 0.105).lte('longitud', origenCoords.lon + 0.105)
      .or('estado_listing.is.null,estado_listing.neq.archivado')
      .neq('id', comercioOrigen.id)
      .limit(1000);

    if (error) throw error;

    // 🔹 Filtrar solo los que pertenecen a las categorías válidas
    // Las sucursales del mismo comercio ya salen en "Otras sucursales": no se repiten aquí.
    const { data: rel } = await supabase
      .from('ComercioSucursales')
      .select('comercio_id, sucursal_id')
      .or(`comercio_id.eq.${Number(comercioOrigen.id)},sucursal_id.eq.${Number(comercioOrigen.id)}`);
    const sucursalesIds = new Set((rel || []).flatMap((r) => [Number(r.comercio_id), Number(r.sucursal_id)]));

    // Orden: 1) activos con plan que sale en "cerca de", 2) otros activos, 3) por reclamar (sin verificar)
    const rango = (c) => (c.activo === true ? (resolverPlanComercio(c).aparece_en_cercanos ? 0 : 1) : 2);

    const comerciosFiltrados = (comercios || [])
      .filter((c) => !sucursalesIds.has(Number(c.id)))
      .filter((c) => c.ComercioCategorias?.some((cc) => categoriasValidas.includes(cc.idCategoria)))
      .map((c) => ({ ...c, rangoCercanos: rango(c), sinVerificar: c.activo !== true }));

    // Solo se calcula la ruta en carro de los más cercanos en línea recta (más rápido y no gasta)
    const comerciosConCoords = comerciosFiltrados
      .filter((c) => typeof c.latitud === 'number' && typeof c.longitud === 'number' && !isNaN(c.latitud) && !isNaN(c.longitud))
      .map((c) => ({ ...c, _km: calcularDistancia(origenCoords.lat, origenCoords.lon, c.latitud, c.longitud) }))
      .sort((a, b) => a.rangoCercanos - b.rangoCercanos || a._km - b._km)
      .filter((c) => c._km <= 12)
      .slice(0, 40);

    // 🔹 Calcular distancia y tiempo en vehículo
    const listaConTiempos = await Promise.all(
      comerciosConCoords.map(async (comercio) => {
        const resultado = await getDrivingDistance(
          { lat: origenCoords.lat, lng: origenCoords.lon },
          { lat: comercio.latitud, lng: comercio.longitud }
        );

        let minutos = null;
        let texto = null;
        let distanciaKm = typeof resultado?.distancia === 'number'
          ? resultado.distancia / 1000
          : null;

        if (resultado?.duracion != null) {
          minutos = Math.round(resultado.duracion / 60);
          texto = formatTiempo(resultado.duracion);
        }

        if (texto == null) {
          const distanciaFallback = distanciaKm ?? calcularDistancia(
            origenCoords.lat,
            origenCoords.lon,
            comercio.latitud,
            comercio.longitud
          );

          if (Number.isFinite(distanciaFallback) && distanciaFallback > 0) {
            distanciaKm = distanciaFallback;
            const fallbackTiempo = calcularTiempoEnVehiculo(distanciaFallback);
            minutos = fallbackTiempo.minutos;
            texto = formatTiempo(fallbackTiempo.minutos * 60);
          } else {
            texto = 'N/D';
          }
        }

        if (minutos === 0) { minutos = 1; texto = formatTiempo(60); }

        // 🔹 Obtener categorías para cada comercio
        const categorias = await cargarCategoriasComercio(comercio.id);

        return {
          ...comercio,
          categorias,
          minutosCrudos: minutos,
          tiempoVehiculo: texto,
          tiempoTexto: texto,
          distanciaKm,
          distanciaTexto: Number.isFinite(distanciaKm)
            ? `${distanciaKm.toFixed(1)} km`
            : null,
        };
      })
    );

    // 🔹 Obtener imágenes (portada y logo)
    const idsComercios = listaConTiempos.map(c => c.id);
    const { data: imagenes, error: errorImg } = await supabase
      .from('imagenesComercios')
      .select('imagen, idComercio, portada, logo')
      .or('portada.eq.true,logo.eq.true')
      .in('idComercio', idsComercios);

    if (errorImg) throw errorImg;

    listaConTiempos.forEach((comercio) => {
      const imgPortada = imagenes?.find(
        (img) => img.idComercio === comercio.id && img.portada
      );
      const imgLogo = imagenes?.find(
        (img) => img.idComercio === comercio.id && img.logo
      );

      comercio.portada = imgPortada
        ? getPublicBase(`galeriacomercios/${imgPortada.imagen}`)
        : (comercio.portada || 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/enpr/lugarnodisponible.jpg');

      comercio.logo = imgLogo
        ? getPublicBase(`galeriacomercios/${imgLogo.imagen}`)
        : (comercio.logo || 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/logoNoActivo.png');
    });

    // 🔹 Filtrar los más cercanos (máximo 10 minutos)
    const cercanos = listaConTiempos
      .filter((c) => c.minutosCrudos !== null && c.minutosCrudos <= 10)
      .sort((a, b) => a.rangoCercanos - b.rangoCercanos || a.minutosCrudos - b.minutosCrudos)
      // Si un sitio tiene varios locales cerca (ej. Jalapeños), solo sale el más cercano.
      .filter((c, i, arr) => arr.findIndex((o) => nombreClave(o.nombre) === nombreClave(c.nombre)) === i)
      .slice(0, 12);

    ultimoCercanos = cercanos;
    renderizarCercanos(cercanos);
  } catch (err) {
    console.error('❌ Error cargando comercios cercanos:', err);
  }
}

// 🔹 Asegurar que el carrusel no corte sombras ni slides
window.addEventListener('lang:changed', () => {
  if (ultimoCercanos) renderizarCercanos(ultimoCercanos);
});
