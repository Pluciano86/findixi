import { supabase } from '../shared/supabaseClient.js';
import { requireAuth } from './authGuard.js';
import { calcularTiemposParaLista } from './calcularTiemposParaLista.js';
import { mostrarCercanosComida } from './cercanosComida.js';
import { mostrarPlayasCercanas } from './playasCercanas.js';
import { mostrarLugaresCercanos } from './lugaresCercanos.js';
import { cargarGaleriaLugar } from './galeriaLugar.js';
import { renderReportesLugar } from './reportesLugar.js';
import { renderHorariosLugar } from './horariosLugar.js';

const params = new URLSearchParams(window.location.search);
const idLugar = params.get('id');

const loader = document.getElementById('loader');
const nombreEl = document.getElementById('nombreLugar');
const categoriasEl = document.getElementById('categoriaLugar');
const precioEl = document.getElementById('precioEntrada');
const direccionEl = document.getElementById('textoDireccionLugar');
const tiempoEl = document.getElementById('tiempoVehiculo');
const btnFavorito = document.getElementById('btnFavorito');
const estadoHorarioIcono = document.querySelector('#estadoHorarioContainer i');
const estadoHorarioTexto = document.querySelector('#estadoHorarioContainer p');
const fuenteDatosLugarEl = document.getElementById('fuenteDatosLugar');
const verificacionDatosLugarEl = document.getElementById('verificacionDatosLugar');
const creditoImagenLugarEl = document.getElementById('creditoImagenLugar');
const btnSugerirCambioLugar = document.getElementById('btnSugerirCambioLugar');
const modalSugerenciaLugar = document.getElementById('modalSugerenciaLugar');
const formSugerenciaLugar = document.getElementById('formSugerenciaLugar');
const btnCerrarSugerenciaLugar = document.getElementById('btnCerrarSugerenciaLugar');
const btnCancelarSugerenciaLugar = document.getElementById('btnCancelarSugerenciaLugar');
const btnEnviarSugerenciaLugar = document.getElementById('btnEnviarSugerenciaLugar');
const sugerenciaLugarEstado = document.getElementById('sugerenciaLugarEstado');

const sugerenciaCategoriaEl = document.getElementById('sugerenciaCategoria');
const sugerenciaValorActualEl = document.getElementById('sugerenciaValorActual');
const sugerenciaValorSugeridoEl = document.getElementById('sugerenciaValorSugerido');
const sugerenciaComentarioEl = document.getElementById('sugerenciaComentario');
const sugerenciaNombreContactoEl = document.getElementById('sugerenciaNombreContacto');
const sugerenciaEmailContactoEl = document.getElementById('sugerenciaEmailContacto');
const sugerenciaTelefonoContactoEl = document.getElementById('sugerenciaTelefonoContacto');

let usuarioId = null;
let lugarFavorito = false;
let lugarActual = null;
let sugerenciaEnviando = false;

function mostrarLoader() {
  loader?.classList.remove('hidden');
  loader?.classList.add('flex');
}

function ocultarLoader() {
  loader?.classList.add('hidden');
  loader?.classList.remove('flex');
}

function mostrarEstadoSugerencia(texto, tipo = 'info') {
  if (!sugerenciaLugarEstado) return;
  const colors = {
    info: 'text-gray-700',
    error: 'text-red-600',
    success: 'text-emerald-600',
  };
  sugerenciaLugarEstado.className = `text-sm ${colors[tipo] || colors.info}`;
  sugerenciaLugarEstado.textContent = texto;
  sugerenciaLugarEstado.classList.remove('hidden');
}

function limpiarEstadoSugerencia() {
  if (!sugerenciaLugarEstado) return;
  sugerenciaLugarEstado.textContent = '';
  sugerenciaLugarEstado.classList.add('hidden');
}

function abrirModalSugerencia() {
  if (!modalSugerenciaLugar || !lugarActual?.id) return;
  limpiarEstadoSugerencia();
  modalSugerenciaLugar.classList.remove('hidden');
  modalSugerenciaLugar.classList.add('flex');
  document.getElementById('bodyLugar')?.classList.add('overflow-hidden');
}

function cerrarModalSugerencia() {
  if (!modalSugerenciaLugar) return;
  modalSugerenciaLugar.classList.add('hidden');
  modalSugerenciaLugar.classList.remove('flex');
  document.getElementById('bodyLugar')?.classList.remove('overflow-hidden');
}

function validarEmailOpcional(email) {
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function enviarSugerenciaLugar(event) {
  event.preventDefault();
  if (sugerenciaEnviando) return;
  if (!lugarActual?.id) {
    mostrarEstadoSugerencia('No pudimos identificar este lugar para guardar la sugerencia.', 'error');
    return;
  }

  const categoria = String(sugerenciaCategoriaEl?.value || 'otro').trim() || 'otro';
  const valorActual = String(sugerenciaValorActualEl?.value || '').trim();
  const valorSugerido = String(sugerenciaValorSugeridoEl?.value || '').trim();
  const comentario = String(sugerenciaComentarioEl?.value || '').trim();
  const nombreContacto = String(sugerenciaNombreContactoEl?.value || '').trim();
  const emailContacto = String(sugerenciaEmailContactoEl?.value || '').trim().toLowerCase();
  const telefonoContacto = String(sugerenciaTelefonoContactoEl?.value || '').trim();

  if (comentario.length < 8) {
    mostrarEstadoSugerencia('Escribe más detalle en el comentario (mínimo 8 caracteres).', 'error');
    return;
  }
  if (!validarEmailOpcional(emailContacto)) {
    mostrarEstadoSugerencia('El email no parece válido.', 'error');
    return;
  }

  sugerenciaEnviando = true;
  if (btnEnviarSugerenciaLugar) {
    btnEnviarSugerenciaLugar.disabled = true;
    btnEnviarSugerenciaLugar.classList.add('opacity-60', 'cursor-not-allowed');
  }
  mostrarEstadoSugerencia('Enviando sugerencia...', 'info');

  let authUserId = null;
  try {
    const { data } = await supabase.auth.getUser();
    authUserId = data?.user?.id || null;
  } catch {
    authUserId = null;
  }

  const payload = {
    id_lugar: lugarActual.id,
    nombre_lugar: lugarActual.nombre || null,
    categoria_sugerencia: categoria,
    campo: categoria,
    valor_actual: valorActual || null,
    valor_sugerido: valorSugerido || null,
    comentario,
    nombre_contacto: nombreContacto || null,
    email_contacto: emailContacto || null,
    telefono_contacto: telefonoContacto || null,
    fuente: 'perfilLugar',
    user_id: authUserId,
    metadata: {
      perfil_url: window.location.href,
      municipio: lugarActual.municipio || null,
    },
  };

  const { error } = await supabase
    .from('sugerencias_cambios_lugares')
    .insert([payload]);

  sugerenciaEnviando = false;
  if (btnEnviarSugerenciaLugar) {
    btnEnviarSugerenciaLugar.disabled = false;
    btnEnviarSugerenciaLugar.classList.remove('opacity-60', 'cursor-not-allowed');
  }

  if (error) {
    console.error('Error enviando sugerencia de lugar:', error);
    mostrarEstadoSugerencia('No pudimos guardar la sugerencia. Inténtalo de nuevo.', 'error');
    return;
  }

  mostrarEstadoSugerencia('Gracias. Tu sugerencia fue enviada correctamente.', 'success');
  formSugerenciaLugar?.reset();
  setTimeout(() => {
    cerrarModalSugerencia();
    limpiarEstadoSugerencia();
  }, 1200);
}

function inicializarSugerenciasLugar() {
  if (!btnSugerirCambioLugar || !modalSugerenciaLugar || !formSugerenciaLugar) return;

  btnSugerirCambioLugar.addEventListener('click', abrirModalSugerencia);
  btnCerrarSugerenciaLugar?.addEventListener('click', cerrarModalSugerencia);
  btnCancelarSugerenciaLugar?.addEventListener('click', cerrarModalSugerencia);
  formSugerenciaLugar.addEventListener('submit', enviarSugerenciaLugar);

  modalSugerenciaLugar.addEventListener('click', (event) => {
    if (event.target === modalSugerenciaLugar) cerrarModalSugerencia();
  });
}

function actualizarDescripcion(nombre, descripcion) {
  const descripcionEl = document.getElementById('descripcionTexto');
  if (!descripcionEl) return;
  // Completa (sin "Ver toda la información"), como en el perfil de playas
  const texto = (descripcion || '').trim() || 'Descripción no disponible.';
  descripcionEl.textContent = texto;
  descripcionEl.classList.toggle('text-gray-500', !(descripcion || '').trim());
}

function pareceTextoEnIngles(texto = '') {
  const normalized = String(texto || '').toLowerCase();
  if (!normalized) return false;
  const pistas = [
    ' this ',
    ' and ',
    ' with ',
    ' open ',
    ' closed ',
    ' place ',
    ' located ',
    ' rating ',
    ' reviews ',
  ];
  const hits = pistas.reduce((acc, token) => acc + (normalized.includes(token) ? 1 : 0), 0);
  return hits >= 2;
}

async function traducirTextoAlEspanol(texto = '') {
  const content = String(texto || '').trim();
  if (!content) return '';
  if (!pareceTextoEnIngles(content)) return content;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=${encodeURIComponent(content)}`;
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return content;
    const data = await response.json();
    const traducido = Array.isArray(data?.[0]) ? data[0].map((chunk) => chunk?.[0] || '').join('') : '';
    return traducido?.trim() || content;
  } catch (error) {
    console.warn('⚠️ No se pudo traducir la descripción automáticamente:', error?.message || error);
    return content;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function obtenerCoordenadasUsuario() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  });
}

function aplicarColoresLugar(colorPrimario, colorSecundario) {
  if (!colorPrimario && !colorSecundario) return;
  const root = document.documentElement;
  if (colorPrimario) root.style.setProperty('--lugar-color-primario', colorPrimario);
  if (colorSecundario) root.style.setProperty('--lugar-color-secundario', colorSecundario);
}

function mensajeAdmisionLugar(lugar) {
  const mensaje = String(lugar?.fe_mensaje_admision || '').trim();
  if (mensaje) return mensaje;
  const esGratis = [true, 'true', 1, '1'].includes(lugar?.gratis);
  if (esGratis) return 'GRATIS';
  const raw = String(lugar?.precioEntrada || '').trim();
  if (!raw) return 'Precio no confirmado · Confirma antes de ir';
  const monto = Number(raw.replace(/[^0-9.-]/g, ''));
  if (Number.isFinite(monto) && monto > 0) {
    return monto.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  }
  if (Number.isFinite(monto)) return 'Precio no confirmado · Confirma antes de ir';
  return raw;
}

// "$15 general, $12 residentes con ID, $5 niños, estudiantes y 65+" → [{monto:15, etiqueta:'General'}, …]
function preciosDesdeTexto(texto = '') {
  const limpio = String(texto || '').replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  if (!/\$\s?\d/.test(limpio)) return [];
  const trozos = limpio.split(/[,;]\s*(?=[^,;]*\$\s?\d)/);
  const out = [];
  for (const t of trozos) {
    const m = t.match(/\$\s?(\d+(?:\.\d+)?)/);
    if (!m) continue;
    let etiqueta = t.replace(m[0], ' ').replace(/\s+/g, ' ').replace(/^[\s,;:–-]+|[\s,;:–-]+$/g, '').trim();
    etiqueta = etiqueta.charAt(0).toUpperCase() + etiqueta.slice(1);
    out.push({ monto: Number(m[1]), etiqueta });
  }
  return out;
}

const dinero = (n) => `$${Number(n).toFixed(2)}`;

function renderAdmisionLugar(lugar) {
  if (!precioEl) return;
  const nota = document.getElementById('precioNota');
  const bloque = document.getElementById('bloquePrecios');
  const lista = document.getElementById('listaPrecios');
  const fuente = String(lugar?.fe_mensaje_admision || lugar?.precioEntrada || '').trim();
  const [principalTxt, ...restoTxt] = fuente.split(' · ');
  const esGratis = [true, 'true', 1, '1'].includes(lugar?.gratis) || /^gratis/i.test(principalTxt);
  const sinConfirmar = /no confirmad|inferid|no identificad/i.test(fuente) || /referencia|inferid/i.test(lugar?.certeza_admision || '');
  const precios = esGratis ? [] : preciosDesdeTexto(principalTxt);

  let grande = 'Por confirmar';
  let color = 'text-gray-500';
  if (esGratis) { grande = 'Gratis'; color = 'text-green-600'; }
  else if (precios.length === 1) { grande = dinero(precios[0].monto); color = 'text-gray-800'; }
  else if (precios.length > 1) { grande = `Desde ${dinero(Math.min(...precios.map((p) => p.monto)))}`; color = 'text-gray-800'; }
  precioEl.className = `text-lg font-bold leading-tight ${color}`;
  precioEl.textContent = grande;

  // Nota pequeña: para un solo precio, a quién aplica; y si no está confirmado
  const notas = [];
  if (precios.length === 1 && precios[0].etiqueta && !/^general$/i.test(precios[0].etiqueta)) notas.push(precios[0].etiqueta);
  if (precios.length > 1) notas.push('Ver precios abajo');
  if (sinConfirmar && grande !== 'Por confirmar') notas.push('Sin confirmar');
  if (!esGratis && !precios.length) notas.push('Confirma antes de ir');
  restoTxt.map((x) => x.trim()).filter((x) => x && !/^verificad|no confirmad|inferid/i.test(x)).forEach((x) => notas.push(x));
  if (nota) { nota.textContent = notas.join(' · '); nota.classList.toggle('hidden', !notas.length); }

  // Lista de precios abajo cuando hay más de uno
  if (bloque && lista) {
    if (precios.length > 1) {
      lista.innerHTML = precios.map((p) => `
        <div class="flex items-center justify-between gap-3 px-3 py-2 text-[16px] border-b border-gray-100 last:border-0">
          <span class="text-[#424242]">${(p.etiqueta || 'Entrada').replace(/[<>&]/g, '')}</span>
          <span class="font-semibold text-gray-800">${dinero(p.monto)}</span>
        </div>`).join('') + (sinConfirmar ? '<p class="text-xs text-gray-500 text-center mt-2">Precios sin confirmar · Confirma antes de ir</p>' : '');
      bloque.classList.remove('hidden');
    } else {
      lista.innerHTML = '';
      bloque.classList.add('hidden');
    }
  }
}

function renderFuenteLugar(lugar) {
  if (!fuenteDatosLugarEl) return;
  fuenteDatosLugarEl.replaceChildren();

  const tipo = String(lugar?.fuente_tipo || '').toLowerCase();
  const fuente = String(lugar?.fuente_principal || '').trim();
  const esMunicipal = tipo.includes('municipal');
  const prefijo = esMunicipal && lugar?.fuente_aprobada
    ? 'Fuente oficial municipal'
    : fuente
      ? 'Fuente de información'
      : 'Información heredada; pendiente de verificación';

  fuenteDatosLugarEl.append(document.createTextNode(prefijo));
  if (fuente) {
    let urlValida = false;
    try {
      const url = new URL(fuente);
      urlValida = url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
      urlValida = false;
    }
    if (urlValida) {
      const enlace = document.createElement('a');
      enlace.href = fuente;
      enlace.target = '_blank';
      enlace.rel = 'noopener noreferrer';
      enlace.className = 'ml-1 underline font-medium';
      enlace.textContent = fuente.includes('visitponce.com') ? 'Visit Ponce' : 'Ver fuente';
      fuenteDatosLugarEl.append(document.createTextNode(': '), enlace);
    }
  }
  if (lugar?.fecha_consulta) {
    fuenteDatosLugarEl.append(document.createTextNode(` · consultada ${lugar.fecha_consulta}`));
  }

  if (verificacionDatosLugarEl) {
    const estados = {
      verificado_fuente_aprobada: 'Información verificada con una fuente aprobada',
      parcial: 'Información parcialmente verificada',
      no_verificado: 'Información no confirmada',
    };
    const estado = estados[lugar?.verification_status] || 'Nivel de verificación no identificado';
    verificacionDatosLugarEl.textContent = estado;
  }

  if (creditoImagenLugarEl) {
    const credito = String(lugar?.imagen_credito || '').trim();
    const fuenteImagen = String(lugar?.imagen_fuente || '').trim();
    creditoImagenLugarEl.replaceChildren();
    if (credito) creditoImagenLugarEl.append(document.createTextNode(`Crédito de imagen: ${credito}`));
    if (fuenteImagen) {
      let urlImagenValida = false;
      try {
        const url = new URL(fuenteImagen);
        urlImagenValida = url.protocol === 'https:' || url.protocol === 'http:';
      } catch {
        urlImagenValida = false;
      }
      if (urlImagenValida) {
        const enlaceImagen = document.createElement('a');
        enlaceImagen.href = fuenteImagen;
        enlaceImagen.target = '_blank';
        enlaceImagen.rel = 'noopener noreferrer';
        enlaceImagen.className = 'underline font-medium';
        enlaceImagen.textContent = 'Ver fuente de la imagen';
        if (credito) creditoImagenLugarEl.append(document.createTextNode(' · '));
        creditoImagenLugarEl.appendChild(enlaceImagen);
      } else if (!credito) {
        creditoImagenLugarEl.textContent = `Fuente de imagen: ${fuenteImagen}`;
      }
    }
    creditoImagenLugarEl.classList.toggle('hidden', !credito && !fuenteImagen);
  }
}

// Crédito de la foto encima de la imagen, como en playas
function mostrarCreditoFotoLugar(lugar) {
  const chip = document.getElementById('creditoFotoLugar');
  if (!chip) return;
  const credito = String(lugar?.imagen_credito || '').trim();
  const tieneFoto = typeof lugar?.imagen === 'string' && lugar.imagen.trim() && !/imgagenLugarNoDisponible/i.test(lugar.imagen);
  if (!credito || !tieneFoto) {
    chip.classList.add('hidden');
    return;
  }
  chip.textContent = `Foto: ${credito}`;
  chip.title = chip.textContent;
  chip.classList.remove('hidden');
}

async function sincronizarFavoritoLugar(lugarId) {
  if (!usuarioId) {
    lugarFavorito = false;
    return;
  }
  const { data, error } = await supabase
    .from('favoritosLugares')
    .select('id')
    .eq('idusuario', usuarioId)
    .eq('idlugar', lugarId)
    .maybeSingle();
  if (error) {
    console.error('Error verificando favorito:', error);
    return;
  }
  lugarFavorito = !!data;
}

async function inicializarFavorito(lugarId) {
  if (!btnFavorito || !lugarId) return;
  const icono = btnFavorito.querySelector('i');
  const texto = btnFavorito.querySelector('span');

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.id) {
      usuarioId = user.id;
      await sincronizarFavoritoLugar(lugarId);
    }
  } catch (error) {
    console.warn('⚠️ No se pudo obtener el usuario actual:', error?.message);
  }
  actualizarFavoritoUI(icono, texto);

  btnFavorito.addEventListener('click', async () => {
    if (!usuarioId) {
      try {
        const authUser = await requireAuth('favoritePlace');
        if (!authUser?.id) return;
        usuarioId = authUser.id;
        await sincronizarFavoritoLugar(lugarId);
        actualizarFavoritoUI(icono, texto);
      } catch {
        return;
      }
    }

    if (lugarFavorito) {
      console.log('Eliminando de favoritosLugares');
      const { error } = await supabase
        .from('favoritosLugares')
        .delete()
        .eq('idusuario', usuarioId)
        .eq('idlugar', lugarId);
      if (!error) {
        lugarFavorito = false;
        actualizarFavoritoUI(icono, texto);
      } else {
        console.error('❌ Error eliminando favorito:', error);
      }
    } else {
      console.log('Insertando en favoritosLugares');
      const { error } = await supabase
        .from('favoritosLugares')
        .insert([{ idusuario: usuarioId, idlugar: lugarId }]);
      if (!error) {
        lugarFavorito = true;
        actualizarFavoritoUI(icono, texto);
      } else {
        console.error('❌ Error añadiendo favorito:', error);
        alert('Hubo un problema al añadir este lugar a favoritos.');
      }
    }
  });
}

function actualizarFavoritoUI(icono, texto) {
  if (!icono || !texto) return;
  if (lugarFavorito) {
    icono.className = 'fas fa-heart text-xl text-red-500 transition-all duration-300 ease-in-out';
    texto.textContent = 'En favoritos';
  } else {
    icono.className = 'far fa-heart text-xl transition-all duration-300 ease-in-out';
    texto.textContent = 'Añadir a favoritos';
  }
}

async function cargarCategoriasLugar(idLugar) {
  const { data, error } = await supabase
    .from('lugarCategoria')
    .select(`
      categoria:categoriaLugares (
        nombre
      )
    `)
    .eq('idLugar', idLugar);

  if (error) {
    console.error('Error cargando categorías del lugar:', error);
    return [];
  }

  return (data || [])
    .map((item) => item.categoria?.nombre)
    .filter(Boolean);
}

function renderCategorias(categorias = [], municipio = '') {
  if (!categoriasEl) return;
  // "Categoría – Municipio", como "Guánica – Costa Sur" en playas
  const partes = [categorias[0], municipio].map((v) => String(v || '').trim()).filter(Boolean);
  categoriasEl.textContent = partes.join(' – ');
  categoriasEl.classList.toggle('hidden', !partes.length);
}

async function cargarPerfilLugar() {
  if (!idLugar) {
    console.error('No se recibió un ID de lugar.');
    return;
  }

  mostrarLoader();

  try {
    const { data: lugar, error } = await supabase
  .from('LugaresTuristicos')
  .select(`
  id,
  nombre,
  municipio,
  direccion,
  descripcion,
  telefono,
  facebook,
  instagram,
  tiktok,
  web,
  imagen,
  latitud,
  longitud,
  abiertoSiempre,
  gratis,
  precioEntrada,
  cerradoTemporalmente,
  categoria_principal,
  subcategoria,
  categorias_secundarias,
  certeza_admision,
  certeza_horario,
  horario_semanal,
  estado_operativo,
  certeza_estado,
  fuente_principal,
  fuentes_adicionales,
  fuente_tipo,
  fuente_aprobada,
  fecha_consulta,
  imagen_fuente,
  imagen_credito,
  tiene_foto_real,
  imagen_estado,
  verification_status,
  notas_editoriales,
  fe_mensaje_admision,
  fe_mensaje_horario,
  fe_mensaje_estado,
  activo
`)
  .eq('id', idLugar)
  .single();

    if (error || !lugar) {
      console.error('Error cargando lugar:', error);
      const descripcionEl = document.getElementById('descripcionTexto');
      if (descripcionEl) {
        descripcionEl.textContent = 'No se pudo cargar la información de este lugar.';
      }
      return;
    }

    aplicarColoresLugar(lugar.colorPrimario, lugar.colorSecundario);
    if (lugar.nombre) {
      document.title = `${lugar.nombre} | Findixi`;
    }
    lugarActual = lugar;

    nombreEl.textContent = lugar.nombre || 'Lugar sin nombre';
    renderFuenteLugar(lugar);

    const categoriasRelacionadas = await cargarCategoriasLugar(lugar.id);
    const categorias = [...new Set([
      lugar.categoria_principal,
      ...categoriasRelacionadas,
    ].map((categoria) => String(categoria || '').trim()).filter(Boolean))];
    renderCategorias(categorias, lugar.municipio);

    renderAdmisionLugar(lugar);

    const direccion = lugar.direccion?.trim();
    direccionEl.textContent = direccion || 'Dirección no disponible';

    const coordsUsuario = await obtenerCoordenadasUsuario();
    const tieneCoordenadas =
      Number.isFinite(Number(lugar.latitud)) && Number.isFinite(Number(lugar.longitud));

    if (coordsUsuario && tieneCoordenadas) {
      const [conTiempo] = await calcularTiemposParaLista(
        [{
          id: lugar.id,
          latitud: Number(lugar.latitud),
          longitud: Number(lugar.longitud)
        }],
        coordsUsuario
      );

      if (conTiempo?.tiempoTexto) {
        tiempoEl.innerHTML = `<i class="fas fa-car"></i> ${conTiempo.tiempoTexto}`;
      } else {
        tiempoEl.innerHTML = '<i class="fas fa-car"></i> Distancia no disponible';
      }
    } else {
      tiempoEl.innerHTML = '<i class="fas fa-car"></i> Distancia no disponible';
    }

    if (tieneCoordenadas) {
      const lat = Number(lugar.latitud);
      const lon = Number(lugar.longitud);
      document.getElementById('btnGoogleMaps').href = `https://www.google.com/maps?q=${lat},${lon}`;
      document.getElementById('btnWaze').href = `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;
    } else {
      document.getElementById('btnGoogleMaps').href = '#';
      document.getElementById('btnWaze').href = '#';
    }

    const descripcionTraducida = await traducirTextoAlEspanol(lugar.descripcion);
    actualizarDescripcion(lugar.nombre || 'Lugar', descripcionTraducida);

    {
      const fuente = String(lugar.imagen_fuente || '').trim();
      const credito = String(lugar.imagen_credito || '').trim();
      await cargarGaleriaLugar(lugar.id, lugar.imagen, {
        titulo: lugar.nombre || '',
        credito: credito ? (/^foto:/i.test(credito) ? credito : `Foto: ${credito}`) : '',
        enlace: /^https?:\/\//i.test(fuente) ? fuente : '',
      });
    }
    // El carrusel ya pone el crédito de cada foto; el chip viejo solo si no hay carrusel.
    if (!document.querySelector('[data-carrusel]')) mostrarCreditoFotoLugar(lugar);
    await renderHorariosLugar(lugar.id, lugar.nombre || 'Lugar', lugar);
    // Reportes de la gente (cerrado / horario o precio distinto); no se espera.
    renderReportesLugar(lugar.id, {
      aviso: document.getElementById('avisoReportesLugar'),
      botones: document.getElementById('botonesReportesLugar'),
    });

    if (!lugar.activo) {
      if (estadoHorarioIcono) {
        estadoHorarioIcono.className = 'fa-regular fa-clock text-red-500 text-2xl';
      }
      if (estadoHorarioTexto) {
        estadoHorarioTexto.className = 'text-sm text-red-600 font-medium';
        estadoHorarioTexto.textContent = 'No disponible temporalmente';
      }
    }

    await inicializarFavorito(lugar.id);

    document.getElementById('nombreCercanosComida').textContent = lugar.nombre || '';
    document.getElementById('nombreCercanosLugares').textContent = lugar.nombre || '';
    document.getElementById('nombreCercanosPlayas').textContent = lugar.nombre || '';

    const origen = {
      id: lugar.id,
      nombre: lugar.nombre,
      municipio: lugar.municipio,
      latitud: Number(lugar.latitud),
      longitud: Number(lugar.longitud),
    };

    mostrarCercanosComida(origen);
    mostrarPlayasCercanas(origen);
    mostrarLugaresCercanos(origen);
  } catch (error) {
    console.error('Error general cargando el perfil del lugar:', error);
    const descripcionEl = document.getElementById('descripcionTexto');
    if (descripcionEl) {
      descripcionEl.textContent = 'Tuvimos un inconveniente obteniendo la información del lugar.';
    }
  } finally {
    ocultarLoader();
  }
}

document.addEventListener('DOMContentLoaded', cargarPerfilLugar);
document.addEventListener('DOMContentLoaded', inicializarSugerenciasLugar);
