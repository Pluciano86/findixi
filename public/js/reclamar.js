// Reclamar un negocio: código al teléfono que el negocio tiene en Google (texto o llamada)
// y luego Registro de Comerciante en 14 días. Plan B: documentos + revisión de Findixi.
import { supabase } from '../shared/supabaseClient.js';

const $ = (id) => document.getElementById(id);
const isLocal = ['127.0.0.1', 'localhost'].includes(location.hostname);
const basePath = isLocal ? '/public' : '';
const API = isLocal ? 'https://test.findixi.com/.netlify/functions/reclamo-comercio' : '/.netlify/functions/reclamo-comercio';
const PANEL = 'https://comercio.findixi.com/';
const BUCKET = 'documentos-comercio';
const LARGO = 6;
const DIAS_TOTAL = 14;

const params = new URLSearchParams(location.search);
const idComercio = Number(params.get('id'));
let comercio = null;
let canal = 'sms';
let mascara = '';
let relojReenvio = null;
const historial = [];

const VISTAS = ['vistaCargando', 'vistaNegocio', 'vistaCuenta', 'vistaVerificar', 'vistaCodigo', 'vistaListo', 'vistaPlanB', 'vistaEnRevision', 'vistaDueno', 'vistaError'];
const FINALES = new Set(['vistaListo', 'vistaEnRevision', 'vistaDueno', 'vistaError']);

function mostrar(id, { guardar = true } = {}) {
  const actual = VISTAS.find((v) => !$(v).classList.contains('hidden'));
  if (guardar && actual && actual !== id && actual !== 'vistaCargando' && !FINALES.has(actual)) historial.push(actual);
  VISTAS.forEach((v) => $(v).classList.toggle('hidden', v !== id));
  window.scrollTo(0, 0);
  const h1 = $(id).querySelector('h1');
  if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
}
$('btnAtras').onclick = () => {
  const previa = historial.pop();
  if (previa) mostrar(previa, { guardar: false });
  else if (history.length > 1) history.back();
  else location.href = `${basePath}/index.html`;
};

function fallo(msg) { $('txtError').textContent = msg; mostrar('vistaError'); }
function aviso(el, msg, tipo = 'error') {
  el.textContent = msg || '';
  el.className = `aviso ${tipo} ${el.id === 'errCodigo' || el.id === 'errEnviar' ? 'mt-3' : ''}`;
  el.classList.toggle('hidden', !msg);
}

async function token() {
  const { data } = await supabase.auth.getSession();
  return data?.session?.access_token || '';
}
async function api(accion, extra = {}) {
  const t = await token();
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: `Bearer ${t}` } : {}) },
    body: JSON.stringify({ accion, idComercio, ...extra }),
  });
  const data = await r.json().catch(() => ({ ok: false, error: 'No pudimos conectar. Revisa tu internet.' }));
  if (r.status === 401) data.sinSesion = true;
  return data;
}

function urlImagen(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  return s.startsWith('http') ? s : `https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/${s}`;
}
function formatoTel(t) {
  const d = String(t || '').replace(/\D/g, '').slice(-10);
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : '';
}

function pintarNegocio() {
  document.querySelectorAll('[data-nombre]').forEach((el) => { el.textContent = comercio.nombre || 'tu negocio'; });
  $('negNombre').textContent = comercio.nombre || '';
  $('negMunicipio').textContent = comercio.municipio ? `${comercio.municipio}, Puerto Rico` : 'Puerto Rico';
  const portada = urlImagen(comercio.portada);
  if (portada) $('negPortada').style.backgroundImage = `url("${portada}")`;
  const logo = urlImagen(comercio.logo);
  $('negLogo').innerHTML = '';
  if (logo) {
    const img = document.createElement('img');
    img.src = logo; img.alt = ''; img.className = 'w-full h-full object-cover';
    $('negLogo').appendChild(img);
  } else {
    $('negLogo').textContent = (comercio.nombre || 'N').trim().slice(0, 2).toUpperCase();
  }
  const tel = formatoTel(comercio.telefono);
  if (tel) { $('negTelefono').querySelector('span').textContent = tel; $('negTelefono').classList.remove('hidden'); }
  document.querySelectorAll('.lnkPanel').forEach((a) => { a.href = PANEL; });
  $('lnkSoporte').href = `mailto:support@findixi.com?subject=${encodeURIComponent(`Reclamo de negocio: ${comercio.nombre} (#${comercio.id})`)}`;
}

// ---------- paso 1 → 2/3 ----------
const rutaVuelta = () => `reclamar.html?id=${idComercio}&paso=verificar`;
$('lnkEmail').href = `${basePath}/logearse.html?redirect=${encodeURIComponent(rutaVuelta())}`;
$('btnGoogle').onclick = async () => {
  const vuelta = `${location.origin}${basePath}/logearse.html?bienvenida=1&redirect=${encodeURIComponent(rutaVuelta())}`;
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: vuelta } });
  if (error) fallo('No pudimos abrir Google. Intenta con tu email.');
};

$('btnEsMio').onclick = async () => {
  if (!(await token())) return mostrar('vistaCuenta');
  await preparar();
};

async function preparar() {
  $('btnEsMio').disabled = true;
  mostrar('vistaCargando', { guardar: false });
  const r = await api('preparar');
  $('btnEsMio').disabled = false;
  if (r.sinSesion) return mostrar('vistaCuenta', { guardar: false });
  if (!r.ok) return fallo(r.error || 'No pudimos seguir. Intenta otra vez.');
  if (r.ya_es_tuyo) return pintarListo(r.reclamo);
  if (r.tiene_dueno) return mostrar('vistaDueno', { guardar: false });
  if (r.en_revision_manual) return mostrar('vistaEnRevision', { guardar: false });
  if (r.sin_telefono) {
    aviso($('errPlanB'), 'No encontramos un teléfono de este negocio en Google, así que lo verificamos con tu Registro de Comerciante.', 'ok');
    return mostrar('vistaPlanB', { guardar: false });
  }
  mascara = r.telefono_mascara;
  $('telMascara').textContent = mascara;
  historial.length = 0; historial.push('vistaNegocio');
  mostrar('vistaVerificar', { guardar: false });
}

// ---------- paso 3: enviar código ----------
document.querySelectorAll('.opcion[data-canal]').forEach((b) => {
  b.onclick = () => enviar(b.dataset.canal, $('errEnviar'));
});

async function enviar(c, errEl) {
  canal = c;
  document.querySelectorAll('.opcion[data-canal]').forEach((b) => { b.disabled = true; });
  aviso(errEl, '');
  const r = await api('enviar', { canal });
  document.querySelectorAll('.opcion[data-canal]').forEach((b) => { b.disabled = false; });
  if (!r.ok) {
    if (r.sinSesion) return mostrar('vistaCuenta');
    if (r.sin_telefono) return mostrar('vistaPlanB');
    if (r.espera) iniciarReloj(r.espera);
    aviso(errEl, r.error || 'No pudimos enviar el código.');
    return false;
  }
  if (r.telefono_mascara) mascara = r.telefono_mascara;
  pintarCodigo();
  iniciarReloj(r.espera || 45);
  if ($('vistaCodigo').classList.contains('hidden')) mostrar('vistaCodigo');
  return true;
}

function pintarCodigo() {
  const esLlamada = canal === 'llamada';
  $('icoCanal').innerHTML = `<i class="${esLlamada ? 'fa-solid fa-phone-volume' : 'fa-regular fa-message'}" aria-hidden="true"></i>`;
  $('txtCodigo').innerHTML = '';
  $('txtCodigo').append(
    esLlamada ? 'Te estamos llamando al ' : 'Te lo enviamos por texto al ',
    Object.assign(document.createElement('b'), { className: 'font-medium text-[#0f2a3a]', textContent: mascara }),
    '. Vence en 10 minutos.',
  );
  $('btnOtroCanal').textContent = esLlamada ? 'Mejor envíame un texto' : 'Mejor llámame y díctamelo';
  limpiarDigitos();
  aviso($('errCodigo'), '');
}

function iniciarReloj(seg) {
  clearInterval(relojReenvio);
  let quedan = seg;
  const pintar = () => {
    if (quedan > 0) {
      $('txtReenviar').innerHTML = `¿No te llegó? Pide otro en <b class="font-semibold text-[#0f2a3a]">${Math.floor(quedan / 60)}:${String(quedan % 60).padStart(2, '0')}</b>`;
      $('btnReenviar').classList.add('hidden');
      $('btnOtroCanal').disabled = true;
      $('btnOtroCanal').classList.add('opacity-50');
    } else {
      clearInterval(relojReenvio);
      $('txtReenviar').textContent = '¿No te llegó?';
      $('btnReenviar').classList.remove('hidden');
      $('btnOtroCanal').disabled = false;
      $('btnOtroCanal').classList.remove('opacity-50');
    }
    quedan -= 1;
  };
  pintar();
  relojReenvio = setInterval(pintar, 1000);
}
$('btnReenviar').onclick = () => enviar(canal, $('errCodigo'));
$('btnOtroCanal').onclick = () => enviar(canal === 'llamada' ? 'sms' : 'llamada', $('errCodigo'));

// ---------- paso 4: código ----------
const cajas = [];
for (let i = 0; i < LARGO; i += 1) {
  const inp = document.createElement('input');
  inp.className = 'digito';
  inp.inputMode = 'numeric';
  inp.maxLength = LARGO; // deja pegar el código completo
  inp.autocomplete = i === 0 ? 'one-time-code' : 'off';
  inp.setAttribute('aria-label', `Dígito ${i + 1}`);
  inp.addEventListener('input', () => {
    const d = inp.value.replace(/\D/g, '');
    if (d.length > 1) { repartir(d, i); return; }
    inp.value = d;
    inp.classList.toggle('lleno', Boolean(d));
    if (d && cajas[i + 1]) cajas[i + 1].focus();
    revisarCompleto();
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !inp.value && cajas[i - 1]) { cajas[i - 1].focus(); cajas[i - 1].value = ''; cajas[i - 1].classList.remove('lleno'); revisarCompleto(); }
  });
  inp.addEventListener('paste', (e) => {
    const d = (e.clipboardData?.getData('text') || '').replace(/\D/g, '');
    if (d) { e.preventDefault(); repartir(d, 0); }
  });
  cajas.push(inp);
  $('digitos').appendChild(inp);
}
function repartir(d, desde) {
  d.slice(0, LARGO - desde).split('').forEach((n, k) => { cajas[desde + k].value = n; cajas[desde + k].classList.add('lleno'); });
  (cajas[Math.min(desde + d.length, LARGO - 1)]).focus();
  revisarCompleto();
}
function codigo() { return cajas.map((c) => c.value).join(''); }
function limpiarDigitos() { cajas.forEach((c) => { c.value = ''; c.classList.remove('lleno'); }); $('btnConfirmar').disabled = true; setTimeout(() => cajas[0].focus(), 50); }
function revisarCompleto() {
  const listo = codigo().length === LARGO;
  $('btnConfirmar').disabled = !listo;
  if (listo) $('formCodigo').requestSubmit();
}

let verificando = false;
$('formCodigo').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (verificando || codigo().length !== LARGO) return;
  verificando = true;
  $('btnConfirmar').disabled = true;
  $('btnConfirmar').innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Confirmando';
  aviso($('errCodigo'), '');
  const r = await api('verificar', { codigo: codigo() });
  verificando = false;
  $('btnConfirmar').textContent = 'Confirmar';
  if (!r.ok) {
    if (r.sinSesion) return mostrar('vistaCuenta');
    aviso($('errCodigo'), r.error || 'No pudimos confirmar el código.');
    limpiarDigitos();
    return;
  }
  clearInterval(relojReenvio);
  historial.length = 0;
  pintarListo(r.reclamo);
});

// ---------- paso 5: ya es tuyo ----------
function pintarListo(reclamo) {
  const estado = reclamo?.estado || 'aprobado';
  const provisional = estado === 'provisional';
  $('cajaProvisional').classList.toggle('hidden', !provisional);
  $('cajaRevision').classList.toggle('hidden', estado !== 'en_revision');
  if (provisional) {
    const dias = reclamo.dias_restantes ?? DIAS_TOTAL;
    $('diasQuedan').textContent = dias === 1 ? '1 día' : `${dias} días`;
    $('barraDias').style.width = `${Math.min(100, Math.max(4, ((DIAS_TOTAL - dias) / DIAS_TOTAL) * 100))}%`;
  }
  mostrar('vistaListo', { guardar: false });
}

async function subir(file, tipo) {
  if (!file) throw new Error('Escoge un archivo.');
  if (file.size > 10 * 1024 * 1024) throw new Error('El archivo pesa más de 10 MB. Usa una foto o un PDF más liviano.');
  const contentType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg');
  const u = await api('url_subida', { tipo, contentType });
  if (!u.ok) throw new Error(u.error || 'No pudimos preparar la subida.');
  const { error } = await supabase.storage.from(BUCKET).uploadToSignedUrl(u.path, u.token, file, { contentType });
  if (error) throw new Error('No pudimos subir el archivo. Intenta otra vez.');
  return u.path;
}

$('fileRegistroProv').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const msg = $('msgRegistroProv');
  $('txtSubirRegistro').textContent = 'Subiendo…';
  aviso(msg, '');
  try {
    const path = await subir(file, 'registro');
    const r = await api('confirmar_documentos', { registro_path: path });
    if (!r.ok) throw new Error(r.error || 'No pudimos guardar el documento.');
    pintarListo({ estado: 'en_revision' });
  } catch (err) {
    aviso(msg, err.message);
  } finally {
    $('txtSubirRegistro').textContent = 'Subir Registro de Comerciante';
    e.target.value = '';
  }
});

// ---------- plan B ----------
document.querySelectorAll('.irPlanB').forEach((b) => { b.onclick = () => { aviso($('errPlanB'), ''); mostrar('vistaPlanB'); }; });
const archivos = { registro: null, identificacion: null };
[['fileRegistro', 'lblRegistro', 'registro'], ['fileIdentificacion', 'lblIdentificacion', 'identificacion']].forEach(([inputId, lblId, tipo]) => {
  $(inputId).addEventListener('change', (e) => {
    const f = e.target.files?.[0] || null;
    archivos[tipo] = f;
    $(lblId).classList.toggle('lista', Boolean(f));
    $(lblId).querySelector('.estado').textContent = f ? `✔ ${f.name}` : (tipo === 'registro' ? 'PDF o foto clara' : 'Licencia o pasaporte');
    $('btnEnviarPlanB').disabled = !(archivos.registro && archivos.identificacion);
  });
});
$('btnEnviarPlanB').onclick = async () => {
  if (!(await token())) return mostrar('vistaCuenta');
  const btn = $('btnEnviarPlanB');
  btn.disabled = true;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i> Enviando';
  aviso($('errPlanB'), '');
  try {
    const registro_path = await subir(archivos.registro, 'registro');
    const identificacion_path = await subir(archivos.identificacion, 'identificacion');
    const r = await api('confirmar_documentos', { registro_path, identificacion_path, nota: $('notaPlanB').value.trim() });
    if (!r.ok) throw new Error(r.error || 'No pudimos enviar tu solicitud.');
    historial.length = 0;
    mostrar(r.estado === 'en_revision' ? 'vistaListo' : 'vistaEnRevision', { guardar: false });
    if (r.estado === 'en_revision') pintarListo({ estado: 'en_revision' });
  } catch (err) {
    aviso($('errPlanB'), err.message);
  } finally {
    btn.textContent = 'Enviar para revisión';
    btn.disabled = !(archivos.registro && archivos.identificacion);
  }
};

// ---------- inicio ----------
(async function iniciar() {
  if (!Number.isInteger(idComercio) || idComercio <= 0) return fallo('No sabemos qué negocio quieres reclamar. Búscalo en Findixi y toca "¿Es tu negocio?".');
  const r = await api('publico');
  if (!r.ok) return fallo(r.error || 'No encontramos ese negocio.');
  comercio = r.comercio;
  document.title = `Reclama ${comercio.nombre} · Findixi`;
  pintarNegocio();

  const conSesion = Boolean(await token());
  if (r.tiene_dueno) {
    if (conSesion) {
      const e = await api('estado');
      if (e.ok && e.ya_es_tuyo) return pintarListo(e.reclamo);
    }
    $('lnkSoyDueno').classList.toggle('hidden', conSesion);
    $('lnkSoyDueno').href = `${basePath}/logearse.html?redirect=${encodeURIComponent(`reclamar.html?id=${idComercio}`)}`;
    return mostrar('vistaDueno', { guardar: false });
  }
  if (conSesion && params.get('paso') === 'verificar') {
    historial.push('vistaNegocio');
    return preparar();
  }
  mostrar('vistaNegocio', { guardar: false });
})();
