// public/js/comidaCarousel.js
import { supabase } from "../shared/supabaseClient.js";
import { resolverPlanComercio } from "../shared/planes.js";
import { pickRandomItems } from "../shared/utils.js";
import { t } from "./i18n.js";

const COMERCIOS_SELECT = `
  id,
  nombre,
  municipio,
  categoria,
  activo,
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
  propietario_verificado, habilitado_por_admin
`;

function readCategoriaId(relacion) {
  const raw = relacion?.idCategoria ?? relacion?.idcategoria ?? relacion?.id_categoria;
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? numeric : null;
}

function parseCategoriaTokens(raw) {
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

function hasCategoria(comercio, categoriaId, aliases = []) {
  const relaciones = Array.isArray(comercio?.ComercioCategorias) ? comercio.ComercioCategorias : [];
  if (relaciones.some((rel) => readCategoriaId(rel) === Number(categoriaId))) return true;

  const tokens = parseCategoriaTokens(comercio?.categoria);
  if (!tokens.length || !aliases.length) return false;
  return tokens.some((token) => aliases.some((alias) => token.includes(alias)));
}

function groupMediaByCommerce(rows = []) {
  const grouped = new Map();

  for (const row of rows) {
    const idComercio = Number(row?.idComercio);
    if (!Number.isFinite(idComercio) || !row?.imagen) continue;

    if (!grouped.has(idComercio)) {
      grouped.set(idComercio, { portada: null, primeraImagen: null, logo: null });
    }

    const media = grouped.get(idComercio);
    if (row.logo === true) {
      if (!media.logo) media.logo = row;
      continue;
    }

    if (!media.primeraImagen) media.primeraImagen = row;
    if (row.portada === true && !media.portada) media.portada = row;
  }

  return grouped;
}

async function loadComerciosConCategorias() {
  const embeddedQuery = await supabase
    .from("Comercios")
    .select(`
      ${COMERCIOS_SELECT},
      ComercioCategorias ( idCategoria )
    `)
    .eq("activo", true)
    .limit(200);

  if (!embeddedQuery.error) {
    return (embeddedQuery.data || []).map((comercio) => ({
      ...comercio,
      ComercioCategorias: Array.isArray(comercio.ComercioCategorias) ? comercio.ComercioCategorias : [],
    }));
  }

  console.warn("⚠️ Fallback carrusel comida: relación ComercioCategorias no disponible.", embeddedQuery.error?.message || embeddedQuery.error);

  const baseQuery = await supabase
    .from("Comercios")
    .select(COMERCIOS_SELECT)
    .eq("activo", true)
    .limit(200);

  if (baseQuery.error) throw baseQuery.error;

  const comercios = baseQuery.data || [];
  const idsComercios = comercios.map((comercio) => Number(comercio.id)).filter(Number.isFinite);
  if (idsComercios.length === 0) return comercios;

  const relationAttempts = [
    { select: "idComercio,idCategoria", comercioCol: "idComercio", categoriaCol: "idCategoria" },
    { select: "idcomercio,idcategoria", comercioCol: "idcomercio", categoriaCol: "idcategoria" },
    { select: "idComercio,id_categoria", comercioCol: "idComercio", categoriaCol: "id_categoria" },
  ];

  const relacionesPorComercio = new Map();

  for (const attempt of relationAttempts) {
    const relQuery = await supabase
      .from("ComercioCategorias")
      .select(attempt.select)
      .in(attempt.comercioCol, idsComercios);

    if (relQuery.error) continue;

    for (const rel of relQuery.data || []) {
      const idComercio = Number(rel?.[attempt.comercioCol]);
      const idCategoria = Number(rel?.[attempt.categoriaCol]);
      if (!Number.isFinite(idComercio) || !Number.isFinite(idCategoria)) continue;
      if (!relacionesPorComercio.has(idComercio)) relacionesPorComercio.set(idComercio, []);
      relacionesPorComercio.get(idComercio).push({ idCategoria });
    }
    break;
  }

  return comercios.map((comercio) => ({
    ...comercio,
    ComercioCategorias: relacionesPorComercio.get(Number(comercio.id)) || [],
  }));
}

/**
 * 🔹 Carrusel de "Aquí en Findixi se come bien"
 * Solo muestra comercios con categoría Restaurantes.
 */
export async function renderComidaCarousel(containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // ✅ ID de la categoría “Restaurantes”
  const idRestaurantes = 1; // asegúrate de que coincide con tu tabla Categorias
  const aliasesRestaurantes = ["restaurante", "restaurantes", "restaurant", "restaurants"];
  const maxSlides = 24;

  try {
    const comercios = await loadComerciosConCategorias();

    // 🔹 Filtrar solo los de la categoría Restaurantes
    let comerciosFiltrados = comercios
      .filter((c) => hasCategoria(c, idRestaurantes, aliasesRestaurantes))
      .filter((c) => resolverPlanComercio(c).aparece_en_cercanos);

    if (!comerciosFiltrados.length) {
      comerciosFiltrados = comercios.filter((c) => hasCategoria(c, idRestaurantes, aliasesRestaurantes));
    }

    if (!comerciosFiltrados.length) {
      comerciosFiltrados = comercios.filter((c) => resolverPlanComercio(c).aparece_en_cercanos);
    }

    const comerciosAleatorios = pickRandomItems(comerciosFiltrados, maxSlides);

    if (comerciosAleatorios.length === 0) {
      container.innerHTML = `<p class="text-gray-500 text-center">${t('home.noRestaurantesDisponibles')}</p>`;
      return;
    }

    // 🔸 Obtener portadas y logos en una sola consulta
    const idsComercios = comerciosAleatorios.map((c) => c.id).filter(Boolean);
    if (idsComercios.length === 0) {
      console.warn("⚠️ Comercios sin IDs válidos.");
      container.innerHTML = `<p class="text-gray-500 text-center">${t('home.noImagenesDisponibles')}</p>`;
      return;
    }

    const { data: imagenes, error: imgError } = await supabase
      .from("imagenesComercios")
      .select("imagen, idComercio, logo, portada")
      .in("idComercio", idsComercios);

    if (imgError) throw imgError;

    if (!imagenes || imagenes.length === 0) {
      container.innerHTML = `<p class="text-gray-500 text-center">${t('home.noImagenesRestaurantes')}</p>`;
      return;
    }

    // 🔸 Preparar una tarjeta por comercio (priorizar portada y reutilizar el logo ya cargado)
    const mediaPorComercio = groupMediaByCommerce(imagenes);
    const tarjetas = idsComercios
      .map((id) => {
        const media = mediaPorComercio.get(Number(id));
        const imagen = media?.portada || media?.primeraImagen;
        const comercio = comerciosAleatorios.find((item) => Number(item.id) === Number(id));
        return imagen && comercio ? { comercio, imagen, logo: media?.logo || null } : null;
      })
      .filter(Boolean);

    // 🔸 Base URL del bucket
    const baseURL =
      "https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/";

    // 🔸 Crear estructura del carrusel
    container.innerHTML = `
      <div class="swiper comida-swiper">
        <div class="swiper-wrapper">
          ${tarjetas
            .map(({ comercio, imagen, logo }) => {
              const logoURL = logo
                ? `${baseURL}${logo.imagen}`
                : "https://placehold.co/40x40?text=Logo";

              return `
                <div class="swiper-slide cursor-pointer">
                  <a href="perfilComercio.html?id=${comercio.id}" class="block relative w-full aspect-[3/2] overflow-hidden rounded-lg bg-gray-100 shadow">
                    <img src="${baseURL + imagen.imagen}"
                         alt="${comercio.nombre}"
                         class="w-full h-full object-cover" />

                    <div class="absolute bottom-0 left-0 w-full p-2 flex items-end justify-start bg-gradient-to-t from-black/80 via-black/30 to-transparent">
                      <img src="${logoURL}" alt="logo"
                           class="w-9 h-9 rounded-full border border-white mr-2 object-cover bg-white" />
                      <div class="leading-tight justify-items-start text-white text-[11px]">
                        <p class="text-sm text-white font-semibold">${comercio.nombre}</p>
                        <p class="text-xs text-gray-200">${comercio.municipio}</p>
                      </div>
                    </div>
                  </a>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;

    // 🔸 Inicializar Swiper (loop suave, sin salto brusco en reinicio)
    const totalSlides = tarjetas.length;
    const canLoop = totalSlides > 1;
    new Swiper(container.querySelector(".comida-swiper"), {
      loop: canLoop,
      loopedSlides: canLoop ? totalSlides : 0,
      loopAdditionalSlides: canLoop ? totalSlides : 0,
      autoplay: canLoop
        ? {
            delay: 3500,
            disableOnInteraction: false,
            pauseOnMouseEnter: true,
            waitForTransition: true,
          }
        : false,
      speed: 650,
      slidesPerView: 1.4,
      slidesPerGroup: 1,
      spaceBetween: 8, // pequeño espacio entre tarjetas
      direction: "horizontal",
      centeredSlides: false,
      grabCursor: true,
      threshold: 4,
      longSwipesRatio: 0.2,
      keyboard: { enabled: true, onlyInViewport: true },
      watchSlidesProgress: true,
    });
  } catch (err) {
    console.error("❌ Error cargando carrusel de Restaurantes:", err);
    container.innerHTML = `<p class="text-red-500 text-center">${t('home.errorCargarRestaurantes')}</p>`;
  }
}
