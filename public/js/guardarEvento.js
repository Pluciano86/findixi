// Guardar un evento en "Mi agenda" (favoritosEventos). Se usa en el perfil del evento,
// en el listado de eventos y en Lo de Hoy. Al guardar se apunta su próxima fecha y el aviso
// por defecto (el mismo día por la mañana); el usuario lo cambia en Mi cuenta → Mi agenda.
import { supabase } from '../shared/supabaseClient.js';
import { requireAuth, requireAuthSilent } from './authGuard.js';

let usuario;
let guardados = null; // Set de ids
const botones = new Map(); // idEvento -> Set de botones

const hoyPR = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Puerto_Rico' });

async function cargarGuardados() {
  if (guardados) return guardados;
  if (usuario === undefined) usuario = await requireAuthSilent('favoriteEvent').catch(() => null);
  guardados = new Set();
  if (!usuario) return guardados;
  const { data } = await supabase.from('favoritosEventos').select('idevento').eq('idusuario', usuario.id);
  (data || []).forEach((r) => guardados.add(Number(r.idevento)));
  return guardados;
}

async function proximaFecha(idEvento) {
  const { data } = await supabase.from('eventos')
    .select('eventos_municipios(eventoFechas(fecha))').eq('id', idEvento).maybeSingle();
  const hoy = hoyPR();
  const fechas = (data?.eventos_municipios || []).flatMap((s) => (s.eventoFechas || []).map((f) => f.fecha)).filter((f) => f >= hoy).sort();
  return fechas[0] || null;
}

function pintar(btn, si) {
  btn.setAttribute('aria-pressed', String(si));
  btn.setAttribute('aria-label', si ? 'Quitar de mi agenda' : 'Guardar en mi agenda');
  btn.innerHTML = `<i class="${si ? 'fa-solid text-[#e11d48]' : 'fa-regular'} fa-heart"></i>`;
}

export async function estaGuardado(idEvento) {
  return (await cargarGuardados()).has(Number(idEvento));
}

// Guarda o quita. Devuelve el estado nuevo (true = guardado) o null si no se pudo.
export async function alternarEvento(idEvento, fecha = null) {
  const id = Number(idEvento);
  try { usuario = usuario || await requireAuth('favoriteEvent'); } catch { return null; }
  await cargarGuardados();
  const antes = guardados.has(id);
  let error;
  if (antes) {
    ({ error } = await supabase.from('favoritosEventos').delete().eq('idusuario', usuario.id).eq('idevento', id));
  } else {
    const f = fecha && fecha >= hoyPR() ? fecha : await proximaFecha(id);
    ({ error } = await supabase.from('favoritosEventos').insert({ idusuario: usuario.id, idevento: id, fecha: f }));
    if (error && /duplicate|23505/i.test(`${error.code} ${error.message}`)) error = null;
  }
  if (error) return null;
  if (antes) guardados.delete(id); else guardados.add(id);
  (botones.get(id) || []).forEach((b) => pintar(b, !antes));
  return !antes;
}

// Corazón listo para poner sobre una tarjeta. No deja que el toque abra la tarjeta.
export function corazonEvento(idEvento, { fecha = null, clase = '' } = {}) {
  const id = Number(idEvento);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = clase || 'absolute right-3 top-3 z-20 w-10 h-10 rounded-full bg-white/90 text-[#023047] text-[18px] flex items-center justify-center shadow';
  pintar(btn, false);
  if (!botones.has(id)) botones.set(id, new Set());
  botones.get(id).add(btn);
  cargarGuardados().then((s) => pintar(btn, s.has(id)));
  btn.addEventListener('click', async (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    btn.disabled = true;
    const r = await alternarEvento(id, fecha);
    btn.disabled = false;
    if (r === null && usuario) alert('No se pudo guardar. Intenta otra vez.');
  });
  return btn;
}
