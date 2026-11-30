// Corazón para guardar un evento en favoritos (se ve en Mi cuenta → Mis favoritos → Eventos).
import { supabase } from '../shared/supabaseClient.js';
import { requireAuth, requireAuthSilent } from './authGuard.js';

const btn = document.getElementById('btnFavoritoEvento');
const idEvento = Number(new URLSearchParams(location.search).get('id'));
let guardado = false;
let usuario = null;

function pintar() {
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(guardado));
  btn.setAttribute('aria-label', guardado ? 'Quitar de favoritos' : 'Guardar en favoritos');
  btn.innerHTML = `<i class="${guardado ? 'fa-solid' : 'fa-regular'} fa-heart text-[20px]"></i>`;
}

async function iniciar() {
  if (!btn || !(idEvento > 0)) { btn?.classList.add('hidden'); return; }
  usuario = await requireAuthSilent('favoriteEvent');
  if (usuario) {
    const { data, error } = await supabase.from('favoritosEventos').select('id').eq('idusuario', usuario.id).eq('idevento', idEvento).maybeSingle();
    if (error && /favoritosEventos/i.test(error.message || '')) { btn.classList.add('hidden'); return; } // tabla aún no creada
    guardado = !!data;
  }
  pintar();
}

btn?.addEventListener('click', async () => {
  try {
    usuario = usuario || await requireAuth('favoriteEvent');
  } catch { return; }
  btn.disabled = true;
  const antes = guardado;
  guardado = !guardado; pintar();
  const q = antes
    ? supabase.from('favoritosEventos').delete().eq('idusuario', usuario.id).eq('idevento', idEvento)
    : supabase.from('favoritosEventos').insert({ idusuario: usuario.id, idevento: idEvento });
  const { error } = await q;
  if (error && !/duplicate|23505/i.test(`${error.code} ${error.message}`)) { guardado = antes; pintar(); alert('No se pudo guardar. Intenta otra vez.'); }
  btn.disabled = false;
});

iniciar();
