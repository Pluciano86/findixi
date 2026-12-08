// Editor de comercio (admin): pestañas, un solo botón de guardar y aviso de cambios sin guardar.
// Guarda en las mismas tablas que el formulario viejo. Las fotos, el plan, el menú web y las sucursales se guardan al instante.
import { supabase } from '../shared/supabaseClient.js';
import { getAppBaseUrl } from '../shared/runtimeConfig.js';

const $ = (id) => document.getElementById(id);
const id = Number(new URLSearchParams(location.search).get('id'));
// La misma pantalla sirve al admin y al dueño (panel de comercio): <body data-modo="dueno">.
// La copia de este archivo en comercio/js/ debe quedar IGUAL a la de admin/js/.
const DUENO = document.body.dataset.modo === 'dueno';
const RUTA_PLANES = `./paquetes.html?id=${id}`;
let nivel = 0;          // plan del comercio
let provisional = false; // dueño con acceso provisional (14 días)
const puede = (min) => !DUENO || nivel >= min;
const NOMBRE_PLAN = ['Findixi Basic', 'Findixi Regular', 'Findixi Plus', 'Findixi Premium'];
const candado = (min) => `<span class="inline-flex items-center gap-1 rounded-full bg-[#fff1e0] px-2.5 py-0.5 text-[12px] font-semibold text-[#9a4508]"><i class="fas fa-lock text-[10px]"></i>Con ${NOMBRE_PLAN[min]}</span>`;
const DIAS = [1, 2, 3, 4, 5, 6, 0];
const NOMBRE_DIA = { 0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' };
const CAMPOS = ['nombre', 'nombreSucursal', 'telefono', 'whatsapp', 'descripcion', 'facebook', 'instagram', 'tiktok', 'webpage',
  'direccion', 'idMunicipio', 'latitud', 'longitud', 'tiendaFisica', 'tiendaOnline', 'colorPrimario', 'colorSecundario', 'activo', 'estado_listing',
  'habilitado_por_admin', 'permite_perfil', 'aparece_en_cercanos', 'permite_menu', 'permite_especiales', 'permite_ordenes'];
const PERMISOS = [
  ['permite_perfil', 'Perfil completo', 'Se puede abrir su perfil desde las tarjetas.'],
  ['aparece_en_cercanos', 'Aparece en "cerca de"', 'Sale en las secciones de lugares cercanos.'],
  ['permite_menu', 'Menú', 'Muestra el botón Ver Menú.'],
  ['permite_especiales', 'Almuerzos y Happy Hours', 'Muestra sus especiales.'],
  ['permite_ordenes', 'Órdenes en línea', 'Permite ordenar desde Findixi.'],
];
const BUCKET = 'galeriacomercios';
const LOGO_VACIO = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/logoNoActivo.png';
const BASE_PUBLICA = 'https://test.findixi.com';

let original = null;   // lo que hay en la base de datos
let actual = null;     // lo que está en pantalla
let info = {};         // fila completa del comercio
let catalogo = { categorias: [], subcategorias: [], municipios: [], amenidades: [], planes: [] };
let mapa = null, pin = null;

const clonar = (o) => JSON.parse(JSON.stringify(o));
// Algunos navegadores (selector de hora/fecha/color) solo avisan con 'change'; escuchamos los dos.
const alCambiar = (el, fn) => { el.addEventListener('input', fn); el.addEventListener('change', fn); };
const hora = (t) => (t ? String(t).slice(0, 5) : '');
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmtFecha = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico', year: 'numeric', month: '2-digit', day: '2-digit' });
const hoyPR = (dias = 0) => fmtFecha.format(new Date(Date.now() + dias * 86400000));
const fechaBonita = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-PR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const urlPublica = (v) => {
  if (!v) return '';
  let d = String(v); try { d = decodeURIComponent(d); } catch { /* sin cambio */ }
  if (/^https?:\/\//i.test(d)) return d;
  return supabase.storage.from(BUCKET).getPublicUrl(d.replace(/^public\//i, '').replace(/^galeriacomercios\//i, '')).data.publicUrl;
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
  const { data: u } = await supabase.auth.getSession().then(({ data, error }) => ({ data: { user: data?.session?.user || null }, error })); // local: sin ir al servidor
  if (!u?.user) { location.href = `./login.html${DUENO ? `?returnTo=${encodeURIComponent(location.pathname + location.search)}` : ''}`; return; }
  if (!Number.isFinite(id) || id <= 0) { $('cargando').textContent = 'Falta el id del comercio en el enlace.'; return; }

  const [c, cats, subs, munis, rc, rs, hs, ams, ra, esp, planes] = await Promise.all([
    supabase.from('Comercios').select('*').eq('id', id).maybeSingle(),
    supabase.from('Categorias').select('id, nombre, activa').order('nombre'),
    supabase.from('subCategoria').select('id, nombre, idCategoria').eq('activo', true).order('nombre'),
    supabase.from('Municipios').select('id, nombre').order('nombre'),
    supabase.from('ComercioCategorias').select('idCategoria').eq('idComercio', id),
    supabase.from('ComercioSubcategorias').select('idSubcategoria').eq('idComercio', id),
    supabase.from('Horarios').select('diaSemana, apertura, cierre, cerrado').eq('idComercio', id),
    supabase.from('Amenidades').select('id, nombre, icono').order('nombre'),
    supabase.from('comercioAmenidades').select('idAmenidad').eq('idComercio', id),
    supabase.from('comercio_horario_especial').select('id, fecha, cerrado, apertura, cierre, motivo').eq('comercio_id', id).eq('activo', true).gte('fecha', hoyPR()).order('fecha'),
    supabase.from('planes').select('id, nombre, nivel, precio, activo, orden, descripcion_corta').order('orden'),
  ]);
  if (c.error || !c.data) { $('cargando').textContent = 'No se pudo cargar el comercio.'; return; }
  catalogo = { categorias: (cats.data || []).filter((k) => k.activa !== false || (rc.data || []).some((r) => Number(r.idCategoria) === k.id)), subcategorias: subs.data || [], municipios: munis.data || [], amenidades: ams.data || [], planes: planes.data || [] };
  info = c.data;
  nivel = Number(info.plan_nivel) || 0;
  if (DUENO) {
    const { data: r } = await supabase.from('reclamos_comercio').select('estado').eq('idComercio', id).in('estado', ['provisional', 'en_revision']).limit(1).maybeSingle();
    provisional = Boolean(r);
  }

  const horario = {};
  for (const d of DIAS) {
    const h = (hs.data || []).find((x) => Number(x.diaSemana) === d);
    horario[d] = h ? { abierto: !h.cerrado && !!h.apertura && !!h.cierre, apertura: hora(h.apertura) || '09:00', cierre: hora(h.cierre) || '17:00' }
                   : { abierto: false, apertura: '09:00', cierre: '17:00' };
  }
  original = {
    comercio: Object.fromEntries(CAMPOS.map((k) => [k, info[k] ?? (k === 'tiendaFisica' ? true : k === 'tiendaOnline' ? false : '')])),
    categorias: (rc.data || []).map((r) => Number(r.idCategoria)).sort((a, b) => a - b),
    subcategorias: (rs.data || []).map((r) => Number(r.idSubcategoria)).sort((a, b) => a - b),
    amenidades: (ra.data || []).map((r) => Number(r.idAmenidad)).sort((a, b) => a - b),
    horario,
    especiales: (esp.data || []).map((e) => ({ id: e.id, fecha: e.fecha, cerrado: !!e.cerrado, apertura: hora(e.apertura) || '10:00', cierre: hora(e.cierre) || '15:00', motivo: e.motivo || '' })),
  };
  if (esp.error) console.warn('Horarios especiales no disponibles', esp.error);
  actual = clonar(original);

  pintarEncabezado();
  pintarGeneral();
  pintarUbicacion();
  pintarHorario();
  pintarEspeciales();
  pintarSugerencias();
  pintarColores();
  pintarPlan();
  if ($('linkFormViejo')) $('linkFormViejo').href = `./editarComercio.html?id=${id}`;
  if (DUENO) prepararDueno();
  $('cargando').classList.add('hidden');
  $('app').classList.remove('hidden');
  activarTab(location.hash.replace('#', '') || 'general');
  revisarCambios();
  // Lo que no bloquea la pantalla
  cargarFotos();
  cargarMenu();
  cargarSucursales();
  if (DUENO) cargarPedidos();
}

// ---------- encabezado ----------
function pintarEncabezado() {
  $('hPortada').src = info.portada || '';
  $('hLogo').src = info.logo || LOGO_VACIO;
  $('hNombre').textContent = info.nombre || 'Sin nombre';
  const cat = catalogo.categorias.find((x) => original.categorias.includes(x.id))?.nombre;
  $('hSub').textContent = [cat, info.municipio, `ID ${info.id}`].filter(Boolean).join(' · ');
  const chips = [];
  if (info.activo === false) chips.push(['bg-red-100 text-red-700', 'Inactivo']);
  if (info.estado_listing === 'publicado') chips.push(['bg-green-100 text-green-700', '<i class="fas fa-circle text-[7px] mr-1 align-middle"></i>Publicado']);
  else if (info.estado_listing) chips.push(['bg-slate-100 text-slate-600', esc(info.estado_listing === 'borrador' ? 'Borrador' : info.estado_listing)]);
  const prop = { no_reclamado: ['bg-amber-100 text-amber-700', 'No reclamado'], verificado: ['bg-green-100 text-green-700', '<i class="fas fa-check mr-1"></i>Verificado'] }[info.estado_propiedad];
  if (prop) chips.push(prop); else if (info.estado_propiedad) chips.push(['bg-slate-100 text-slate-600', esc(info.estado_propiedad)]);
  if (info.habilitado_por_admin && info.estado_propiedad !== 'verificado') chips.push(['bg-violet-100 text-violet-700', 'Habilitado por Findixi']);
  if (info.plan_nombre) chips.push(['bg-sky-100 text-sky-700', esc(info.plan_nombre.replace(/^Findixi\s+/i, 'Plan '))]);
  $('hEstados').innerHTML = chips.map(([cls, t]) => `<span class="rounded-full px-2 py-0.5 ${cls}">${t}</span>`).join('');
  $('hVer').href = `${BASE_PUBLICA}/perfilComercio.html?id=${info.id}`;
}

// ---------- general ----------
function enlazar(inputId, clave) {
  const el = $(inputId);
  el.value = actual.comercio[clave] ?? '';
  alCambiar(el, () => { actual.comercio[clave] = el.value; revisarCambios(); });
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
  ['Nombre', 'NombreSucursal', 'Telefono', 'Whatsapp', 'Facebook', 'Instagram', 'Tiktok', 'Webpage', 'Descripcion']
    .forEach((n) => enlazar(`f${n}`, n.charAt(0).toLowerCase() + n.slice(1)));
  $('filaSucursal').classList.toggle('hidden', !info.tieneSucursales && !info.nombreSucursal);
  const cont = () => { $('fDescCont').textContent = `${($('fDescripcion').value || '').length.toLocaleString('es-PR')} / 2,000`; };
  alCambiar($('fDescripcion'), cont); cont();
  $('fTiendaFisica').onclick = () => { actual.comercio.tiendaFisica = !actual.comercio.tiendaFisica; pintarTienda(); revisarCambios(); };
  $('fTiendaOnline').onclick = () => { actual.comercio.tiendaOnline = !actual.comercio.tiendaOnline; pintarTienda(); revisarCambios(); };
  pintarTienda();
  pintarCategorias();
  pintarAmenidades();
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
    if (clave === 'categorias' && !puede(1)) actual.categorias = []; // plan Basic: 1 categoría
    actual[clave].push(Number(p.dataset.poner)); actual[clave].sort((a, b) => a - b);
    pintarCategorias(); revisarCambios();
    $(opcId).classList.remove('hidden'); $(opcId).classList.add('flex');
  });
}
manejarChips('catSel', 'catOpciones', 'categorias');
manejarChips('subSel', 'subOpciones', 'subcategorias');

function pintarAmenidades() {
  $('amenidades').innerHTML = catalogo.amenidades.map((a) => {
    const on = actual.amenidades.includes(a.id);
    return `<button type="button" data-amenidad="${a.id}" class="chip border ${on ? 'border-[#3ea6c4] bg-[#3ea6c4] text-white' : 'border-slate-200 bg-white text-slate-600'}"><i class="${esc(a.icono || 'fas fa-check')}"></i>${esc(a.nombre)}</button>`;
  }).join('') || '<span class="text-[13px] text-slate-400">No hay amenidades en el catálogo.</span>';
}
$('amenidades').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-amenidad]');
  if (!b) return;
  const a = Number(b.dataset.amenidad);
  actual.amenidades = actual.amenidades.includes(a) ? actual.amenidades.filter((x) => x !== a) : [...actual.amenidades, a].sort((x, y) => x - y);
  pintarAmenidades(); revisarCambios();
});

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

function ponerPin(lat, lng) {
  pin = L.marker([lat, lng], { draggable: !DUENO }).addTo(mapa).on('dragend', (e) => { const p = e.target.getLatLng(); moverPin(p.lat, p.lng); });
}

function moverPin(lat, lng, centrar = false) {
  actual.comercio.latitud = Number(lat.toFixed(7));
  actual.comercio.longitud = Number(lng.toFixed(7));
  if (pin) pin.setLatLng([lat, lng]); else ponerPin(lat, lng);
  if (centrar) mapa.setView([lat, lng], 17);
  mostrarCoords(); revisarCambios();
}

function iniciarMapa() {
  if (mapa || typeof L === 'undefined') { mapa?.invalidateSize(); return; }
  const lat = Number(actual.comercio.latitud), lng = Number(actual.comercio.longitud);
  const tiene = Number.isFinite(lat) && Number.isFinite(lng) && lat && lng;
  mapa = L.map('mapa').setView(tiene ? [lat, lng] : [18.22, -66.45], tiene ? 17 : 9);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(mapa);
  if (tiene) ponerPin(lat, lng);
  if (!DUENO) mapa.on('click', (e) => moverPin(e.latlng.lat, e.latlng.lng));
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

// ---------- sucursales (se guardan al instante) ----------
async function cargarSucursales() {
  const [a, b] = await Promise.all([
    supabase.from('ComercioSucursales').select('id, comercio_id, sucursal_id').eq('comercio_id', id),
    supabase.from('ComercioSucursales').select('id, comercio_id, sucursal_id').eq('sucursal_id', id),
  ]);
  const ids = new Set([...(a.data || []).map((r) => r.sucursal_id), ...(b.data || []).map((r) => r.comercio_id)].filter((x) => x !== id));
  let nombres = [];
  if (ids.size) {
    const { data } = await supabase.from('Comercios').select('id, nombre, nombreSucursal, municipio').in('id', [...ids]);
    nombres = data || [];
  }
  const principal = (b.data || [])[0]?.comercio_id;
  $('sucursalInfo').innerHTML = principal
    ? `Este local es sucursal de <b>${esc(nombres.find((n) => n.id === principal)?.nombre || `ID ${principal}`)}</b>.`
    : (ids.size ? '' : 'No tiene sucursales enlazadas.');
  $('sucursalLista').innerHTML = nombres.map((n) => `<a href="${DUENO ? '#' : `./comercio.html?id=${n.id}`}" class="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-[14px]">
      <span>${esc(n.nombre)}${n.nombreSucursal ? ` <span class="text-slate-500">· ${esc(n.nombreSucursal)}</span>` : ''}</span>
      <span class="text-[12px] text-slate-400">${esc(n.municipio || '')} · ID ${n.id} <i class="fas fa-chevron-right ml-1"></i></span></a>`).join('');
}
$('btnAbrirSucursal').onclick = () => { $('sucursalBuscar').classList.toggle('hidden'); $('sucursalTexto').focus(); };
let tSuc = null;
$('sucursalTexto').addEventListener('input', () => {
  clearTimeout(tSuc);
  tSuc = setTimeout(async () => {
    const q = $('sucursalTexto').value.trim();
    if (q.length < 2) { $('sucursalResultados').innerHTML = ''; return; }
    const { data } = await supabase.from('Comercios').select('id, nombre, nombreSucursal, municipio').ilike('nombre', `%${q}%`).neq('id', id).limit(8);
    $('sucursalResultados').innerHTML = (data || []).map((n) => `<button type="button" data-suc="${n.id}" class="w-full text-left rounded-lg bg-white border border-slate-200 px-3 py-2 text-[14px]">${esc(n.nombre)}${n.nombreSucursal ? ` · ${esc(n.nombreSucursal)}` : ''} <span class="text-[12px] text-slate-400">${esc(n.municipio || '')} · ID ${n.id}</span></button>`).join('')
      || '<p class="text-[13px] text-slate-400 px-1">Nada con ese nombre.</p>';
  }, 300);
});
$('sucursalResultados').addEventListener('click', async (ev) => {
  const b = ev.target.closest('[data-suc]');
  if (!b) return;
  const suc = Number(b.dataset.suc);
  if (!b.dataset.confirmar) { b.dataset.confirmar = '1'; b.insertAdjacentHTML('beforeend', ' <b class="text-[#fb8500]">· Toca otra vez para enlazar</b>'); return; }
  const { data: ya } = await supabase.from('ComercioSucursales').select('id').eq('comercio_id', id).eq('sucursal_id', suc).maybeSingle();
  if (!ya) {
    const { error } = await supabase.from('ComercioSucursales').insert({ comercio_id: id, sucursal_id: suc });
    if (error) return toast(`No se pudo enlazar: ${error.message}`, false);
  }
  if (!info.tieneSucursales) { await supabase.from('Comercios').update({ tieneSucursales: true }).eq('id', id); info.tieneSucursales = true; $('filaSucursal').classList.remove('hidden'); }
  $('sucursalTexto').value = ''; $('sucursalResultados').innerHTML = ''; $('sucursalBuscar').classList.add('hidden');
  toast('Sucursal enlazada'); cargarSucursales();
});

// ---------- horario regular ----------
function pintarHorario() {
  $('horario').innerHTML = DIAS.map((d) => {
    const h = actual.horario[d];
    return `<div class="flex items-center gap-2 py-2 border-b last:border-0 border-slate-100" data-dia="${d}">
      <span class="w-24 text-[14px] font-medium ${h.abierto ? 'text-slate-700' : 'text-slate-400'}">${NOMBRE_DIA[d]}</span>
      <button type="button" class="switch ${h.abierto ? 'on' : ''}" data-switch aria-label="Abierto el ${NOMBRE_DIA[d]}"></button>
      ${h.abierto
        ? `<input type="time" data-ap value="${h.apertura}" class="ml-1 rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[122px]"><span class="text-slate-400 text-[12px]">a</span><input type="time" data-ci value="${h.cierre}" class="rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[122px]">`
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
alCambiar($('horario'), (ev) => {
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

// ---------- feriados y horarios especiales ----------
function pascua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  return new Date(Date.UTC(y, Math.floor((h + l - 7 * m + 114) / 31) - 1, ((h + l - 7 * m + 114) % 31) + 1));
}
const iso = (d) => d.toISOString().slice(0, 10);
function nEsimoDia(y, mes, diaSemana, n) { // n = 1..4, o -1 para el último
  if (n > 0) { const d = new Date(Date.UTC(y, mes, 1)); d.setUTCDate(1 + ((diaSemana - d.getUTCDay() + 7) % 7) + (n - 1) * 7); return d; }
  const d = new Date(Date.UTC(y, mes + 1, 0)); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - diaSemana + 7) % 7)); return d;
}
function fechasComunes(y) {
  const vs = pascua(y); vs.setUTCDate(vs.getUTCDate() - 2);
  return [
    [`${y}-01-01`, 'Año Nuevo'], [`${y}-01-06`, 'Día de Reyes'], [iso(vs), 'Viernes Santo'],
    [iso(nEsimoDia(y, 4, 1, -1)), 'Memorial Day'], [`${y}-07-04`, 'Independencia de EE. UU.'], [`${y}-07-25`, 'Día de la Constitución'],
    [iso(nEsimoDia(y, 8, 1, 1)), 'Día del Trabajo'], [`${y}-11-19`, 'Descubrimiento de Puerto Rico'], [iso(nEsimoDia(y, 10, 4, 4)), 'Acción de Gracias'],
    [`${y}-12-24`, 'Nochebuena'], [`${y}-12-25`, 'Navidad'], [`${y}-12-31`, 'Despedida de Año'],
  ];
}
function pintarSugerencias() {
  const desde = hoyPR(), hasta = hoyPR(120), y = Number(desde.slice(0, 4));
  const usadas = new Set(actual.especiales.map((e) => e.fecha));
  const lista = [...fechasComunes(y), ...fechasComunes(y + 1)].filter(([f]) => f >= desde && f <= hasta && !usadas.has(f)).sort();
  $('espSugerencias').innerHTML = lista.map(([f, n]) => `<button type="button" data-sug="${f}" data-motivo="${esc(n)}" class="chip bg-white border border-slate-200 text-slate-700"><i class="fas fa-plus text-[10px] text-[#3ea6c4]"></i>${esc(n)} <span class="text-slate-400">${new Date(`${f}T12:00:00`).toLocaleDateString('es-PR', { day: 'numeric', month: 'short' })}</span></button>`).join('')
    || '<span class="text-[13px] text-slate-400">No hay fechas comunes en los próximos meses.</span>';
}
function agregarEspecial(fecha, motivo = '') {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '')) return toast('Escoge una fecha.', false);
  if (fecha < hoyPR()) return toast('Esa fecha ya pasó.', false);
  if (actual.especiales.some((e) => e.fecha === fecha)) return toast('Esa fecha ya está en la lista.', false);
  actual.especiales.push({ fecha, cerrado: true, apertura: '10:00', cierre: '15:00', motivo });
  actual.especiales.sort((a, b) => a.fecha.localeCompare(b.fecha));
  pintarEspeciales(); pintarSugerencias(); revisarCambios();
}
function pintarEspeciales() {
  $('especiales').innerHTML = actual.especiales.map((e, i) => `<div class="rounded-xl border ${e.cerrado ? 'border-red-200 bg-red-50/50' : 'border-amber-200 bg-amber-50/60'} p-2.5 space-y-2" data-esp="${i}">
      <div class="flex items-center justify-between gap-2">
        <span class="text-[14px] font-medium text-slate-700 capitalize">${fechaBonita(e.fecha)}</span>
        <button type="button" data-esp-quitar class="text-[12px] text-slate-500"><i class="fas fa-xmark mr-1"></i>Quitar</button>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button type="button" data-esp-modo="cerrado" class="chip ${e.cerrado ? 'bg-red-600 text-white' : 'bg-white border border-slate-200 text-slate-600'}">Cerrado</button>
        <button type="button" data-esp-modo="horas" class="chip ${!e.cerrado ? 'bg-amber-500 text-white' : 'bg-white border border-slate-200 text-slate-600'}">Horario distinto</button>
        ${e.cerrado ? '' : `<input type="time" data-esp-ap value="${e.apertura}" class="rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[122px] bg-white"><span class="text-slate-400 text-[12px]">a</span><input type="time" data-esp-ci value="${e.cierre}" class="rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[122px] bg-white">`}
      </div>
      <input data-esp-motivo value="${esc(e.motivo)}" maxlength="80" placeholder="Motivo (opcional): Navidad, inventario, evento privado…" class="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-[13px] bg-white">
    </div>`).join('') || '<p class="text-[13px] text-slate-400">No hay fechas especiales. Se usa el horario regular todos los días.</p>';
}
$('especiales').addEventListener('click', (ev) => {
  const fila = ev.target.closest('[data-esp]');
  if (!fila) return;
  const i = Number(fila.dataset.esp);
  if (ev.target.closest('[data-esp-quitar]')) { actual.especiales.splice(i, 1); pintarEspeciales(); pintarSugerencias(); revisarCambios(); return; }
  const m = ev.target.closest('[data-esp-modo]');
  if (m) { actual.especiales[i].cerrado = m.dataset.espModo === 'cerrado'; pintarEspeciales(); revisarCambios(); }
});
alCambiar($('especiales'), (ev) => {
  const fila = ev.target.closest('[data-esp]');
  if (!fila) return;
  const e = actual.especiales[Number(fila.dataset.esp)];
  if (ev.target.matches('[data-esp-ap]')) e.apertura = ev.target.value;
  if (ev.target.matches('[data-esp-ci]')) e.cierre = ev.target.value;
  if (ev.target.matches('[data-esp-motivo]')) e.motivo = ev.target.value;
  revisarCambios();
});
$('btnEspAgregar').onclick = () => { agregarEspecial($('espFecha').value); $('espFecha').value = ''; };
// Al escoger la fecha en el calendario se añade sola.
$('espFecha').addEventListener('change', () => { if (/^\d{4}-\d{2}-\d{2}$/.test($('espFecha').value)) { agregarEspecial($('espFecha').value); $('espFecha').value = ''; } });
$('espSugerencias').addEventListener('click', (ev) => { const b = ev.target.closest('[data-sug]'); if (b) agregarEspecial(b.dataset.sug, b.dataset.motivo); });

// ---------- fotos (se guardan al instante) ----------
let imagenes = [];
async function cargarFotos() {
  const { data, error } = await supabase.from('imagenesComercios').select('id, imagen, portada, logo, ruta').eq('idComercio', id).order('id');
  if (error) { $('galeria').innerHTML = '<p class="text-[13px] text-red-600">No se pudieron cargar las fotos.</p>'; return; }
  imagenes = data || [];
  const logo = imagenes.find((x) => x.logo);
  $('fotoLogo').src = logo ? urlPublica(logo.imagen) : (info.logo || LOGO_VACIO);
  const galeria = imagenes.filter((x) => !x.logo);
  $('galeria').innerHTML = galeria.map((x) => `<div class="relative rounded-xl overflow-hidden border ${x.portada ? 'border-[#fb8500] ring-2 ring-[#fb8500]' : 'border-slate-200'}">
      <button type="button" data-portada="${x.id}" class="block w-full"><img src="${esc(urlPublica(x.imagen))}" class="w-full h-28 object-cover bg-slate-100" loading="lazy" alt=""></button>
      ${x.portada ? '<span class="absolute top-1.5 left-1.5 rounded-full bg-[#fb8500] text-white text-[11px] font-semibold px-2 py-0.5">Portada</span>' : ''}
      <button type="button" data-archivar="${x.id}" title="Quitar" class="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-white/90 text-slate-600 shadow text-[12px]"><i class="fas fa-box-archive"></i></button>
    </div>`).join('') || '<p class="col-span-full text-[13px] text-slate-400">No hay fotos todavía.</p>';
}

async function archivar(filas, motivo) {
  if (!filas.length) return;
  const { error } = await supabase.from('imagenesComercios_archivo').insert(filas.map((f) => ({ id: f.id, idComercio: id, imagen: f.imagen, portada: f.portada, logo: f.logo, ruta: f.ruta ?? null, motivo })));
  if (error) throw error;
  const { error: e2 } = await supabase.from('imagenesComercios').delete().in('id', filas.map((f) => f.id));
  if (e2) throw e2;
}

// Achica fotos grandes en el teléfono/computadora antes de subirlas (sube rápido aunque la señal esté lenta)
async function achicar(file) {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type) || file.size < 1.2 * 1024 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const escala = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * escala); c.height = Math.round(bmp.height * escala);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const png = file.type === 'image/png';
    const blob = await new Promise((r) => c.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.88));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, png ? '.png' : '.jpg'), { type: blob.type });
  } catch { return file; }
}

const conTiempo = (promesa, ms, mensaje) => Promise.race([promesa, new Promise((_, no) => setTimeout(() => no(new Error(mensaje)), ms))]);

async function subirArchivo(file, prefijo) {
  if (!file?.type?.startsWith('image/')) throw new Error('El archivo no es una imagen.');
  if (DUENO) file = await achicar(file);
  if (file.size > 8 * 1024 * 1024) throw new Error('La imagen pesa más de 8 MB.');
  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
  const nombre = `${prefijo}_${Date.now()}_${crypto.randomUUID()}.${ext}`;
  const { error } = await conTiempo(
    supabase.storage.from(BUCKET).upload(nombre, file, { cacheControl: '3600', upsert: false, contentType: file.type }),
    90000, 'La subida está tardando demasiado. Revisa tu conexión e intenta otra vez.');
  if (error) throw error;
  return nombre;
}

const API_IMAGEN = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:8888/.netlify/functions/imagen-revisar'
  : 'https://test.findixi.com/.netlify/functions/imagen-revisar';

async function llamarImagen(datos) {
  const { data: { session } } = await supabase.auth.getSession();
  let r;
  try {
    r = await fetch(API_IMAGEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
      body: JSON.stringify(datos),
      signal: AbortSignal.timeout(40000),
    });
  } catch (e) {
    throw new Error(e?.name === 'TimeoutError' ? 'La revisión está tardando demasiado. Intenta otra vez en un ratito.' : 'No pudimos conectar. Revisa tu conexión e intenta otra vez.');
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(d.error || `Error ${r.status}`);
  return d;
}

// ---------- Tus pedidos a Findixi (dueño) ----------
const NOMBRE_PEDIDO = { logo: 'Cambio de logo', galeria: 'Foto para la galería', nombre: 'Cambio de nombre', coordenadas: 'Cambio de ubicación' };
const RAZON_GENERICA = {
  logo: 'No cumple con las guías de Findixi para logos.',
  galeria: 'No cumple con las guías de Findixi para fotos.',
  nombre: 'No pudimos confirmar el nombre nuevo.',
  coordenadas: 'No pudimos confirmar la ubicación nueva.',
};
const claveVisto = () => `findixi_pedidos_visto_${id}`;
const fechaCorta = (f) => (f ? new Date(f).toLocaleDateString('es-PR', { day: 'numeric', month: 'short' }) : '');

function estadoPedido(p) {
  if (p.estado === 'pendiente') return { txt: 'En revisión', cls: 'bg-[#fff4e5] text-[#9a5300]', icono: 'fa-hourglass-half' };
  if (p.estado === 'aprobada') return { txt: p.por_ai ? 'Aprobado al momento' : 'Aprobado', cls: 'bg-[#e8f6ee] text-[#1f7a45]', icono: 'fa-check' };
  if (p.estado === 'cancelada') return { txt: 'Quitado por Findixi', cls: 'bg-slate-100 text-slate-600', icono: 'fa-ban' };
  return { txt: p.por_ai ? 'No pasó la revisión' : 'No aprobado', cls: 'bg-[#fdecea] text-[#a3261b]', icono: 'fa-xmark' };
}
function razonesPedido(p) {
  if (p.estado === 'pendiente' || (p.estado === 'aprobada' && !p.razones.length)) return [];
  return p.razones.length ? p.razones : (p.estado === 'rechazada' ? [RAZON_GENERICA[p.campo]] : []);
}

async function cargarPedidos() {
  let pedidos = [];
  try { pedidos = (await llamarImagen({ accion: 'mis_solicitudes', idComercio: id })).pedidos || []; }
  catch (e) { console.warn('pedidos', e); return; }
  pintarPedidos(pedidos);
  pintarAvisoPedidos(pedidos);
}

function pintarPedidos(pedidos) {
  $('tarjetaPedidos')?.remove();
  const lista = pedidos.filter((p) => !(p.por_ai && p.apelado));
  if (!lista.length) return;
  const fila = (p) => {
    const e = estadoPedido(p);
    const img = p.imagen
      ? `<img src="${esc(p.imagen)}" alt="" class="h-12 w-12 shrink-0 ${p.campo === 'logo' ? 'rounded-full object-contain bg-white ring-1 ring-black/5' : 'rounded-lg object-cover'}">`
      : `<span class="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500"><i class="fas ${p.campo === 'nombre' ? 'fa-font' : 'fa-location-dot'}"></i></span>`;
    const razones = razonesPedido(p);
    return `<li class="flex gap-3 py-3">${img}<div class="min-w-0 flex-1">
      <div class="flex flex-wrap items-center gap-x-2 gap-y-1"><p class="text-[14px] font-semibold text-[#023047]">${esc(NOMBRE_PEDIDO[p.campo] || p.campo)}${p.nombre ? `: ${esc(p.nombre)}` : ''}</p>
        <span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-medium ${e.cls}"><i class="fas ${e.icono} text-[10px]"></i>${e.txt}</span></div>
      <p class="text-[12px] text-slate-500">${p.es_apelacion ? 'Apelación · ' : ''}${fechaCorta(p.creado)}${p.revisado && p.estado !== 'pendiente' ? ` · respondido ${fechaCorta(p.revisado)}` : ''}</p>
      ${razones.length ? `<ul class="mt-1 list-disc pl-4 text-[13px] text-[#5b4636]">${razones.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>` : ''}
    </div></li>`;
  };
  document.querySelector('[data-panel="fotos"]').insertAdjacentHTML('beforeend', `<section id="tarjetaPedidos" class="tarjeta">
    <h2 class="text-[16px] font-semibold text-[#023047]">Tus pedidos a Findixi</h2>
    <p class="text-[13px] text-slate-500">Logos, fotos, nombre y ubicación que le pediste a Findixi, y lo que decidimos.</p>
    <ul class="divide-y divide-slate-100">${lista.slice(0, 15).map(fila).join('')}</ul></section>`);
}

function pintarAvisoPedidos(pedidos) {
  $('avisoPedidos')?.remove();
  let visto = '';
  try { visto = localStorage.getItem(claveVisto()) || ''; } catch { /* sin almacenamiento */ }
  // Las respuestas de una persona de Findixi que el dueño todavía no ha visto
  const nuevos = pedidos.filter((p) => p.estado !== 'pendiente' && !p.por_ai && p.revisado && p.revisado > visto);
  if (!nuevos.length) return;
  const p = nuevos[0];
  const e = estadoPedido(p);
  const ok = p.estado === 'aprobada';
  const razones = razonesPedido(p);
  const titulo = ok ? `Findixi aprobó tu ${(NOMBRE_PEDIDO[p.campo] || 'pedido').toLowerCase()}` : p.estado === 'cancelada' ? `Findixi quitó tu ${p.campo === 'logo' ? 'logo nuevo' : 'cambio'}` : `Findixi no aprobó tu ${(NOMBRE_PEDIDO[p.campo] || 'pedido').toLowerCase()}`;
  document.querySelector('[data-panel="general"]').parentElement.insertAdjacentHTML('afterbegin', `<div id="avisoPedidos" role="status" class="rounded-2xl border ${ok ? 'border-[#bfe5cf] bg-[#f1faf4]' : 'border-[#f5c2bd] bg-[#fff5f4]'} p-4">
    <div class="flex gap-3">
      <span class="grid h-9 w-9 shrink-0 place-items-center rounded-full ${e.cls}"><i class="fas ${e.icono}"></i></span>
      <div class="min-w-0 flex-1">
        <p class="text-[15px] font-semibold text-[#023047]">${esc(titulo)}</p>
        ${razones.length ? `<p class="text-[14px] text-[#5b4636]">${razones.map(esc).join(' ')}</p>` : ''}
        ${nuevos.length > 1 ? `<p class="text-[12px] text-slate-500 mt-0.5">Y ${nuevos.length - 1} respuesta${nuevos.length > 2 ? 's' : ''} más.</p>` : ''}
        <div class="mt-2 flex flex-wrap gap-2">
          <button type="button" data-ver-pedidos class="chip bg-[#023047] text-white font-semibold">Ver mis pedidos</button>
          <button type="button" data-entendido class="chip border border-slate-300 text-slate-600">Entendido</button>
        </div>
      </div>
    </div></div>`);
  const marcar = () => {
    const max = nuevos.map((x) => x.revisado).sort().at(-1);
    try { localStorage.setItem(claveVisto(), max); } catch { /* sin almacenamiento */ }
    $('avisoPedidos')?.remove();
  };
  $('avisoPedidos').querySelector('[data-entendido]').onclick = marcar;
  $('avisoPedidos').querySelector('[data-ver-pedidos]').onclick = () => {
    marcar(); activarTab('fotos');
    setTimeout(() => $('tarjetaPedidos')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  };
}

// Pantalla de espera mientras se sube y la AI revisa la imagen
function cargando(texto) {
  let el = $('capaCargando');
  if (!el) {
    el = document.createElement('div');
    el.id = 'capaCargando';
    el.setAttribute('role', 'status');
    el.className = 'fixed inset-0 z-[60] flex items-center justify-center bg-[#023047]/45 p-4';
    el.innerHTML = `<div class="w-[min(320px,100%)] rounded-2xl bg-white p-6 text-center shadow-xl">
      <div class="mx-auto h-12 w-12 rounded-full border-4 border-slate-200 border-t-[#fb8500] animate-spin"></div>
      <p data-t class="mt-4 text-[16px] font-semibold text-[#023047]"></p>
      <p class="mt-1 text-[13px] text-slate-500">Esto toma unos segundos.</p></div>`;
    document.body.appendChild(el);
  }
  el.querySelector('[data-t]').textContent = texto;
}
function listoCargando() { $('capaCargando')?.remove(); }

// Resultado de la revisión: logo puesto, en revisión, o rechazado (con apelación)
function ventanaImagen(tipo, r) {
  return new Promise((listo) => {
    const esLogo = tipo === 'logo';
    const d = document.createElement('dialog');
    d.className = 'rounded-2xl p-0 w-[min(440px,calc(100%-24px))] backdrop:bg-[#023047]/45';
    const circulo = (src) => `<div class="flex justify-center rounded-xl bg-slate-50 py-5"><div class="w-36 h-36 rounded-full overflow-hidden bg-white ring-1 ring-black/5" style="box-shadow:0 -12px 18px -7px rgba(0,0,0,.3)"><img src="${esc(src)}" alt="Tu logo" class="w-full h-full object-contain"></div></div>`;
    const cerrar = '<div class="flex justify-end"><button value="ok" class="chip bg-[#023047] text-white font-semibold">¡Perfecto!</button></div>';
    if (r.aprobado) {
      d.innerHTML = `<form method="dialog" class="p-5 space-y-3">
        <h3 class="text-[18px] font-semibold text-[#023047]">¡Tu logo se ve brutal!</h3>
        ${circulo(r.logo)}
        <p class="text-[14px] text-slate-600">Así sale en la app.${r.fondo === 'color' ? ' Llenamos el círculo con el color de fondo de tu logo.' : ''}</p>
        <p class="flex items-center gap-2 rounded-xl bg-[#e8f6ee] px-3 py-2 text-[14px] font-medium text-[#1f7a45]"><i class="fas fa-check"></i>Ya está puesto en tu negocio</p>
        ${cerrar}</form>`;
    } else if (r.en_revision) {
      d.innerHTML = `<form method="dialog" class="p-5 space-y-3">
        <h3 class="text-[18px] font-semibold text-[#023047]">Lo estamos revisando</h3>
        ${circulo(r.logo)}
        <p class="text-[14px] text-slate-600">No pudimos revisarlo al momento. Alguien de Findixi lo mira y te avisamos. Mientras tanto se queda tu logo de ahora.</p>
        ${cerrar}</form>`;
    } else {
      d.innerHTML = `<form method="dialog" class="p-5 space-y-3" data-paso="razones">
        <h3 class="text-[18px] font-semibold text-[#023047]">${esLogo ? 'Esto no parece un logo' : 'Esta foto no pasó'}</h3>
        <div class="flex justify-center rounded-xl bg-slate-50 p-3"><img src="${esc(r.imagen)}" alt="" class="max-h-40 rounded-lg object-contain"></div>
        <ul class="list-disc pl-5 space-y-1 text-[14px] text-[#023047]">${(r.razones || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
        <div class="flex justify-end gap-2 pt-1">
          <button value="otra" class="chip bg-[#023047] text-white font-semibold">Subir otra</button>
          <button type="button" data-apelar class="chip border border-[#023047] text-[#023047] font-semibold">Apelar</button>
        </div></form>`;
      d.querySelector('[data-apelar]').addEventListener('click', () => {
        d.querySelector('form').outerHTML = `<form method="dialog" class="p-5 space-y-3">
          <h3 class="text-[18px] font-semibold text-[#023047]">¿Tú crees que sí va?</h3>
          <p class="text-[14px] text-slate-600">Dinos por qué y alguien de Findixi la revisa a mano. Te avisamos.</p>
          <label class="block"><span class="etiqueta">¿Por qué debe aprobarse?</span><div class="campo mt-1"><textarea name="motivo" rows="3" required minlength="3" placeholder="${esLogo ? 'Ej: Ese es nuestro logo oficial.' : 'Ej: Es una foto de nuestro local.'}"></textarea></div></label>
          ${esLogo ? '<p class="text-[12px] text-slate-500">Mientras tanto se queda tu logo de ahora.</p>' : ''}
          <div class="flex justify-end gap-2"><button value="no" formnovalidate class="chip border border-slate-300 text-slate-600">Cancelar</button><button value="si" class="chip bg-[#fb8500] text-white font-semibold">Enviar a revisión</button></div>
        </form>`;
        d.querySelector('form').addEventListener('submit', async (ev) => {
          if (ev.submitter?.value !== 'si') return;
          ev.preventDefault();
          const b = ev.submitter; b.disabled = true;
          try {
            await llamarImagen({ accion: 'apelar', idComercio: id, id: r.solicitud, motivo: String(new FormData(ev.target).get('motivo') || '') });
            toast('Listo. Alguien de Findixi la revisa y te avisamos.');
            d.close();
            cargarPedidos();
          } catch (e) { b.disabled = false; toast(`No se pudo enviar: ${e?.message || e}`, false); }
        });
      });
    }
    document.body.appendChild(d);
    d.addEventListener('close', () => {
      const v = d.returnValue; d.remove(); listo();
      if (v === 'otra') $(esLogo ? 'inputLogo' : 'inputGaleria').click();
    });
    d.showModal();
  });
}

async function actualizarPortadaComercio() {
  const p = imagenes.find((x) => x.portada && !x.logo);
  const url = p ? urlPublica(p.imagen) : null;
  const { error } = await supabase.from('Comercios').update({ portada: url }).eq('id', id);
  if (error) throw error;
  info.portada = url; $('hPortada').src = url || '';
}

function errorFoto(e) {
  const t = String(e?.message || e).toLowerCase();
  if (t.includes('cambios bloqueados') || t.includes('pendiente de verificacion')) return toast('Este cambio de logo requiere aprobación de Findixi.', false);
  toast(`No se pudo: ${e?.message || e}`, false);
}

$('inputLogo').addEventListener('change', async (ev) => {
  const file = ev.target.files[0]; ev.target.value = '';
  if (!file) return;
  $('subiendo').classList.remove('hidden');
  if (DUENO) {
    $('subiendo').classList.add('hidden');
    try {
      cargando('Subiendo tu logo…');
      const nombre = await subirArchivo(file, 'logo');
      cargando('Revisando tu logo y acomodándolo en el círculo…');
      const r = await llamarImagen({ accion: 'revisar', tipo: 'logo', idComercio: id, nombre });
      if (r.aprobado) { info.logo = r.logo; $('hLogo').src = r.logo; }
      listoCargando();
      await ventanaImagen('logo', r);
      cargarPedidos();
    } catch (e) { listoCargando(); errorFoto(e); } finally { listoCargando(); cargarFotos(); }
    return;
  }
  try {
    const nombre = await subirArchivo(file, 'logo');
    await archivar(imagenes.filter((x) => x.logo), 'logo reemplazado');
    const { error } = await supabase.from('imagenesComercios').insert({ idComercio: id, imagen: nombre, logo: true, portada: false });
    if (error) throw error;
    const url = urlPublica(nombre);
    const { error: e2 } = await supabase.from('Comercios').update({ logo: url }).eq('id', id);
    if (e2) throw e2;
    info.logo = url; $('hLogo').src = url;
    toast('Logo cambiado');
  } catch (e) { errorFoto(e); } finally { $('subiendo').classList.add('hidden'); cargarFotos(); }
});

$('btnQuitarLogo').addEventListener('click', async (ev) => {
  const b = ev.currentTarget;
  if (!b.dataset.confirmar) { b.dataset.confirmar = '1'; b.innerHTML = '<i class="fas fa-box-archive"></i>Toca otra vez para quitarlo'; setTimeout(() => { delete b.dataset.confirmar; b.innerHTML = '<i class="fas fa-box-archive"></i>Quitar logo'; }, 4000); return; }
  try {
    await archivar(imagenes.filter((x) => x.logo), 'logo quitado');
    const { error } = await supabase.from('Comercios').update({ logo: null }).eq('id', id);
    if (error) throw error;
    info.logo = null; $('hLogo').src = LOGO_VACIO; toast('Logo quitado (queda archivado)');
  } catch (e) { errorFoto(e); } finally { cargarFotos(); }
});

$('inputGaleria').addEventListener('change', async (ev) => {
  let files = [...ev.target.files]; ev.target.value = '';
  if (!files.length) return;
  if (!puede(1)) {
    const tiene = imagenes.filter((x) => !x.logo).length;
    if (tiene >= 1) return toast('Con tu plan puedes tener 1 foto (la portada). Para más fotos, sube a Findixi Regular.', false);
    files = files.slice(0, 1);
  }
  $('subiendo').classList.remove('hidden');
  let ok = 0;
  if (DUENO) {
    $('subiendo').classList.add('hidden');
    const rechazadas = [];
    for (const [i, file] of files.entries()) {
      try {
        const cual = files.length > 1 ? ` ${i + 1} de ${files.length}` : '';
        cargando(`Subiendo foto${cual}…`);
        const nombre = await subirArchivo(file, 'imagen');
        cargando(`Revisando foto${cual}…`);
        const r = await llamarImagen({ accion: 'revisar', tipo: 'galeria', idComercio: id, nombre });
        if (r.aprobado) {
          imagenes.push(r.foto); ok += 1;
          if (r.foto.portada) { info.portada = urlPublica(r.foto.imagen); $('hPortada').src = info.portada; }
        } else rechazadas.push(r);
      } catch (e) { toast(`No se pudo subir ${file.name}: ${e?.message || e}`, false); if (/1 foto/.test(e?.message || '')) break; }
    }
    listoCargando();
    if (ok) toast(`${ok} foto${ok > 1 ? 's' : ''} subida${ok > 1 ? 's' : ''}`);
    cargarFotos();
    for (const r of rechazadas) await ventanaImagen('galeria', r);
    cargarPedidos();
    return;
  }
  for (const file of files) {
    try {
      const nombre = await subirArchivo(file, 'imagen');
      const sinPortada = !imagenes.some((x) => x.portada && !x.logo);
      const { data, error } = await supabase.from('imagenesComercios').insert({ idComercio: id, imagen: nombre, logo: false, portada: sinPortada }).select('id, imagen, portada, logo, ruta').single();
      if (error) throw error;
      imagenes.push(data); ok += 1;
      if (sinPortada) await actualizarPortadaComercio();
    } catch (e) { toast(`No se pudo subir ${file.name}: ${e?.message || e}`, false); }
  }
  $('subiendo').classList.add('hidden');
  if (ok) toast(`${ok} foto${ok > 1 ? 's' : ''} subida${ok > 1 ? 's' : ''}`);
  cargarFotos();
});

$('galeria').addEventListener('click', async (ev) => {
  const p = ev.target.closest('[data-portada]');
  const a = ev.target.closest('[data-archivar]');
  try {
    if (p) {
      const fid = Number(p.dataset.portada);
      if (imagenes.find((x) => x.id === fid)?.portada) return;
      const { error } = await supabase.from('imagenesComercios').update({ portada: false }).eq('idComercio', id).eq('portada', true);
      if (error) throw error;
      const { error: e2 } = await supabase.from('imagenesComercios').update({ portada: true }).eq('id', fid);
      if (e2) throw e2;
      imagenes.forEach((x) => { x.portada = x.id === fid; });
      await actualizarPortadaComercio(); toast('Portada cambiada'); cargarFotos();
    } else if (a) {
      if (!a.dataset.confirmar) { a.dataset.confirmar = '1'; a.className = 'absolute top-1.5 right-1.5 rounded-full bg-red-600 text-white shadow text-[11px] px-2 h-7'; a.textContent = '¿Quitar?'; return; }
      const fila = imagenes.find((x) => x.id === Number(a.dataset.archivar));
      await archivar([fila], 'quitada de la galería');
      imagenes = imagenes.filter((x) => x.id !== fila.id);
      if (fila.portada) {
        const sig = imagenes.find((x) => !x.logo);
        if (sig) { await supabase.from('imagenesComercios').update({ portada: true }).eq('id', sig.id); sig.portada = true; }
        await actualizarPortadaComercio();
      }
      toast('Foto quitada (queda archivada)'); cargarFotos();
    }
  } catch (e) { errorFoto(e); }
});

function pintarColores() {
  for (const [inp, txt, clave] of [['fColorPrimario', 'txtColorPrimario', 'colorPrimario'], ['fColorSecundario', 'txtColorSecundario', 'colorSecundario']]) {
    const v = /^#[0-9a-f]{6}$/i.test(actual.comercio[clave] || '') ? actual.comercio[clave] : '#000000';
    $(inp).value = v; $(txt).textContent = actual.comercio[clave] || 'Sin color';
    alCambiar($(inp), () => { actual.comercio[clave] = $(inp).value; $(txt).textContent = $(inp).value; revisarCambios(); });
  }
}

// ---------- menú ----------
async function cargarMenu() {
  const baseComercio = DUENO ? '.' : getAppBaseUrl('comercio');
  $('linkAdminMenu').href = `${baseComercio}/adminMenuComercio.html?id=${id}`;
  $('linkEspeciales').href = `${baseComercio}/especiales/adminEspeciales.html?id=${id}`;
  $('linkVerMenu').href = `${BASE_PUBLICA}/menu/menuComercio.html?idComercio=${id}`;
  $('linkTienda').href = `./editarTienda.html?id=${id}`;
  $('bloqueTienda').classList.toggle('hidden', !original.comercio.tiendaOnline);
  const { data: menus } = await supabase.from('menus').select('id, activo, origen').eq('idComercio', id);
  const activos = (menus || []).filter((m) => m.activo);
  let productos = 0;
  if (activos.length) {
    const { count } = await supabase.from('productos').select('id', { count: 'exact', head: true }).in('idMenu', activos.map((m) => m.id)).eq('activo', true);
    productos = count || 0;
  }
  const web = activos.some((m) => m.origen && m.origen !== 'findixi');
  $('menuResumen').textContent = activos.length
    ? `${activos.length} ${activos.length > 1 ? 'secciones' : 'sección'} activa${activos.length > 1 ? 's' : ''} · ${productos} plato${productos === 1 ? '' : 's'}${web ? ' · copiado de su web' : ''}`
    : 'Todavía no tiene menú en Findixi.';
  if (info.permite_menu === false) $('menuResumen').textContent += ' · Su plan no muestra el menú al público.';
  const { count: esp } = await supabase.from('especialesDia').select('id', { count: 'exact', head: true }).eq('idcomercio', id).eq('activo', true);
  $('especialesResumen').textContent = esp ? `${esp} especial${esp > 1 ? 'es' : ''} activo${esp > 1 ? 's' : ''}.` : 'No tiene especiales activos.';
}

// ---------- plan y visibilidad ----------
let planElegido = null;
function pintarPlan() {
  if (DUENO) return;
  const sw = (el, on) => el.classList.toggle('on', !!on);
  sw($('swActivo'), actual.comercio.activo !== false);
  sw($('swPublicado'), actual.comercio.estado_listing === 'publicado');
  $('planActual').textContent = `Plan actual: ${info.plan_nombre || 'Sin plan'} (nivel ${info.plan_nivel ?? 0})${info.plan_status ? ` · ${info.plan_status}` : ''}`;
  // El admin ve todos los planes, también los que los negocios todavía no pueden escoger (Plus, Premium)
  const visibles = catalogo.planes;
  $('planOpciones').innerHTML = visibles.map((p) => {
    const actualP = p.id === info.plan_id || (!info.plan_id && Number(p.nivel) === Number(info.plan_nivel));
    const elegido = planElegido === p.id;
    return `<button type="button" data-plan="${p.id}" class="text-left rounded-xl border px-3 py-2 ${elegido ? 'border-[#fb8500] ring-2 ring-[#fb8500]/30' : actualP ? 'border-[#3ea6c4] bg-[#f4f9fb]' : 'border-slate-200'}">
      <div class="flex items-center justify-between"><span class="font-medium text-[14px] text-[#023047]">${esc(p.nombre)}</span><span class="text-[13px] text-slate-600">${Number(p.precio) ? `$${Number(p.precio).toFixed(0)}/mes` : 'Gratis'}</span></div>
      <p class="text-[12px] text-slate-500">${esc(p.descripcion_corta || '')}${actualP ? ' <b class="text-[#1e6f86]">· Actual</b>' : ''}${p.activo ? '' : ' <b class="text-[#b45309]">· Solo Findixi lo puede poner (los negocios todavía no lo pueden escoger)</b>'}</p></button>`;
  }).join('');
  const verificado = info.estado_propiedad === 'verificado';
  $('infoPropiedad').innerHTML = `<span class="rounded-full px-2 py-0.5 ${verificado ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}"><i class="fas ${verificado ? 'fa-check' : 'fa-user-clock'} mr-1"></i>${verificado ? 'Dueño verificado' : esc(String(info.estado_propiedad || 'no_reclamado').replace(/_/g, ' '))}</span>`;
  document.querySelector('[data-permiso="habilitado_por_admin"]').classList.toggle('on', actual.comercio.habilitado_por_admin === true);
  const bloqueado = !verificado && actual.comercio.habilitado_por_admin !== true;
  $('permisos').innerHTML = PERMISOS.map(([k, t, d]) => `<div class="flex items-center justify-between gap-3 py-2.5">
      <div><p class="text-[14px] font-medium text-slate-700">${t}</p><p class="text-[12px] text-slate-500">${d}</p></div>
      <button type="button" data-permiso="${k}" class="switch ${actual.comercio[k] === true ? 'on' : ''}"></button></div>`).join('')
    + (bloqueado ? '<p class="pt-2 text-[12px] text-amber-700"><i class="fas fa-triangle-exclamation mr-1"></i>No está reclamado: el público no verá estos permisos hasta que lo marques "Habilitado por Findixi" o el dueño lo reclame.</p>' : '');
}
document.querySelector('[data-panel="plan"]').addEventListener('click', (ev) => {
  if (DUENO) return;
  const b = ev.target.closest('[data-permiso]');
  if (!b) return;
  const k = b.dataset.permiso;
  actual.comercio[k] = !(actual.comercio[k] === true);
  pintarPlan(); revisarCambios();
});
$('swActivo').onclick = () => { actual.comercio.activo = !(actual.comercio.activo !== false); pintarPlan(); revisarCambios(); };
$('swPublicado').onclick = () => { actual.comercio.estado_listing = actual.comercio.estado_listing === 'publicado' ? 'borrador' : 'publicado'; pintarPlan(); revisarCambios(); };
$('planOpciones').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-plan]');
  if (!b) return;
  const pid = Number(b.dataset.plan);
  planElegido = pid === info.plan_id ? null : pid;
  $('btnCambiarPlan').disabled = !planElegido;
  $('btnCambiarPlan').textContent = 'Cambiar plan';
  delete $('btnCambiarPlan').dataset.confirmar;
  $('planAviso').textContent = planElegido ? 'Se aplica al instante.' : '';
  pintarPlan();
});
$('btnCambiarPlan').onclick = async () => {
  const b = $('btnCambiarPlan');
  const plan = catalogo.planes.find((p) => p.id === planElegido);
  if (!plan) return;
  if (!b.dataset.confirmar) { b.dataset.confirmar = '1'; b.textContent = `Confirmar: ${plan.nombre}`; return; }
  b.disabled = true;
  const { error } = await supabase.rpc('fn_admin_actualizar_plan_comercio', { p_id_comercio: id, p_plan_id: plan.id, p_plan_nivel: Number(plan.nivel ?? 0), p_plan_nombre: plan.nombre });
  delete b.dataset.confirmar; b.textContent = 'Cambiar plan';
  if (error) { b.disabled = false; return toast(`No se pudo cambiar el plan: ${error.message}`, false); }
  const { data } = await supabase.from('Comercios').select('*').eq('id', id).maybeSingle();
  if (data) {
    info = data;
    for (const [k] of PERMISOS) { original.comercio[k] = info[k] ?? ''; actual.comercio[k] = info[k] ?? ''; }
  }
  planElegido = null; $('planAviso').textContent = '';
  pintarPlan(); pintarEncabezado(); toast(`Plan cambiado a ${plan.nombre}`);
};

// ---------- cambios ----------
const SOLO_ADMIN = ['nombre', 'latitud', 'longitud', 'activo', 'estado_listing', 'habilitado_por_admin', 'permite_perfil', 'aparece_en_cercanos', 'permite_menu', 'permite_especiales', 'permite_ordenes'];
const PLAN_REGULAR = ['descripcion', 'whatsapp', 'facebook', 'instagram', 'tiktok', 'webpage'];
const camposPermitidos = () => CAMPOS.filter((k) => !DUENO || (!SOLO_ADMIN.includes(k)
  && !(provisional && ['telefono', 'direccion'].includes(k)) && !(!puede(1) && PLAN_REGULAR.includes(k))));
const cambioComercio = () => camposPermitidos().filter((k) => String(actual.comercio[k] ?? '') !== String(original.comercio[k] ?? ''));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const cambioCats = () => !igual(actual.categorias, original.categorias) || !igual(actual.subcategorias, original.subcategorias);
const cambioAmen = () => puede(1) && !igual(actual.amenidades, original.amenidades);
const cambioHorario = () => !igual(actual.horario, original.horario);
const cambioEspeciales = () => !igual(actual.especiales, original.especiales);
const hayCambios = () => original && (cambioComercio().length > 0 || cambioCats() || cambioAmen() || cambioHorario() || cambioEspeciales());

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
  if (!DUENO && !String(actual.comercio.nombre || '').trim()) marcar('fNombre', 'El nombre no puede estar vacío.', 'general');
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
  for (const e of actual.especiales) {
    if (!e.cerrado && (!e.apertura || !e.cierre || e.apertura === e.cierre)) errores.push({ msg: `Pon las horas del ${fechaBonita(e.fecha)}.`, tab: 'horario' });
  }
  return errores;
}

async function guardarEspeciales() {
  const antes = new Map(original.especiales.filter((e) => e.id).map((e) => [e.id, e]));
  const ahora = new Set(actual.especiales.filter((e) => e.id).map((e) => e.id));
  const fila = (e) => ({ comercio_id: id, fecha: e.fecha, cerrado: e.cerrado, apertura: e.cerrado ? null : e.apertura, cierre: e.cerrado ? null : e.cierre, motivo: String(e.motivo || '').trim() || null, actualizado: new Date().toISOString() });
  // Quitar = desactivar (no se borra)
  const quitar = [...antes.keys()].filter((k) => !ahora.has(k));
  if (quitar.length) {
    const { error } = await supabase.from('comercio_horario_especial').update({ activo: false, actualizado: new Date().toISOString() }).in('id', quitar);
    if (error) throw error;
  }
  for (const e of actual.especiales) {
    if (e.id && !igual(e, antes.get(e.id))) {
      const { error } = await supabase.from('comercio_horario_especial').update(fila(e)).eq('id', e.id);
      if (error) throw error;
    } else if (!e.id) {
      const { data, error } = await supabase.from('comercio_horario_especial').insert(fila(e)).select('id').single();
      if (error) throw error;
      e.id = data.id;
    }
  }
}

async function guardar() {
  const errores = validar();
  if (errores.length) { activarTab(errores[0].tab); toast(errores[0].msg, false); return; }
  const btn = $('btnGuardar');
  btn.disabled = true; btn.textContent = 'Guardando…';
  try {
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
      Object.assign(info, payload);
    }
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
    if (cambioAmen()) {
      const { error } = await supabase.from('comercioAmenidades').delete().eq('idComercio', id);
      if (error) throw error;
      if (actual.amenidades.length) {
        const { error: e2 } = await supabase.from('comercioAmenidades').insert(actual.amenidades.map((a) => ({ idComercio: id, idAmenidad: a })));
        if (e2) throw e2;
      }
    }
    if (cambioHorario()) {
      const filas = DIAS.map((d) => {
        const h = actual.horario[d];
        return { idComercio: id, diaSemana: d, apertura: h.abierto ? h.apertura : null, cierre: h.abierto ? h.cierre : null, cerrado: !h.abierto };
      });
      const { error } = await supabase.from('Horarios').upsert(filas, { onConflict: 'idComercio,diaSemana' });
      if (error) throw error;
    }
    if (cambioEspeciales()) await guardarEspeciales();
    original = clonar(actual);
    pintarEncabezado(); pintarEspeciales();
    toast('Cambios guardados');
  } catch (error) {
    const t = String(error?.message || '').toLowerCase();
    if (t.includes('propiedad pendiente de verificacion')) toast('Propiedad pendiente de verificación: no se puede cambiar nombre, teléfono, dirección ni coordenadas.', false);
    else if (t.includes('cambios bloqueados')) toast('Nombre, coordenadas y logo requieren aprobación manual de Findixi.', false);
    else if (t.includes('provisional')) toast(error.message, false);
    else if (t.includes('row-level security') || t.includes('permission denied')) toast('No tienes permiso para cambiar eso.', false);
    else toast(`No se pudo guardar: ${error?.message || error}`, false);
    console.error(error);
  } finally {
    btn.textContent = 'Guardar';
    revisarCambios();
  }
}
$('btnGuardar').onclick = guardar;

// ---------- modo dueño ----------
async function pedirCambio(campo, solicitado, actualValor) {
  const { data: u } = await supabase.auth.getSession().then(({ data, error }) => ({ data: { user: data?.session?.user || null }, error })); // local: sin ir al servidor
  const { error } = await supabase.from('solicitudes_cambio_comercio').insert({
    idComercio: id, user_id: u?.user?.id || null, campo,
    valor_actual: actualValor || {}, valor_solicitado: solicitado, motivo: solicitado?.motivo || null,
  });
  if (error) throw error;
  toast('Listo. Findixi revisará tu pedido y te avisamos.');
  cargarPedidos();
}

function ventanaPedido(campo) {
  const esNombre = campo === 'nombre';
  const d = document.createElement('dialog');
  d.className = 'rounded-2xl p-0 w-[min(460px,calc(100%-24px))] backdrop:bg-[#023047]/45';
  d.innerHTML = `<form method="dialog" class="p-5 space-y-3">
    <h3 class="text-[18px] font-semibold text-[#023047]">${esNombre ? 'Pedir cambio de nombre' : 'Pedir cambio de ubicación'}</h3>
    <label class="block"><span class="etiqueta">${esNombre ? 'Nombre nuevo' : 'Enlace de Google Maps del lugar correcto, o las coordenadas'}</span>
      <div class="campo mt-1"><input name="valor" required ${esNombre ? `value="${esc(info.nombre)}"` : 'placeholder="Ej: 18.0111, -66.6141"'}></div></label>
    <label class="block"><span class="etiqueta">¿Por qué el cambio? (opcional)</span><div class="campo mt-1"><textarea name="motivo" rows="2"></textarea></div></label>
    <div class="flex justify-end gap-2"><button value="no" class="chip border border-slate-300 text-slate-600">Cancelar</button><button value="si" class="chip bg-[#fb8500] text-white font-semibold">Enviar</button></div>
  </form>`;
  document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.querySelector('form').addEventListener('submit', async (ev) => {
    if (ev.submitter?.value !== 'si') return;
    const f = new FormData(ev.target);
    const valor = String(f.get('valor') || '').trim();
    const motivo = String(f.get('motivo') || '').trim() || null;
    if (!valor) { ev.preventDefault(); return; }
    try {
      if (esNombre) await pedirCambio('nombre', { nombre: valor, motivo }, { nombre: info.nombre });
      else {
        const m = valor.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
        await pedirCambio('coordenadas', { latitud: m ? m[1] : '', longitud: m ? m[2] : '', enlace: valor, motivo }, { latitud: info.latitud, longitud: info.longitud });
      }
    } catch (e) { toast(e?.message?.includes('row-level') ? 'No tienes permiso para pedir cambios en este negocio.' : `No se pudo enviar: ${e?.message || e}`, false); }
  });
  d.showModal();
}

function bloquear(el, min) {
  if (!el || puede(min)) return;
  el.classList.add('relative');
  const capa = document.createElement('div');
  capa.className = 'absolute inset-0 rounded-2xl bg-white/80 flex flex-col items-center justify-center gap-2 text-center p-3 z-10';
  capa.innerHTML = `${candado(min)}<a href="${RUTA_PLANES}" class="text-[14px] font-semibold text-[#c2570c]">Ver planes</a>`;
  el.appendChild(capa);
  el.querySelectorAll('input, textarea, select, button').forEach((x) => { if (!capa.contains(x)) x.disabled = true; });
}

function prepararDueno() {
  // Nombre: se pide a Findixi
  const fn = $('fNombre');
  fn.readOnly = true; fn.classList.add('text-slate-500');
  fn.closest('.campo').insertAdjacentHTML('beforeend', '<button type="button" data-pedir="nombre" class="shrink-0 text-[13px] font-medium text-[#c2570c]">Pedir cambio</button>');
  if (provisional) {
    ['fTelefono', 'fDireccion'].forEach((k) => { $(k).disabled = true; $(k).classList.add('text-slate-500'); });
    document.querySelector('[data-panel="general"]').insertAdjacentHTML('afterbegin', '<p class="rounded-xl border border-[#f9c99b] bg-[#fff7ef] px-3 py-2.5 text-[13px] text-[#5b4636]">Tu acceso es provisional: el nombre, el teléfono y la dirección los cambia Findixi hasta que aprobemos tu Registro de Comerciante.</p>');
  }
  // Lo que pide plan Regular
  bloquear($('fDescripcion').closest('.tarjeta'), 1);
  bloquear($('amenidades').closest('.tarjeta'), 1);
  bloquear($('fFacebook').closest('.tarjeta'), 1);
  if (!puede(1)) $('catSel').closest('.tarjeta').insertAdjacentHTML('beforeend', '<p class="text-[12px] text-slate-500">Con tu plan puedes escoger 1 categoría.</p>');

  // Ubicación: el pin no se mueve; se pide el cambio
  $('btnBuscarDireccion').classList.add('hidden');
  $('mapa').nextElementSibling.nextElementSibling.innerHTML = '<i class="fas fa-circle-info text-[#3ea6c4] mr-1"></i>¿El pin está en otro sitio? <button type="button" data-pedir="coordenadas" class="font-medium text-[#c2570c]">Pedir cambio de ubicación</button>';
  $('btnAbrirSucursal').classList.add('hidden');
  $('sucursalInfo').insertAdjacentHTML('afterend', '<p class="text-[12px] text-slate-500">¿Tienes otra localidad? Escríbenos a support@findixi.com y la añadimos.</p>');

  // Fotos
  const lbl = $('inputLogo').closest('label');
  lbl.firstChild.nextSibling.textContent = 'Cambiar logo';
  $('btnQuitarLogo').classList.add('hidden');
  $('inputLogo').closest('.tarjeta').querySelector('p').textContent = 'Sube tu logo y lo revisamos al momento: si es un logo, lo acomodamos en el círculo y se pone solo. Las fotos de la galería también se revisan (no se aceptan flyers ni fotos con mucho texto).';
  if (!puede(1)) $('galeria').closest('.tarjeta').querySelector('p').innerHTML += ` Con tu plan puedes tener 1 foto. ${candado(1)}`;

  // Menú
  $('bloqueMenuWeb')?.classList.add('hidden');
  bloquear($('linkAdminMenu').closest('.tarjeta'), 2);
  bloquear($('linkEspeciales').closest('.tarjeta'), 2);
  $('linkTienda').href = './editarPerfilComercio.html?id=' + id;

  // Plan: lo del dueño
  document.querySelector('[data-panel="plan"]').innerHTML = `
    <section class="tarjeta space-y-3">
      <h3>Tu plan</h3>
      <p class="text-[22px] font-semibold text-[#023047]">${esc(info.plan_nombre || NOMBRE_PLAN[nivel])}</p>
      <p class="text-[13px] text-slate-500">${nivel >= 3 ? 'Tienes todo lo que Findixi ofrece.' : 'Sube de plan para tener más: galería, redes, menú, especiales y órdenes.'}</p>
      <a href="${RUTA_PLANES}" class="chip bg-[#fb8500] text-white font-semibold w-fit">Ver planes</a>
    </section>
    <section class="tarjeta space-y-2">
      <h3>Cómo sale en Findixi</h3>
      <p class="text-[13px] text-slate-600">${info.activo === false ? 'Tu negocio está <b>apagado</b>: no sale en Findixi.' : 'Tu negocio sale en Findixi.'} Para encenderlo o apagarlo, escríbenos a support@findixi.com.</p>
    </section>`;

  document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-pedir]'); if (b) ventanaPedido(b.dataset.pedir); });
}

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
