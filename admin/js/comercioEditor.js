// Editor nuevo de comercio (admin): pestañas, un solo botón de guardar y aviso de cambios sin guardar.
// Guarda en las mismas tablas que el formulario viejo (Comercios, ComercioCategorias, ComercioSubcategorias, Horarios).
import { supabase } from '../shared/supabaseClient.js';

const $ = (id) => document.getElementById(id);
const id = Number(new URLSearchParams(location.search).get('id'));
const DIAS = [1, 2, 3, 4, 5, 6, 0];
const NOMBRE_DIA = { 0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' };
const CAMPOS = ['nombre', 'telefono', 'whatsapp', 'descripcion', 'facebook', 'instagram', 'tiktok', 'webpage', 'direccion', 'idMunicipio', 'latitud', 'longitud', 'tiendaFisica', 'tiendaOnline'];

let original = null;   // copia de lo que hay en la base de datos
let actual = null;     // lo que está en pantalla
let catalogo = { categorias: [], subcategorias: [], municipios: [] };
let mapa = null, pin = null;

const clonar = (o) => JSON.parse(JSON.stringify(o));
const hora = (t) => (t ? String(t).slice(0, 5) : '');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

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
  if (!Number.isFinite(id) || id <= 0) { $('cargando').textContent = 'Falta el id del comercio en el enlace.'; return; }

  const [c, cats, subs, munis, rc, rs, hs] = await Promise.all([
    supabase.from('Comercios').select('*').eq('id', id).maybeSingle(),
    supabase.from('Categorias').select('id, nombre').order('nombre'),
    supabase.from('subCategoria').select('id, nombre, idCategoria').order('nombre'),
    supabase.from('Municipios').select('id, nombre').order('nombre'),
    supabase.from('ComercioCategorias').select('idCategoria').eq('idComercio', id),
    supabase.from('ComercioSubcategorias').select('idSubcategoria').eq('idComercio', id),
    supabase.from('Horarios').select('diaSemana, apertura, cierre, cerrado').eq('idComercio', id),
  ]);
  if (c.error || !c.data) { $('cargando').textContent = 'No se pudo cargar el comercio.'; return; }
  catalogo = { categorias: cats.data || [], subcategorias: subs.data || [], municipios: munis.data || [] };

  const com = c.data;
  const horario = {};
  for (const d of DIAS) {
    const h = (hs.data || []).find((x) => Number(x.diaSemana) === d);
    horario[d] = h ? { abierto: !h.cerrado && !!h.apertura && !!h.cierre, apertura: hora(h.apertura) || '09:00', cierre: hora(h.cierre) || '17:00' }
                   : { abierto: false, apertura: '09:00', cierre: '17:00' };
  }
  original = {
    comercio: Object.fromEntries(CAMPOS.map((k) => [k, com[k] ?? (k.startsWith('tienda') ? (k === 'tiendaFisica') : '')])),
    categorias: (rc.data || []).map((r) => Number(r.idCategoria)).sort((a, b) => a - b),
    subcategorias: (rs.data || []).map((r) => Number(r.idSubcategoria)).sort((a, b) => a - b),
    horario,
    _info: com,
  };
  actual = clonar(original);

  pintarEncabezado(com);
  pintarGeneral();
  pintarUbicacion();
  pintarHorario();
  document.querySelectorAll('.linkViejo, #linkFormViejo').forEach((a) => { a.href = `./editarComercio.html?id=${id}`; });
  $('cargando').classList.add('hidden');
  $('app').classList.remove('hidden');
  activarTab(location.hash.replace('#', '') || 'general');
  revisarCambios();
}

// ---------- encabezado ----------
function pintarEncabezado(com) {
  $('hPortada').src = com.portada || '';
  $('hLogo').src = com.logo || 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/logoNoActivo.png';
  $('hNombre').textContent = com.nombre || 'Sin nombre';
  const cat = catalogo.categorias.find((x) => original.categorias.includes(x.id))?.nombre;
  $('hSub').textContent = [cat, com.municipio, `ID ${com.id}`].filter(Boolean).join(' · ');
  const chips = [];
  if (com.activo === false) chips.push(['bg-red-100 text-red-700', 'Inactivo']);
  if (com.estado_listing === 'publicado') chips.push(['bg-green-100 text-green-700', '<i class="fas fa-circle text-[7px] mr-1 align-middle"></i>Publicado']);
  else if (com.estado_listing) chips.push(['bg-slate-100 text-slate-600', esc(com.estado_listing)]);
  const prop = { no_reclamado: ['bg-amber-100 text-amber-700', 'No reclamado'], verificado: ['bg-green-100 text-green-700', '<i class="fas fa-check mr-1"></i>Verificado'] }[com.estado_propiedad];
  if (prop) chips.push(prop); else if (com.estado_propiedad) chips.push(['bg-slate-100 text-slate-600', esc(com.estado_propiedad)]);
  if (com.plan_nombre) chips.push(['bg-sky-100 text-sky-700', esc(com.plan_nombre.replace(/^Findixi\s+/i, 'Plan '))]);
  $('hEstados').innerHTML = chips.map(([cls, t]) => `<span class="rounded-full px-2 py-0.5 ${cls}">${t}</span>`).join('');
  $('hVer').href = `https://test.findixi.com/perfilComercio.html?id=${com.id}`;
}

// ---------- general ----------
function enlazar(inputId, clave, transformar = (v) => v) {
  const el = $(inputId);
  el.value = actual.comercio[clave] ?? '';
  el.addEventListener('input', () => { actual.comercio[clave] = transformar(el.value); revisarCambios(); });
}

function pintarTienda() {
  const on = 'chip border border-[#3ea6c4] bg-[#3ea6c4] text-white font-medium';
  const off = 'chip border border-slate-300 text-slate-500';
  $('fTiendaFisica').className = actual.comercio.tiendaFisica ? on : off;
  $('fTiendaOnline').className = actual.comercio.tiendaOnline ? on : off;
  $('fTiendaFisica').innerHTML = `${actual.comercio.tiendaFisica ? '<i class="fas fa-check"></i>' : ''}Física`;
  $('fTiendaOnline').innerHTML = `${actual.comercio.tiendaOnline ? '<i class="fas fa-check"></i>' : ''}Online`;
}

function pintarGeneral() {
  enlazar('fNombre', 'nombre');
  enlazar('fTelefono', 'telefono');
  enlazar('fWhatsapp', 'whatsapp');
  enlazar('fFacebook', 'facebook');
  enlazar('fInstagram', 'instagram');
  enlazar('fTiktok', 'tiktok');
  enlazar('fWebpage', 'webpage');
  enlazar('fDescripcion', 'descripcion');
  const cont = () => { $('fDescCont').textContent = `${($('fDescripcion').value || '').length.toLocaleString('es-PR')} / 2,000`; };
  $('fDescripcion').addEventListener('input', cont); cont();
  $('fTiendaFisica').onclick = () => { actual.comercio.tiendaFisica = !actual.comercio.tiendaFisica; pintarTienda(); revisarCambios(); };
  $('fTiendaOnline').onclick = () => { actual.comercio.tiendaOnline = !actual.comercio.tiendaOnline; pintarTienda(); revisarCambios(); };
  pintarTienda();
  pintarCategorias();
}

function chipsSeleccion(contId, opcId, lista, opciones, color) {
  const sel = opciones.filter((o) => lista.includes(o.id));
  const resto = opciones.filter((o) => !lista.includes(o.id));
  $(contId).innerHTML = sel.map((o) => `<button type="button" data-quitar="${o.id}" class="chip ${color}">${esc(o.nombre)} <i class="fas fa-xmark opacity-60"></i></button>`).join('')
    + (resto.length ? `<button type="button" data-abrir class="chip border border-dashed border-[#3ea6c4] text-[#1e6f86]"><i class="fas fa-plus"></i>Añadir</button>` : '');
  $(opcId).innerHTML = resto.map((o) => `<button type="button" data-poner="${o.id}" class="chip bg-white border border-slate-200 text-slate-700">${esc(o.nombre)}</button>`).join('');
}

function pintarCategorias() {
  chipsSeleccion('catSel', 'catOpciones', actual.categorias, catalogo.categorias, 'bg-[#f4f9fb] border border-[#d7edf3] text-[#1e6f86]');
  const posibles = catalogo.subcategorias.filter((s) => actual.categorias.includes(Number(s.idCategoria)));
  chipsSeleccion('subSel', 'subOpciones', actual.subcategorias, posibles, 'bg-slate-100 text-slate-700');
  if (!posibles.length) $('subSel').innerHTML = '<span class="text-[13px] text-slate-400">Escoge una categoría primero.</span>';
}

function manejarChips(selId, opcId, clave) {
  const ordenar = () => actual[clave].sort((a, b) => a - b);
  $(selId).addEventListener('click', (ev) => {
    const q = ev.target.closest('[data-quitar]');
    if (q) {
      actual[clave] = actual[clave].filter((x) => x !== Number(q.dataset.quitar));
      if (clave === 'categorias') {
        const validas = new Set(catalogo.subcategorias.filter((s) => actual.categorias.includes(Number(s.idCategoria))).map((s) => s.id));
        actual.subcategorias = actual.subcategorias.filter((s) => validas.has(s));
      }
      pintarCategorias(); revisarCambios(); return;
    }
    if (ev.target.closest('[data-abrir]')) { $(opcId).classList.toggle('hidden'); $(opcId).classList.toggle('flex'); }
  });
  $(opcId).addEventListener('click', (ev) => {
    const p = ev.target.closest('[data-poner]');
    if (!p) return;
    actual[clave].push(Number(p.dataset.poner)); ordenar();
    pintarCategorias(); revisarCambios();
    $(opcId).classList.remove('hidden'); $(opcId).classList.add('flex');
  });
}
manejarChips('catSel', 'catOpciones', 'categorias');
manejarChips('subSel', 'subOpciones', 'subcategorias');

// ---------- ubicación ----------
function pintarUbicacion() {
  enlazar('fDireccion', 'direccion');
  const sel = $('fMunicipio');
  sel.innerHTML = '<option value="">Selecciona un municipio</option>' + catalogo.municipios.map((m) => `<option value="${m.id}">${esc(m.nombre)}</option>`).join('');
  sel.value = actual.comercio.idMunicipio ? String(actual.comercio.idMunicipio) : '';
  sel.addEventListener('change', () => { actual.comercio.idMunicipio = sel.value ? Number(sel.value) : ''; revisarCambios(); });
  mostrarCoords();
  $('btnBuscarDireccion').onclick = buscarDireccion;
}

function mostrarCoords() {
  const { latitud, longitud } = actual.comercio;
  $('fCoords').textContent = latitud && longitud ? `${Number(latitud).toFixed(5)}, ${Number(longitud).toFixed(5)}` : 'Sin coordenadas';
}

function moverPin(lat, lng, centrar = false) {
  actual.comercio.latitud = Number(lat.toFixed(7));
  actual.comercio.longitud = Number(lng.toFixed(7));
  if (pin) pin.setLatLng([lat, lng]); else pin = L.marker([lat, lng], { draggable: true }).addTo(mapa).on('dragend', (e) => { const p = e.target.getLatLng(); moverPin(p.lat, p.lng); });
  if (centrar) mapa.setView([lat, lng], 17);
  mostrarCoords(); revisarCambios();
}

function iniciarMapa() {
  if (mapa || typeof L === 'undefined') { mapa?.invalidateSize(); return; }
  const lat = Number(actual.comercio.latitud), lng = Number(actual.comercio.longitud);
  const tiene = Number.isFinite(lat) && Number.isFinite(lng) && lat && lng;
  mapa = L.map('mapa').setView(tiene ? [lat, lng] : [18.22, -66.45], tiene ? 17 : 9);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
  if (tiene) {
    pin = L.marker([lat, lng], { draggable: true }).addTo(mapa).on('dragend', (e) => { const p = e.target.getLatLng(); moverPin(p.lat, p.lng); });
  }
  mapa.on('click', (e) => moverPin(e.latlng.lat, e.latlng.lng));
  setTimeout(() => mapa.invalidateSize(), 100);
}

async function buscarDireccion() {
  const muni = catalogo.municipios.find((m) => m.id === Number(actual.comercio.idMunicipio))?.nombre || '';
  const q = [actual.comercio.direccion, muni, 'Puerto Rico'].filter(Boolean).join(', ');
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q)}`);
    const [hit] = await r.json();
    if (!hit) return toast('No encontré esa dirección en el mapa. Mueve el pin a mano.', false);
    moverPin(Number(hit.lat), Number(hit.lon), true);
    toast('Pin movido a la dirección. Revisa que esté en el lugar exacto.');
  } catch { toast('No se pudo buscar la dirección.', false); }
}

// ---------- horario ----------
function pintarHorario() {
  $('horario').innerHTML = DIAS.map((d) => {
    const h = actual.horario[d];
    return `<div class="flex items-center gap-2 py-2 border-b last:border-0 border-slate-100" data-dia="${d}">
      <span class="w-24 text-[14px] font-medium ${h.abierto ? 'text-slate-700' : 'text-slate-400'}">${NOMBRE_DIA[d]}</span>
      <button type="button" class="switch ${h.abierto ? 'on' : ''}" data-switch aria-label="Abierto el ${NOMBRE_DIA[d]}"></button>
      ${h.abierto
        ? `<input type="time" data-ap value="${h.apertura}" class="ml-1 rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[104px]"><span class="text-slate-400 text-[12px]">a</span><input type="time" data-ci value="${h.cierre}" class="rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[104px]">`
        : '<span class="text-[13px] text-slate-400 ml-1">Cerrado</span>'}
    </div>`;
  }).join('');
}
$('horario').addEventListener('click', (ev) => {
  const sw = ev.target.closest('[data-switch]');
  if (!sw) return;
  const d = Number(sw.closest('[data-dia]').dataset.dia);
  actual.horario[d].abierto = !actual.horario[d].abierto;
  pintarHorario(); revisarCambios();
});
$('horario').addEventListener('input', (ev) => {
  const fila = ev.target.closest('[data-dia]');
  if (!fila) return;
  const d = Number(fila.dataset.dia);
  if (ev.target.matches('[data-ap]')) actual.horario[d].apertura = ev.target.value;
  if (ev.target.matches('[data-ci]')) actual.horario[d].cierre = ev.target.value;
  revisarCambios();
});
$('btnCopiarDia').onclick = () => {
  const base = DIAS.map((d) => actual.horario[d]).find((h) => h.abierto);
  if (!base) return toast('Primero abre un día y ponle horas.', false);
  DIAS.forEach((d) => { if (actual.horario[d].abierto) { actual.horario[d].apertura = base.apertura; actual.horario[d].cierre = base.cierre; } });
  pintarHorario(); revisarCambios(); toast(`Copiado ${base.apertura}–${base.cierre} a los días abiertos.`);
};
$('btn24h').onclick = () => {
  DIAS.forEach((d) => { actual.horario[d] = { abierto: true, apertura: '00:00', cierre: '23:59' }; });
  pintarHorario(); revisarCambios();
};

// ---------- cambios ----------
const cambioComercio = () => CAMPOS.filter((k) => String(actual.comercio[k] ?? '') !== String(original.comercio[k] ?? ''));
const cambioCats = () => JSON.stringify(actual.categorias) !== JSON.stringify(original.categorias) || JSON.stringify(actual.subcategorias) !== JSON.stringify(original.subcategorias);
const cambioHorario = () => JSON.stringify(actual.horario) !== JSON.stringify(original.horario);
const hayCambios = () => original && (cambioComercio().length > 0 || cambioCats() || cambioHorario());

function revisarCambios() {
  const si = hayCambios();
  $('btnGuardar').disabled = !si;
  $('estadoGuardar').className = `text-[13px] ${si ? 'text-amber-600' : 'text-slate-400'}`;
  $('estadoGuardar').innerHTML = si ? '<i class="fas fa-circle text-[8px] mr-1 align-middle"></i>Cambios sin guardar' : 'Sin cambios';
}
window.addEventListener('beforeunload', (e) => { if (hayCambios()) { e.preventDefault(); e.returnValue = ''; } });

// ---------- validar y guardar ----------
const urlLimpia = (v) => { const t = String(v || '').trim(); if (!t) return ''; return /^https?:\/\//i.test(t) ? t : `https://${t}`; };
const digitos = (v) => String(v || '').replace(/\D/g, '');

function validar() {
  const errores = [];
  document.querySelectorAll('.campo.error').forEach((el) => el.classList.remove('error'));
  const marcar = (inputId, msg, tab) => { $(inputId)?.closest('.campo')?.classList.add('error'); errores.push({ msg, tab }); };
  if (!String(actual.comercio.nombre || '').trim()) marcar('fNombre', 'El nombre no puede estar vacío.', 'general');
  const tel = digitos(actual.comercio.telefono);
  if (tel && tel.length !== 10 && tel.length !== 11) marcar('fTelefono', 'El teléfono debe tener 10 dígitos.', 'general');
  const wa = digitos(actual.comercio.whatsapp);
  if (wa && wa.length !== 10 && wa.length !== 11) marcar('fWhatsapp', 'El WhatsApp debe tener 10 dígitos.', 'general');
  if (!actual.comercio.tiendaFisica && !actual.comercio.tiendaOnline) errores.push({ msg: 'Escoge al menos un tipo de tienda: física u online.', tab: 'general' });
  if (!actual.comercio.idMunicipio) marcar('fMunicipio', 'Escoge el municipio.', 'ubicacion');
  for (const d of DIAS) {
    const h = actual.horario[d];
    if (h.abierto && (!h.apertura || !h.cierre)) errores.push({ msg: `Falta la hora del ${NOMBRE_DIA[d]}.`, tab: 'horario' });
  }
  return errores;
}

async function guardar() {
  const errores = validar();
  if (errores.length) { activarTab(errores[0].tab); toast(errores[0].msg, false); return; }
  const btn = $('btnGuardar');
  btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    // 1) Datos del comercio (solo lo que cambió)
    const claves = cambioComercio();
    if (claves.length) {
      const payload = {};
      for (const k of claves) {
        let v = actual.comercio[k];
        if (['facebook', 'instagram', 'tiktok', 'webpage'].includes(k)) v = urlLimpia(v);
        if (typeof v === 'string') v = v.trim();
        payload[k] = v === '' ? null : v;
      }
      const { error } = await supabase.from('Comercios').update(payload).eq('id', id);
      if (error) throw error;
    }
    // 2) Categorías y subcategorías (igual que el formulario viejo)
    if (cambioCats()) {
      const [a, b] = await Promise.all([
        supabase.from('ComercioCategorias').delete().eq('idComercio', id),
        supabase.from('ComercioSubcategorias').delete().eq('idComercio', id),
      ]);
      if (a.error) throw a.error; if (b.error) throw b.error;
      if (actual.categorias.length) {
        const { error } = await supabase.from('ComercioCategorias').insert(actual.categorias.map((c) => ({ idComercio: id, idCategoria: c })));
        if (error) throw error;
      }
      if (actual.subcategorias.length) {
        const { error } = await supabase.from('ComercioSubcategorias').insert(actual.subcategorias.map((s) => ({ idComercio: id, idSubcategoria: s })));
        if (error) throw error;
      }
      await supabase.from('Comercios').update({
        categoria: actual.categorias.length ? null : 'Sin categoría',
        subCategorias: actual.subcategorias.length ? null : 'Sin subcategoría',
      }).eq('id', id);
    }
    // 3) Horario
    if (cambioHorario()) {
      const filas = DIAS.map((d) => {
        const h = actual.horario[d];
        return { idComercio: id, diaSemana: d, apertura: h.abierto ? h.apertura : null, cierre: h.abierto ? h.cierre : null, cerrado: !h.abierto };
      });
      const { error } = await supabase.from('Horarios').upsert(filas, { onConflict: 'idComercio,diaSemana' });
      if (error) throw error;
    }
    original = clonar({ ...actual, _info: original._info });
    $('hNombre').textContent = actual.comercio.nombre;
    toast('Cambios guardados');
  } catch (error) {
    const t = String(error?.message || '').toLowerCase();
    if (t.includes('propiedad pendiente de verificacion')) toast('Propiedad pendiente de verificación: no se puede cambiar nombre, teléfono, dirección ni coordenadas.', false);
    else if (t.includes('cambios bloqueados')) toast('Nombre, coordenadas y logo requieren aprobación manual de Findixi.', false);
    else toast(`No se pudo guardar: ${error?.message || error}`, false);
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

cargar().catch((e) => { console.error(e); $('cargando').textContent = 'Ocurrió un error cargando el comercio.'; });
