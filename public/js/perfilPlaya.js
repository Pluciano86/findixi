// public/js/perfilPlaya.js
import { supabase } from "../shared/supabaseClient.js";
import { requireAuth } from "./authGuard.js";
import { calcularTiemposParaLista } from "./calcularTiemposParaLista.js";
import { formatTiempo } from "../shared/osrmClient.js";
import { getLang, t } from "./i18n.js";
import { getPlayaI18n } from "../shared/playaI18n.js";
import { renderFichaPlaya } from "./fichaPlaya.js";
import { renderEstadoPlaya } from "./estadoPlaya.js";
import { usarFotoGoogle } from "./fotoGoogle.js";
import { montarCarruselPortada } from "./carruselPortada.js";

let usuarioId = null;
let playaFavorita = false;
let playaActual = null;
const PLAYA_PLACEHOLDER =
  "https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/imgPlayaNoDisponible.jpg";

// Loader
function mostrarLoader() {
  document.getElementById("loader")?.classList.remove("hidden");
}
function ocultarLoader() {
  document.getElementById("loader")?.classList.add("hidden");
}

// ID por querystring
function obtenerIdPlaya() {
  const params = new URLSearchParams(window.location.search);
  return params.get("id");
}

// Obtener coordenadas del usuario
function obtenerCoordenadasUsuario() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
    );
  });
}

function actualizarFavoritoPlayaUI(icono, texto) {
  if (!icono || !texto) return;
  if (playaFavorita) {
    icono.className = "fas fa-heart text-xl text-red-500 animate-bounce";
    texto.textContent = t("perfilPlaya.enFavoritos");
  } else {
    icono.className = "far fa-heart text-xl";
    texto.textContent = t("perfilPlaya.btnFavorito");
  }
}

function traducirCosta(costa) {
  const normalized = String(costa || '').trim().toLowerCase();
  const map = {
    'sur': t('playas.costaSur'),
    'este': t('playas.costaEste'),
    'metro': t('playas.costaMetro'),
    'norte': t('playas.costaNorte'),
    'oeste': t('playas.costaOeste'),
    'islas municipio': t('playas.costaIslas'),
    'islas': t('playas.costaIslas')
  };
  return map[normalized] || costa;
}

// La ficha (con descripción y cómo llegar) se pinta en español y, si el idioma es otro,
// se vuelve a pintar con la traducción en cuanto llega.
async function renderDescripcionAcceso() {
  if (!playaActual) return;
  const contenedor = document.getElementById("fichaPlaya");
  renderFichaPlaya(contenedor, playaActual);
  const lang = getLang();
  if (!lang || lang === "es") return;
  const playa = playaActual;
  const traducido = await getPlayaI18n(playa.id, lang);
  if (traducido && playaActual === playa && getLang() === lang) {
    renderFichaPlaya(contenedor, playa, traducido);
  }
}

// La imagen "no disponible" trae el logo de Findixi abajo: se sube un poco
// para que la tarjeta del nombre (que se monta sobre la foto) no lo tape.
function ajustarImagenSinFoto(img, sinFoto) {
  if (!img) return;
  img.style.height = sinFoto ? "calc(100% - 2rem)" : "";
  if (img.parentElement) img.parentElement.style.background = sinFoto ? "#fff" : "";
}

function ensureNoImageText(container, mostrar) {
  if (!container) return;
  let overlay = container.querySelector(".playa-no-image-text");
  if (!mostrar) {
    overlay?.remove();
    return;
  }
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.className =
      "playa-no-image-text absolute inset-0 flex flex-col items-center justify-center text-center text-white font-semibold text-2xl leading-tight";
    overlay.innerHTML = `
      <span style="text-shadow: 0 2px 4px rgba(0,0,0,0.85);">${t("playa.noImageTitle")}</span>
      <span style="text-shadow: 0 2px 4px rgba(0,0,0,0.85);">${t("playa.noImageSubtitle")}</span>
    `;
    container.appendChild(overlay);
  } else {
    const spans = overlay.querySelectorAll("span");
    if (spans[0]) spans[0].textContent = t("playa.noImageTitle");
    if (spans[1]) spans[1].textContent = t("playa.noImageSubtitle");
  }
}


async function sincronizarFavoritoPlaya(idPlaya) {
  if (!usuarioId) {
    playaFavorita = false;
    return;
  }
  const { data, error } = await supabase
    .from("favoritosPlayas")
    .select("id")
    .eq("idusuario", usuarioId)
    .eq("idplaya", idPlaya)
    .maybeSingle();
  if (error) {
    console.error("Error verificando favorito de playa:", error);
    return;
  }
  playaFavorita = !!data;
}

async function inicializarFavoritoPlaya(idPlaya) {
  const btnFavorito = document.getElementById("btnFavoritoPlaya");
  if (!btnFavorito || !idPlaya) return;

  const icono = btnFavorito.querySelector("i");
  const texto = btnFavorito.querySelector("span");

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.id) {
      usuarioId = user.id;
      await sincronizarFavoritoPlaya(idPlaya);
    }
  } catch (error) {
    console.warn("⚠️ No se pudo obtener el usuario actual:", error?.message);
  }
  actualizarFavoritoPlayaUI(icono, texto);

  btnFavorito.addEventListener("click", async () => {
    if (!usuarioId) {
      try {
        const authUser = await requireAuth("favoriteBeach");
        if (!authUser?.id) return;
        usuarioId = authUser.id;
        await sincronizarFavoritoPlaya(idPlaya);
        actualizarFavoritoPlayaUI(icono, texto);
      } catch {
        return;
      }
    }

    if (playaFavorita) {
      console.log("Eliminando de favoritosPlayas");
      const { error } = await supabase
        .from("favoritosPlayas")
        .delete()
        .eq("idusuario", usuarioId)
        .eq("idplaya", idPlaya);
      if (!error) {
        playaFavorita = false;
        actualizarFavoritoPlayaUI(icono, texto);
      } else {
        console.error("Error eliminando favorito de playa:", error);
      }
    } else {
      console.log("Insertando en favoritosPlayas");
      const { error } = await supabase
        .from("favoritosPlayas")
        .insert([{ idusuario: usuarioId, idplaya: idPlaya }]);
      if (!error) {
        playaFavorita = true;
        actualizarFavoritoPlayaUI(icono, texto);
      } else {
        console.error("Error insertando favorito de playa:", error);
        alert("No se pudo añadir esta playa a tus favoritos.");
      }
    }
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  const idPlaya = obtenerIdPlaya();
  if (!idPlaya) return console.error("No se encontró el ID de la playa");

  mostrarLoader();

  try {
    const { data, error } = await supabase
      .from("playas")
      .select("*")
      .eq("id", idPlaya)
      .single();

    if (error) throw error;
    if (!data) throw new Error("No se encontró la playa");
    playaActual = data;

    // === Así está la playa ahora (resumen en vivo; no se espera para seguir cargando) ===
    renderEstadoPlaya(document.getElementById("estadoPlaya"), data);

    // === Imagen principal ===
    const imagenPlayaEl = document.getElementById("imagenPlaya");
    if (imagenPlayaEl) {
      const tieneImagen = Boolean(data.imagen?.trim());
      imagenPlayaEl.src = tieneImagen ? data.imagen.trim() : PLAYA_PLACEHOLDER;
      imagenPlayaEl.alt = `Imagen de ${data.nombre}`;
      ensureNoImageText(imagenPlayaEl.parentElement, !tieneImagen);
      ajustarImagenSinFoto(imagenPlayaEl, !tieneImagen);
      imagenPlayaEl.onerror = () => {
        ajustarImagenSinFoto(imagenPlayaEl, true);
        imagenPlayaEl.src = PLAYA_PLACEHOLDER;
        ensureNoImageText(imagenPlayaEl.parentElement, true);
      };
      mostrarCreditoFoto(imagenPlayaEl.parentElement, tieneImagen ? data : null);
      // Más de una foto (Discover): la portada pasa a ser un carrusel. No se espera por esto.
      if (tieneImagen) montarFotosPlaya(imagenPlayaEl, data);
      if (!tieneImagen) {
        // Sin foto propia: se intenta la de Google (con el crédito de su autor).
        imagenPlayaEl.dataset.gcreditoAbajo = "40";
        imagenPlayaEl.addEventListener("gfoto:ok", () => {
          ajustarImagenSinFoto(imagenPlayaEl, false);
          ensureNoImageText(imagenPlayaEl.parentElement, false);
        }, { once: true });
        usarFotoGoogle(imagenPlayaEl, "p", data.id, 1000);
      }
    }

    // === Nombre, municipio y costa ===
    document.getElementById("nombrePlaya").textContent =
      data.nombre || "Playa sin nombre";
    const municipioText = data.municipio ? data.municipio : "";
    const costaText = data.costa
      ? t("playas.costaPrefix", { valor: traducirCosta(data.costa) })
      : "";
    document.getElementById("municipioPlaya").textContent =
      municipioText && costaText
        ? `${municipioText} – ${costaText}`
        : municipioText || costaText;

    // === Dirección ===
const direccionSpan = document.getElementById("direccionPlaya");
if (direccionSpan) {
  const direccion = data.direccion?.trim();
  direccionSpan.textContent = direccion || "";
  // Si no hay dirección, escondemos la línea en vez de mostrar "no disponible"
  document.getElementById("direccionComercio")?.classList.toggle("hidden", !direccion);
}

    await renderDescripcionAcceso();


    // === Distancia y tiempo en vehículo ===
    // No se espera por la ubicación (puede tardar o la persona no la da):
    // el resto de la página sigue cargando y, si no hay ubicación, se quita el "Calculando...".
    (async () => {
      const tiempoVehiculoEl = document.getElementById("tiempoVehiculo");
      const coordsUsuario = await obtenerCoordenadasUsuario();
      if (!coordsUsuario || !data.latitud || !data.longitud) {
        if (tiempoVehiculoEl) tiempoVehiculoEl.classList.add("hidden");
        return;
      }
      const lista = [data];
      await calcularTiemposParaLista(lista, coordsUsuario);
      const minutosCrudos = lista[0]?.minutosCrudos;
      const tiempo = Number.isFinite(minutosCrudos)
        ? formatTiempo(minutosCrudos * 60)
        : (lista[0]?.tiempoTexto || t("area.noDisponible"));
      playaActual.minutosCrudos = minutosCrudos;
      playaActual.tiempoTexto = tiempo;
      if (tiempoVehiculoEl) {
        tiempoVehiculoEl.classList.remove("hidden");
        tiempoVehiculoEl.innerHTML = `<i class="fas fa-car"></i> ${tiempo}`;
      }
    })();

    // === Botones de navegación ===
    if (data.latitud && data.longitud) {
      const lat = data.latitud;
      const lon = data.longitud;
      document.getElementById(
        "btnGoogleMaps"
      ).href = `https://www.google.com/maps?q=${lat},${lon}`;
      document.getElementById(
        "btnWaze"
      ).href = `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;
    }

    await inicializarFavoritoPlaya(idPlaya);
  } catch (err) {
    console.error("Error al cargar la playa:", err.message);
  } finally {
    ocultarLoader();
  }
});

window.addEventListener("lang:changed", () => {
  const imagenPlayaEl = document.getElementById("imagenPlaya");
  const container = imagenPlayaEl?.parentElement;
  if (container?.querySelector(".playa-no-image-text")) {
    ensureNoImageText(container, true);
  }

  const favoritoTexto = document.querySelector("#btnFavoritoPlaya span");
  if (favoritoTexto) {
    favoritoTexto.textContent = playaFavorita
      ? t("perfilPlaya.enFavoritos")
      : t("perfilPlaya.btnFavorito");
  }

  if (playaActual) {
    const municipioText = playaActual.municipio ? playaActual.municipio : "";
    const costaText = playaActual.costa
      ? t("playas.costaPrefix", { valor: traducirCosta(playaActual.costa) })
      : "";
    const municipioEl = document.getElementById("municipioPlaya");
    if (municipioEl) {
      municipioEl.textContent =
        municipioText && costaText
          ? `${municipioText} – ${costaText}`
          : municipioText || costaText;
    }

  }

  if (playaActual) {
    const tiempoVehiculoEl = document.getElementById("tiempoVehiculo");
    if (tiempoVehiculoEl) {
      const minutos = playaActual.minutosCrudos;
      const tiempoTexto = Number.isFinite(minutos)
        ? formatTiempo(minutos * 60)
        : t("area.noDisponible");
      tiempoVehiculoEl.innerHTML = `<i class="fas fa-car"></i> ${tiempoTexto}`;
    }
  }

  renderDescripcionAcceso();
});

// Fotos de la playa en carrusel: la portada primero y luego las de Discover en su orden.
// Solo se usan las fotos con fuente conocida (no las viejas de origen dudoso).
async function montarFotosPlaya(imagenPlayaEl, playa) {
  try {
    const { data: filas, error } = await supabase
      .from("imagenesPlayas")
      .select("imagen, fuente")
      .eq("idPlaya", playa.id)
      .not("fuente", "is", null)
      .order("id", { ascending: true });
    if (error) throw error;
    const portada = playa.imagen.trim();
    const esCommons = /^https:\/\/(commons\.wikimedia\.org|www\.flickr\.com)\//.test(playa.imagen_fuente || "");
    const fotos = [{ url: portada, credito: playa.imagen_credito || "", enlace: esCommons ? playa.imagen_fuente : "" }];
    for (const f of filas || []) {
      if (!f?.imagen || f.imagen === portada) continue;
      fotos.push({ url: f.imagen, credito: f.fuente === "Discover Puerto Rico" ? "Foto: Discover Puerto Rico" : "" });
    }
    if (fotos.length < 2) return;
    const seccion = imagenPlayaEl.parentElement;
    const montado = montarCarruselPortada(seccion, fotos, { titulo: playa.nombre || "", alt: `Imagen de ${playa.nombre || "la playa"}`, abajo: 42 });
    if (!montado) return;
    seccion.querySelector(".foto-credito")?.remove();
    imagenPlayaEl.style.visibility = "hidden";
  } catch (e) {
    console.warn("Carrusel de fotos de la playa:", e?.message || e);
  }
}

// Crédito de la foto (licencias Creative Commons piden mencionar al autor)
function mostrarCreditoFoto(container, playa) {
  if (!container) return;
  container.querySelector('.foto-credito')?.remove();
  const texto = playa?.imagen_credito?.trim();
  if (!texto) return;
  if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
  const el = document.createElement(/^https:\/\/(commons\.wikimedia\.org|www\.flickr\.com)\//.test(playa.imagen_fuente || '') ? 'a' : 'span');
  el.className = 'foto-credito';
  el.textContent = texto;
  if (el.tagName === 'A') { el.href = playa.imagen_fuente; el.target = '_blank'; el.rel = 'noopener'; }
  el.style.cssText = 'position:absolute;right:6px;bottom:40px;max-width:90%;padding:2px 6px;border-radius:4px;background:rgba(0,0,0,.45);color:#fff;font-size:10px;line-height:1.3;text-decoration:none;z-index:2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  container.appendChild(el);
}
