// Notificaciones del celular (Web Push) para los avisos de Mi agenda.
import { supabase } from '../shared/supabaseClient.js';

const esIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
const instalada = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

export function pushDisponible() {
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) return { ok: true };
  if (esIOS && !instalada) return { ok: false, motivo: 'En iPhone: abre Findixi en Safari, toca Compartir → "Añadir a pantalla de inicio", y activa las notificaciones desde ahí.' };
  return { ok: false, motivo: 'Este navegador no permite notificaciones. Te avisamos por correo.' };
}

const b64aBytes = (b64) => {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

async function registro() {
  return navigator.serviceWorker.register('/sw.js', { scope: '/' });
}

export async function pushActivoAqui() {
  if (!pushDisponible().ok || Notification.permission !== 'granted') return false;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return Boolean(await reg?.pushManager.getSubscription());
}

export async function activarPush(uid) {
  const disp = pushDisponible();
  if (!disp.ok) throw new Error(disp.motivo);
  const permiso = await Notification.requestPermission();
  if (permiso !== 'granted') throw new Error('No diste permiso para notificaciones. Puedes activarlo en los ajustes del navegador.');
  const r = await fetch('/.netlify/functions/push-config');
  const { publicKey } = await r.json().catch(() => ({}));
  if (!publicKey) throw new Error('Las notificaciones no están listas todavía. Intenta más tarde.');
  const reg = await registro();
  await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64aBytes(publicKey) });
  const j = sub.toJSON();
  const { error } = await supabase.from('push_suscripciones').upsert({ idusuario: uid, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' });
  if (error) throw new Error('No se pudo guardar la suscripción.');
}

export async function desactivarPush(uid) {
  const reg = await navigator.serviceWorker?.getRegistration('/');
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await supabase.from('push_suscripciones').delete().eq('idusuario', uid).eq('endpoint', sub.endpoint);
    await sub.unsubscribe().catch(() => {});
  }
}
