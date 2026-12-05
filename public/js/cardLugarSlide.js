import { fotoPequena } from './carruselUtil.js';
// ✅ cardLugarSlide.js
// Tarjeta de lugar para carruseles (Descubre por Área, cerca de ti).
// Mismo estilo que las tarjetas del listado: foto con el nombre encima,
// y debajo etiquetas de categoría y precio. Todo el texto va con textContent.
import { t } from "./i18n.js";
import "./fotoGoogle.js";

const PLACEHOLDER_LUGAR =
  "https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/imgagenLugarNoDisponible.jpg";

const CATEGORIA = {
  "naturaleza y aventura": { corto: "Naturaleza", icono: "fa-solid fa-leaf" },
  "parques, plazas y paseos": { corto: "Parques y plazas", icono: "fa-solid fa-tree" },
  "museos y cultura": { corto: "Museos", icono: "fa-solid fa-landmark" },
  "monumentos y arte publico": { corto: "Monumentos", icono: "fa-solid fa-monument" },
  "historia y patrimonio": { corto: "Historia", icono: "fa-solid fa-chess-rook" },
  "sitios religiosos historicos": { corto: "Religioso", icono: "fa-solid fa-church" },
  "recreacion y deportes": { corto: "Recreación", icono: "fa-solid fa-person-running" },
  "rutas y experiencias": { corto: "Rutas", icono: "fa-solid fa-route" },
};

const ESTILO = {
  neutro: { fondo: "#f4f9fb", borde: "#d7edf3", texto: "#1e6f86" },
  buena: { fondo: "#ecf8ef", borde: "#22a05266", texto: "#166534" },
  precaucion: { fondo: "#fff6e8", borde: "#f59e0b66", texto: "#92400e" },
  gris: { fondo: "#f5f5f5", borde: "#e5e5e5", texto: "#6b7280" },
};

const norm = (v = "") =>
  String(v || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text != null) n.textContent = text;
  return n;
}

function icono(clase) {
  const i = el("i", clase);
  i.setAttribute("aria-hidden", "true");
  return i;
}

function etiqueta(texto, ico, estilo = "neutro") {
  const e = ESTILO[estilo] || ESTILO.neutro;
  const c = el("span", "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[13px] font-semibold leading-tight whitespace-nowrap shrink-0");
  c.style.background = e.fondo;
  c.style.borderColor = e.borde;
  c.style.color = e.texto;
  if (ico) c.appendChild(icono(`${ico} text-[12px]`));
  c.appendChild(document.createTextNode(texto));
  return c;
}

function etiquetaPrecio(lugar) {
  const msg = String(lugar?.fe_mensaje_admision || "").trim();
  const n = norm(msg);
  const sinConfirmar = n.includes("no confirmado") || n.includes("sin confirmar");
  if ((!msg && lugar?.gratis === true) || ((n.startsWith("gratis") || n.startsWith("sin costo")) && !sinConfirmar)) {
    return etiqueta("Gratis", "fa-solid fa-tag", "buena");
  }
  if (n.startsWith("gratis") || n.startsWith("sin costo")) return etiqueta("Gratis · sin confirmar", "fa-solid fa-tag", "precaucion");
  if (!msg || n.startsWith("precio no confirmado")) return etiqueta("Precio no confirmado", "fa-solid fa-tag", "gris");
  let corto = msg.split("·")[0].replace(/\s*\(.*$/, "").trim();
  if (/^(precio )?segun/.test(norm(corto))) corto = "Precio varía";
  else if (corto.length > 20) corto = "Ver precio";
  return etiqueta(corto, "fa-solid fa-tag", sinConfirmar ? "precaucion" : "neutro");
}

function buildNoImageOverlay() {
  const o = el("div", "playa-no-image-overlay absolute inset-0 flex flex-col items-center justify-center text-center text-white font-bold text-base leading-snug px-2 pointer-events-none");
  o.style.paddingBottom = "3.5rem";
  for (const clave of ["playa.noImageTitle", "playa.noImageSubtitle"]) {
    const s = el("span", null, t(clave));
    s.style.textShadow = "0 2px 4px rgba(0,0,0,0.85)";
    o.appendChild(s);
  }
  return o;
}

export function cardLugarSlide(lugar, opciones = {}) {
  const { id, nombre, municipio, imagen } = lugar;
  const { ocultarDistancia = false } = opciones;
  const tiempoTexto = lugar.tiempoTexto || "";
  const hasImagenValida = typeof imagen === "string" && imagen.trim() !== "" && !/imgagenLugarNoDisponible/i.test(imagen);
  const imagenURL = hasImagenValida ? imagen.trim() : PLACEHOLDER_LUGAR;

  const card = el("a", "block w-80 sm:w-96 shrink-0 rounded-2xl overflow-hidden bg-white relative my-[1px] shadow hover:shadow-lg transition no-underline");
  card.href = `perfilLugar.html?id=${id}`;

  // Foto con el nombre y el pueblo encima
  const foto = el("div", "w-full relative bg-gray-200 overflow-hidden");
  foto.style.height = "11rem";
  foto.dataset.lugarImageWrap = "";
  const img = el("img", "w-full h-full object-cover");
  img.alt = nombre || "";
  img.loading = "lazy";
  img.dataset.lugarImage = "";
  if (!hasImagenValida) img.dataset.gfoto = `l:${id}`;
  // Foto achicada (las de lugares a veces son de 1920px y pesan mucho en el celular).
  img.src = fotoPequena(imagenURL, 480);
  foto.appendChild(img);

  if (!hasImagenValida) foto.appendChild(buildNoImageOverlay());

  const sombra = el("div", "absolute inset-x-0 bottom-0 h-24 pointer-events-none");
  sombra.style.background = "linear-gradient(to top, rgba(0,0,0,.75), rgba(0,0,0,0))";
  sombra.style.zIndex = "2";
  foto.appendChild(sombra);

  const texto = el("div", "absolute inset-x-0 bottom-0 px-3 pb-2.5 text-left");
  texto.style.zIndex = "3";
  const h3 = el("h3", "text-white text-lg font-semibold leading-tight truncate", nombre || "");
  h3.style.textShadow = "0 1px 3px rgba(0,0,0,.6)";
  const lugarTxt = el("p", "flex items-center gap-1 text-white/90 text-sm font-medium");
  lugarTxt.style.textShadow = "0 1px 3px rgba(0,0,0,.6)";
  lugarTxt.append(icono("fas fa-map-pin"), document.createTextNode(municipio ?? ""));
  if (!ocultarDistancia && tiempoTexto) {
    lugarTxt.append(document.createTextNode(" · "), icono("fa-solid fa-car text-[12px]"), document.createTextNode(` ${tiempoTexto}`));
  }
  texto.append(h3, lugarTxt);
  foto.appendChild(texto);

  if (lugar.favorito) {
    const fav = el("div", "absolute top-2 right-2 w-8 h-8 bg-white rounded-full shadow flex items-center justify-center");
    fav.style.zIndex = "3";
    fav.appendChild(icono("fas fa-heart text-red-600 text-sm"));
    foto.appendChild(fav);
  }
  card.appendChild(foto);

  // Etiquetas: categoría y precio (una sola línea)
  const fila = el("div", "flex flex-nowrap items-center gap-1.5 px-3 py-2.5 overflow-hidden");
  const cat = CATEGORIA[norm(lugar.categoria_principal || (lugar.categorias || [])[0] || "")];
  if (cat) fila.appendChild(etiqueta(cat.corto, cat.icono));
  fila.appendChild(etiquetaPrecio(lugar));
  card.appendChild(fila);

  img.addEventListener("error", () => {
    if (img.src !== PLACEHOLDER_LUGAR) img.src = PLACEHOLDER_LUGAR;
    if (!foto.querySelector(".playa-no-image-overlay")) foto.insertBefore(buildNoImageOverlay(), sombra);
  });

  return card;
}
