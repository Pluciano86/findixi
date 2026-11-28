// public/js/tarjetaPlaya.js
// Tarjeta de playa para el listado: foto con el tiempo y el estado del mar encima,
// nombre, municipio, actividades (pintadas según cómo está la playa ahora) y tiempo en carro.
// El estado en vivo llega después con pintarEstadoTarjeta(), usando los datos en lote
// de estadoPlaya.resumirPlayas(). Todo el texto se pone con textContent.
import { t as traducir } from "./i18n.js";
import { aplicarFotoPlaya, fotoPlaya } from "./playaSinImagen.js";
import { cielo, evaluarActividades, aguaProtegida } from "./estadoPlaya.js";

const t = (clave, vars) => String(traducir(clave, vars));

const ACT = {
  nadar: { icono: "fa-solid fa-person-swimming", etiqueta: "playas.nadar" },
  surfear: { icono: "fa-solid fa-water", etiqueta: "playas.surfear" },
  snorkel: { icono: "fa-solid fa-mask", etiqueta: "playas.snorkel" },
};

const ESTILO = {
  neutro: { fondo: "#f4f9fb", borde: "#d7edf3", texto: "#1e6f86" },
  buena: { fondo: "#ecf8ef", borde: "#22a05266", texto: "#166534" },
  precaucion: { fondo: "#fff6e8", borde: "#f59e0b66", texto: "#92400e" },
  no: { fondo: "#fdecec", borde: "#dc262666", texto: "#991b1b" },
};

const PILL = {
  tranquilo: "#22a052",
  oleaje: "#3ea6c4",
  movido: "#d97706",
  fuerte: "#dc2626",
  aviso: "#dc2626",
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function icono(clase, color) {
  const i = el("i", clase);
  if (color) i.style.color = color;
  i.setAttribute("aria-hidden", "true");
  return i;
}

function actividadesDe(playa) {
  const lista = [];
  if (playa?.nadar) lista.push("nadar");
  if (playa?.surfear) lista.push("surfear");
  if ((playa?.snorkeling ?? playa?.snorkel) === true) lista.push("snorkel");
  return lista;
}

function chip(act, estado = "neutro", motivo = "") {
  const e = ESTILO[estado] || ESTILO.neutro;
  const c = el("span", "chip-actividad inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight");
  c.style.background = e.fondo;
  c.style.borderColor = e.borde;
  c.style.color = e.texto;
  c.dataset.act = act;
  if (motivo) c.title = motivo;
  c.append(icono(`${ACT[act].icono} text-[11px]`), document.createTextNode(t(ACT[act].etiqueta)));
  return c;
}

/**
 * Crea la tarjeta (sin el estado en vivo). opciones.favorito marca el corazón.
 */
export function crearTarjetaPlaya(playa, { favorito = false } = {}) {
  const card = el("article", "tarjeta-playa bg-white rounded-2xl shadow hover:shadow-lg transition overflow-hidden cursor-pointer flex flex-col text-left");
  card.dataset.playaId = String(playa.id);

  // Foto
  const foto = el("div", "relative w-full h-32 overflow-hidden bg-gray-200");
  const img = el("img", "imagen w-full h-full object-cover");
  img.alt = playa?.nombre || "";
  img.loading = "lazy";
  foto.appendChild(img);
  aplicarFotoPlaya(img, fotoPlaya(playa?.imagen, playa?.portada), "md");

  const sombra = el("div", "absolute inset-x-0 bottom-0 h-10 pointer-events-none");
  sombra.style.background = "linear-gradient(to top, rgba(0,0,0,.55), rgba(0,0,0,0))";
  sombra.style.zIndex = "2";
  foto.appendChild(sombra);

  const clima = el("div", "clima-foto hidden absolute left-2 bottom-1.5 flex items-center gap-1 text-white text-xs font-semibold");
  clima.style.zIndex = "3";
  clima.style.textShadow = "0 1px 3px rgba(0,0,0,.7)";
  foto.appendChild(clima);

  const pill = el("span", "estado-pill hidden absolute left-2 top-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow");
  pill.style.zIndex = "3";
  foto.appendChild(pill);

  if (favorito) {
    const fav = el("div", "absolute top-2 right-2 w-7 h-7 bg-white rounded-full shadow flex items-center justify-center");
    fav.style.zIndex = "3";
    fav.appendChild(icono("fas fa-heart text-red-600 text-xs"));
    foto.appendChild(fav);
  }
  card.appendChild(foto);

  // Cuerpo
  const cuerpo = el("div", "p-3 flex flex-col items-center text-center gap-1.5 flex-1");
  const nombre = el("h2", "nombre text-[15px] font-semibold text-gray-900 leading-tight", playa?.nombre || "");
  nombre.style.display = "-webkit-box";
  nombre.style.webkitLineClamp = "2";
  nombre.style.webkitBoxOrient = "vertical";
  nombre.style.overflow = "hidden";
  nombre.style.minHeight = "2.5em";
  cuerpo.appendChild(nombre);

  if (playa?.municipio) {
    const muni = el("p", "flex items-center justify-center gap-1 text-xs text-[#3ea6c4] font-medium");
    muni.append(icono("fas fa-map-pin"), el("span", "municipio", playa.municipio));
    cuerpo.appendChild(muni);
  }

  // Se llena con pintarEstadoTarjeta(): solo lo que se puede recomendar ahora
  cuerpo.appendChild(el("div", "actividades flex flex-wrap justify-center gap-1 min-h-[22px]"));

  cuerpo.appendChild(el("div", "icon-transporte mt-auto pt-1 text-xs text-[#9c9c9c] flex justify-center"));
  card.appendChild(cuerpo);

  card.addEventListener("click", () => {
    if (playa?.id != null) window.location.href = `perfilPlaya.html?id=${playa.id}`;
  });
  return card;
}

/**
 * Pinta el estado en vivo (tiempo, estado del mar y actividades) en una tarjeta ya creada.
 */
export function pintarEstadoTarjeta(card, playa, datos) {
  if (!card || !datos) return;
  const { mar, tiempo, avisos = [] } = datos;

  // Tiempo sobre la foto
  const clima = card.querySelector(".clima-foto");
  if (clima && tiempo && Number.isFinite(tiempo.temp)) {
    const ci = cielo(tiempo.code, tiempo.deDia);
    clima.replaceChildren(icono(`${ci.icono} text-sm`), document.createTextNode(`${Math.round(tiempo.temp)}°F`));
    clima.title = t(`estadoPlaya.cielo.${ci.clave}`);
    clima.classList.remove("hidden");
  }

  // Etiqueta del estado del mar (o aviso oficial)
  const pill = card.querySelector(".estado-pill");
  if (pill) {
    const aviso = avisos.find((a) => a.nivel >= 2);
    let clave = null;
    let color = null;
    let ico = "fa-solid fa-water";
    if (aviso) {
      clave = aviso.clave === "corrientes" ? "corrientes" : aviso.clave === "oleajeAlto" ? "oleajeAlto" : "aviso";
      color = PILL.aviso;
      ico = "fa-solid fa-triangle-exclamation";
    } else if (mar) {
      const p = aguaProtegida(playa) ? mar.pies * 0.5 : mar.pies;
      clave = p > 6 ? "fuerte" : p >= 3 ? "movido" : p >= 2 ? "oleaje" : "tranquilo";
      color = PILL[clave];
    }
    if (clave) {
      pill.style.background = color;
      pill.replaceChildren(icono(`${ico} text-[10px]`), document.createTextNode(t(`estadoPlaya.pill.${clave}`)));
      pill.classList.remove("hidden");
    }
  }

  // Actividades: solo las que se pueden recomendar ahora (buena o con precaución)
  const wrap = card.querySelector(".actividades");
  if (wrap && (mar || tiempo || avisos.length)) {
    const veredictos = evaluarActividades(playa, { mar, tiempo, avisos });
    // Si la playa no tiene actividades marcadas, se evalúa nadar (igual que en el perfil)
    const propias = actividadesDe(playa);
    const permitidas = new Set(propias.length ? propias : ["nadar"]);
    const recomendables = veredictos
      .filter((v) => permitidas.has(v.act) && v.estado !== "no")
      .sort((x, y) => (x.estado === "buena" ? 0 : 1) - (y.estado === "buena" ? 0 : 1));
    if (recomendables.length) {
      wrap.replaceChildren(...recomendables.map((v) => chip(v.act, v.estado, t(`estadoPlaya.${v.motivo}`))));
    } else {
      const noche = tiempo && !tiempo.deDia;
      const nota = el("span", "inline-flex items-center gap-1 text-[11px] font-medium text-gray-500");
      nota.append(
        icono(noche ? "fa-solid fa-moon text-[11px]" : "fa-solid fa-circle-info text-[11px]"),
        document.createTextNode(t(noche ? "estadoPlaya.tarjeta.deNoche" : "estadoPlaya.tarjeta.noRecomendada"))
      );
      wrap.replaceChildren(nota);
    }
  }
}
