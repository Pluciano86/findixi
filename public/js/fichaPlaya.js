// public/js/fichaPlaya.js
// Ficha de la playa: descripción, cómo llegar, lo esencial, consejo local, "Ojo", fuentes y fecha de verificación.
// Todo el contenido viene de la base de datos y se pinta con textContent (nunca innerHTML).
import { t, getLang } from "./i18n.js";

const ACENTO = "#3ea6c4";

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function icono(clase, color) {
  const i = el("i", `${clase} text-lg shrink-0 mt-0.5`);
  i.style.color = color || ACENTO;
  i.setAttribute("aria-hidden", "true");
  return i;
}

const limpio = (v) => (typeof v === "string" ? v.trim() : "");

function formatearFecha(fechaISO) {
  if (!fechaISO) return "";
  const fecha = new Date(`${String(fechaISO).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(fecha.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(getLang() || "es", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(fecha);
  } catch {
    return fecha.toISOString().slice(0, 10);
  }
}

// Una "pastilla" de dato: icono + etiqueta + valor
function dato({ clase, etiqueta, valor, ancho }) {
  const card = el(
    "div",
    `flex gap-3 items-start rounded-xl bg-[#f4f9fb] border border-[#d7edf3] px-3 py-3${ancho ? " col-span-2" : ""}`
  );
  card.appendChild(icono(clase));
  const textos = el("div", "min-w-0");
  textos.appendChild(el("p", "text-[11px] uppercase tracking-wide font-semibold text-[#3ea6c4] leading-tight", etiqueta));
  textos.appendChild(el("p", "text-sm text-gray-800 leading-snug mt-0.5 break-words", valor));
  card.appendChild(textos);
  return card;
}

// Bloque destacado (consejo local / ojo)
function aviso({ clase, color, fondo, borde, titulo, texto }) {
  const card = el("div", "flex gap-3 items-start rounded-xl px-4 py-3 border-l-4");
  card.style.background = fondo;
  card.style.borderLeftColor = borde;
  card.appendChild(icono(clase, color));
  const textos = el("div", "min-w-0");
  const h = el("p", "text-sm font-semibold leading-tight", titulo);
  h.style.color = color;
  textos.appendChild(h);
  textos.appendChild(el("p", "text-sm text-gray-800 leading-snug mt-1", texto));
  card.appendChild(textos);
  return card;
}

/**
 * Pinta la ficha dentro de `container`. Si la playa no tiene ningún dato de ficha,
 * deja el contenedor escondido.
 */
export function renderFichaPlaya(container, playa, textos = {}) {
  if (!container) return;
  container.replaceChildren();
  if (!playa) {
    container.classList.add("hidden");
    return;
  }

  // Textos traducidos si el usuario usa otro idioma; si falta alguno, se usa el español
  const texto = (campo) => limpio(textos?.[campo] ?? playa[campo]) || limpio(playa[campo]);

  const datos = [
    { clase: "fa-solid fa-umbrella-beach", etiqueta: t("perfilPlaya.descripcion"), valor: texto("descripcion"), ancho: true },
    { clase: "fa-solid fa-route", etiqueta: t("perfilPlaya.acceso"), valor: texto("acceso"), ancho: true },
    { clase: "fa-solid fa-heart", etiqueta: t("perfilPlaya.fichaIdealPara"), valor: texto("ideal_para") },
    { clase: "fa-solid fa-water", etiqueta: t("perfilPlaya.fichaTipoAgua"), valor: texto("tipo_agua") },
    { clase: "fa-solid fa-ticket", etiqueta: t("perfilPlaya.fichaCosto"), valor: texto("costo") },
    { clase: "fa-regular fa-clock", etiqueta: t("perfilPlaya.fichaMejorMomento"), valor: texto("mejor_momento") },
    { clase: "fa-solid fa-restroom", etiqueta: t("perfilPlaya.fichaServicios"), valor: texto("servicios"), ancho: true },
  ].filter((d) => d.valor);

  const consejo = texto("consejo_local");
  // La línea automática "[DRNA calidad de agua] ..." se enseña sin los corchetes
  const ojo = texto("advertencias").replace(/\[[^\]]*DRNA[^\]]*\]\s*/g, "DRNA: ");
  const fuentes = limpio(playa.fuentes);
  const fecha = formatearFecha(playa.verificado_en);

  if (!datos.length && !consejo && !ojo && !fuentes && !fecha) {
    container.classList.add("hidden");
    return;
  }

  // Lo esencial
  if (datos.length) {
    const grid = el("div", "grid grid-cols-2 gap-2");
    // Si quedan en número impar (sin contar el de ancho completo), el último ocupa las dos columnas
    const normales = datos.filter((d) => !d.ancho);
    if (normales.length % 2 === 1) normales[normales.length - 1].ancho = true;
    datos.forEach((d) => grid.appendChild(dato(d)));
    container.appendChild(grid);
  }

  if (consejo) {
    container.appendChild(
      aviso({
        clase: "fa-solid fa-lightbulb",
        color: "#1d7f9c",
        fondo: "#e9f7fb",
        borde: ACENTO,
        titulo: t("perfilPlaya.fichaConsejo"),
        texto: consejo,
      })
    );
  }

  if (ojo) {
    container.appendChild(
      aviso({
        clase: "fa-solid fa-triangle-exclamation",
        color: "#b45309",
        fondo: "#fff6e8",
        borde: "#f59e0b",
        titulo: t("perfilPlaya.fichaOjo"),
        texto: ojo,
      })
    );
  }

  // Verificación y fuentes
  if (fecha || fuentes) {
    const pie = el("div", "text-[11px] text-gray-500 leading-snug pt-1");
    if (fecha) pie.appendChild(el("p", "font-medium text-gray-600", t("perfilPlaya.fichaVerificadoEl", { fecha })));
    if (fuentes) pie.appendChild(el("p", "mt-0.5", `${t("perfilPlaya.fichaFuentes")}: ${fuentes}`));
    container.appendChild(pie);
  }

  container.classList.remove("hidden");
}
