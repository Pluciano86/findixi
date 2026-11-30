// Entrar / Crear cuenta (diseño nuevo) + bienvenida corta.
// - Crear cuenta pide solo nombre, email y contraseña; lo demás va en la bienvenida (opcional).
// - El permiso de SMS empieza SIN marcar (tiene que marcarlo la persona).
// - Quien entra con Google/Apple por primera vez acepta los términos en la bienvenida.
import { supabase } from '../shared/supabaseClient.js';
import { t, translateDom } from './i18n.js';

const APPLE_ACTIVO = false; // encender cuando Apple esté configurado en Supabase
const MUNICIPIOS = [[1,"Adjuntas"],[2,"Aguada"],[3,"Aguadilla"],[4,"Aguas Buenas"],[5,"Aibonito"],[6,"Añasco"],[7,"Arecibo"],[8,"Arroyo"],[9,"Barceloneta"],[10,"Barranquitas"],[11,"Bayamón"],[12,"Cabo Rojo"],[13,"Caguas"],[14,"Camuy"],[15,"Canóvanas"],[16,"Carolina"],[17,"Cataño"],[18,"Cayey"],[19,"Ceiba"],[20,"Ciales"],[21,"Cidra"],[22,"Coamo"],[23,"Comerío"],[24,"Corozal"],[25,"Culebra"],[26,"Dorado"],[27,"Fajardo"],[28,"Florida"],[29,"Guánica"],[30,"Guayama"],[31,"Guayanilla"],[32,"Guaynabo"],[33,"Gurabo"],[34,"Hatillo"],[35,"Hormigueros"],[36,"Humacao"],[37,"Isabela"],[38,"Jayuya"],[39,"Juana Díaz"],[40,"Juncos"],[41,"Lajas"],[42,"Lares"],[43,"Las Marías"],[44,"Las Piedras"],[45,"Loíza"],[46,"Luquillo"],[47,"Manatí"],[48,"Maricao"],[49,"Maunabo"],[50,"Mayagüez"],[51,"Moca"],[52,"Morovis"],[53,"Naguabo"],[54,"Naranjito"],[55,"Orocovis"],[56,"Patillas"],[57,"Peñuelas"],[58,"Ponce"],[59,"Quebradillas"],[60,"Rincón"],[61,"Río Grande"],[62,"Sabana Grande"],[63,"Salinas"],[64,"San Germán"],[65,"San Juan"],[66,"San Lorenzo"],[67,"San Sebastián"],[68,"Santa Isabel"],[69,"Toa Alta"],[70,"Toa Baja"],[71,"Trujillo Alto"],[72,"Utuado"],[73,"Vega Alta"],[74,"Vega Baja"],[75,"Vieques"],[76,"Villalba"],[77,"Yabucoa"],[78,"Yauco"]];

const $ = (id) => document.getElementById(id);
const isLocal = ['127.0.0.1', 'localhost'].includes(location.hostname);
const basePath = isLocal ? '/public' : '';
const params = new URLSearchParams(location.search);

function rutaDestino(raw) {
  if (!raw || /^(https?:)?\/\//i.test(raw)) return `${basePath}/usuarios/cuentaUsuario.html`;
  if (raw.startsWith('/')) return raw;
  return `${basePath}/${raw.replace(/^\.?\//, '')}`;
}
const destino = rutaDestino(params.get('redirect') || '');
window.__supabaseResetRedirect = `${location.origin}${basePath}/nuevaPassword.html`;

let modo = params.get('modo') === 'crear' ? 'crear' : 'entrar';
let usuario = null;

const cargando = (si) => $('cargando').classList.toggle('hidden', !si);
function mostrarError(id, msg) { const el = $(id); el.textContent = msg; el.classList.toggle('hidden', !msg); }

// Errores de Supabase → mensajes claros
function traducirError(err) {
  const m = String(err?.message || err || '').toLowerCase();
  if (m.includes('invalid login')) return t('lg.errCredenciales');
  if (m.includes('already registered') || m.includes('already been registered') || m.includes('user already')) return t('lg.errYaExiste');
  if (m.includes('email not confirmed')) return t('lg.errNoConfirmado');
  if (m.includes('rate limit') || m.includes('too many') || m.includes('security purposes')) return t('lg.errMuchos');
  if (m.includes('password') && (m.includes('at least') || m.includes('weak') || m.includes('short'))) return t('lg.errPassword');
  if (m.includes('invalid') && m.includes('email')) return t('lg.errEmail');
  if (m.includes('failed to fetch') || m.includes('network')) return t('lg.errRed');
  return t('lg.errGeneral');
}

// ---------- pestañas ----------
function pintarModo() {
  const crear = modo === 'crear';
  $('tabEntrar').setAttribute('aria-selected', String(!crear));
  $('tabCrear').setAttribute('aria-selected', String(crear));
  $('filaNombre').classList.toggle('hidden', !crear);
  $('filaOlvido').classList.toggle('hidden', crear);
  $('ayudaPassword').classList.toggle('hidden', !crear);
  $('lineaTerminos').classList.toggle('hidden', !crear);
  $('btnEnviar').setAttribute('data-i18n', crear ? 'lg.crearMiCuenta' : 'lg.entrar');
  $('btnEnviar').textContent = t(crear ? 'lg.crearMiCuenta' : 'lg.entrar');
  $('inputPassword').autocomplete = crear ? 'new-password' : 'current-password';
  mostrarError('errorAcceso', '');
}
$('tabEntrar').onclick = () => { modo = 'entrar'; pintarModo(); };
$('tabCrear').onclick = () => { modo = 'crear'; pintarModo(); };
$('verPassword').onclick = () => {
  const i = $('inputPassword');
  i.type = i.type === 'password' ? 'text' : 'password';
  $('verPassword').innerHTML = `<i class="fa-regular ${i.type === 'password' ? 'fa-eye' : 'fa-eye-slash'}"></i>`;
};

// "Seguir sin cuenta": vuelve a donde estaba si vino de Findixi; si no, al inicio
$('linkSinCuenta').onclick = (e) => {
  try {
    if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) { e.preventDefault(); history.back(); }
  } catch { /* usa el enlace al inicio */ }
};

// ---------- Google / Apple ----------
async function entrarCon(provider) {
  const vuelta = `${location.origin}${basePath}/logearse.html?bienvenida=1&redirect=${encodeURIComponent(destino)}`;
  const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: vuelta } });
  if (error) mostrarError('errorAcceso', traducirError(error));
}
$('btnGoogle').onclick = () => entrarCon('google');
if (APPLE_ACTIVO) { $('btnApple').classList.remove('hidden'); $('btnApple').onclick = () => entrarCon('apple'); }

// ---------- email ----------
$('formAcceso').addEventListener('submit', async (e) => {
  e.preventDefault();
  mostrarError('errorAcceso', '');
  const email = $('inputEmail').value.trim();
  const password = $('inputPassword').value;
  const nombre = $('inputNombre').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return mostrarError('errorAcceso', t('lg.errEmail'));
  if (modo === 'crear') {
    if (!nombre) return mostrarError('errorAcceso', t('lg.errNombre'));
    if (password.length < 8) return mostrarError('errorAcceso', t('lg.errPassword'));
  } else if (!password) return mostrarError('errorAcceso', t('lg.errCredenciales'));

  $('btnEnviar').disabled = true; cargando(true);
  try {
    if (modo === 'entrar') {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      usuario = data.user;
      await despuesDeEntrar();
      return;
    }
    const partes = nombre.split(/\s+/);
    const ahora = new Date().toISOString();
    const { data, error } = await supabase.auth.signUp({
      email, password,
      options: { data: { nombre, terminos_aceptados_en: ahora } },
    });
    if (error) throw error;
    if (!data?.user?.id || (Array.isArray(data.user.identities) && data.user.identities.length === 0)) throw new Error('already registered');
    if (!data.session) {
      // Si Supabase pide confirmar el email, se avisa
      cargando(false); $('btnEnviar').disabled = false;
      mostrarError('errorAcceso', t('lg.revisaEmail'));
      return;
    }
    usuario = data.user;
    await guardarPerfil({ nombre: partes[0], apellido: partes.slice(1).join(' ') || null, email });
    mostrarBienvenida(false);
  } catch (err) {
    mostrarError('errorAcceso', traducirError(err));
  } finally {
    cargando(false); $('btnEnviar').disabled = false;
  }
});

async function guardarPerfil(datos) {
  for (let i = 0; i < 3; i++) {
    const { error } = await supabase.from('usuarios').update(datos).eq('id', usuario.id);
    if (!error) return true;
    await new Promise((r) => setTimeout(r, 800));
  }
  return false;
}

// ¿Le falta la bienvenida? (no ha escogido pueblo ni pasado por la bienvenida)
async function necesitaBienvenida() {
  const meta = usuario?.user_metadata || {};
  if (meta.bienvenida_vista) return false;
  const { data } = await supabase.from('usuarios').select('municipio').eq('id', usuario.id).maybeSingle();
  return !data?.municipio;
}

async function despuesDeEntrar() {
  if (await necesitaBienvenida()) {
    const proveedor = usuario?.app_metadata?.provider || 'email';
    mostrarBienvenida(proveedor !== 'email' && !usuario?.user_metadata?.terminos_aceptados_en);
  } else {
    location.href = destino;
  }
}

// ---------- bienvenida ----------
function mostrarBienvenida(pedirTerminos) {
  const meta = usuario?.user_metadata || {};
  const nombre = String(meta.nombre || meta.full_name || meta.name || '').split(/\s+/)[0];
  $('tituloBienvenida').textContent = nombre ? t('lg.bienvenidoNombre', { nombre }) : t('lg.bienvenido');
  $('filaTerminos').classList.toggle('hidden', !pedirTerminos);
  $('btnDespues').classList.toggle('hidden', pedirTerminos);
  $('vistaAcceso').classList.add('hidden');
  $('vistaBienvenida').classList.remove('hidden');
  window.scrollTo(0, 0);
}

const sel = $('selPueblo');
MUNICIPIOS.forEach(([id, n]) => sel.add(new Option(n, id)));

const tel = $('inputTelefono');
tel.addEventListener('input', () => {
  const d = tel.value.replace(/\D/g, '').slice(0, 10);
  tel.dataset.digits = d;
  tel.value = !d ? '' : d.length <= 3 ? `(${d}` : d.length <= 6 ? `(${d.slice(0, 3)}) ${d.slice(3)}` : `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
});

async function terminarBienvenida(guardar) {
  mostrarError('errorBienvenida', '');
  const pideTerminos = !$('filaTerminos').classList.contains('hidden');
  if (pideTerminos && !$('chkTerminos').checked) return mostrarError('errorBienvenida', t('lg.errTerminos'));
  const digitos = tel.dataset.digits || '';
  if (guardar && digitos && digitos.length !== 10) return mostrarError('errorBienvenida', t('lg.errTelefono'));
  cargando(true);
  try {
    const ahora = new Date().toISOString();
    const meta = { bienvenida_vista: ahora };
    if (pideTerminos) meta.terminos_aceptados_en = ahora;
    if (guardar) meta.sms_consentimiento = $('chkSms').checked ? ahora : null;
    await supabase.auth.updateUser({ data: meta });
    if (guardar) {
      const datos = { notificartext: $('chkSms').checked };
      if (sel.value) datos.municipio = Number(sel.value);
      if (digitos) datos.telefono = digitos;
      if (!(await guardarPerfil(datos))) throw new Error('perfil');
    }
    cargando(false);
    if (guardar && digitos) await verificarTelefono(digitos);
    location.href = destino;
  } catch (err) {
    cargando(false);
    mostrarError('errorBienvenida', t('lg.errGeneral'));
  }
}
$('btnEmpezar').onclick = () => terminarBienvenida(true);
$('btnDespues').onclick = () => terminarBienvenida(false);

// ---------- código del teléfono (ventana propia, no la cajita del navegador) ----------
async function llamarOtp(rutas, payload, token) {
  let ultimo = null;
  for (const ruta of rutas) {
    const r = await fetch(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(payload) });
    const data = await r.json().catch(() => ({}));
    if (r.ok) return data;
    ultimo = new Error(data?.error || `Error ${r.status}`);
    if (r.status !== 404) throw ultimo;
  }
  throw ultimo || new Error('otp');
}

async function verificarTelefono(digitos) {
  const { data: s } = await supabase.auth.getSession();
  const token = s?.session?.access_token;
  if (!token) return;
  let reto;
  try {
    reto = await llamarOtp(['/.netlify/functions/send_user_phone_otp', '/.netlify/functions/user-phone-otp-send'], { phone: digitos, channel_preference: 'auto' }, token);
  } catch { return; } // si no se puede enviar, sigue sin bloquear
  if (!reto?.challenge_id) return;
  $('codigoTexto').textContent = t('lg.codigoTexto', { tel: tel.value });
  $('modalCodigo').classList.remove('hidden');
  $('inputCodigo').focus();
  await new Promise((listo) => {
    $('btnCodigoLuego').onclick = () => listo();
    $('btnCodigoOk').onclick = async () => {
      const codigo = $('inputCodigo').value.replace(/\D/g, '');
      if (codigo.length !== 6) return mostrarError('errorCodigo', t('lg.errCodigo'));
      $('btnCodigoOk').disabled = true;
      try {
        await llamarOtp(['/.netlify/functions/verify_user_phone_otp', '/.netlify/functions/user-phone-otp-verify'], { challenge_id: reto.challenge_id, code: codigo }, token);
        listo();
      } catch { mostrarError('errorCodigo', t('lg.errCodigo')); }
      finally { $('btnCodigoOk').disabled = false; }
    };
  });
  $('modalCodigo').classList.add('hidden');
}

// ---------- arranque ----------
async function iniciar() {
  translateDom();
  pintarModo();
  const { data } = await supabase.auth.getSession();
  if (data?.session) {
    usuario = data.session.user;
    cargando(true);
    await despuesDeEntrar().finally(() => cargando(false));
  }
}
window.addEventListener('lang:changed', pintarModo);
iniciar();
