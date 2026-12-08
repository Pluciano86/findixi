// Corazón del perfil del evento: lo guarda en Mi agenda (Mi cuenta → Mi agenda y Mis favoritos → Eventos).
import { estaGuardado, alternarEvento } from './guardarEvento.js';

const btn = document.getElementById('btnFavoritoEvento');
const idEvento = Number(new URLSearchParams(location.search).get('id'));

function pintar(guardado) {
  if (!btn) return;
  btn.setAttribute('aria-pressed', String(guardado));
  btn.setAttribute('aria-label', guardado ? 'Quitar de mi agenda' : 'Guardar en mi agenda');
  btn.innerHTML = `<i class="${guardado ? 'fa-solid' : 'fa-regular'} fa-heart text-[20px]"></i>`;
}

if (!btn || !(idEvento > 0)) {
  btn?.classList.add('hidden');
} else {
  estaGuardado(idEvento).then(pintar).catch(() => pintar(false));
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    const r = await alternarEvento(idEvento);
    btn.disabled = false;
    if (r !== null) pintar(r);
  });
}
