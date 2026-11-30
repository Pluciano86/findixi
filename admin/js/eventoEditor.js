// Editor de evento (admin): mismo estilo que los editores de comercio, lugar y playa.
// Sirve para editar (evento.html?id=123) y para crear uno nuevo (evento.html).
// Nunca se borra un evento: "Activo" lo esconde.
import { supabase } from '../shared/supabaseClient.js';

const $ = (i) => document.getElementById(i);
let id = Number(new URLSearchParams(location.search).get('id')) || null;
const BUCKET = 'galeriaeventos';
const BASE_PUBLICA = 'https://test.findixi.com';
const CAMPOS = ['nombre', 'descripcion', 'categoria', 'gratis', 'costo', 'boletos_por_localidad', 'enlaceboletos', 'activo', 'imagen'];

let original = null, actual = null, info = {};
let catalogo = { municipios: [], categorias: [] };

const clonar = (o) => JSON.parse(JSON.stringify(o));
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const alCambiar = (el, fn) => { el.addEventListener('input', fn); el.addEventListener('change', fn); };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico', year: 'numeric', month: '2-digit', day: '2-digit' });
const HOY = fmt.format(new Date());
const hora12 = (h) => { const m = String(h || '').match(/^(\d{1,2}):(\d{2})/); return m ? `${((Number(m[1]) + 11) % 12) + 1}:${m[2]} ${Number(m[1]) >= 12 ? 'PM' : 'AM'}` : 'Sin hora'; };
const fechaBonita = (f) => new Date(`${f}T12:00:00`).toLocaleDateString('es-PR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const urlLimpia = (v) => { const t = String(v || '').trim(); if (!t) return ''; return /^https?:\/\//i.test(t) ? t : `https://${t}`; };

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
  const [m, c] = await Promise.all([
    supabase.from('Municipios').select('id, nombre').order('nombre'),
    supabase.from('categoriaEventos').select('id, nombre').order('nombre'),
  ]);
  catalogo = { municipios: m.data || [], categorias: c.data || [] };

  let sedes = [];
  if (id) {
    const { data, error } = await supabase.from('eventos')
      .select('*, eventos_municipios ( id, municipio_id, lugar, direccion, enlaceboletos, eventoFechas ( id, fecha, horainicio, mismahora ) )')
      .eq('id', id).maybeSingle();
    if (error || !data) { $('cargando').textContent = 'No se pudo cargar el evento (puede que ese número no exista).'; return; }
    info = data;
    sedes = (data.eventos_municipios || []).map((s) => ({
      municipio_id: s.municipio_id || '', lugar: s.lugar || '', direccion: s.direccion || '', enlaceboletos: s.enlaceboletos || '',
      fechas: (s.eventoFechas || []).map((f) => ({ fecha: f.fecha, horainicio: String(f.horainicio || '').slice(0, 5), mismahora: !!f.mismahora }))
        .sort((a, b) => a.fecha.localeCompare(b.fecha)),
    }));
  } else {
    info = { activo: true, gratis: false, boletos_por_localidad: false };
  }
  if (!sedes.length) sedes = [{ municipio_id: '', lugar: '', direccion: '', enlaceboletos: '', fechas: [] }];
  original = {
    ev: Object.fromEntries(CAMPOS.map((k) => [k, info[k] ?? (['gratis', 'boletos_por_localidad'].includes(k) ? false : k === 'activo' ? true : '')])),
    sedes,
  };
  if (info.activo == null) original.ev.activo = true;
  actual = clonar(original);

  pintarEncabezado();
  pintarGeneral();
  pintarBoletos();
  pintarSedes();
  interruptor('swActivo', 'activo');
  $('cargando').classList.add('hidden');
  $('app').classList.remove('hidden');
  activarTab(location.hash.replace('#', '') || 'general');
  revisarCambios();
}

// ---------- encabezado ----------
function pintarEncabezado() {
  const img = actual.ev.imagen;
  ['hFlyer', 'hFondo'].forEach((i) => { $(i).src = img || ''; $(i).classList.toggle('hidden', !img); });
  $('hSinFlyer').classList.toggle('hidden', !!img);
  $('hNombre').textContent = actual.ev.nombre || (id ? 'Sin nombre' : 'Evento nuevo');
  const fechas = original.sedes.flatMap((s) => s.fechas.map((f) => f.fecha)).sort();
  const prox = fechas.find((f) => f >= HOY);
  const cat = catalogo.categorias.find((c) => String(c.id) === String(original.ev.categoria))?.nombre;
  $('hSub').textContent = [cat, prox ? `Próxima: ${fechaBonita(prox)}` : (fechas.length ? 'Ya pasó' : ''), id ? `ID ${id}` : 'Sin guardar'].filter(Boolean).join(' · ');
  const chips = [];
  chips.push(original.ev.activo === false ? ['bg-red-100 text-red-700', 'Inactivo'] : ['bg-green-100 text-green-700', 'Activo']);
  if (original.ev.gratis) chips.push(['bg-emerald-50 text-emerald-700', 'Gratis']);
  if (!img) chips.push(['bg-slate-100 text-slate-600', 'Sin flyer']);
  $('hEstados').innerHTML = chips.map(([c, t]) => `<span class="rounded-full px-2 py-0.5 ${c}">${esc(t)}</span>`).join('');
  if (id) { $('hVer').href = `${BASE_PUBLICA}/perfilEvento.html?id=${id}`; $('hVer').classList.remove('hidden'); }
}

// ---------- general ----------
function enlazar(inputId, clave) {
  const el = $(inputId);
  el.value = actual.ev[clave] ?? '';
  alCambiar(el, () => { actual.ev[clave] = el.value; revisarCambios(); });
}
function interruptor(btnId, clave, despues) {
  const b = $(btnId);
  const pintar = () => b.classList.toggle('on', !!actual.ev[clave]);
  pintar();
  b.onclick = () => { actual.ev[clave] = !actual.ev[clave]; pintar(); despues?.(); revisarCambios(); };
}
function pintarGeneral() {
  enlazar('fNombre', 'nombre');
  enlazar('fDescripcion', 'descripcion');
  const cont = () => { $('fDescCont').textContent = `${($('fDescripcion').value || '').length.toLocaleString('es-PR')} / 4,000`; };
  alCambiar($('fDescripcion'), cont); cont();
  const sel = $('fCategoria');
  sel.innerHTML = '<option value="">Escoge una categoría</option>' + catalogo.categorias.map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('');
  sel.value = actual.ev.categoria ? String(actual.ev.categoria) : '';
  sel.addEventListener('change', () => { actual.ev.categoria = sel.value ? Number(sel.value) : ''; revisarCambios(); });
}

$('inputFlyer').addEventListener('change', async (ev) => {
  const file = ev.target.files[0]; ev.target.value = '';
  if (!file) return;
  if (!file.type.startsWith('image/')) return toast('El archivo no es una imagen.', false);
  if (file.size > 8 * 1024 * 1024) return toast('La imagen pesa más de 8 MB.', false);
  $('subiendo').classList.remove('hidden');
  try {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const nombre = `${Date.now()}_${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage.from(BUCKET).upload(nombre, file, { cacheControl: '3600', upsert: false, contentType: file.type });
    if (error) throw error;
    actual.ev.imagen = supabase.storage.from(BUCKET).getPublicUrl(nombre).data.publicUrl;
    pintarEncabezado(); revisarCambios();
    toast('Flyer listo. Toca Guardar para que quede.');
  } catch (e) { toast(`No se pudo subir: ${e?.message || e}`, false); }
  finally { $('subiendo').classList.add('hidden'); }
});

// ---------- boletos ----------
function pintarBoletos() {
  interruptor('swGratis', 'gratis', () => $('filaCosto').classList.toggle('hidden', !!actual.ev.gratis));
  $('filaCosto').classList.toggle('hidden', !!actual.ev.gratis);
  interruptor('swPorLocalidad', 'boletos_por_localidad', () => { $('filaEnlace').classList.toggle('hidden', !!actual.ev.boletos_por_localidad); pintarSedes(); });
  $('filaEnlace').classList.toggle('hidden', !!actual.ev.boletos_por_localidad);
  enlazar('fCosto', 'costo');
  enlazar('fEnlace', 'enlaceboletos');
}

// ---------- fechas y lugares ----------
function pintarSedes() {
  const opciones = '<option value="">Escoge el pueblo</option>' + catalogo.municipios.map((m) => `<option value="${m.id}">${esc(m.nombre)}</option>`).join('');
  $('sedes').innerHTML = actual.sedes.map((s, i) => `
    <section class="tarjeta space-y-3" data-sede="${i}">
      <div class="flex items-center justify-between gap-2"><h3>${actual.sedes.length > 1 ? `Lugar ${i + 1}` : 'Dónde y cuándo'}</h3>
        ${actual.sedes.length > 1 ? '<button type="button" data-quitar-sede class="text-[12px] text-slate-500"><i class="fas fa-xmark mr-1"></i>Quitar este lugar</button>' : ''}</div>
      <label class="block"><span class="etiqueta">Pueblo</span><div class="campo mt-1"><select data-campo="municipio_id">${opciones}</select></div></label>
      <label class="block"><span class="etiqueta">Lugar</span><div class="campo mt-1"><i class="fas fa-building text-slate-400 w-4 text-center"></i><input data-campo="lugar" value="${esc(s.lugar)}" placeholder="Ej. Centro de Bellas Artes"></div></label>
      <label class="block"><span class="etiqueta">Dirección</span><div class="campo mt-1"><i class="fas fa-location-dot text-slate-400 w-4 text-center"></i><input data-campo="direccion" value="${esc(s.direccion)}"></div></label>
      ${actual.ev.boletos_por_localidad ? `<label class="block"><span class="etiqueta">Enlace de boletos de este pueblo</span><div class="campo mt-1"><i class="fas fa-link text-slate-400 w-4 text-center"></i><input data-campo="enlaceboletos" type="url" value="${esc(s.enlaceboletos)}" placeholder="https://..."></div></label>` : ''}
      <div>
        <p class="etiqueta">Fechas</p>
        <div class="mt-1 space-y-1.5">${s.fechas.map((f, j) => `<div class="flex items-center justify-between gap-2 rounded-xl px-3 py-2 ${f.fecha < HOY ? 'bg-slate-50 text-slate-400' : 'bg-[#f4f9fb] text-[#023047]'}">
            <span class="text-[14px]"><b class="font-medium">${esc(fechaBonita(f.fecha))}</b> · ${esc(hora12(f.horainicio))}${f.fecha < HOY ? ' · ya pasó' : ''}</span>
            <button type="button" data-quitar-fecha="${j}" class="w-7 h-7 rounded-full text-slate-400 hover:text-red-500" title="Quitar fecha"><i class="fas fa-xmark"></i></button>
          </div>`).join('') || '<p class="text-[13px] text-slate-400">Todavía no tiene fechas.</p>'}</div>
        <div class="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 p-2">
          <input type="date" data-nueva-fecha class="rounded-lg border border-slate-200 px-2 py-1.5 text-[14px] bg-white">
          <input type="time" data-nueva-hora class="rounded-lg border border-slate-200 px-2 py-1.5 text-[14px] bg-white">
          <button type="button" data-agregar-fecha class="chip bg-[#023047] text-white"><i class="fas fa-plus"></i>Añadir fecha</button>
        </div>
      </div>
    </section>`).join('');
  $('sedes').querySelectorAll('[data-sede]').forEach((el) => {
    const s = actual.sedes[Number(el.dataset.sede)];
    el.querySelector('[data-campo="municipio_id"]').value = s.municipio_id ? String(s.municipio_id) : '';
  });
}
alCambiar($('sedes'), (ev) => {
  const el = ev.target.closest('[data-campo]');
  const sede = ev.target.closest('[data-sede]');
  if (!el || !sede) return;
  const s = actual.sedes[Number(sede.dataset.sede)];
  s[el.dataset.campo] = el.dataset.campo === 'municipio_id' ? (el.value ? Number(el.value) : '') : el.value;
  revisarCambios();
});
$('sedes').addEventListener('click', (ev) => {
  const sede = ev.target.closest('[data-sede]');
  if (!sede) return;
  const i = Number(sede.dataset.sede);
  const s = actual.sedes[i];
  if (ev.target.closest('[data-quitar-sede]')) {
    actual.sedes.splice(i, 1);
  } else if (ev.target.closest('[data-quitar-fecha]')) {
    s.fechas.splice(Number(ev.target.closest('[data-quitar-fecha]').dataset.quitarFecha), 1);
  } else if (ev.target.closest('[data-agregar-fecha]')) {
    const fecha = sede.querySelector('[data-nueva-fecha]').value;
    const hora = sede.querySelector('[data-nueva-hora]').value;
    if (!fecha) return toast('Escoge la fecha primero.', false);
    if (s.fechas.some((f) => f.fecha === fecha && f.horainicio === hora)) return toast('Esa fecha ya está.', false);
    s.fechas.push({ fecha, horainicio: hora, mismahora: false });
    s.fechas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.horainicio.localeCompare(b.horainicio));
  } else return;
  pintarSedes(); revisarCambios();
});
$('btnAgregarSede').onclick = () => {
  const ultimo = actual.sedes[actual.sedes.length - 1];
  actual.sedes.push({ municipio_id: '', lugar: '', direccion: '', enlaceboletos: '', fechas: ultimo ? [] : [] });
  pintarSedes(); revisarCambios();
};

// ---------- cambios ----------
const cambioEv = () => CAMPOS.filter((k) => String(actual.ev[k] ?? '') !== String(original.ev[k] ?? ''));
const cambioSedes = () => !igual(actual.sedes, original.sedes);
const hayCambios = () => original && (!id || cambioEv().length > 0 || cambioSedes());

function revisarCambios() {
  const si = hayCambios();
  $('btnGuardar').disabled = !si;
  $('btnGuardar').textContent = id ? 'Guardar' : 'Crear evento';
  $('estadoGuardar').className = `text-[13px] ${si ? 'text-amber-600' : 'text-slate-400'}`;
  $('estadoGuardar').innerHTML = si ? '<i class="fas fa-circle text-[8px] mr-1 align-middle"></i>Cambios sin guardar' : 'Sin cambios';
}
window.addEventListener('beforeunload', (e) => { if (id && hayCambios()) { e.preventDefault(); e.returnValue = ''; } });

function validar() {
  const errores = [];
  if (!String(actual.ev.nombre || '').trim()) errores.push({ msg: 'Ponle nombre al evento.', tab: 'general' });
  if (!actual.ev.categoria) errores.push({ msg: 'Escoge la categoría.', tab: 'general' });
  actual.sedes.forEach((s, i) => {
    const cual = actual.sedes.length > 1 ? ` (lugar ${i + 1})` : '';
    if (!s.municipio_id) errores.push({ msg: `Escoge el pueblo${cual}.`, tab: 'fechas' });
    if (!String(s.lugar || '').trim()) errores.push({ msg: `Escribe el lugar${cual}.`, tab: 'fechas' });
    if (!s.fechas.length) errores.push({ msg: `Añade al menos una fecha${cual}.`, tab: 'fechas' });
  });
  return errores;
}

async function guardarSedes(eventId) {
  // Las sedes y fechas son parte del evento: se reemplazan juntas (el evento no se borra)
  const { error: e0 } = await supabase.from('eventos_municipios').delete().eq('event_id', eventId);
  if (e0) throw e0;
  for (const s of actual.sedes) {
    const { data: sede, error } = await supabase.from('eventos_municipios').insert({
      event_id: eventId, municipio_id: s.municipio_id, lugar: String(s.lugar).trim(), direccion: String(s.direccion || '').trim(),
      enlaceboletos: actual.ev.boletos_por_localidad ? (urlLimpia(s.enlaceboletos) || null) : null,
    }).select('id').single();
    if (error) throw error;
    const { error: e2 } = await supabase.from('eventoFechas').insert(s.fechas.map((f) => ({ evento_municipio_id: sede.id, fecha: f.fecha, horainicio: f.horainicio || null, mismahora: !!f.mismahora })));
    if (e2) throw e2;
  }
}

async function guardar() {
  const errores = validar();
  if (errores.length) { activarTab(errores[0].tab); toast(errores[0].msg, false); return; }
  const btn = $('btnGuardar');
  btn.disabled = true; btn.textContent = 'Guardando…';
  try {
    const principal = actual.sedes[0];
    const payload = {};
    for (const k of (id ? cambioEv() : CAMPOS)) {
      let v = actual.ev[k];
      if (k === 'enlaceboletos') v = actual.ev.boletos_por_localidad ? '' : urlLimpia(v);
      if (typeof v === 'string') v = v.trim();
      payload[k] = v === '' && ['enlaceboletos', 'categoria', 'imagen'].includes(k) ? null : v;
    }
    if (actual.ev.gratis && !String(actual.ev.costo || '').trim() && (!id || 'gratis' in payload)) payload.costo = 'Libre de Costo';
    if (!id || cambioSedes()) Object.assign(payload, { lugar: principal.lugar.trim(), direccion: String(principal.direccion || '').trim(), municipio_id: principal.municipio_id });
    if (!id) {
      // Se crea apagado y se enciende cuando las fechas quedan guardadas (así nunca sale un evento a medias)
      const { data, error } = await supabase.from('eventos').insert({ ...payload, activo: false }).select('id').single();
      if (error) throw error;
      id = data.id;
      history.replaceState(null, '', `?id=${id}#fechas`);
      original.ev.activo = false;
      original.sedes = [];
      await guardarSedes(id);
      if (actual.ev.activo) {
        const { error: e3 } = await supabase.from('eventos').update({ activo: true }).eq('id', id);
        if (e3) throw e3;
      }
    } else {
      if (Object.keys(payload).length) {
        const { error } = await supabase.from('eventos').update(payload).eq('id', id);
        if (error) throw error;
      }
      if (cambioSedes()) await guardarSedes(id);
    }
    original = clonar(actual);
    pintarEncabezado();
    toast('Evento guardado');
  } catch (error) {
    toast(`No se pudo guardar: ${error?.message || error}`, false);
    console.error(error);
  } finally {
    revisarCambios();
  }
}
$('btnGuardar').onclick = guardar;

// ---------- pestañas ----------
function activarTab(nombre) {
  if (!document.querySelector(`[data-panel="${nombre}"]`)) nombre = 'general';
  document.querySelectorAll('[data-panel]').forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== nombre));
  document.querySelectorAll('#tabs .tab').forEach((b) => b.classList.toggle('tab-activa', b.dataset.tab === nombre));
  history.replaceState(null, '', `${location.search}#${nombre}`);
}
$('tabs').addEventListener('click', (ev) => { const b = ev.target.closest('[data-tab]'); if (b) { activarTab(b.dataset.tab); window.scrollTo({ top: 0, behavior: 'smooth' }); } });

cargar().catch((e) => { console.error(e); $('cargando').textContent = 'Ocurrió un error cargando el evento.'; });
