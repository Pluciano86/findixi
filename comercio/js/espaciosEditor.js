// Espacios dentro del negocio, portada por categoría y horario de la cocina.
// Se monta solo dentro del editor del comercio (admin/comercio.html y comercio/editarPerfilComercio.html).
// La copia de este archivo en comercio/js/ debe quedar IGUAL a la de admin/js/.
import { supabase } from '../shared/supabaseClient.js';
import { getAppBaseUrl } from '../shared/runtimeConfig.js';

const $ = (id) => document.getElementById(id);
const id = Number(new URLSearchParams(location.search).get('id'));
const DUENO = document.body.dataset.modo === 'dueno';
const HASH_INICIAL = location.hash; // el editor lo cambia a #general antes de que exista esta pestaña
const BUCKET = 'galeriacomercios';
const DIAS = [1, 2, 3, 4, 5, 6, 0];
const NOMBRE_DIA = { 0: 'Domingo', 1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves', 5: 'Viernes', 6: 'Sábado' };
const hora = (v) => (v ? String(v).slice(0, 5) : '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const urlPublica = (ruta) => supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl;

let info = {};
let categorias = [];        // todas
let subcategorias = [];     // todas (activas)
let misCategorias = [];     // las del comercio
let portadasCat = {};       // idCategoria -> url
let espacios = [];
let horariosEspacio = {};   // espacio_id -> {dia: {...}}
let cocina = { propio: false, dias: {} };
let editando = null;        // espacio en el formulario (copia)

function toast(msg, ok = true) {
  const t = document.createElement('div');
  t.className = `fixed bottom-24 left-1/2 -translate-x-1/2 z-[80] rounded-xl px-4 py-2.5 text-[14px] font-medium shadow-lg ${ok ? 'bg-[#023047] text-white' : 'bg-red-600 text-white'}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

function semanaVacia(base = { abierto: false, apertura: '11:00', cierre: '22:00' }) {
  return Object.fromEntries(DIAS.map((d) => [d, { ...base }]));
}
function semanaDeFilas(filas) {
  const s = semanaVacia();
  for (const f of filas || []) {
    s[f.diaSemana] = { abierto: !f.cerrado && !!f.apertura && !!f.cierre, apertura: hora(f.apertura) || '11:00', cierre: hora(f.cierre) || '22:00' };
  }
  return s;
}
function filasDeSemana(s, extra) {
  return DIAS.map((d) => ({
    ...extra, diaSemana: d, cerrado: !s[d].abierto,
    apertura: s[d].abierto ? s[d].apertura : null, cierre: s[d].abierto ? s[d].cierre : null,
  }));
}
function htmlSemana(s, prefijo) {
  return DIAS.map((d) => {
    const h = s[d];
    return `<div class="flex items-center gap-2 py-2 border-b last:border-0 border-slate-100" data-${prefijo}-dia="${d}">
      <span class="w-24 text-[14px] font-medium ${h.abierto ? 'text-slate-700' : 'text-slate-400'}">${NOMBRE_DIA[d]}</span>
      <button type="button" class="switch ${h.abierto ? 'on' : ''}" data-${prefijo}-switch aria-label="Abierto el ${NOMBRE_DIA[d]}"></button>
      ${h.abierto
        ? `<input type="time" data-${prefijo}-ap value="${h.apertura}" class="ml-1 rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[122px]"><span class="text-slate-400 text-[12px]">a</span><input type="time" data-${prefijo}-ci value="${h.cierre}" class="rounded-lg border border-slate-200 px-2 py-1 text-[13px] w-[122px]">`
        : '<span class="text-[13px] text-slate-400 ml-1">Cerrado</span>'}
    </div>`;
  }).join('');
}
// Conecta los interruptores y horas de una semana dibujada con htmlSemana
function enlazarSemana(cont, prefijo, semana, repintar) {
  cont.addEventListener('click', (ev) => {
    const sw = ev.target.closest(`[data-${prefijo}-switch]`);
    if (!sw) return;
    const d = Number(sw.closest(`[data-${prefijo}-dia]`).getAttribute(`data-${prefijo}-dia`));
    semana()[d].abierto = !semana()[d].abierto;
    repintar();
  });
  const cambio = (ev) => {
    const fila = ev.target.closest(`[data-${prefijo}-dia]`);
    if (!fila) return;
    const d = Number(fila.getAttribute(`data-${prefijo}-dia`));
    if (ev.target.matches(`[data-${prefijo}-ap]`)) semana()[d].apertura = ev.target.value;
    if (ev.target.matches(`[data-${prefijo}-ci]`)) semana()[d].cierre = ev.target.value;
  };
  cont.addEventListener('input', cambio);
  cont.addEventListener('change', cambio);
}

// ---------- fotos: mismas reglas que las del negocio ----------
async function cargarBitmap(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('El archivo no es una imagen.');
  if (file.size > 15 * 1024 * 1024) throw new Error('La imagen pesa más de 15 MB.');
  return createImageBitmap(file);
}
async function aBlob(canvas, maxBytes) {
  for (const q of [0.9, 0.82, 0.74, 0.65, 0.55]) {
    const b = await new Promise((r) => canvas.toBlob(r, 'image/webp', q));
    if (b && b.size <= maxBytes) return b;
  }
  return new Promise((r) => canvas.toBlob(r, 'image/webp', 0.5));
}
async function procesarLogo(file) {
  const bmp = await cargarBitmap(file);
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 1024, 1024);
  const caja = 1024 * 0.8, esc2 = Math.min(caja / bmp.width, caja / bmp.height);
  const w = bmp.width * esc2, h = bmp.height * esc2;
  g.drawImage(bmp, (1024 - w) / 2, (1024 - h) / 2, w, h);
  return aBlob(c, 1024 * 1024);
}
async function procesarPortada(file) {
  const bmp = await cargarBitmap(file);
  const c = document.createElement('canvas'); c.width = 1600; c.height = 900;
  const esc2 = Math.max(1600 / bmp.width, 900 / bmp.height);
  const w = bmp.width * esc2, h = bmp.height * esc2;
  c.getContext('2d').drawImage(bmp, (1600 - w) / 2, (900 - h) / 2, w, h);
  return aBlob(c, 2 * 1024 * 1024);
}
async function subir(blob, tipo) {
  const ruta = `espacio_${id}_${tipo}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}.webp`; // igual que las demás fotos que sube el panel
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, blob, { cacheControl: '3600', upsert: false, contentType: 'image/webp' });
  if (error) throw error;
  return urlPublica(ruta);
}
function elegirArchivo() {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'image/*';
    i.onchange = () => resolve(i.files[0] || null);
    i.click();
  });
}

// ---------- carga ----------
async function cargar() {
  const [c, cats, subs, rc, pc, es, hx] = await Promise.all([
    supabase.from('Comercios').select('id, nombre, portada, logo, plan_nivel').eq('id', id).maybeSingle(),
    supabase.from('Categorias').select('id, nombre, activa').order('nombre'),
    supabase.from('subCategoria').select('id, nombre, idCategoria').eq('activo', true).order('nombre'),
    supabase.from('ComercioCategorias').select('idCategoria').eq('idComercio', id),
    supabase.from('comercio_portada_categoria').select('idCategoria, imagen').eq('idComercio', id),
    supabase.from('comercio_espacios').select('*').eq('idComercio', id).eq('activo', true).order('orden').order('id'),
    supabase.from('horarios_extra').select('*').eq('idComercio', id),
  ]);
  if (es.error && /comercio_espacios/.test(es.error.message || '')) return false; // la base de datos todavía no tiene las tablas
  info = c.data || {};
  categorias = (cats.data || []).filter((x) => x.activa !== false);
  subcategorias = subs.data || [];
  misCategorias = (rc.data || []).map((r) => Number(r.idCategoria));
  portadasCat = Object.fromEntries((pc.data || []).map((r) => [Number(r.idCategoria), r.imagen]));
  espacios = es.data || [];
  const filas = hx.data || [];
  const filasCocina = filas.filter((f) => f.tipo === 'cocina');
  cocina = { propio: filasCocina.length > 0, dias: filasCocina.length ? semanaDeFilas(filasCocina) : semanaVacia() };
  horariosEspacio = {};
  for (const e of espacios) horariosEspacio[e.id] = semanaDeFilas(filas.filter((f) => f.tipo === 'espacio' && f.espacio_id === e.id));
  return true;
}

// ---------- horario de la cocina (pestaña Horario) ----------
function montarCocina() {
  const panel = document.querySelector('[data-panel="horario"]');
  if (!panel || $('bloqueCocina')) return;
  const sec = document.createElement('section');
  sec.id = 'bloqueCocina';
  sec.className = 'tarjeta space-y-2';
  panel.insertBefore(sec, panel.children[1] || null);
  pintarCocina();
  enlazarSemana(sec, 'coc', () => cocina.dias, pintarCocina);
  sec.addEventListener('click', async (ev) => {
    if (ev.target.closest('#cocSwitch')) { cocina.propio = !cocina.propio; pintarCocina(); }
    if (ev.target.closest('#cocCopiar')) {
      const { data } = await supabase.from('Horarios').select('diaSemana, apertura, cierre, cerrado').eq('idComercio', id);
      cocina.dias = semanaDeFilas(data || []); pintarCocina();
    }
    if (ev.target.closest('#cocGuardar')) guardarCocina();
  });
}
function pintarCocina() {
  const sec = $('bloqueCocina');
  sec.innerHTML = `
    <div class="flex items-start justify-between gap-3">
      <div><h3>Horario de la cocina</h3><p class="text-[12px] text-slate-500">¿La cocina cierra antes que el negocio? En el perfil sale "Cocina abierta hasta las 10:00 pm".</p></div>
      <button type="button" id="cocSwitch" class="switch shrink-0 ${cocina.propio ? 'on' : ''}" aria-label="La cocina tiene otro horario"></button>
    </div>
    ${cocina.propio ? `
      <div>${htmlSemana(cocina.dias, 'coc')}</div>
      <div class="flex flex-wrap gap-2 pt-1">
        <button type="button" id="cocCopiar" class="chip bg-[#f4f9fb] border border-[#d7edf3] text-[#1e6f86]"><i class="fas fa-copy"></i><span>Empezar con el horario del negocio</span></button>
      </div>` : '<p class="text-[13px] text-slate-500">La cocina abre igual que el negocio.</p>'}
    <button type="button" id="cocGuardar" class="chip bg-[#3ea6c4] text-white"><i class="fas fa-floppy-disk"></i>Guardar horario de cocina</button>`;
}
async function guardarCocina() {
  try {
    const { error: e1 } = await supabase.from('horarios_extra').delete().eq('idComercio', id).eq('tipo', 'cocina');
    if (e1) throw e1;
    if (cocina.propio) {
      const { error: e2 } = await supabase.from('horarios_extra').insert(filasDeSemana(cocina.dias, { idComercio: id, tipo: 'cocina', espacio_id: null }));
      if (e2) throw e2;
    }
    toast('Horario de la cocina guardado.');
  } catch (e) { toast(`No se pudo guardar: ${e.message || e}`, false); }
}

// ---------- pestaña Espacios ----------
function montarPestana() {
  const tabs = $('tabs');
  if (!tabs || document.querySelector('[data-tab="espacios"]')) return;
  const ref = tabs.querySelector('[data-tab="fotos"]');
  const b = document.createElement('button');
  b.dataset.tab = 'espacios';
  b.className = ref?.className?.replace('tab-activa', '') || 'tab';
  b.textContent = 'Espacios';
  tabs.insertBefore(b, ref?.nextSibling || null);
  const ultimo = document.querySelector('[data-panel="fotos"]');
  const panel = document.createElement('div');
  panel.dataset.panel = 'espacios';
  panel.className = 'space-y-3 hidden';
  ultimo.parentNode.insertBefore(panel, ultimo.nextSibling);
  if (HASH_INICIAL === '#espacios') b.click();
  panel.addEventListener('click', clicPanel);
  pintarPanel();
}

function bloqueado() { return DUENO && (Number(info.plan_nivel) || 0) < 1; }

function pintarPanel() {
  const panel = document.querySelector('[data-panel="espacios"]');
  if (!panel) return;
  const candado = bloqueado()
    ? `<p class="rounded-xl bg-[#fff1e0] px-3 py-2 text-[13px] text-[#9a4508]"><i class="fas fa-lock mr-1"></i>Disponible desde el plan Findixi Regular.</p>` : '';
  const cats = misCategorias.map((cid) => categorias.find((c) => c.id === cid)).filter(Boolean);
  panel.innerHTML = `
    <section class="tarjeta space-y-3">
      <div><h3>Portada por categoría</h3><p class="text-[12px] text-slate-500">Mismo nombre y logo, otra foto según dónde salga. Ej.: la comida en Restaurantes y la barra en Jangueo.</p></div>
      ${candado}
      ${cats.length ? cats.map((c) => `
        <div class="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5">
          <img src="${esc(portadasCat[c.id] || info.portada || '')}" alt="" class="w-24 h-14 rounded-lg object-cover bg-slate-200 shrink-0">
          <div class="min-w-0 flex-1">
            <p class="text-[14px] font-medium text-slate-700">${esc(c.nombre)}</p>
            <p class="text-[12px] text-slate-500">${portadasCat[c.id] ? 'Foto propia en esta categoría' : 'Usa la portada principal'}</p>
          </div>
          <div class="flex flex-col gap-1.5">
            <button type="button" data-portada-cat="${c.id}" class="chip bg-[#023047] text-white" ${bloqueado() ? 'disabled' : ''}><i class="fas fa-upload"></i>Subir</button>
            ${portadasCat[c.id] ? `<button type="button" data-portada-principal="${c.id}" class="chip border border-slate-300 text-slate-600">Usar principal</button>` : ''}
          </div>
        </div>`).join('') : '<p class="text-[13px] text-slate-500">Primero escoge las categorías del negocio en General.</p>'}
    </section>
    <section class="tarjeta space-y-3">
      <div><h3>Espacios con otro nombre</h3><p class="text-[12px] text-slate-500">¿Una barra, terraza o lounge con su propio nombre dentro del negocio? Sale en su categoría con su logo y su foto, y abre su propio perfil aquí mismo.</p></div>
      ${candado}
      <div id="listaEspacios" class="space-y-2">
        ${espacios.map((e) => `
          <div class="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5">
            <img src="${esc(e.logo || info.logo || '')}" alt="" class="w-12 h-12 rounded-full object-contain border bg-white shrink-0">
            <div class="min-w-0 flex-1">
              <p class="text-[15px] font-medium text-slate-800 truncate">${esc(e.nombre)}</p>
              <p class="text-[12px] text-slate-500 truncate">${esc(categorias.find((c) => c.id === e.idCategoria)?.nombre || 'Sin categoría')} · ${e.horario_propio ? 'Horario propio' : 'Mismo horario'} · ${{ mismo: 'Mismo menú', propio: 'Menú propio', ninguno: 'Sin menú' }[e.menu]}</p>
            </div>
            <button type="button" data-editar-espacio="${e.id}" class="chip bg-[#eef7fa] text-[#1e6f86]" aria-label="Editar ${esc(e.nombre)}"><i class="fas fa-pen"></i></button>
          </div>`).join('')}
      </div>
      <div id="formEspacio"></div>
      ${editando ? '' : `<button type="button" id="btnNuevoEspacio" class="w-full min-h-[48px] rounded-xl border-2 border-dashed border-[#3ea6c4] text-[#1e6f86] text-[15px] font-medium" ${bloqueado() ? 'disabled' : ''}>+ Añadir ${espacios.length ? 'otro ' : ''}espacio</button>`}
    </section>`;
  if (editando) pintarFormulario();
}

function pintarFormulario() {
  const e = editando;
  const subs = subcategorias.filter((s) => s.idCategoria === Number(e.idCategoria));
  $('formEspacio').innerHTML = `
    <div class="rounded-2xl border-2 border-[#3ea6c4] p-3 space-y-3">
      <p class="text-[15px] font-semibold text-[#023047]">${e.id ? 'Editar espacio' : 'Espacio nuevo'}</p>
      <div class="flex items-center gap-3">
        <img src="${esc(e.logo || '')}" alt="" class="w-16 h-16 rounded-full object-contain border bg-white shrink-0">
        <button type="button" data-foto="logo" class="chip bg-[#023047] text-white"><i class="fas fa-upload"></i>${e.logo ? 'Cambiar logo' : 'Subir logo'}</button>
      </div>
      <label class="block"><span class="etiqueta">Nombre</span><div class="campo mt-1"><input data-campo="nombre" value="${esc(e.nombre)}" placeholder="Ej.: Baywatch"></div></label>
      <label class="block"><span class="etiqueta">Descripción</span><div class="campo mt-1"><textarea data-campo="descripcion" rows="3" class="w-full outline-none resize-none" placeholder="Ej.: Barra al aire libre frente al mar, música en vivo los viernes.">${esc(e.descripcion)}</textarea></div></label>
      <div class="space-y-1.5">
        <span class="etiqueta">Portada</span>
        ${e.portada ? `<img src="${esc(e.portada)}" alt="" class="w-full aspect-video rounded-xl object-cover bg-slate-200">` : '<div class="w-full aspect-video rounded-xl bg-slate-100 flex items-center justify-center text-[13px] text-slate-400">Sin portada todavía</div>'}
        <button type="button" data-foto="portada" class="chip bg-[#023047] text-white"><i class="fas fa-upload"></i>${e.portada ? 'Cambiar portada' : 'Subir portada'}</button>
      </div>
      <label class="block"><span class="etiqueta">Categoría donde sale</span><div class="campo mt-1"><select data-campo="idCategoria">
        <option value="">Escoge…</option>
        ${categorias.map((c) => `<option value="${c.id}" ${Number(e.idCategoria) === c.id ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}
      </select></div></label>
      ${subs.length ? `<div class="space-y-1"><span class="etiqueta">Tipo</span><div class="flex flex-wrap gap-1.5">
        ${subs.map((s) => `<button type="button" data-sub="${s.id}" class="chip ${e.subcategorias.includes(s.id) ? 'bg-[#023047] text-white' : 'bg-[#eef7fa] text-[#1e6f86]'}">${esc(s.nombre)}</button>`).join('')}
      </div></div>` : ''}
      <div class="space-y-1.5">
        <span class="etiqueta">Horario</span>
        <div class="flex gap-1.5">
          <button type="button" data-horario="0" class="chip flex-1 justify-center ${!e.horario_propio ? 'bg-[#023047] text-white' : 'border border-slate-300 text-slate-600'}">Mismo del negocio</button>
          <button type="button" data-horario="1" class="chip flex-1 justify-center ${e.horario_propio ? 'bg-[#023047] text-white' : 'border border-slate-300 text-slate-600'}">Horario propio</button>
        </div>
        ${e.horario_propio ? `<div id="semanaEspacio">${htmlSemana(e.semana, 'esp')}</div>` : ''}
      </div>
      <div class="space-y-1.5">
        <span class="etiqueta">Menú</span>
        <div class="flex gap-1.5">
          ${[['mismo', 'Mismo menú'], ['propio', 'Menú propio'], ['ninguno', 'Sin menú']].map(([v, t]) => `<button type="button" data-menu="${v}" class="chip flex-1 justify-center ${e.menu === v ? 'bg-[#023047] text-white' : 'border border-slate-300 text-slate-600'}">${t}</button>`).join('')}
        </div>
        ${e.menu === 'propio' ? (e.id
          ? `<a href="${DUENO ? '.' : getAppBaseUrl('comercio')}/adminMenuComercio.html?id=${id}&espacio=${e.id}" target="_blank" rel="noopener" class="chip bg-[#eef7fa] text-[#1e6f86] w-fit"><i class="fas fa-utensils"></i>Editar menú de ${esc(e.nombre || 'este espacio')}</a>`
          : '<p class="text-[12px] text-slate-500">Guarda el espacio primero y luego podrás crear su menú.</p>') : ''}
      </div>
      <div class="flex flex-wrap gap-2 pt-1">
        <button type="button" id="btnGuardarEspacio" class="chip bg-[#fb8500] text-white"><i class="fas fa-floppy-disk"></i>Guardar espacio</button>
        <button type="button" id="btnCancelarEspacio" class="chip border border-slate-300 text-slate-600">Cancelar</button>
        ${e.id ? '<button type="button" id="btnQuitarEspacio" class="chip border border-red-200 text-red-600 ml-auto"><i class="fas fa-box-archive"></i>Quitar</button>' : ''}
      </div>
    </div>`;
  const sem = $('semanaEspacio');
  if (sem) enlazarSemana(sem, 'esp', () => editando.semana, () => { $('semanaEspacio').innerHTML = htmlSemana(editando.semana, 'esp'); });
  $('formEspacio').oninput = (ev) => {
    const k = ev.target.dataset.campo;
    if (k && k !== 'idCategoria') editando[k] = ev.target.value;
  };
  $('formEspacio').onchange = (ev) => {
    if (ev.target.dataset.campo === 'idCategoria') { editando.idCategoria = Number(ev.target.value) || null; editando.subcategorias = []; pintarFormulario(); }
  };
}

async function clicPanel(ev) {
  const t = ev.target.closest('button');
  if (!t || t.disabled) return;
  try {
    if (t.dataset.portadaCat) {
      const file = await elegirArchivo(); if (!file) return;
      toast('Subiendo foto…');
      const url = await subir(await procesarPortada(file), `portada-cat-${t.dataset.portadaCat}`);
      const { error } = await supabase.from('comercio_portada_categoria').upsert({ idComercio: id, idCategoria: Number(t.dataset.portadaCat), imagen: url, actualizado: new Date().toISOString() });
      if (error) throw error;
      portadasCat[Number(t.dataset.portadaCat)] = url; pintarPanel(); toast('Portada guardada.');
    } else if (t.dataset.portadaPrincipal) {
      const { error } = await supabase.from('comercio_portada_categoria').delete().eq('idComercio', id).eq('idCategoria', Number(t.dataset.portadaPrincipal));
      if (error) throw error;
      delete portadasCat[Number(t.dataset.portadaPrincipal)]; pintarPanel();
    } else if (t.id === 'btnNuevoEspacio') {
      editando = { id: null, nombre: '', descripcion: '', logo: '', portada: '', idCategoria: categorias.find((c) => /jangueo/i.test(c.nombre))?.id || null,
        subcategorias: [], horario_propio: false, menu: 'mismo', semana: semanaVacia() };
      pintarPanel();
    } else if (t.dataset.editarEspacio) {
      const e = espacios.find((x) => x.id === Number(t.dataset.editarEspacio));
      editando = { ...e, subcategorias: [...(e.subcategorias || [])], semana: JSON.parse(JSON.stringify(horariosEspacio[e.id] || semanaVacia())) };
      pintarPanel();
    } else if (t.dataset.sub) {
      const s = Number(t.dataset.sub);
      editando.subcategorias = editando.subcategorias.includes(s) ? editando.subcategorias.filter((x) => x !== s) : [...editando.subcategorias, s];
      pintarFormulario();
    } else if (t.dataset.horario) {
      editando.horario_propio = t.dataset.horario === '1'; pintarFormulario();
    } else if (t.dataset.menu) {
      editando.menu = t.dataset.menu; pintarFormulario();
    } else if (t.dataset.foto) {
      const file = await elegirArchivo(); if (!file) return;
      toast('Subiendo foto…');
      const blob = t.dataset.foto === 'logo' ? await procesarLogo(file) : await procesarPortada(file);
      editando[t.dataset.foto] = await subir(blob, t.dataset.foto);
      pintarFormulario();
    } else if (t.id === 'btnCancelarEspacio') {
      editando = null; pintarPanel();
    } else if (t.id === 'btnGuardarEspacio') {
      await guardarEspacio();
    } else if (t.id === 'btnQuitarEspacio') {
      if (!confirm(`¿Quitar "${editando.nombre}"? Deja de salir en Findixi (no se borra).`)) return;
      const { error } = await supabase.from('comercio_espacios').update({ activo: false, actualizado: new Date().toISOString() }).eq('id', editando.id);
      if (error) throw error;
      espacios = espacios.filter((x) => x.id !== editando.id); editando = null; pintarPanel(); toast('Espacio quitado.');
    }
  } catch (e) { toast(`No se pudo: ${e.message || e}`, false); }
}

async function guardarEspacio() {
  const e = editando;
  if (!String(e.nombre || '').trim()) return toast('Ponle nombre al espacio.', false);
  if (!e.idCategoria) return toast('Escoge la categoría donde sale.', false);
  const fila = {
    idComercio: id, nombre: e.nombre.trim(), descripcion: (e.descripcion || '').trim() || null,
    logo: e.logo || null, portada: e.portada || null, idCategoria: Number(e.idCategoria),
    subcategorias: e.subcategorias, horario_propio: !!e.horario_propio, menu: e.menu, actualizado: new Date().toISOString(),
  };
  let guardado;
  if (e.id) {
    const { data, error } = await supabase.from('comercio_espacios').update(fila).eq('id', e.id).select().single();
    if (error) throw error; guardado = data;
  } else {
    const { data, error } = await supabase.from('comercio_espacios').insert({ ...fila, orden: espacios.length }).select().single();
    if (error) throw error; guardado = data;
  }
  const { error: e1 } = await supabase.from('horarios_extra').delete().eq('espacio_id', guardado.id).eq('tipo', 'espacio');
  if (e1) throw e1;
  if (guardado.horario_propio) {
    const { error: e2 } = await supabase.from('horarios_extra').insert(filasDeSemana(e.semana, { idComercio: id, tipo: 'espacio', espacio_id: guardado.id }));
    if (e2) throw e2;
  }
  horariosEspacio[guardado.id] = e.semana;
  espacios = e.id ? espacios.map((x) => (x.id === guardado.id ? guardado : x)) : [...espacios, guardado];
  const necesitaMenu = guardado.menu === 'propio' && !e.id;
  editando = necesitaMenu ? { ...guardado, semana: e.semana } : null;
  pintarPanel();
  toast(necesitaMenu ? 'Espacio guardado. Ahora puedes crear su menú.' : 'Espacio guardado.');
}

// Espera a que el editor principal termine de pintar
function esperarEditor() {
  return new Promise((resolve) => {
    const listo = () => $('app') && !$('app').classList.contains('hidden') && $('tabs');
    if (listo()) return resolve();
    const obs = new MutationObserver(() => { if (listo()) { obs.disconnect(); resolve(); } });
    obs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
  });
}

(async () => {
  if (!Number.isFinite(id) || id <= 0) return;
  await esperarEditor();
  try {
    if (!(await cargar())) return;
    montarCocina();
    montarPestana();
  } catch (e) { console.warn('Espacios no disponibles', e); }
})();
