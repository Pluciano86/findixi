// Abre la web del comercio (su menú) dentro de Findixi, con una barra para volver.
// Solo abre enlaces guardados en Findixi (tabla comercio_menu_web), nunca uno que venga en la URL.
import { supabase } from '../shared/supabaseClient.js';
import { t } from './i18n.js';

const params = new URLSearchParams(location.search);
const id = Number(params.get('id'));
const marco = document.getElementById('marco');
const cargando = document.getElementById('cargando');
const btnVolver = document.getElementById('btnVolver');
const aparte = document.getElementById('abrirAparte');
const perfilUrl = `perfilComercio.html?id=${id}`;

btnVolver.href = perfilUrl;
btnVolver.addEventListener('click', (ev) => {
  // Si vino de Findixi, regresa a donde estaba (perfil o menú); si no, al perfil.
  if (document.referrer && new URL(document.referrer).origin === location.origin && history.length > 1) {
    ev.preventDefault();
    history.back();
  }
});

function mostrarError() {
  cargando.style.display = 'none';
  document.getElementById('error').style.display = 'flex';
}

const seguro = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : null; } catch { return null; } };

async function iniciar() {
  if (!Number.isFinite(id) || id <= 0) return mostrarError();
  const [{ data: web }, { data: comercio }] = await Promise.all([
    supabase.from('comercio_menu_web').select('url, ordenar_url').eq('comercio_id', id).maybeSingle(),
    supabase.from('Comercios').select('nombre').eq('id', id).maybeSingle(),
  ]);
  const destino = seguro(params.get('ver') === 'ordenar' ? (web?.ordenar_url || web?.url) : web?.url);
  if (!destino) return mostrarError();
  const nombre = comercio?.nombre || new URL(destino).hostname.replace(/^www\./, '');
  document.getElementById('nombreComercio').textContent = nombre;
  document.title = `${nombre} · Findixi`;
  aparte.href = destino;
  try { const txt = t('web.estasViendo'); if (txt && txt !== 'web.estasViendo') document.querySelector('[data-i18n="web.estasViendo"]').textContent = txt; } catch { /* sin traducción */ }
  marco.addEventListener('load', () => { cargando.style.display = 'none'; }, { once: true });
  marco.src = destino;
}

iniciar().catch(mostrarError);
