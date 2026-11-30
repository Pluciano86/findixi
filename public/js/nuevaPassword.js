// Escoger la nueva contraseña (se llega desde el enlace del email).
import { supabase } from '../shared/supabaseClient.js';
import { t, translateDom } from './i18n.js';

const $ = (id) => document.getElementById(id);
const base = location.pathname.startsWith('/public/') ? '/public' : '';

function aviso(texto, ok) {
  const m = $('mensaje');
  m.textContent = texto;
  m.className = ok ? 'text-[14px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5' : 'error';
}
function vencido() {
  $('verificando').classList.add('hidden');
  $('formNueva').classList.add('hidden');
  $('vencido').classList.remove('hidden');
}

// El enlace puede traer la sesión en el #hash (tokens), en ?code= (PKCE) o un error (vencido)
async function prepararSesion() {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(location.search);
  if (hash.get('error') || query.get('error') || hash.get('error_code')) return null;
  if (hash.get('access_token') && hash.get('refresh_token')) {
    const { error } = await supabase.auth.setSession({ access_token: hash.get('access_token'), refresh_token: hash.get('refresh_token') });
    if (error) return null;
  } else if (query.get('code')) {
    const { error } = await supabase.auth.exchangeCodeForSession(query.get('code'));
    if (error) return null;
  }
  history.replaceState(null, '', location.pathname);
  const { data } = await supabase.auth.getSession();
  return data?.session || null;
}

function fuerza(p) {
  let n = 0;
  if (p.length >= 8) n++;
  if (p.length >= 12 || (/[A-Z]/.test(p) && /[a-z]/.test(p))) n++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) n++;
  return p.length < 8 ? 0 : n;
}
$('inputPassword').addEventListener('input', () => {
  const p = $('inputPassword').value;
  const n = fuerza(p);
  const color = ['bg-red-400', 'bg-amber-400', 'bg-emerald-500', 'bg-emerald-600'][n];
  document.querySelectorAll('[data-barra]').forEach((b, i) => { b.className = `flex-1 h-1.5 rounded ${p && i <= Math.max(0, n - 1) ? color : 'bg-slate-200'}`; });
  $('textoFuerza').removeAttribute('data-i18n');
  $('textoFuerza').textContent = !p ? t('lg.minimo') : p.length < 8 ? t('lg.minimo') : t(['np.debil', 'np.debil', 'np.regular', 'np.fuerte'][n]);
});
$('verPassword').onclick = () => {
  const i = $('inputPassword');
  i.type = i.type === 'password' ? 'text' : 'password';
  $('verPassword').innerHTML = `<i class="fa-regular ${i.type === 'password' ? 'fa-eye' : 'fa-eye-slash'}"></i>`;
};

$('formNueva').addEventListener('submit', async (e) => {
  e.preventDefault();
  const p = $('inputPassword').value;
  if (p.length < 8) return aviso(t('lg.errPassword'), false);
  $('btnGuardar').disabled = true;
  const { error } = await supabase.auth.updateUser({ password: p });
  $('btnGuardar').disabled = false;
  if (error) {
    const m = String(error.message || '').toLowerCase();
    if (m.includes('different') || m.includes('same')) return aviso(t('np.igual'), false);
    if (m.includes('session') || m.includes('jwt') || m.includes('expired')) return vencido();
    if (m.includes('weak') || m.includes('at least')) return aviso(t('lg.errPassword'), false);
    return aviso(t('lg.errGeneral'), false);
  }
  aviso(t('np.listo'), true);
  setTimeout(() => { location.href = `${base}/usuarios/cuentaUsuario.html`; }, 1500);
});

(async () => {
  translateDom();
  const sesion = await prepararSesion();
  if (!sesion) return vencido();
  $('paraCuenta').textContent = t('np.para', { email: sesion.user?.email || '' });
  $('verificando').classList.add('hidden');
  $('formNueva').classList.remove('hidden');
  $('inputPassword').focus();
})();
window.addEventListener('lang:changed', () => translateDom());
