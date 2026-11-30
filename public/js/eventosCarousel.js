import { supabase } from "../shared/supabaseClient.js";
import { t } from "./i18n.js";
import { toHorizontalEventImage } from "../shared/eventoImage.js";
import { fotoPequena, iniciarCarrusel } from "./carruselUtil.js";
import {
  compareByNearestUpcomingDate,
  getLatestISODate,
  getNearestUpcomingISODate,
} from "../shared/utils.js";

const MAX_EVENTOS_CAROUSEL = 20;

function getPuertoRicoISODate(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Puerto_Rico",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

const normalizarEventos = (lista = [], municipioNombreById = new Map()) => {
  const hoyISO = getPuertoRicoISODate();
    return (lista || [])
      .map((evento) => {
        const sedes = (evento.eventos_municipios || []).map((sede) => {
          const municipioNombre = municipioNombreById.get(sede.municipio_id) || "";
          const fechas = (sede.eventoFechas || []).map((item) => ({
            fecha: item.fecha,
            horainicio: item.horainicio,
            mismahora: item.mismahora ?? false,
            municipio_id: sede.municipio_id,
            municipioNombre,
            lugar: sede.lugar || "",
            direccion: sede.direccion || "",
            enlaceboletos: sede.enlaceboletos || ""
          }));
          return {
            municipio_id: sede.municipio_id,
            municipioNombre,
            lugar: sede.lugar || "",
            direccion: sede.direccion || "",
            enlaceboletos: sede.enlaceboletos || "",
            fechas
          };
        });

      const municipioIds = Array.from(new Set(sedes.map((s) => s.municipio_id).filter(Boolean)));
      const municipioNombre =
        municipioIds.length > 1
          ? t("evento.variosMunicipios")
          : (municipioNombreById.get(municipioIds[0]) || "");

      const eventoFechas = sedes.flatMap((sede) => sede.fechas || []).sort((a, b) => a.fecha.localeCompare(b.fecha));
      const fechasISO = eventoFechas.map((item) => item.fecha);
      const ultimaFecha = getLatestISODate(fechasISO);
      const proximaFecha = getNearestUpcomingISODate(fechasISO, hoyISO);

      return {
        ...evento,
        sedes,
        municipioIds,
        municipioNombre,
        eventoFechas,
        ultimaFecha,
        proximaFecha,
        boletos_por_localidad: Boolean(evento.boletos_por_localidad)
      };
    })
    // Solo eventos con una fecha próxima (los que no tienen fecha, como "streaming", no salen aquí)
    .filter((evento) => evento.proximaFecha && evento.ultimaFecha >= hoyISO)
    .sort((a, b) => {
      const fechasA = a.eventoFechas?.map((item) => item.fecha) || [];
      const fechasB = b.eventoFechas?.map((item) => item.fecha) || [];
      const result = compareByNearestUpcomingDate(fechasA, fechasB, hoyISO);
      if (result !== 0) return result;
      return Number(b.id || 0) - Number(a.id || 0);
    });
};

// "Hoy · 8:00 PM · Ponce", "Mañana · …", "sáb 6 dic · …"
function lineaFechaEvento(evento) {
  const iso = evento.proximaFecha;
  if (!iso) return "";
  const hoy = getPuertoRicoISODate();
  const manana = getPuertoRicoISODate(new Date(Date.now() + 86400000));
  let dia;
  if (iso === hoy) dia = "Hoy";
  else if (iso === manana) dia = "Mañana";
  else {
    const d = new Date(`${iso}T12:00:00`);
    dia = d.toLocaleDateString("es-PR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "").replace(",", "");
  }
  const entrada = (evento.eventoFechas || []).find((f) => f.fecha === iso) || {};
  let hora = "";
  const m = String(entrada.horainicio || "").match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    const h = Number(m[1]);
    hora = `${((h + 11) % 12) + 1}:${m[2]} ${h >= 12 ? "PM" : "AM"}`;
  }
  const lugar = entrada.municipioNombre || evento.municipioNombre || "";
  const esc = (v) => String(v).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const partes = [dia, hora, lugar].filter(Boolean).map(esc);
  const destacado = iso === hoy ? ' style="color:#e76f00"' : "";
  return `<p class="mt-1.5 px-0.5 text-[12px] leading-tight text-gray-600 truncate"><b${destacado} class="font-semibold">${partes[0]}</b>${partes.length > 1 ? " · " + partes.slice(1).join(" · ") : ""}</p>`;
}

/**
 * 🔹 Cargar eventos filtrados por área o municipio
 * Incluye fallback automático por área con mensaje visual.
 */
export async function renderEventosCarousel(containerId, filtros = {}) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const { idArea, idMunicipio, layout } = filtros;
  let municipiosIds = [];
  let nombreMunicipio = "";
  let nombreArea = "";
  const municipioNombreById = new Map();

  try {
    container.innerHTML = `<p class="text-gray-500 text-center">${t('area.cargandoEventos')}</p>`;

    // 🧭 Obtener nombres del municipio y área
    if (idMunicipio) {
      const { data: muni } = await supabase
        .from("Municipios")
        .select("id, nombre, idArea")
        .eq("id", idMunicipio)
        .maybeSingle();
      nombreMunicipio = muni?.nombre || "";
      if (muni?.id) municipioNombreById.set(muni.id, muni.nombre || "");
      if (!idArea && muni?.idArea) {
        filtros.idArea = muni.idArea; // fallback al área si no se pasó
      }
    }

    if (idArea) {
      const { data: area } = await supabase
        .from("Area")
        .select("nombre")
        .eq("idArea", idArea)
        .maybeSingle();
      nombreArea = area?.nombre || "";
    }

    if (!idArea && !idMunicipio) {
      const { data: municipiosTodos } = await supabase
        .from("Municipios")
        .select("id, nombre");
      (municipiosTodos || []).forEach((m) => municipioNombreById.set(m.id, m.nombre || ""));
    }

    // 🔸 Obtener siempre los municipios del área (aunque haya municipio activo)
    if (idArea) {
      const { data: municipios, error: muniError } = await supabase
        .from("Municipios")
        .select("id, nombre")
        .eq("idArea", idArea);
      if (muniError) throw muniError;
      municipiosIds = municipios?.map((m) => m.id) || [];
      (municipios || []).forEach((m) => municipioNombreById.set(m.id, m.nombre || ""));
    }

    const usarJoinInner = Boolean(idMunicipio || (idArea && municipiosIds.length > 0));
    const joinSedes = usarJoinInner ? "eventos_municipios!inner" : "eventos_municipios";

    // 🔸 Query base
    let query = supabase
      .from("eventos")
      .select(`
        id,
        nombre,
        descripcion,
        costo,
        gratis,
        boletos_por_localidad,
        imagen,
        enlaceboletos,
        ${joinSedes} (
          id,
          municipio_id,
          lugar,
          direccion,
          enlaceboletos,
          eventoFechas (fecha, horainicio, mismahora)
        )
      `)
      .eq("activo", true);

    // 🔸 Filtro principal
    if (idMunicipio) {
      query = query.eq("eventos_municipios.municipio_id", idMunicipio);
    } else if (idArea && municipiosIds.length > 0) {
      query = query.in("eventos_municipios.municipio_id", municipiosIds);
    }

    let { data: eventos, error } = await query;
    if (error) throw error;

    console.log("🎟️ Eventos obtenidos (municipio/área):", eventos);
    eventos = normalizarEventos(eventos, municipioNombreById).slice(0, MAX_EVENTOS_CAROUSEL);

    let mensajeFallback = "";

    // 🔹 Si no hay eventos en municipio → buscar en el área
    if ((!eventos || eventos.length === 0) && idArea) {
      console.warn("⚠️ Sin eventos en el municipio, cargando por área...");

      const { data: eventosArea, error: areaError } = await supabase
        .from("eventos")
        .select(`
          id,
          nombre,
          descripcion,
          costo,
          gratis,
          boletos_por_localidad,
          imagen,
          enlaceboletos,
          eventos_municipios!inner (
            id,
            municipio_id,
            lugar,
            direccion,
            enlaceboletos,
            eventoFechas (fecha, horainicio, mismahora)
          )
        `)
        .eq("activo", true)
        .in("eventos_municipios.municipio_id", municipiosIds);

      if (areaError) throw areaError;
      eventos = normalizarEventos(eventosArea || [], municipioNombreById).slice(0, MAX_EVENTOS_CAROUSEL);

      // Mostrar mensaje visual
      if (nombreMunicipio && nombreArea) {
        mensajeFallback = `
          <div class="text-center text-gray-600 my-4 leading-snug">
            <span class="inline-block text-[#3ea6c4] text-xl mr-1">🎟️</span>
            ${t('area.noEventosMunicipio')} <b>${nombreMunicipio}</b>.<br>
            ${t('area.mostrarArea')} <b>${nombreArea}</b>.
          </div>
        `;
      }
    }

    // 🔸 Si no hay eventos en absoluto
    if (!eventos || eventos.length === 0) {
      const mensaje =
        nombreMunicipio
          ? `${t('area.noEventosMunicipio')} <b>${nombreMunicipio}</b>.`
          : nombreArea
          ? `${t('area.noEventosArea')} <b>${nombreArea}</b>.`
          : t('area.sinEventos');
      container.innerHTML = `<p class="text-center text-gray-500 my-6">${mensaje}</p>`;
      return;
    }

    // 🔹 Mostrar mensaje de fallback si aplica
    container.innerHTML = mensajeFallback ? mensajeFallback : "";

    // 🔸 Estructura del carrusel
    container.innerHTML += `
      <div class="swiper eventosSwiper">
        <div class="swiper-wrapper">
          ${eventos
            .map(
              (evento, i) => {
                const urlImagen = toHorizontalEventImage(evento.imagen) || "https://placehold.co/1280x720?text=Sin+Imagen";
                return `
            <div class="swiper-slide cursor-pointer" data-id="${evento.id}">
              <div class="w-full aspect-[16/9] overflow-hidden rounded-lg bg-gray-200 relative shadow">
                <!-- Fondo: la misma imagen difuminada; encima, el flyer completo (como en el listado) -->
                <img src="${fotoPequena(urlImagen, 200, 50)}" alt="" aria-hidden="true"
                     ${i > 1 ? 'loading="lazy"' : ""} decoding="async"
                     class="absolute inset-0 w-full h-full object-cover" style="filter:blur(16px);transform:scale(1.15)" />
                <img src="${fotoPequena(urlImagen, 640)}"
                     alt="${String(evento.nombre || "Evento").replace(/"/g, "&quot;")}"
                     ${i > 1 ? 'loading="lazy"' : ""} decoding="async"
                     class="relative w-full h-full object-contain" />
              </div>
              ${lineaFechaEvento(evento)}
            </div>`;
              }
            )
            .join("")}
        </div>
      </div>
    `;

    // 🔹 Inicializar Swiper
    const pathname = (window.location.pathname || "").toLowerCase();
    const forcedLayout = String(layout || "").toLowerCase();
    const esListadoArea = pathname.includes("listadoarea");
    const esIndex = pathname.endsWith("/") || pathname.includes("index");
    const usarLayoutIndex = forcedLayout === "index" || esIndex || esListadoArea;
    iniciarCarrusel(container.querySelector(".eventosSwiper"), {
      slidesPerView: usarLayoutIndex ? 2 : 1.2,
      spaceBetween: usarLayoutIndex ? 10 : 8,
    });

    // 🔹 Click → página de evento
    container.querySelectorAll(".swiper-slide").forEach((slide) => {
      slide.addEventListener("click", () => {
        const id = slide.getAttribute("data-id");
        if (!id) return;
        window.location.href = `perfilEvento.html?id=${encodeURIComponent(id)}`;
      });
    });

    // 🔹 Botón “Ver más eventos”
    const btnContainer = document.createElement("div");
    btnContainer.className = "flex justify-center mt-6 w-full";

    const btnVerMas = document.createElement("a");
    btnVerMas.href = "listadoEventos.html";
    btnVerMas.textContent = t('area.verMasEventos');
    btnVerMas.className =
      "inline-flex items-center justify-center bg-[#023047] hover:bg-[#012737] text-white text-sm font-light py-1.5 px-6 rounded-lg shadow transition";

    btnContainer.appendChild(btnVerMas);
    container.appendChild(btnContainer);

  } catch (err) {
    console.error("❌ Error cargando eventos:", err);
    container.innerHTML = `<p class="text-red-500 text-center mt-6">${t('area.errorEventos')}</p>`;
  }
}

// Re-render al cambiar idioma
window.addEventListener('lang:changed', () => {
  renderEventosCarousel("eventosCarousel", window.filtrosArea || {});
});
