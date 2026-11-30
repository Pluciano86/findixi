// Pedir el enlace para cambiar la contraseña.
// Siempre contesta lo mismo (exista o no la cuenta) para no revelar qué emails están registrados.
import { supabase } from '../shared/supabaseClient.js';
import { t, translateDom } from './i18n.js';

const $ = (id) => document.getElementById(id);
const ESPERA_MS = 70_000;
const CLAVE = 'findixi_recover_last_attempt_ms';
const base = location.pathname.startsWith('/public/') ? '/public' : '';

function aviso(texto, ok) {
  const m = $('mensaje');
  m.textContent = texto;
  m.className = ok
    ? 'text-[14px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5'
    : 'error';
}
const ultimo = () => { try { return Number(localStorage.getItem(CLAVE) || 0); } catch { return 0; } };

translateDom();
const correoUrl = new URLSearchParams(location.search).get('email');
if (correoUrl) $('inputEmail').value = correoUrl;

$('formRecuperar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('inputEmail').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return aviso(t('lg.errEmail'), false);
  const falta = ESPERA_MS - (Date.now() - ultimo());
  if (falta > 0) return aviso(t('rp.esperar', { seconds: Math.ceil(falta / 1000) }), false);

  $('btnEnviar').disabled = true;
  const redirectTo = `${location.origin}${base}/nuevaPassword.html`;
  let { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error && /redirect|not allowed|site url/i.test(error.message || '')) ({ error } = await supabase.auth.resetPasswordForEmail(email));
  $('btnEnviar').disabled = false;

  if (error) {
    const m = String(error.message || '').toLowerCase();
    if (m.includes('rate') || m.includes('security purposes') || m.includes('too many')) return aviso(t('lg.errMuchos'), false);
    if (m.includes('fetch') || m.includes('network')) return aviso(t('lg.errRed'), false);
    if (Number(error.status) >= 500) return aviso(t('rp.lento'), false);
    // Cualquier otro error (ej. cuenta que no existe): misma respuesta que el éxito
  }
  try { localStorage.setItem(CLAVE, String(Date.now())); } catch { /* sin storage */ }
  aviso(t('rp.ok'), true);
});
window.addEventListener('lang:changed', () => translateDom());
