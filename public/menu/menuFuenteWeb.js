// En la página de menú: si el menú vino de la web del comercio, da crédito y enlace a su web.
import { supabase } from '../shared/supabaseClient.js';

const id = Number(new URLSearchParams(location.search).get('idComercio'));

function haceCuanto(fecha) {
  if (!fecha) return '';
  const dias = Math.floor((Date.now() - new Date(fecha).getTime()) / 86400000);
  if (dias <= 0) return 'actualizado hoy';
  if (dias === 1) return 'actualizado ayer';
  return `actualizado hace ${dias} días`;
}

async function mostrar() {
  if (!Number.isFinite(id) || id <= 0) return;
  const [{ data: web }, { data: menusWeb }] = await Promise.all([
    supabase.from('comercio_menu_web').select('url, ordenar_url, actualizado, modo').eq('comercio_id', id).maybeSingle(),
    supabase.from('menus').select('id').eq('idComercio', id).eq('origen', 'web').eq('activo', true).limit(1),
  ]);
  if (!web?.url) return;
  // Si el comercio escogió "Abrir su web", cualquier enlace a este menú termina en su web (con la barra de Findixi).
  if (web.modo === 'web' && new URLSearchParams(location.search).get('ver') !== 'findixi') {
    location.replace(`../webComercio.html?id=${id}`);
    return;
  }
  let dominio = '';
  try { dominio = new URL(web.url).hostname.replace(/^www\./, ''); } catch { return; }
  const importado = Array.isArray(menusWeb) && menusWeb.length > 0;
  const caja = document.createElement('div');
  caja.className = 'mt-3 mx-auto max-w-md flex items-center justify-between gap-3 rounded-xl border border-[#d7edf3] bg-[#f4f9fb] px-3 py-2 text-left';
  caja.innerHTML = `
    <div class="min-w-0 text-[12px] leading-tight text-slate-600">
      <i class="fas fa-globe text-[#3ea6c4] mr-1"></i>${importado ? 'Menú tomado de' : 'Menú también en'} <span class="font-semibold text-[#1e6f86]"></span>
      ${importado && web.actualizado ? `<span class="block text-[11px] text-slate-400 mt-0.5">${haceCuanto(web.actualizado)}</span>` : ''}
    </div>
    <a href="../webComercio.html?id=${id}" class="shrink-0 inline-flex items-center gap-1.5 rounded-full bg-[#3ea6c4] px-3 py-1.5 text-[13px] font-semibold text-white">
      ${web.ordenar_url ? 'Ordenar en su web' : 'Ver en su web'} <i class="fas fa-arrow-up-right-from-square text-[11px]"></i>
    </a>`;
  caja.querySelector('span.font-semibold').textContent = dominio;
  if (web.ordenar_url) caja.querySelector('a').href = `../webComercio.html?id=${id}&ver=ordenar`;
  const ancla = document.getElementById('btnMenuPdf')?.parentElement || document.querySelector('section');
  ancla?.after(caja);
}

mostrar().catch(() => {});
