// Especiales (almuerzos y happy hours) del panel del comercio
import { supabase } from '../shared/supabaseClient.js';
import { resolverPlanComercio } from '../shared/planes.js';

const BUCKET = 'galeriacomercios';
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const CORTOS = ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'];
const ORDEN = [1, 2, 3, 4, 5, 6, 0]; // la semana empieza el lunes
const HORARIO = { almuerzo: 'el almuerzo sale de 11:00 AM a 3:00 PM', happyhour: 'el happy hour sale desde las 3:00 PM' };

const idComercio = Number(new URLSearchParams(location.search).get('id') || 0);
const hoy = new Date().getDay();
let tipo = 'almuerzo';
let dia = hoy;
let editando = null; // fila que se está editando (null = nueva)
let fotoNueva = null;

const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const urlFoto = (img) => (img ? supabase.storage.from(BUCKET).getPublicUrl(img).data.publicUrl : '');
const precio = (p) => (Number.isFinite(Number(p)) ? `$${Number(p).toFixed(2)}` : '');

function toast(msg, ok = true) {
  const t = $('toast');
  t.textContent = msg;
  t.className = `fixed bottom-24 left-1/2 z-[70] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[14px] font-medium text-white shadow-lg ${ok ? 'bg-[#1f7a45]' : 'bg-[#a3261b]'}`;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), 3200);
}

// ---------- plan ----------
function verificado(c = {}) {
  const ep = String(c.estado_propiedad || '').toLowerCase();
  const ev = String(c.estado_verificacion || '').toLowerCase();
  return ep === 'verificado' && (c.propietario_verificado === true || ['otp_verificado', 'sms_verificado', 'messenger_verificado', 'manual_aprobado'].includes(ev));
}

async function revisarPlan() {
  if (!idComercio) return true;
  const { data, error } = await supabase.from('Comercios')
    .select('plan_id, plan_nivel, plan_nombre, permite_especiales, estado_propiedad, estado_verificacion, propietario_verificado, habilitado_por_admin')
    .eq('id', idComercio).maybeSingle();
  if (error) { console.warn('plan', error.message); return true; }
  const plan = resolverPlanComercio(data || {});
  if (plan.permite_especiales) return true;

  const sinVerificar = !verificado(data || {}) && data?.habilitado_por_admin !== true;
  $('avisoPlan').innerHTML = sinVerificar
    ? `<section class="tarjeta flex flex-wrap items-center gap-4 bg-[#023047] text-white">
        <div class="min-w-[240px] flex-1"><h2 class="text-[20px] font-semibold">Primero confirmamos que el negocio es tuyo</h2>
        <p class="mt-1 text-[14px] text-[#cfe3ee]">Los especiales se prenden cuando terminas la verificación del negocio.</p></div>
        <a href="../index.html?id=${idComercio}" class="inline-flex min-h-[44px] items-center rounded-xl bg-[#fb8500] px-4 font-semibold text-white">Ver mi negocio</a></section>`
    : `<section class="tarjeta flex flex-wrap items-center gap-4 bg-[#023047] text-white">
        <div class="min-w-[240px] flex-1"><p class="text-[12px] font-semibold tracking-[.08em] text-[#ffb703]">FINDIXI PLUS · $95/MES</p>
        <h2 class="mt-1 text-[22px] font-semibold">Pon tus almuerzos y happy hours en Findixi</h2>
        <p class="mt-1 text-[14px] leading-relaxed text-[#cfe3ee]">Salen en tu perfil y en la sección de especiales del día, justo cuando la gente está buscando dónde comer.</p></div>
        <a href="../paquetes.html?id=${idComercio}" class="inline-flex min-h-[44px] items-center rounded-xl bg-[#fb8500] px-4 font-semibold text-white whitespace-nowrap">Ver planes</a></section>`;
  $('avisoPlan').classList.remove('hidden');
  return false;
}

function mostrarEjemplo() {
  // Lo que tendría con el plan: un ejemplo apagado, sin botones que funcionen
  pintarDias();
  $('textoDia').textContent = `${DIAS[dia]} · ${HORARIO[tipo]}`;
  $('listaEspeciales').innerHTML = `<p class="text-[13px] text-[#4b6476]">Así se verían tus especiales:</p>
    ${[['Pechuga a la plancha', 'Con arroz, habichuelas y ensalada', 9.95], ['Carne guisada', 'Con arroz blanco y amarillos', 10.5]]
      .map(([n, d, p]) => `<div class="tarjeta flex items-center gap-3.5"><div class="h-[72px] w-[72px] shrink-0 rounded-[14px] bg-[#f1e3cf]"></div>
        <div class="min-w-0 flex-1"><p class="text-[16px] font-semibold">${n}</p><p class="text-[13px] text-[#4b6476]">${d}</p></div>
        <p class="text-[17px] font-semibold">${precio(p)}</p></div>`).join('')}`;
  const zona = $('zonaEspeciales');
  zona.classList.add('opacity-60', 'pointer-events-none', 'select-none');
  zona.setAttribute('aria-hidden', 'true');
  zona.querySelectorAll('button').forEach((b) => { b.disabled = true; b.tabIndex = -1; });
}

// ---------- pintar ----------
function pintarTipo() {
  $('btnAlmuerzo').setAttribute('aria-pressed', String(tipo === 'almuerzo'));
  $('btnHappy').setAttribute('aria-pressed', String(tipo === 'happyhour'));
}

function pintarDias() {
  $('dias').innerHTML = ORDEN.map((d) => `<button type="button" class="dia" data-dia="${d}" aria-pressed="${d === dia}" aria-label="${DIAS[d]}${d === hoy ? ' (hoy)' : ''}">${CORTOS[d]}</button>`).join('');
  $('textoDia').textContent = `${dia === hoy ? 'Hoy, ' : ''}${DIAS[dia]} · ${HORARIO[tipo]}`;
}

function tarjeta(e) {
  const foto = urlFoto(e.imagen);
  const marcas = [e.permanente ? 'Todas las semanas' : '', e.frecuente ? 'De siempre' : ''].filter(Boolean)
    .map((m) => `<span class="rounded-full bg-[#eef6fa] px-2 py-0.5 text-[11px] font-medium text-[#2a7fa3]">${m}</span>`).join(' ');
  return `<div class="tarjeta flex items-center gap-3.5">
    ${foto ? `<img src="${esc(foto)}" alt="" class="h-[72px] w-[72px] shrink-0 rounded-[14px] object-cover">` : '<div class="grid h-[72px] w-[72px] shrink-0 place-items-center rounded-[14px] bg-[#f1f5f8] text-[#9aaab6]"><i class="fa-solid fa-utensils"></i></div>'}
    <div class="min-w-0 flex-1">
      <p class="text-[16px] font-semibold">${esc(e.nombre)}</p>
      ${e.descripcion ? `<p class="text-[13px] text-[#4b6476]">${esc(e.descripcion)}</p>` : ''}
      ${marcas ? `<div class="mt-1 flex flex-wrap gap-1">${marcas}</div>` : ''}
    </div>
    <p class="text-[17px] font-semibold">${precio(e.precio)}</p>
    <div class="flex flex-col gap-1.5 sm:flex-row">
      <button type="button" data-editar="${e.id}" aria-label="Editar ${esc(e.nombre)}" class="grid h-9 w-9 place-items-center rounded-[10px] border border-[#d6dee5] bg-white text-[#23415a]"><i class="fa-solid fa-pen text-[13px]"></i></button>
      <button type="button" data-quitar="${e.id}" aria-label="Quitar ${esc(e.nombre)}" class="grid h-9 w-9 place-items-center rounded-[10px] border border-[#f0b9b3] bg-white text-[#a3261b]"><i class="fa-solid fa-xmark text-[14px]"></i></button>
    </div></div>`;
}

let filasDia = [];
let frecuentes = [];

async function limpiarVencidos() {
  // Igual que antes: lo que no es fijo ni de siempre se borra cuando pasa su día,
  // y los "de siempre" de otro día se apagan.
  const { data: viejos, error } = await supabase.from('especialesDia').select('id, imagen')
    .eq('idcomercio', idComercio).eq('tipo', tipo).eq('permanente', false).eq('frecuente', false).neq('diasemana', hoy);
  if (error) return console.warn('limpiar', error.message);
  if (viejos?.length) {
    const ids = viejos.map((v) => v.id);
    await supabase.from('especialesDia').delete().in('id', ids);
    // la foto se borra solo si ningún otro especial (por ejemplo uno "de siempre") la usa
    const imgs = [...new Set(viejos.map((v) => v.imagen).filter(Boolean))];
    if (imgs.length) {
      const { data: enUso } = await supabase.from('especialesDia').select('imagen').in('imagen', imgs);
      const usadas = new Set((enUso || []).map((r) => r.imagen));
      const borrar = imgs.filter((i) => !usadas.has(i));
      if (borrar.length) await supabase.storage.from(BUCKET).remove(borrar);
    }
  }
  await supabase.from('especialesDia').update({ activo: false })
    .eq('idcomercio', idComercio).eq('tipo', tipo).eq('frecuente', true).neq('diasemana', hoy);
}

async function cargar() {
  pintarTipo();
  pintarDias();
  $('listaEspeciales').innerHTML = '<p class="text-[14px] text-[#4b6476]">Cargando…</p>';
  await limpiarVencidos();
  const [{ data: delDia, error }, { data: frec }] = await Promise.all([
    supabase.from('especialesDia').select('*').eq('idcomercio', idComercio).eq('tipo', tipo).eq('diasemana', dia).eq('activo', true).order('id'),
    supabase.from('especialesDia').select('*').eq('idcomercio', idComercio).eq('tipo', tipo).eq('frecuente', true).order('id', { ascending: false }),
  ]);
  if (error) { $('listaEspeciales').innerHTML = `<p class="text-[14px] text-[#a3261b]">No se pudieron cargar: ${esc(error.message)}</p>`; return; }
  filasDia = delDia || [];
  $('listaEspeciales').innerHTML = filasDia.length
    ? filasDia.map(tarjeta).join('')
    : `<div class="tarjeta text-center text-[14px] text-[#4b6476]">No hay ${tipo === 'almuerzo' ? 'almuerzos' : 'happy hours'} para este día todavía.</div>`;

  // Especiales de siempre: uno por nombre
  const vistos = new Set();
  frecuentes = (frec || []).filter((f) => { const k = String(f.nombre || '').trim().toLowerCase(); if (!k || vistos.has(k)) return false; vistos.add(k); return true; });
  $('frecuentes').innerHTML = frecuentes.map((f, i) => `<button type="button" class="chip" data-frecuente="${i}">+ ${esc(f.nombre)}</button>`).join('');
  $('tarjetaFrecuentes').classList.toggle('hidden', !frecuentes.length);
}

// ---------- ventana para añadir / editar ----------
function abrir(fila, plantilla) {
  editando = fila || null;
  fotoNueva = null;
  const base = fila || plantilla || {};
  $('tituloModal').textContent = fila ? 'Editar especial' : 'Añadir especial';
  $('subtituloModal').textContent = `${tipo === 'almuerzo' ? 'Almuerzo' : 'Happy Hour'} · ${DIAS[fila ? fila.diasemana : dia]}`;
  $('inputNombre').value = base.nombre || '';
  $('inputDescripcion').value = base.descripcion || '';
  $('inputPrecio').value = base.precio != null ? Number(base.precio).toFixed(2) : '';
  $('inputPermanente').checked = fila ? !!fila.permanente : false;
  $('inputFrecuente').checked = fila ? !!fila.frecuente : false;
  $('inputFoto').value = '';
  pintarFoto(urlFoto(base.imagen));
  $('formEspecial').dataset.imagen = base.imagen || '';
  $('modalEspecial').showModal();
}

function pintarFoto(src) {
  $('fotoEspecial').src = src || '';
  $('fotoEspecial').classList.toggle('hidden', !src);
  $('fotoVacia').classList.toggle('hidden', !!src);
  $('textoFoto').textContent = src ? 'Cambiar foto' : 'Subir foto';
}

$('inputFoto').addEventListener('change', () => {
  const f = $('inputFoto').files[0];
  if (!f) return;
  if (!f.type.startsWith('image/')) { toast('Ese archivo no es una foto.', false); return; }
  fotoNueva = f;
  pintarFoto(URL.createObjectURL(f));
});

$('formEspecial').addEventListener('submit', async (ev) => {
  if (ev.submitter?.value !== 'guardar') return;
  ev.preventDefault();
  const b = $('btnGuardar');
  b.disabled = true; b.textContent = 'Guardando…';
  try {
    let imagen = $('formEspecial').dataset.imagen || null;
    if (fotoNueva) {
      const ext = (fotoNueva.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      const nombre = `especiales/${Date.now()}_${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(BUCKET).upload(nombre, fotoNueva, { upsert: false, contentType: fotoNueva.type });
      if (error) throw new Error(`No se pudo subir la foto: ${error.message}`);
      imagen = nombre;
    }
    const datos = {
      nombre: $('inputNombre').value.trim(),
      descripcion: $('inputDescripcion').value.trim(),
      precio: Number.parseFloat($('inputPrecio').value) || 0,
      permanente: $('inputPermanente').checked,
      frecuente: $('inputFrecuente').checked,
      imagen,
    };
    const { error } = editando
      ? await supabase.from('especialesDia').update(datos).eq('id', editando.id)
      : await supabase.from('especialesDia').insert({ ...datos, idcomercio: idComercio, activo: true, diasemana: dia, tipo });
    if (error) throw error;
    $('modalEspecial').close();
    toast(editando ? 'Especial guardado' : '¡Especial añadido!');
    await cargar();
  } catch (e) {
    toast(e?.message || 'No se pudo guardar.', false);
  } finally {
    b.disabled = false; b.textContent = 'Guardar';
  }
});

// ---------- clics ----------
$('btnAlmuerzo').addEventListener('click', () => { tipo = 'almuerzo'; cargar(); });
$('btnHappy').addEventListener('click', () => { tipo = 'happyhour'; cargar(); });
$('btnNuevo').addEventListener('click', () => abrir(null));
$('dias').addEventListener('click', (e) => {
  const b = e.target.closest('[data-dia]');
  if (!b) return;
  dia = Number(b.dataset.dia);
  cargar();
});
$('frecuentes').addEventListener('click', (e) => {
  const b = e.target.closest('[data-frecuente]');
  if (b) abrir(null, frecuentes[Number(b.dataset.frecuente)]);
});
$('listaEspeciales').addEventListener('click', async (e) => {
  const ed = e.target.closest('[data-editar]');
  const qu = e.target.closest('[data-quitar]');
  if (ed) return abrir(filasDia.find((f) => String(f.id) === ed.dataset.editar));
  if (!qu) return;
  const fila = filasDia.find((f) => String(f.id) === qu.dataset.quitar);
  if (!fila) return;
  if (qu.dataset.confirmar !== '1') {
    qu.dataset.confirmar = '1';
    qu.className = 'h-9 rounded-[10px] bg-[#a3261b] px-2.5 text-[12px] font-semibold text-white';
    qu.textContent = '¿Quitar?';
    setTimeout(() => cargar(), 4000);
    return;
  }
  const { error } = await supabase.from('especialesDia').delete().eq('id', fila.id);
  if (error) return toast(`No se pudo quitar: ${error.message}`, false);
  toast('Especial quitado');
  cargar();
});

(async () => {
  pintarTipo();
  const ok = await revisarPlan();
  if (ok) cargar(); else mostrarEjemplo();
})();
