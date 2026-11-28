// public/js/fichaPlaya.js
// Ficha verificada de la playa: lo esencial, consejo local, "Ojo", fuentes y fecha de verificación.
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
export function renderFichaPlaya(container, playa) {
  if (!container) return;
  container.replaceChildren();
  if (!playa) {
    container.classList.add("hidden");
    return;
  }

  const datos = [
    { clase: "fa-solid fa-heart", etiqueta: t("perfilPlaya.fichaIdealPara"), valor: limpio(playa.ideal_para) },
    { clase: "fa-solid fa-water", etiqueta: t("perfilPlaya.fichaTipoAgua"), valor: limpio(playa.tipo_agua) },
    { clase: "fa-solid fa-ticket", etiqueta: t("perfilPlaya.fichaCosto"), valor: limpio(playa.costo) },
    { clase: "fa-regular fa-clock", etiqueta: t("perfilPlaya.fichaMejorMomento"), valor: limpio(playa.mejor_momento) },
    { clase: "fa-solid fa-restroom", etiqueta: t("perfilPlaya.fichaServicios"), valor: limpio(playa.servicios), ancho: true },
  ].filter((d) => d.valor);

  const consejo = limpio(playa.consejo_local);
  const ojo = limpio(playa.advertencias);
  const fuentes = limpio(playa.fuentes);
  const fecha = formatearFecha(playa.verificado_en);

  if (!datos.length && !consejo && !ojo && !fuentes && !fecha) {
    container.classList.add("hidden");
    return;
  }

  // Título
  const titulo = el("div", "flex items-center justify-between gap-2");
  titulo.appendChild(el("h2", "text-lg font-semibold text-gray-800", t("perfilPlaya.fichaTitulo")));
  if (fecha) {
    const sello = el("span", "inline-flex items-center gap-1 rounded-full bg-[#e7f7ee] text-[#1f8a4c] text-[11px] font-semibold px-2.5 py-1 whitespace-nowrap");
    const check = el("i", "fa-solid fa-circle-check");
    check.setAttribute("aria-hidden", "true");
    sello.appendChild(check);
    sello.appendChild(document.createTextNode(` ${t("perfilPlaya.fichaVerificada")}`));
    titulo.appendChild(sello);
  }
  container.appendChild(titulo);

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
