// Editor de playa (admin): mismo estilo que el editor de comercio y de lugar.
// Pestañas, un solo botón de guardar y aviso de cambios sin guardar. Las fotos se guardan al instante.
// Nunca se borra nada: "Activa" esconde la playa.
import { supabase } from '../shared/supabaseClient.js';

const $ = (id) => document.getElementById(id);
const id = Number(new URLSearchParams(location.search).get('id'));
const BUCKET = 'galeriaplayas';
const BASE_PUBLICA = 'https://test.findixi.com';
const SIN_FOTO = './img/default-playa.jpg';
const COSTAS = ['Norte', 'Sur', 'Este', 'Oeste', 'Metro', 'Islas Municipio'];
const ACTIVIDADES = [
  ['nadar', 'Nadar', 'fa-person-swimming'], ['snorkel', 'Snorkel', 'fa-mask'], ['surf', 'Surf', 'fa-water'],
  ['kayak', 'Kayak', 'fa-sailboat'], ['paddle', 'Paddle', 'fa-person-snowboarding'], ['ninos', 'Para nenes', 'fa-child-reaching'],
  ['tranquila', 'Tranquila', 'fa-spa'], ['atardecer', 'Atardecer', 'fa-sun'], ['caminar', 'Caminar', 'fa-person-walking'], ['acampar', 'Acampar', 'fa-campground'],
];
// Campos de la tabla playas que maneja el editor
const CAMPOS = ['nombre', 'costa', 'tipo_agua', 'ideal_para', 'bote', 'descripcion', 'direccion', 'idMunicipio', 'municipio', 'latitud', 'longitud',
  'acceso', 'estacionamiento', 'servicios', 'costo', 'mejor_momento', 'consejo_local', 'advertencias',
  'imagen_credito', 'imagen_fuente', 'activo', 'experience_engine_enabled', 'fuentes', 'verificado_en'];
const BOOLEANOS = ['bote', 'activo', 'experience_engine_enabled'];

let original = null;   // lo que hay en la base de datos
let actual = null;     // lo que está en pantalla
let info = {};         // fila completa del lugar
let catalogo = { municipios: [] };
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
  return supabase.storage.from(BUCKET).getPublicUrl(d.replace(/^public\//i, '').replace(/^galeriaplayas\//i, '')).data.publicUrl;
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

  const [l, munis] = await Promise.all([
    supabase.from('playas').select('*').eq('id', id).maybeSingle(),
    supabase.from('Municipios').select('id, nombre, idArea').order('nombre'),
  ]);
  if (l.error || !l.data) { $('cargando').textContent = 'No se pudo cargar la playa (puede que ese número no exista).'; return; }
  info = l.data;
  catalogo = { municipios: munis.data || [] };
  original = {
    lugar: Object.fromEntries(CAMPOS.map((k) => [k, info[k] ?? (BOOLEANOS.includes(k) ? false : '')])),
    actividades: [...(info.actividades || [])].sort(),
  };
  if (info.activo == null) original.lugar.activo = true;
  actual = clonar(original);

  pintarEncabezado();
  pintarGeneral();
  pintarUbicacion();
  pintarPractica();
  pintarPublicacion();
  $('linkFormViejo').href = `./editarPlaya.html?id=${id}`;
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
  $('hSub').textContent = [actual.lugar.municipio, actual.lugar.costa ? `Costa ${actual.lugar.costa}` : '', `ID ${info.id}`].filter(Boolean).join(' · ');
  const chips = [];
  chips.push(original.lugar.activo === false ? ['bg-red-100 text-red-700', 'Inactiva'] : ['bg-green-100 text-green-700', 'Activa']);
  if (original.lugar.verificado_en) chips.push(['bg-sky-100 text-sky-700', `Revisada ${original.lugar.verificado_en}`]);
  else chips.push(['bg-slate-100 text-slate-600', 'Sin revisar']);
  if (original.lugar.experience_engine_enabled) chips.push(['bg-indigo-100 text-indigo-700', 'En FE']);
  if (original.lugar.bote) chips.push(['bg-cyan-100 text-cyan-700', 'Solo en bote']);
  if (!urlPublica(info.imagen)) chips.push(['bg-slate-100 text-slate-600', 'Sin foto']);
  $('hEstados').innerHTML = chips.map(([c, t]) => `<span class="rounded-full px-2 py-0.5 ${c}">${esc(t)}</span>`).join('');
  $('hVer').href = `${BASE_PUBLICA}/perfilPlaya.html?id=${id}`;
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
  [['fNombre', 'nombre'], ['fTipoAgua', 'tipo_agua'], ['fIdealPara', 'ideal_para'], ['fDescripcion', 'descripcion']].forEach(([i, k]) => enlazar(i, k));
  const cont = () => { $('fDescCont').textContent = `${($('fDescripcion').value || '').length.toLocaleString('es-PR')} / 3,000`; };
  alCambiar($('fDescripcion'), cont); cont();
  const sel = $('fCosta');
  llenarSelect(sel, COSTAS.map((c) => [c, c]), actual.lugar.costa, 'Escoge la costa');
  sel.addEventListener('change', () => { actual.lugar.costa = sel.value; revisarCambios(); });
  interruptor('swBote', 'bote');
  pintarActividades();
}
function pintarActividades() {
  $('actividades').innerHTML = ACTIVIDADES.map(([k, t, ic]) => {
    const on = actual.actividades.includes(k);
    return `<button type="button" data-act="${k}" class="chip border ${on ? 'border-[#3ea6c4] bg-[#3ea6c4] text-white' : 'border-slate-200 bg-white text-slate-600'}"><i class="fa-solid ${ic}"></i>${t}</button>`;
  }).join('');
}
$('actividades').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-act]');
  if (!b) return;
  const k = b.dataset.act;
  actual.actividades = actual.actividades.includes(k) ? actual.actividades.filter((x) => x !== k) : [...actual.actividades, k].sort();
  pintarActividades(); revisarCambios();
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
  const q = [actual.lugar.nombre, muni, 'Puerto Rico'].filter(Boolean).join(', ');
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`);
    const [hit] = await r.json();
    if (!hit) return toast('No encontré esa dirección en el mapa. Mueve el pin a mano.', false);
    moverPin(Number(hit.lat), Number(hit.lon), true);
    toast('Pin movido. Revisa que esté en el lugar exacto.');
  } catch { toast('No se pudo buscar la dirección ahora.', false); }
}

// ---------- info práctica ----------
function interruptor(btnId, clave, alCambiarFn) {
  const b = $(btnId);
  const pintar = () => b.classList.toggle('on', !!actual.lugar[clave]);
  pintar();
  b.onclick = () => { actual.lugar[clave] = !actual.lugar[clave]; pintar(); alCambiarFn?.(); revisarCambios(); };
}
function pintarPractica() {
  [['fAcceso', 'acceso'], ['fEstacionamiento', 'estacionamiento'], ['fServicios', 'servicios'], ['fCosto', 'costo'],
    ['fMejorMomento', 'mejor_momento'], ['fConsejo', 'consejo_local'], ['fAdvertencias', 'advertencias']].forEach(([i, k]) => enlazar(i, k));
}

// ---------- publicación ----------
function pintarPublicacion() {
  interruptor('swActivo', 'activo');
  interruptor('swFE', 'experience_engine_enabled');
  enlazar('fFuentes', 'fuentes');
  enlazar('fVerificadoEn', 'verificado_en');
  enlazar('fCredito', 'imagen_credito');
  enlazar('fImagenFuente', 'imagen_fuente');
}

// ---------- fotos (se guardan al instante) ----------
let imagenes = [];
async function cargarFotos() {
  const { data, error } = await supabase.from('imagenesPlayas').select('id, imagen, portada').eq('idPlaya', id).order('id');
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
    </div>`).join('') || '<p class="col-span-full text-[13px] text-slate-400">No hay fotos todavía.</p>';
}

async function ponerPortada(url, filaId) {
  // Marca la portada en la galería y la pone como foto principal del lugar
  if (filaId && filaId !== 'principal') {
    const { error: e1 } = await supabase.from('imagenesPlayas').update({ portada: false }).eq('idPlaya', id).neq('id', filaId);
    if (e1) throw e1;
    const { error: e2 } = await supabase.from('imagenesPlayas').update({ portada: true }).eq('id', filaId);
    if (e2) throw e2;
  }
  const { error } = await supabase.from('playas').update({ imagen: url }).eq('id', id);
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
      const { data, error: e2 } = await supabase.from('imagenesPlayas').insert({ idPlaya: id, imagen: url, portada: false }).select('id').single();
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
const cambioAct = () => !igual(actual.actividades, original.actividades);
const hayCambios = () => original && (cambioLugar().length > 0 || cambioAct());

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
  if (!actual.lugar.idMunicipio) marcar('fMunicipio', 'Escoge el municipio.', 'ubicacion');
  return errores;
}

async function guardar() {
  const errores = validar();
  if (errores.length) { activarTab(errores[0].tab); toast(errores[0].msg, false); return; }
  const btn = $('btnGuardar');
  btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    const claves = cambioLugar();
    const payload = {};
    for (const k of claves) {
      let v = actual.lugar[k];
      if (k === 'imagen_fuente') v = urlLimpia(v);
      if (typeof v === 'string') v = v.trim();
      payload[k] = v === '' ? null : v;
    }
    if (cambioAct()) {
      payload.actividades = actual.actividades;
      // Campos viejos que todavía leen algunas pantallas
      payload.nadar = actual.actividades.includes('nadar');
      payload.surfear = actual.actividades.includes('surf');
      payload.snorkeling = actual.actividades.includes('snorkel');
    }
    if (Object.keys(payload).length) {
      const { error } = await supabase.from('playas').update(payload).eq('id', id);
      if (error) throw error;
      Object.assign(info, payload);
    }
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
