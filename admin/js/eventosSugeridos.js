// Eventos por aprobar: lo que la AI encontró en Instagram. Nada sale al público
// hasta que un admin lo publica. Nunca se borra: se descarta.
import { supabase } from '../shared/supabaseClient.js';

const FN_EVENTOS = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://localhost:8888/.netlify/functions/eventos-instagram' : 'https://test.findixi.com/.netlify/functions/eventos-instagram';
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
let estado = 'pendiente';
let filas = [];
let municipios = [], categorias = [];
let abierto = null;

function toast(msg, ok = true) {
  const t = $('toast');
  t.textContent = msg;
  t.className = `fixed top-20 left-1/2 -translate-x-1/2 z-[80] rounded-xl px-4 py-2 text-[14px] text-white shadow-lg ${ok ? 'bg-green-600' : 'bg-red-600'}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ok ? 3000 : 6000);
}

const hora12 = (h) => {
  if (!/^\d{2}:\d{2}/.test(h || '')) return '';
  let [hh, mm] = h.split(':').map(Number);
  const ap = hh >= 12 ? 'PM' : 'AM'; hh = hh % 12 || 12;
  return `${hh}:${String(mm).padStart(2, '0')} ${ap}`;
};
const fechaBonita = (f) => FECHA.test(f || '') ? new Date(f + 'T12:00:00').toLocaleDateString('es-PR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }) : '';
const hace = (iso) => {
  if (!iso) return '';
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 60) return `hace ${Math.max(1, min)} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ayer' : `hace ${d} días`;
};
const hoyPR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date());

// ---------- lugares (sedes) con sus fechas ----------
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
function sedesDe(d = {}) {
  if (Array.isArray(d.sedes) && d.sedes.length) return d.sedes.map((x) => ({ ...x, fechas: [...(x.fechas || [])] }));
  const fechas = [d.fecha, ...(d.otras_fechas || [])].filter((x) => FECHA.test(x || '')).map((f, i) => ({ fecha: f, hora: i === 0 ? (d.hora || '') : (d.hora || '') }));
  return [{ lugar: d.lugar || '', direccion: d.direccion || '', municipio_id: d.municipio_id ?? null, municipio_por_defecto: !!d.municipio_por_defecto, fechas }];
}
// Igual que en el servidor: fecha/hora/lugar/pueblo de la primera fecha, y las demás fechas
function resumir(d) {
  const sedes = d.sedes || [];
  const todas = sedes.flatMap((x) => (x.fechas || []).map((f) => ({ ...f, x }))).filter((f) => FECHA.test(f.fecha)).sort((a, b) => (a.fecha + (a.hora || '')).localeCompare(b.fecha + (b.hora || '')));
  const unicas = [...new Set(todas.map((f) => f.fecha))];
  const sede = todas[0]?.x || sedes[0] || {};
  return { ...d, fecha: unicas[0] || '', hora: todas[0]?.hora || '', otras_fechas: unicas.slice(1), lugar: sede.lugar || '', direccion: sede.direccion || '', municipio_id: sede.municipio_id ?? null, municipio_por_defecto: !!sede.municipio_por_defecto };
}
const totalFechas = (d) => sedesDe(d).reduce((n, x) => n + (x.fechas || []).length, 0);
const DIAS = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];
function textoSemanal(x) {
  if (!x?.semanal?.length) return '';
  return x.semanal.map((h) => `${DIAS[h.dia] || ''}${h.hora ? ' ' + hora12(h.hora) : ''}`).join(', ');
}

// ---------- carga ----------
async function cargarCatalogos() {
  const [m, c] = await Promise.all([
    supabase.from('Municipios').select('id,nombre').order('nombre'),
    supabase.from('categoriaEventos').select('id,nombre').order('nombre'),
  ]);
  municipios = m.data || []; categorias = c.data || [];
  $('edCategoria').innerHTML = categorias.map((x) => `<option value="${x.id}">${esc(x.nombre)}</option>`).join('');
}

async function contar() {
  const estados = ['pendiente', 'publicado', 'descartado', 'no_evento'];
  const res = await Promise.all(estados.map((e) => supabase.from('eventos_sugeridos').select('id', { count: 'exact', head: true }).eq('estado', e)));
  estados.forEach((e, i) => { const n = res[i].count || 0; document.querySelector(`[data-n="${e}"]`).textContent = `· ${n}`; });
  const { data: f } = await supabase.from('fuentes_eventos').select('ultima_revision,ultimo_error,usuario').eq('activo', true).is('eliminada_en', null).order('ultima_revision', { ascending: false }).limit(20);
  const ult = (f || []).find((x) => x.ultima_revision)?.ultima_revision;
  const conError = (f || []).filter((x) => x.ultimo_error);
  $('ultimaRevision').innerHTML = (ult ? `Última revisión: ${esc(new Date(ult).toLocaleString('es-PR', { weekday: 'short', hour: 'numeric', minute: '2-digit' }))} · Findixi revisa solo cada 3 horas.` : 'Todavía no se ha revisado ninguna cuenta.')
    + (conError.length ? ` <span class="text-red-700">· ${conError.length} cuenta(s) con problema: <a class="underline" href="./eventosCuentas.html">ver</a></span>` : '');
}

async function cargar() {
  $('lista').innerHTML = '<p class="text-slate-500">Cargando…</p>';
  let q = supabase.from('eventos_sugeridos').select('*, fuentes_eventos(usuario,nombre)').eq('estado', estado);
  q = estado === 'pendiente' ? q.order('post_fecha', { ascending: true }) : q.order('revisado_en', { ascending: false, nullsFirst: false }).order('post_fecha', { ascending: false });
  const { data, error } = await q.limit(60);
  if (error) { $('lista').innerHTML = `<p class="text-red-700">No se pudo cargar: ${esc(error.message)}</p>`; return; }
  filas = data || [];
  // Los pendientes que ya pasaron se esconden solos
  const hoy = hoyPR();
  if (estado === 'pendiente') {
    const viejos = filas.filter((f) => { const fs = [f.datos?.fecha, ...(f.datos?.otras_fechas || [])].filter(Boolean).sort(); return fs.length && fs[fs.length - 1] < hoy; });
    if (viejos.length) {
      await supabase.from('eventos_sugeridos').update({ estado: 'pasado' }).in('id', viejos.map((v) => v.id));
      filas = filas.filter((f) => !viejos.includes(f));
    }
  }
  pintar();
}

function chips(f) {
  const d = f.datos || {};
  const out = [`<span class="chip bg-slate-100 text-slate-700 font-medium">@${esc(f.fuentes_eventos?.usuario || '')} · ${esc(hace(f.post_fecha))}</span>`];
  if (estado !== 'pendiente') return out.join('');
  if (f.duplicado_evento_id) out.push('<span class="chip bg-indigo-100 text-indigo-800">Parece repetido</span>');
  else if (f.faltan?.length) out.push(`<span class="chip bg-orange-100 text-orange-800">Falta: ${esc(f.faltan.join(', '))}</span>`);
  else if (f.confianza === 'alta') out.push('<span class="chip bg-green-100 text-green-800">La AI está segura</span>');
  else out.push('<span class="chip bg-amber-100 text-amber-800">Revísalo bien</span>');
  if (d.fecha === hoyPR()) out.push('<span class="chip bg-amber-100 text-amber-900">Es HOY</span>');
  return out.join('');
}

function tarjeta(f) {
  const d = f.datos || {};
  const pueblo = municipios.find((m) => m.id === d.municipio_id)?.nombre || '';
  const cat = categorias.find((c) => c.id === d.categoria)?.nombre || '';
  const dato = (t, v, falta) => `<div><dt class="text-[12px] text-slate-500">${t}</dt><dd class="font-semibold ${falta ? 'text-orange-700' : 'text-slate-900'}">${v ? esc(v) : (falta ? 'No lo dice · escríbelo' : '—')}</dd></div>`;
  const img = f.imagen ? `<img src="${esc(f.imagen)}" alt="" loading="lazy" class="w-full sm:w-[170px] h-[220px] object-cover rounded-xl bg-slate-100 shrink-0">` : '<div class="w-full sm:w-[170px] h-[220px] rounded-xl bg-slate-100 shrink-0 flex items-center justify-center text-slate-400 text-[13px]">Sin imagen</div>';
  const otras = totalFechas(d) > 1 ? ` (+${totalFechas(d) - 1} fecha${totalFechas(d) > 2 ? 's' : ''})` : '';
  let acciones = '';
  if (estado === 'pendiente') {
    acciones = f.duplicado_evento_id
      ? `<a href="./evento.html?id=${f.duplicado_evento_id}" target="_blank" class="btn-borde inline-flex items-center">Ver el que ya está</a>
         <button type="button" data-accion="descartar" data-id="${f.id}" class="btn-negro">Es el mismo, descartar</button>
         <button type="button" data-accion="editar" data-id="${f.id}" class="btn-suave">Publicar como nuevo</button>`
      : (f.faltan?.length
        ? `<button type="button" data-accion="editar" data-id="${f.id}" class="btn-negro">Completar y publicar</button>`
        : `<button type="button" data-accion="publicar" data-id="${f.id}" class="btn-negro">Aprobar y publicar</button>
           <button type="button" data-accion="editar" data-id="${f.id}" class="btn-borde">Revisar y editar</button>`)
      + `<button type="button" data-accion="descartar" data-id="${f.id}" class="btn-suave">Descartar</button>`;
  } else if (estado === 'publicado' && f.evento_id) {
    acciones = `<a href="./evento.html?id=${f.evento_id}" class="btn-borde inline-flex items-center">Abrir el evento</a>`;
  } else if (estado === 'descartado' || estado === 'no_evento') {
    acciones = `<button type="button" data-accion="rescatar" data-id="${f.id}" class="btn-borde">${estado === 'no_evento' ? 'Sí era un evento' : 'Devolver a por aprobar'}</button>`;
  }
  const cuerpo = estado === 'no_evento'
    ? `<p class="text-[14px] text-slate-700 whitespace-pre-line line-clamp-6">${esc(f.caption || '(sin texto)')}</p>`
    : `<h2 class="text-[19px] font-semibold text-slate-900 leading-snug">${esc(d.nombre || 'Sin nombre')}</h2>
       <dl class="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-[14px]">
         ${dato('Fecha', fechaBonita(d.fecha) + otras, !d.fecha)}${dato('Hora', hora12(d.hora))}${dato('Costo', d.gratis ? 'Gratis' : d.costo)}
         ${sedesDe(d).length > 1 ? `<div class="col-span-2 sm:col-span-3"><dt class="text-[12px] text-slate-500">${sedesDe(d).length} lugares · ${totalFechas(d)} fechas</dt><dd class="m-0 text-[13px] text-slate-700">${sedesDe(d).map((x) => `<div>• <b>${esc(x.lugar || 'Sin lugar')}</b>${municipios.find((m) => m.id === x.municipio_id) ? ', ' + esc(municipios.find((m) => m.id === x.municipio_id).nombre) : ''} — ${esc(textoSemanal(x) || (x.fechas || []).slice(0, 3).map((f) => fechaBonita(f.fecha) + (f.hora ? ' ' + hora12(f.hora) : '')).join('; '))}</div>`).join('')}</dd></div>` : ''}
         ${dato('Lugar', d.lugar, !d.lugar)}${dato('Pueblo', pueblo + (d.municipio_por_defecto ? ' (por la cuenta)' : ''), !pueblo)}${estado === 'pendiente' ? `<div><dt class="text-[12px] text-slate-500"><label for="cat${f.id}">Categoría</label></dt><dd class="m-0"><select id="cat${f.id}" data-cat="${f.id}" class="border border-slate-300 rounded-lg px-2 py-1 text-[14px] font-semibold max-w-full">${categorias.map((c) => `<option value="${c.id}"${c.id === d.categoria ? ' selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></dd></div>` : dato('Categoría', cat)}
       </dl>
       ${d.descripcion ? `<p class="text-[13px] text-slate-600">${esc(d.descripcion)}</p>` : ''}
       ${f.duplicado_evento_id && estado === 'pendiente' ? '<p class="text-[14px] text-slate-700 bg-indigo-50 rounded-xl px-3 py-2">Ya hay un evento publicado con un nombre parecido ese mismo día. Si es el mismo, descártalo.</p>' : ''}`;
  return `<article class="bg-white border border-slate-100 rounded-2xl shadow-sm p-4 flex flex-col sm:flex-row gap-4">
    ${img}
    <div class="flex-1 min-w-0 flex flex-col gap-2.5">
      <div class="flex flex-wrap gap-2 items-center">${chips(f)}</div>
      ${cuerpo}
      <div class="flex flex-wrap items-center gap-2 mt-1">${acciones}
        ${f.permalink ? `<a href="${esc(f.permalink)}" target="_blank" rel="noopener" class="ml-auto text-[13px] text-orange-700 underline">Ver post en Instagram</a>` : ''}</div>
    </div>
  </article>`;
}

function pintar() {
  if (!filas.length) {
    const vacio = { pendiente: 'No hay eventos esperando. ¡Al día! 🙌', publicado: 'Todavía no has publicado eventos desde Instagram.', descartado: 'No hay descartados.', no_evento: 'Nada por aquí.' }[estado];
    $('lista').innerHTML = `<p class="bg-white rounded-2xl p-6 text-center text-slate-600">${vacio}</p>`;
    return;
  }
  $('lista').innerHTML = filas.map(tarjeta).join('');
}

// ---------- publicar ----------
async function publicar(f, d, usarFlyer = true) {
  const sedes = sedesDe(d).filter((x) => x.lugar && x.municipio_id && x.fechas?.some((y) => FECHA.test(y.fecha)));
  if (!d.nombre || !sedes.length || !d.categoria) throw new Error('Faltan datos: nombre, categoría y al menos un lugar con pueblo y fecha.');
  const principal = sedes[0];
  const payload = {
    nombre: d.nombre.trim(), descripcion: (d.descripcion || '').trim(), categoria: Number(d.categoria),
    gratis: !!d.gratis, costo: d.gratis ? (d.costo?.trim() || 'Libre de Costo') : (d.costo || '').trim(),
    boletos_por_localidad: false, enlaceboletos: null, imagen: usarFlyer ? f.imagen : null,
    lugar: principal.lugar.trim(), direccion: (principal.direccion || '').trim(), municipio_id: Number(principal.municipio_id),
  };
  // Se crea apagado y se enciende cuando lugares y fechas quedan guardados (igual que el editor de eventos)
  const { data: ev, error } = await supabase.from('eventos').insert({ ...payload, activo: false }).select('id').single();
  if (error) throw error;
  for (const x of sedes) {
    const { data: sede, error: e1 } = await supabase.from('eventos_municipios').insert({ event_id: ev.id, municipio_id: Number(x.municipio_id), lugar: x.lugar.trim(), direccion: (x.direccion || '').trim(), enlaceboletos: null }).select('id').single();
    if (e1) throw e1;
    const fechas = x.fechas.filter((y) => FECHA.test(y.fecha));
    const { error: e2 } = await supabase.from('eventoFechas').insert(fechas.map((y) => ({ evento_municipio_id: sede.id, fecha: y.fecha, horainicio: HORA.test(y.hora || '') ? y.hora : null, mismahora: false })));
    if (e2) throw e2;
  }
  // De dónde vino: en la tarjeta sale el logo de Instagram y la @cuenta
  if (f.permalink && f.fuentes_eventos?.usuario) {
    await supabase.from('eventos_boleterias').insert({ evento_id: ev.id, source: 'instagram', source_display: `@${f.fuentes_eventos.usuario}`, logo_key: 'instagram', url_evento: f.permalink, prioridad: 200 });
  }
  const { error: e3 } = await supabase.from('eventos').update({ activo: true }).eq('id', ev.id);
  if (e3) throw e3;
  const { data: { session } } = await supabase.auth.getSession();
  await supabase.from('eventos_sugeridos').update({ estado: 'publicado', evento_id: ev.id, datos: { ...d, auto: false }, revisado_por: session?.user?.id || null, revisado_en: new Date().toISOString() }).eq('id', f.id);
  return ev.id;
}

async function cambiarEstado(f, nuevo, extra = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  const { error } = await supabase.from('eventos_sugeridos').update({ estado: nuevo, revisado_por: session?.user?.id || null, revisado_en: new Date().toISOString(), ...extra }).eq('id', f.id);
  if (error) throw error;
}

// ---------- editor ----------
function abrirEditor(f) {
  abierto = f;
  const d = f.datos || {};
  $('edImagen').src = f.imagen || ''; $('edImagen').hidden = !f.imagen;
  $('edFuente').innerHTML = `@${esc(f.fuentes_eventos?.usuario || '')} · ${esc(hace(f.post_fecha))}${f.permalink ? ` · <a class="underline text-orange-700" target="_blank" rel="noopener" href="${esc(f.permalink)}">ver en Instagram</a>` : ''}`;
  $('edCaption').textContent = f.caption || '(sin texto)';
  $('edNombre').value = d.nombre || '';
  $('edCosto').value = d.gratis ? '' : (d.costo || '');
  $('edGratis').checked = d.gratis === true;
  pintarSedes(sedesDe(d));
  $('edCategoria').value = String(d.categoria || 9);
  $('edDescripcion').value = d.descripcion || '';
  $('edUsarFlyer').checked = !!f.imagen; $('edUsarFlyer').disabled = !f.imagen;
  marcarFaltan();
  $('edAviso').textContent = f.estado === 'no_evento' ? 'La AI pensó que esto no era un evento. Llena los datos si sí lo es.' : 'La AI llenó esto. Lo que está en naranja hay que completarlo.';
  $('editor').showModal();
}

function pintarSedes(sedes) {
  const opciones = (sel) => '<option value="">Escoge el pueblo</option>' + municipios.map((x) => `<option value="${x.id}"${String(x.id) === String(sel ?? '') ? ' selected' : ''}>${esc(x.nombre)}</option>`).join('');
  $('edSedes').innerHTML = (sedes.length ? sedes : [{ lugar: '', municipio_id: null, direccion: '', fechas: [] }]).map((x, i) => `
    <fieldset class="border border-slate-200 rounded-xl p-3 space-y-2" data-sede>
      <legend class="px-1 text-[12px] font-semibold text-slate-500">Lugar ${i + 1}</legend>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label class="campo" data-c="lugar"><span>Lugar</span><input data-k="lugar" maxlength="140" value="${esc(x.lugar || '')}" placeholder="Ej. Plaza Las Delicias"></label>
        <label class="campo" data-c="pueblo"><span>Pueblo${x.municipio_por_defecto ? ' (lo puso la cuenta, revísalo)' : ''}</span><select data-k="municipio_id">${opciones(x.municipio_id)}</select></label>
      </div>
      <label class="campo"><span>Dirección (opcional)</span><input data-k="direccion" maxlength="200" value="${esc(x.direccion || '')}"></label>
      ${x.semanal?.length ? `<p class="text-[12px] text-sky-800 bg-sky-50 rounded-lg px-2 py-1 m-0">Se repite: ${esc(textoSemanal(x))}</p>` : ''}
      <label class="campo" data-c="fecha"><span>Fechas y horas</span><textarea data-k="fechas" rows="${Math.min(6, Math.max(2, (x.fechas || []).length))}" placeholder="2026-12-05 18:30">${esc((x.fechas || []).map((f) => `${f.fecha}${f.hora ? ' ' + f.hora : ''}`).join('\n'))}</textarea></label>
      ${i > 0 || sedes.length > 1 ? '<button type="button" data-quitar-sede class="btn-suave text-[13px]">Quitar este lugar</button>' : ''}
    </fieldset>`).join('');
  marcarFaltan();
}

function leerSedes() {
  return [...document.querySelectorAll('#edSedes [data-sede]')].map((fs, i) => {
    const v = (k) => fs.querySelector(`[data-k="${k}"]`)?.value || '';
    const antes = sedesDe(abierto?.datos || {})[i] || {};
    const fechas = v('fechas').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
      const [fecha, hora = ''] = l.split(/\s+/);
      return { fecha, hora: HORA.test(hora) ? hora : '' };
    }).filter((f) => FECHA.test(f.fecha));
    const municipio_id = Number(v('municipio_id')) || null;
    return { lugar: v('lugar').trim(), direccion: v('direccion').trim(), municipio_id, municipio_por_defecto: false, fechas, semanal: antes.semanal || [] };
  }).filter((x) => x.lugar || x.fechas.length);
}

function leerEditor() {
  return resumir({
    ...(abierto?.datos || {}),
    nombre: $('edNombre').value.trim(),
    gratis: $('edGratis').checked, costo: $('edCosto').value.trim(),
    categoria: Number($('edCategoria').value) || 9, descripcion: $('edDescripcion').value.trim(),
    sedes: leerSedes(),
  });
}

function marcarFaltan() {
  const n = document.querySelector('#editor [data-c="nombre"]');
  n?.classList.toggle('falta', !$('edNombre').value.trim());
  document.querySelectorAll('#edSedes [data-sede]').forEach((fs) => {
    fs.querySelector('[data-c="lugar"]')?.classList.toggle('falta', !fs.querySelector('[data-k="lugar"]').value.trim());
    fs.querySelector('[data-c="pueblo"]')?.classList.toggle('falta', !fs.querySelector('[data-k="municipio_id"]').value);
    fs.querySelector('[data-c="fecha"]')?.classList.toggle('falta', !/\d{4}-\d{2}-\d{2}/.test(fs.querySelector('[data-k="fechas"]').value));
  });
}
$('edNombre').addEventListener('input', marcarFaltan);
$('edSedes').addEventListener('input', marcarFaltan);
$('edSedes').addEventListener('click', (e) => {
  if (!e.target.closest('[data-quitar-sede]')) return;
  const sedes = leerSedes(); const i = [...document.querySelectorAll('#edSedes [data-sede]')].indexOf(e.target.closest('[data-sede]'));
  sedes.splice(i, 1); pintarSedes(sedes);
});
$('edAddSede').onclick = () => pintarSedes([...leerSedes(), { lugar: '', municipio_id: null, direccion: '', fechas: [] }]);
document.querySelectorAll('[data-cerrar]').forEach((b) => b.addEventListener('click', () => $('editor').close()));

async function conBoton(btn, texto, fn) {
  const antes = btn.textContent; btn.disabled = true; btn.textContent = texto;
  try { await fn(); } catch (e) { toast(e?.message || 'No se pudo.', false); console.error(e); } finally { btn.disabled = false; btn.textContent = antes; }
}

$('edPublicar').onclick = () => conBoton($('edPublicar'), 'Publicando…', async () => {
  marcarFaltan();
  const d = leerEditor();
  await publicar(abierto, d, $('edUsarFlyer').checked);
  $('editor').close(); toast('¡Evento publicado!'); await refrescar();
});
$('edGuardar').onclick = () => conBoton($('edGuardar'), 'Guardando…', async () => {
  const d = leerEditor();
  const sedes = d.sedes || [];
  const faltan = [!d.nombre && 'nombre', !d.fecha && 'fecha', (!sedes.length || sedes.some((x) => !x.lugar)) && 'lugar', (!sedes.length || sedes.some((x) => !x.municipio_id)) && 'pueblo'].filter(Boolean);
  const { error } = await supabase.from('eventos_sugeridos').update({ datos: d, faltan, estado: 'pendiente' }).eq('id', abierto.id);
  if (error) throw error;
  $('editor').close(); toast('Guardado. Sigue en Por aprobar.'); await refrescar();
});
$('edReleer').onclick = () => conBoton($('edReleer'), 'Leyendo…', async () => {
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch(FN_EVENTOS, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ accion: 'releer', id: abierto.id }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || 'No se pudo leer otra vez.');
  if (j.estado === 'no_evento') { $('editor').close(); toast('La AI dice que no es un evento.'); await refrescar(); return; }
  abierto = { ...abierto, datos: j.datos, faltan: j.faltan };
  abrirEditor(abierto);
  toast('Listo, la AI lo leyó otra vez.');
});
$('edDescartar').onclick = () => conBoton($('edDescartar'), 'Descartando…', async () => {
  await cambiarEstado(abierto, 'descartado'); $('editor').close(); toast('Descartado.'); await refrescar();
});

// ---------- lista ----------
// Cambiar la categoría desde la tarjeta (se guarda enseguida)
$('lista').addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-cat]');
  if (!sel) return;
  const f = filas.find((x) => String(x.id) === sel.dataset.cat);
  if (!f) return;
  const datos = { ...(f.datos || {}), categoria: Number(sel.value) };
  sel.disabled = true;
  const { error } = await supabase.from('eventos_sugeridos').update({ datos }).eq('id', f.id);
  sel.disabled = false;
  if (error) { toast(`No se pudo cambiar: ${error.message}`, false); return; }
  f.datos = datos;
  toast('Categoría cambiada.');
});
$('lista').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-accion]');
  if (!b) return;
  const f = filas.find((x) => String(x.id) === b.dataset.id);
  if (!f) return;
  const accion = b.dataset.accion;
  if (accion === 'editar') return abrirEditor(f);
  if (accion === 'publicar') return conBoton(b, 'Publicando…', async () => { await publicar(f, f.datos || {}); toast('¡Evento publicado!'); await refrescar(); });
  if (accion === 'descartar') return conBoton(b, 'Descartando…', async () => { await cambiarEstado(f, 'descartado'); toast('Descartado.'); await refrescar(); });
  if (accion === 'rescatar') {
    if (f.estado === 'no_evento') return abrirEditor(f);
    return conBoton(b, '…', async () => { await cambiarEstado(f, 'pendiente'); toast('Volvió a Por aprobar.'); await refrescar(); });
  }
});

document.querySelectorAll('[role=tab]').forEach((t) => t.addEventListener('click', () => {
  estado = t.dataset.estado;
  document.querySelectorAll('[role=tab]').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
  cargar();
}));

async function refrescar() { await Promise.all([cargar(), contar()]); }

// ---------- revisar ahora ----------
$('btnRevisar').onclick = () => conBoton($('btnRevisar'), 'Revisando…', async () => {
  const { data: { session } } = await supabase.auth.getSession();
  let total = { eventos: 0, no_eventos: 0, errores: [] };
  for (let vuelta = 0; vuelta < 8; vuelta++) {
    const r = await fetch(FN_EVENTOS, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: '{}' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error(j.error || 'No se pudo revisar.');
    total.eventos += j.eventos || 0; total.no_eventos += j.no_eventos || 0; total.errores.push(...(j.errores || []));
    $('btnRevisar').textContent = `Revisando… (${total.eventos} eventos)`;
    if (!j.pendientes_por_tiempo) break;
  }
  await refrescar();
  if (total.errores.length) toast(`Listo, con problemas: ${total.errores[0]}`, false);
  else toast(total.eventos ? `Listo: ${total.eventos} evento(s) nuevo(s) por aprobar.` : 'Listo: no hay eventos nuevos.');
});

await cargarCatalogos();
await refrescar();
