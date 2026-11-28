import { supabase } from '../shared/supabaseClient.js';
import { t } from './i18n.js';
import { requireAuth } from './authGuard.js';
import { trackAnalyticsEvent } from '../shared/analyticsTracker.js';

document.addEventListener('DOMContentLoaded', async () => {
  const btn = document.getElementById('btnFavorito');
  const icono = btn?.querySelector('i');
  const texto = btn?.querySelector('span');
  const idComercio = new URLSearchParams(window.location.search).get('id');
  let usuarioId = null;
  let esFavorito = false;

  if (!btn || !idComercio) return;

  async function sincronizarEstadoFavorito() {
    if (!usuarioId) {
      esFavorito = false;
      actualizarUI();
      return;
    }
    const { data, error } = await supabase
      .from('favoritosusuarios')
      .select('id')
      .eq('idusuario', usuarioId)
      .eq('idcomercio', parseInt(idComercio, 10))
      .maybeSingle();
    if (error) {
      console.error('❌ Error verificando favorito:', error.message);
      return;
    }
    esFavorito = !!data;
    actualizarUI();
  }

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      usuarioId = user.id;
      await sincronizarEstadoFavorito();
    } else {
      actualizarUI();
    }
  } catch (error) {
    console.warn('⚠️ No se pudo obtener el usuario actual:', error?.message);
    actualizarUI();
  }

  // Toggle favorito
  btn.addEventListener('click', async () => {
    if (!usuarioId) {
      try {
        const user = await requireAuth('favoriteCommerce');
        if (!user?.id) return;
        usuarioId = user.id;
        await sincronizarEstadoFavorito();
      } catch {
        return;
      }
    }

    if (esFavorito) {
      const { error } = await supabase
        .from('favoritosusuarios')
        .delete()
        .eq('idusuario', usuarioId)
        .eq('idcomercio', parseInt(idComercio));

      if (!error) {
        esFavorito = false;
        actualizarUI();
        void trackAnalyticsEvent({
          idComercio: Number(idComercio),
          eventName: 'favorite_remove',
          source: 'web',
          dedupeKey: `perfil:favorite_remove:${idComercio}`,
          dedupeMs: 1500,
        });
      } else {
        console.error('❌ Error eliminando favorito:', error.message);
      }
    } else {
      const { error } = await supabase
        .from('favoritosusuarios')
        .insert([
          { idusuario: usuarioId, idcomercio: parseInt(idComercio) }
        ]);

      if (!error) {
        esFavorito = true;
        actualizarUI();
        void trackAnalyticsEvent({
          idComercio: Number(idComercio),
          eventName: 'favorite_add',
          source: 'web',
          dedupeKey: `perfil:favorite_add:${idComercio}`,
          dedupeMs: 1500,
        });
      } else {
        console.error('❌ Error insertando favorito:', error.message);
        alert('Hubo un problema al añadir este comercio a favoritos.');
      }
    }
  });

  function actualizarUI() {
    if (!icono || !texto) return;
    const tr = (key, fallback) => {
      const v = t(key);
      return v === key ? fallback : v;
    };

    if (esFavorito) {
      icono.className = 'fas fa-heart text-[16px] text-red-600';
      texto.textContent = tr('perfilComercio.miFavoritoCorto', 'Mi Favorito');
      texto.className = 'text-[13px] font-semibold text-red-600';
      btn.classList.replace('border-[#d7edf3]', 'border-red-200');
    } else {
      icono.className = 'far fa-heart text-[16px] text-[#1e6f86]';
      texto.textContent = tr('perfilComercio.addFavorito', 'Añadir a Favoritos');
      texto.className = 'text-[13px] font-semibold text-[#1e6f86]';
      btn.classList.replace('border-red-200', 'border-[#d7edf3]');
    }
  }

  window.addEventListener('lang:changed', actualizarUI);
});
