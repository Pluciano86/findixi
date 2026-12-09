// Editor de lugar turístico (admin): mismo estilo que el editor de comercio.
// Pestañas, un solo botón de guardar y aviso de cambios sin guardar. Las fotos se guardan al instante.
// Nunca se borra nada: "Activo" y "Listo para publicar" esconden el lugar.
import { supabase } from '../shared/supabaseClient.js';

const $ = (id) => document.getElementById(id);
const id = Number(new URLSearchParams(location.search).get('id'));
const DIAS = [1, 2, 3, 4, 5, 6, 0];
const NOMBRE_DIA = { 0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' };
const BUCKET = 'galerialugares';
const BASE_PUBLICA = 'https://test.findixi.com';
const SIN_FOTO = './img/default-lugar.jpg';

// Campos de la tabla LugaresTuristicos que maneja el editor
const CAMPOS = ['nombre', 'alias', 'telefono', 'descripcion', 'web', 'facebook', 'instagram', 'tiktok',
  'categoria_principal', 'subcategoria', 'direccion', 'idMunicipio', 'municipio', 'idArea', 'latitud', 'longitud',
  'cerradoTemporalmente', 'abiertoSiempre', 'estado_operativo', 'certeza_horario', 'fe_mensaje_horario',
  'gratis', 'precioEntrada', 'certeza_admision', 'fe_mensaje_admision',
  'imagen_credito', 'imagen_fuente',
  'activo', 'visible_publico', 'verification_status', 'fuente_aprobada', 'fuente_principal', 'fuentes_adicionales', 'fecha_consulta', 'notas_editoriales'];
const BOOLEANOS = ['cerradoTemporalmente', 'abiertoSiempre', 'gratis', 'activo', 'visible_publico', 'fuente_aprobada'];

const CERTEZA_HORARIO = [
  ['publicado_operador', 'Confirmado por el lugar (su web o redes)'],
  ['municipal', 'Confirmado por el municipio'],
  ['publicado_tercero', 'Publicado por otra fuente'],
  ['no_confirmado', 'Hay horario, pero no está confirmado'],
  ['sin_horario_establecido', 'No tiene horario establecido'],
  ['desconocido', 'No se sabe'],
];
const CERTEZA_ADMISION = [
  ['publicado_operador', 'Confirmado por el lugar'],
  ['municipal', 'Confirmado por el municipio'],
  ['espacio_publico', 'Espacio público (sin costo)'],
  ['sin_costo_lugar_natural', 'Lugar natural sin costo'],
  ['no_confirmado', 'No está confirmado'],
  ['desconocido', 'No se sabe'],
];
const VERIFICACION = [
  ['verificado_fuente_aprobada', 'Verificado con fuente aprobada'],
  ['verificado_mencion_municipal', 'Verificado por mención municipal'],
  ['parcial', 'Verificado en parte'],
  ['no_verificado', 'Sin verificar'],
];

let original = null;   // lo que hay en la base de datos
let actual = null;     // lo que está en pantalla
let info = {};         // fila completa del lugar
let catalogo = { categorias: [], municipios: [] };
let horariosFilas = []; // filas de horariosLugares (para actualizar sin borrar)
let mapa = null, pin = null;

const clonar = (o) => JSON.parse(JSON.stringify(o));
const alCambiar = (el, fn) => { el.addEventListener('input', fn); el.addEventListener('change', fn); };
const hora = (t) => (t ? String(t).slice(0, 5) : '');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const urlPublica = (v) => {
  if (!v) return '';
  let d = String(v).trim(); try { d = decodeURIComponent(d); } catch { /* sin cambio */ }
  if (/^https?:\/\//i.test(d)) return d.endsWith('/') ? '' : d;
  return supabase.storage.from(BUCKET).getPublicUrl(d.replace(/^public\//i, '').replace(/^galerialugares\//i, '')).data.publicUrl;
};

function toast(msg, ok = true) {
  const t = $('toast');
  t.textContent = msg;
  t.className = `fixed top-14 left-1/2 -translate-x-1/2 z-50 rounded-xl px-4 py-2 text-[14px] text-white shadow-lg ${ok ? 'bg-green-600' : 'bg-red-600'}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ok ? 2500 : 5000);
}

// ---------- carga ----------
async function cargar() {
  const { data: u } = await supabase.auth.getUser();
  if (!u?.user) { location.href = './login.html'; return; }
  if (!Number.isFinite(id) || id <= 0) { $('cargando').textContent = 'Falta el id del lugar en el enlace.'; return; }

  const [l, cats, munis, rc, hs] = await Promise.all([
    supabase.from('LugaresTuristicos').select('*').eq('id', id).maybeSingle(),
    supabase.from('categoriaLugares').select('id, nombre').order('nombre'),
    supabase.from('Municipios').select('id, nombre, idArea').order('nombre'),
    supabase.from('lugarCategoria').select('id, idCategoria').eq('idLugar', id),
    supabase.from('horariosLugares').select('id, diaSemana, apertura, cierre, cerrado').eq('idLugar', id),
  ]);
  if (l.error || !l.data) { $('cargando').textContent = 'No se pudo cargar el lugar (puede que ese número no exista).'; return; }
  info = l.data;
  catalogo = { categorias: cats.data || [], municipios: munis.data || [] };
  horariosFilas = hs.data || [];

  // Horario: se toma de horario_semanal (permite varios turnos); si no hay, de horariosLugares
  const horario = {};
  const semanal = info.horario_semanal && typeof info.horario_semanal === 'object' ? info.horario_semanal : null;
  for (const d of DIAS) {
    let turnos = [];
    if (semanal && Array.isArray(semanal[String(d)])) {
      turnos = semanal[String(d)].filter((t) => Array.isArray(t) && t[0] && t[1]).map((t) => [hora(t[0]), hora(t[1])]);
    } else {
      const h = horariosFilas.find((x) => Number(x.diaSemana) === d);
      if (h && !h.cerrado && h.apertura && h.cierre) turnos = [[hora(h.apertura), hora(h.cierre)]];
    }
    horario[d] = turnos;
  }
  original = {
    lugar: Object.fromEntries(CAMPOS.map((k) => [k, info[k] ?? (BOOLEANOS.includes(k) ? false : '')])),
    categorias: (rc.data || []).map((r) => Number(r.idCategoria)).sort((a, b) => a - b),
    horario,
  };
  if (info.activo == null) original.lugar.activo = true;
  actual = clonar(original);

  pintarEncabezado();
  pintarGeneral();
  pintarUbicacion();
  pintarEstadoYPrecio();
  pintarHorario();
  pintarPublicacion();
  $('linkFormViejo').href = `./editarLugar.html?id=${id}`;
  $('cargando').classList.add('hidden');
  $('app').classList.remove('hidden');
  activarTab(location.hash.replace('#', '') || 'general');
  revisarCambios();
  cargarFotos();
}

// ---------- encabezado ----------
function pintarEncabezado() {
  $('hPortada').src = urlPublica(info.imagen) || SIN_FOTO;
  $('hNombre').textContent = actual.lugar.nombre || 'Sin nombre';
  $('hSub').textContent = [actual.lugar.categoria_principal, actual.lugar.municipio, `ID ${info.id}`].filter(Boolean).join(' · ');
  const chips = [];
  if (original.lugar.activo === false) chips.push(['bg-red-100 text-red-700', 'Inactivo']);
  else if (original.lugar.visible_publico) chips.push(['bg-green-100 text-green-700', 'Publicado']);
  else chips.push(['bg-amber-100 text-amber-700', 'Escondido']);
  const v = VERIFICACION.find(([k]) => k === original.lugar.verification_status);
  chips.push([original.lugar.verification_status?.startsWith('verificado') ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600', v ? v[1] : 'Sin verificar']);
  if (!urlPublica(info.imagen)) chips.push(['bg-slate-100 text-slate-600', 'Sin foto']);
  if (original.lugar.cerradoTemporalmente) chips.push(['bg-orange-100 text-orange-700', 'Cerrado temporalmente']);
  $('hEstados').innerHTML = chips.map(([c, t]) => `<span class="rounded-full px-2 py-0.5 ${c}">${esc(t)}</span>`).join('');
  $('hVer').href = `${BASE_PUBLICA}/perfilLugar.html?id=${id}`;
}

// ---------- general ----------
function enlazar(inputId, clave) {
  const el = $(inputId);
  el.value = actual.lugar[clave] ?? '';
  alCambiar(el, () => { actual.lugar[clave] = el.value; revisarCambios(); });
}

function llenarSelect(sel, opciones, valor, vacio) {
  const conocido = opciones.some(([k]) => k === valor);
  sel.innerHTML = (vacio ? `<option value="">${esc(vacio)}</option>` : '')
    + opciones.map(([k, t]) => `<option value="${esc(k)}">${esc(t)}</option>`).join('')
    + (valor && !conocido ? `<option value="${esc(valor)}">Otro: ${esc(valor)}</option>` : '');
  sel.value = valor || '';
}

function pintarGeneral() {
  [['fNombre', 'nombre'], ['fAlias', 'alias'], ['fTelefono', 'telefono'], ['fDescripcion', 'descripcion'],
    ['fWeb', 'web'], ['fFacebook', 'facebook'], ['fInstagram', 'instagram'], ['fTiktok', 'tiktok'], ['fSubcategoria', 'subcategoria']]
    .forEach(([i, k]) => enlazar(i, k));
  const cont = () => { $('fDescCont').textContent = `${($('fDescripcion').value || '').length.toLocaleString('es-PR')} / 3,000`; };
  alCambiar($('fDescripcion'), cont); cont();
  const sel = $('fCategoriaPrincipal');
  llenarSelect(sel, catalogo.categorias.map((c) => [c.nombre, c.nombre]), actual.lugar.categoria_principal, 'Escoge una categoría');
  sel.addEventListener('change', () => {
    actual.lugar.categoria_principal = sel.value;
    // La categoría principal también queda marcada en "También sale en"
    const c = catalogo.categorias.find((x) => x.nombre === sel.value);
    if (c && !actual.categorias.includes(c.id)) { actual.categorias.push(c.id); actual.categorias.sort((a, b) => a - b); pintarCategorias(); }
    revisarCambios();
  });
  pintarCategorias();
}

function pintarCategorias() {
  const sel = catalogo.categorias.filter((o) => actual.categorias.includes(o.id));
  const resto = catalogo.categorias.filter((o) => !actual.categorias.includes(o.id));
  $('catSel').innerHTML = sel.map((o) => `<button type="button" data-quitar="${o.id}" class="chip bg-[#f4f9fb] border border-[#d7edf3] text-[#1e6f86]">${esc(o.nombre)} <i class="fas fa-xmark opacity-60"></i></button>`).join('')
    + (resto.length ? '<button type="button" data-abrir class="chip border border-dashed border-[#3ea6c4] text-[#1e6f86]"><i class="fas fa-plus"></i>Añadir</button>' : '');
  $('catOpciones').innerHTML = resto.map((o) => `<button type="button" data-poner="${o.id}" class="chip bg-white border border-slate-200 text-slate-700">${esc(o.nombre)}</button>`).join('');
}
$('catSel').addEventListener('click', (ev) => {
  const q = ev.target.closest('[data-quitar]');
  if (q) { actual.categorias = actual.categorias.filter((x) => x !== Number(q.dataset.quitar)); pintarCategorias(); revisarCambios(); return; }
  if (ev.target.closest('[data-abrir]')) { $('catOpciones').classList.toggle('hidden'); $('catOpciones').classList.toggle('flex'); }
});
$('catOpciones').addEventListener('click', (ev) => {
  const p = ev.target.closest('[data-poner]');
  if (!p) return;
  actual.categorias.push(Number(p.dataset.poner)); actual.categorias.sort((a, b) => a - b);
  pintarCategorias(); revisarCambios();
  $('catOpciones').classList.remove('hidden'); $('catOpciones').classList.add('flex');
});

// ---------- ubicación ----------
function pintarUbicacion() {
  enlazar('fDireccion', 'direccion');
  const sel = $('fMunicipio');
  sel.innerHTML = '<option value="">Selecciona un municipio</option>' + catalogo.municipios.map((m) => `<option value="${m.id}">${esc(m.nombre)}</option>`).join('');
  sel.value = actual.lugar.idMunicipio ? String(actual.lugar.idMunicipio) : '';
  sel.addEventListener('change', () => {
    const m = catalogo.municipios.find((x) => x.id === Number(sel.value));
    actual.lugar.idMunicipio = m ? m.id : '';
    actual.lugar.municipio = m ? m.nombre : '';
    actual.lugar.idArea = m?.idArea ?? actual.lugar.idArea;
    revisarCambios();
  });
  mostrarCoords();
  $('btnBuscarDireccion').onclick = buscarDireccion;
}
function mostrarCoords() {
  const { latitud, longitud } = actual.lugar;
  $('fCoords').textContent = latitud && longitud ? `${Number(latitud).toFixed(5)}, ${Number(longitud).toFixed(5)}` : 'Sin coordenadas';
}
function ponerPin(lat, lng) {
  pin = L.marker([lat, lng], { draggable: true }).addTo(mapa).on('dragend', (e) => { const p = e.target.getLatLng(); moverPin(p.lat, p.lng); });
}
function moverPin(lat, lng, centrar = false) {
  actual.lugar.latitud = Number(lat.toFixed(7));
  actual.lugar.longitud = Number(lng.toFixed(7));
  if (pin) pin.setLatLng([lat, lng]); else ponerPin(lat, lng);
  if (centrar) mapa.setView([lat, lng], 17);
  mostrarCoords(); revisarCambios();
}
function iniciarMapa() {
  if (mapa || typeof L === 'undefined') { mapa?.invalidateSize(); return; }
  const lat = Number(actual.lugar.latitud), lng = Number(actual.lugar.longitud);
  const tiene = Number.isFinite(lat) && Number.isFinite(lng) && lat && lng;
  mapa = L.map('mapa').setView(tiene ? [lat, lng] : [18.22, -66.45], tiene ? 16 : 9);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
  if (tiene) ponerPin(lat, lng);
  mapa.on('click', (e) => moverPin(e.latlng.lat, e.latlng.lng));
  setTimeout(() => mapa.invalidateSize(), 100);
}
async function buscarDireccion() {
  const muni = catalogo.municipios.find((m) => m.id === Number(actual.lugar.idMunicipio))?.nombre || '';
  const q = [actual.lugar.direccion || actual.lugar.nombre, muni, 'Puerto Rico'].filter(Boolean).join(', ');
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`);
    const [hit] = await r.json();
    if (!hit) return toast('No encontré esa dirección en el mapa. Mueve el pin a mano.', false);
    moverPin(Number(hit.lat), Number(hit.lon), true);
    toast('Pin movido. Revisa que esté en el lugar exacto.');
  } catch { toast('No se pudo buscar la dirección ahora.', false); }
}

// ---------- estado, horario y precio ----------
function interruptor(btnId, clave, alCambiarFn) {
  const b = $(btnId);
  const pintar = () => b.classList.toggle('on', !!actual.lugar[clave]);
  pintar();
  b.onclick = () => { actual.lugar[clave] = !actual.lugar[clave]; pintar(); alCambiarFn?.(); revisarCambios(); };
}
function pintarEstadoYPrecio() {
  interruptor('swCerradoTemp', 'cerradoTemporalmente');
  interruptor('swAbiertoSiempre', 'abiertoSiempre', () => $('bloqueHorario').classList.toggle('opacity-50', !!actual.lugar.abiertoSiempre));
  $('bloqueHorario').classList.toggle('opacity-50', !!actual.lugar.abiertoSiempre);
  interruptor('swGratis', 'gratis');
  enlazar('fEstadoOperativo', 'estado_operativo');
  enlazar('fMensajeHorario', 'fe_mensaje_horario');
  enlazar('fPrecio', 'precioEntrada');
  enlazar('fMensajeAdmision', 'fe_mensaje_admision');
  const sh = $('fCertezaHorario');
  llenarSelect(sh, CERTEZA_HORARIO, actual.lugar.certeza_horario, 'Escoge una opción');
  sh.addEventListener('change', () => { actual.lugar.certeza_horario = sh.value; revisarCambios(); });
  const sa = $('fCertezaAdmision');
  llenarSelect(sa, CERTEZA_ADMISION, actual.lugar.certeza_admision, 'Escoge una opción');
  sa.addEventListener('change', () => { actual.lugar.certeza_admision = sa.value; revisarCambios(); });
}

function pintarHorario() {
  $('horario').innerHTML = DIAS.map((d) => {
    const turnos = actual.horario[d];
    const abierto = turnos.length > 0;
    const filas = turnos.map((t, i) => `<div class="flex items-center gap-1.5 ${i ? 'mt-1.5' : ''}" data-turno="${i}">
        <input type="time" data-ap value="${t[0]}" class="rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[118px]">
        <span class="text-slate-400 text-[12px]">a</span>
        <input type="time" data-ci value="${t[1]}" class="rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[118px]">
        ${i ? '<button type="button" data-quitar-turno class="w-7 h-7 rounded-full text-slate-400 hover:text-red-500" title="Quitar turno"><i class="fas fa-xmark"></i></button>' : ''}
      </div>`).join('');
    return `<div class="flex items-start gap-2 py-2 border-b last:border-0 border-slate-100" data-dia="${d}">
      <span class="w-24 pt-1 text-[14px] font-medium ${abierto ? 'text-slate-700' : 'text-slate-400'}">${NOMBRE_DIA[d]}</span>
      <button type="button" class="switch mt-0.5 ${abierto ? 'on' : ''}" data-switch aria-label="Abierto el ${NOMBRE_DIA[d]}"></button>
      <div class="ml-1 flex-1">${abierto ? `${filas}<button type="button" data-mas-turno class="mt-1 text-[12px] text-[#1e6f86] font-medium"><i class="fas fa-plus mr-1"></i>turno</button>` : '<span class="text-[13px] text-slate-400 leading-7">Cerrado</span>'}</div>
    </div>`;
  }).join('');
}
$('horario').addEventListener('click', (ev) => {
  const fila = ev.target.closest('[data-dia]');
  if (!fila) return;
  const d = Number(fila.dataset.dia);
  if (ev.target.closest('[data-switch]')) {
    actual.horario[d] = actual.horario[d].length ? [] : [['09:00', '17:00']];
  } else if (ev.target.closest('[data-mas-turno]')) {
    const ult = actual.horario[d][actual.horario[d].length - 1];
    actual.horario[d].push([ult?.[1] || '13:00', '17:00']);
  } else if (ev.target.closest('[data-quitar-turno]')) {
    const i = Number(ev.target.closest('[data-turno]').dataset.turno);
    actual.horario[d].splice(i, 1);
  } else return;
  pintarHorario(); revisarCambios();
});
alCambiar($('horario'), (ev) => {
  const fila = ev.target.closest('[data-dia]');
  const turno = ev.target.closest('[data-turno]');
  if (!fila || !turno) return;
  const d = Number(fila.dataset.dia), i = Number(turno.dataset.turno);
  if (ev.target.matches('[data-ap]')) actual.horario[d][i][0] = ev.target.value;
  if (ev.target.matches('[data-ci]')) actual.horario[d][i][1] = ev.target.value;
  revisarCambios();
});
$('btnCopiarDia').onclick = () => {
  const base = DIAS.map((d) => actual.horario[d]).find((t) => t.length);
  if (!base) return toast('Primero abre un día y ponle horas.', false);
  DIAS.forEach((d) => { if (actual.horario[d].length) actual.horario[d] = clonar(base); });
  pintarHorario(); revisarCambios(); toast('Copiado a los días abiertos.');
};

// ---------- publicación ----------
function pintarPublicacion() {
  interruptor('swActivo', 'activo');
  interruptor('swVisible', 'visible_publico');
  interruptor('swFuenteAprobada', 'fuente_aprobada');
  const sv = $('fVerificacion');
  llenarSelect(sv, VERIFICACION, actual.lugar.verification_status, 'Escoge una opción');
  sv.addEventListener('change', () => { actual.lugar.verification_status = sv.value; revisarCambios(); });
  enlazar('fFuente', 'fuente_principal');
  enlazar('fFuentesAdicionales', 'fuentes_adicionales');
  enlazar('fFechaConsulta', 'fecha_consulta');
  enlazar('fNotas', 'notas_editoriales');
  enlazar('fCredito', 'imagen_credito');
  enlazar('fImagenFuente', 'imagen_fuente');
}

// ---------- fotos (se guardan al instante) ----------
let imagenes = [];
async function cargarFotos() {
  const { data, error } = await supabase.from('imagenesLugares').select('id, imagen, portada').eq('idLugar', id).order('id');
  if (error) { $('galeria').innerHTML = '<p class="text-[13px] text-red-600">No se pudieron cargar las fotos.</p>'; return; }
  imagenes = (data || []).filter((x) => urlPublica(x.imagen));
  // Si el lugar tiene foto principal y no está en la galería, se enseña también
  const principal = urlPublica(info.imagen);
  const yaEsta = imagenes.some((x) => urlPublica(x.imagen) === principal);
  const extra = principal && !yaEsta ? [{ id: 'principal', imagen: principal, portada: !imagenes.some((x) => x.portada) }] : [];
  const lista = [...extra, ...imagenes];
  $('galeria').innerHTML = lista.map((x) => `<div class="relative rounded-xl overflow-hidden border ${x.portada ? 'border-[#fb8500] ring-2 ring-[#fb8500]' : 'border-slate-200'}">
      <button type="button" data-portada="${x.id}" class="block w-full"><img src="${esc(urlPublica(x.imagen))}" class="w-full h-28 object-cover bg-slate-100" loading="lazy" alt="" onerror="this.onerror=null;this.src='${SIN_FOTO}'"></button>
      ${x.portada ? '<span class="absolute top-1.5 left-1.5 rounded-full bg-[#fb8500] text-white text-[11px] font-semibold px-2 py-0.5">Portada</span>' : ''}
    </div>`).join('') || '<p class="col-span-full text-[13px] text-slate-400">No hay fotos todavía. Sale el dibujo de su categoría.</p>';
}

async function ponerPortada(url, filaId) {
  // Marca la portada en la galería y la pone como foto principal del lugar
  if (filaId && filaId !== 'principal') {
    const { error: e1 } = await supabase.from('imagenesLugares').update({ portada: false }).eq('idLugar', id).neq('id', filaId);
    if (e1) throw e1;
    const { error: e2 } = await supabase.from('imagenesLugares').update({ portada: true }).eq('id', filaId);
    if (e2) throw e2;
  }
  const { error } = await supabase.from('LugaresTuristicos').update({ imagen: url, tiene_foto_real: true, ultimaActualizacion: new Date().toISOString() }).eq('id', id);
  if (error) throw error;
  info.imagen = url;
  pintarEncabezado();
}

$('galeria').addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-portada]');
  if (!b) return;
  const filaId = b.dataset.portada;
  const fila = filaId === 'principal' ? { imagen: info.imagen } : imagenes.find((x) => String(x.id) === filaId);
  if (!fila) return;
  try { await ponerPortada(urlPublica(fila.imagen), filaId === 'principal' ? null : Number(filaId)); await cargarFotos(); toast('Portada cambiada'); }
  catch (e) { toast(`No se pudo: ${e?.message || e}`, false); }
});

$('inputGaleria').addEventListener('change', async (ev) => {
  const files = [...ev.target.files]; ev.target.value = '';
  if (!files.length) return;
  $('subiendo').classList.remove('hidden');
  try {
    const sinPortada = !imagenes.some((x) => x.portada) && !urlPublica(info.imagen);
    for (const [i, file] of files.entries()) {
      if (!file.type.startsWith('image/')) throw new Error('Uno de los archivos no es una imagen.');
      if (file.size > 8 * 1024 * 1024) throw new Error('Una imagen pesa más de 8 MB.');
      const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
      const ruta = `${id}/${Date.now()}_${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(ruta, file, { cacheControl: '3600', upsert: false, contentType: file.type });
      if (error) throw error;
      const url = supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;
      const { data, error: e2 } = await supabase.from('imagenesLugares').insert({ idLugar: id, imagen: url, portada: false }).select('id').single();
      if (e2) throw e2;
      if (sinPortada && i === 0) await ponerPortada(url, data.id);
    }
    await cargarFotos();
    toast(files.length === 1 ? 'Foto subida' : `${files.length} fotos subidas`);
  } catch (e) { toast(`No se pudo subir: ${e?.message || e}`, false); }
  finally { $('subiendo').classList.add('hidden'); }
});

// ---------- cambios ----------
const cambioLugar = () => CAMPOS.filter((k) => String(actual.lugar[k] ?? '') !== String(original.lugar[k] ?? ''));
const cambioCats = () => !igual(actual.categorias, original.categorias);
const cambioHorario = () => !igual(actual.horario, original.horario);
const hayCambios = () => original && (cambioLugar().length > 0 || cambioCats() || cambioHorario());

function revisarCambios() {
  const si = hayCambios();
  $('btnGuardar').disabled = !si;
  $('estadoGuardar').className = `text-[13px] ${si ? 'text-amber-600' : 'text-slate-400'}`;
  $('estadoGuardar').innerHTML = si ? '<i class="fas fa-circle text-[8px] mr-1 align-middle"></i>Cambios sin guardar' : 'Sin cambios';
}
window.addEventListener('beforeunload', (e) => { if (hayCambios()) { e.preventDefault(); e.returnValue = ''; } });

const urlLimpia = (v) => { const t = String(v || '').trim(); if (!t) return ''; return /^https?:\/\//i.test(t) ? t : `https://${t}`; };
const digitos = (v) => String(v || '').replace(/\D/g, '');

function validar() {
  const errores = [];
  document.querySelectorAll('.campo.error').forEach((el) => el.classList.remove('error'));
  const marcar = (inputId, msg, tab) => { $(inputId)?.closest('.campo')?.classList.add('error'); errores.push({ msg, tab }); };
  if (!String(actual.lugar.nombre || '').trim()) marcar('fNombre', 'El nombre no puede estar vacío.', 'general');
  // Se aceptan extensiones ("787-744-8833 ext. 1847"): se revisa solo el número principal
  const tel = digitos(String(actual.lugar.telefono || '').split(/ext|x|,|\//i)[0]);
  if (String(actual.lugar.telefono || '') !== String(original.lugar.telefono || '') && tel && tel.length !== 10 && tel.length !== 11) marcar('fTelefono', 'El teléfono debe tener 10 dígitos.', 'general');
  if (!actual.lugar.idMunicipio) marcar('fMunicipio', 'Escoge el municipio.', 'ubicacion');
  for (const d of DIAS) {
    for (const [ap, ci] of actual.horario[d]) {
      if (!ap || !ci || ap === ci) errores.push({ msg: `Revisa las horas del ${NOMBRE_DIA[d]}.`, tab: 'horario' });
    }
  }
  return errores;
}

async function guardarHorario() {
  // horario_semanal guarda todos los turnos; horariosLugares (lo que lee el perfil) una fila por día
  const semanal = {};
  DIAS.forEach((d) => { if (actual.horario[d].length) semanal[String(d)] = actual.horario[d].map((t) => [t[0], t[1]]); });
  const { error } = await supabase.from('LugaresTuristicos').update({ horario_semanal: Object.keys(semanal).length ? semanal : null }).eq('id', id);
  if (error) throw error;
  for (const d of DIAS) {
    const t = actual.horario[d];
    const fila = {
      idLugar: id, diaSemana: d,
      apertura: t.length ? t[0][0] : null,
      cierre: t.length ? t[t.length - 1][1] : null,
      cerrado: !t.length,
    };
    const existente = horariosFilas.find((x) => Number(x.diaSemana) === d);
    if (existente) {
      const { error: e } = await supabase.from('horariosLugares').update(fila).eq('id', existente.id);
      if (e) throw e;
    } else {
      const { data, error: e } = await supabase.from('horariosLugares').insert(fila).select('id, diaSemana').single();
      if (e) throw e;
      horariosFilas.push(data);
    }
  }
}

async function guardar() {
  const errores = validar();
  if (errores.length) { activarTab(errores[0].tab); toast(errores[0].msg, false); return; }
  const btn = $('btnGuardar');
  btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    const claves = cambioLugar();
    if (claves.length) {
      const payload = { ultimaActualizacion: new Date().toISOString() };
      for (const k of claves) {
        let v = actual.lugar[k];
        if (['facebook', 'instagram', 'tiktok', 'web', 'fuente_principal', 'imagen_fuente'].includes(k)) v = urlLimpia(v);
        if (typeof v === 'string') v = v.trim();
        payload[k] = v === '' ? null : v;
      }
      const { error } = await supabase.from('LugaresTuristicos').update(payload).eq('id', id);
      if (error) throw error;
      Object.assign(info, payload);
    }
    if (cambioCats()) {
      const { data: rel, error: e0 } = await supabase.from('lugarCategoria').select('id, idCategoria').eq('idLugar', id);
      if (e0) throw e0;
      const quitar = (rel || []).filter((r) => !actual.categorias.includes(Number(r.idCategoria))).map((r) => r.id);
      const tienen = new Set((rel || []).map((r) => Number(r.idCategoria)));
      const poner = actual.categorias.filter((c) => !tienen.has(c)).map((c) => ({ idLugar: id, idCategoria: c }));
      if (quitar.length) { const { error } = await supabase.from('lugarCategoria').delete().in('id', quitar); if (error) throw error; }
      if (poner.length) { const { error } = await supabase.from('lugarCategoria').insert(poner); if (error) throw error; }
    }
    if (cambioHorario()) await guardarHorario();
    original = clonar(actual);
    pintarEncabezado();
    toast('Cambios guardados');
  } catch (error) {
    toast(`No se pudo guardar: ${error?.message || error}`, false);
    console.error(error);
  } finally {
    btn.textContent = 'Guardar';
    revisarCambios();
  }
}
$('btnGuardar').onclick = guardar;

// ---------- pestañas ----------
function activarTab(nombre) {
  if (!document.querySelector(`[data-panel="${nombre}"]`)) nombre = 'general';
  document.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== nombre));
  document.querySelectorAll('#tabs .tab').forEach((b) => b.classList.toggle('tab-activa', b.dataset.tab === nombre));
  history.replaceState(null, '', `#${nombre}`);
  if (nombre === 'ubicacion') iniciarMapa();
}
$('tabs').addEventListener('click', (ev) => { const b = ev.target.closest('[data-tab]'); if (b) { activarTab(b.dataset.tab); window.scrollTo({ top: 0, behavior: 'smooth' }); } });

cargar().catch((e) => { console.error(e); $('cargando').textContent = 'Ocurrió un error cargando el lugar.'; });

// ---------- verificar en un toque ----------
// Para que FE lo pueda decir: fuente_aprobada + verification_status "verificado_*" + certeza "publicado_operador"/"municipal".
function abrirVerificar() {
  if (hayCambios()) { toast('Guarda los cambios primero y después verifica.', false); return; }
  $('vFuente').value = original?.lugar?.fuente_principal || '';
  $('vHorario').checked = false; $('vPrecio').checked = false;
  $('mVerificar').classList.remove('hidden');
}
async function confirmarVerificar() {
  const metodo = $('vMetodo').value;
  const fuente = $('vFuente').value.trim();
  const cerrado = document.querySelector('input[name="vEstado"]:checked')?.value === 'cerrado';
  const certeza = metodo === 'municipio' ? 'municipal' : 'publicado_operador';
  const texto = { llamada: 'llamada al lugar', visita: 'visita en persona', web: 'su web o redes oficiales', municipio: 'confirmación del municipio' }[metodo];
  const hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Puerto_Rico' });
  const payload = {
    verification_status: metodo === 'municipio' ? 'verificado_mencion_municipal' : 'verificado_fuente_aprobada',
    fuente_aprobada: true,
    fecha_consulta: hoy,
    certeza_estado: 'fuente_revisada',
    estado_operativo: cerrado ? 'temporarily_closed' : 'operational',
    cerradoTemporalmente: cerrado,
    fe_mensaje_estado: cerrado ? 'Cerrado temporalmente' : 'Abierto, verificado por Findixi',
    ultimaActualizacion: new Date().toISOString(),
    notas_editoriales: [original?.lugar?.notas_editoriales, `Verificado ${hoy} por ${texto}${fuente ? ': ' + fuente : ''}`].filter(Boolean).join('\n'),
  };
  if (fuente) payload.fuente_principal = fuente;
  if ($('vHorario').checked) payload.certeza_horario = certeza;
  if ($('vPrecio').checked) payload.certeza_admision = certeza;
  const b = $('vGuardar'); b.disabled = true; b.textContent = 'Guardando…';
  const { error } = await supabase.from('LugaresTuristicos').update(payload).eq('id', id);
  b.disabled = false; b.textContent = 'Verificar';
  if (error) { toast(`No se pudo verificar: ${error.message}`, false); return; }
  $('mVerificar').classList.add('hidden');
  toast('Lugar verificado');
  setTimeout(() => location.reload(), 900);
}
$('hVerificar')?.addEventListener('click', abrirVerificar);
$('vCancelar')?.addEventListener('click', () => $('mVerificar').classList.add('hidden'));
$('vGuardar')?.addEventListener('click', confirmarVerificar);
