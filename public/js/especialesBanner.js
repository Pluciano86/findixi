// public/js/especialesBanner.js
// Banner de especiales en el Inicio: el de ahora grande (almuerzos hasta las 3:30 PM,
// después happy hours) con 3 platos, y el otro como barra pequeña. Si hoy no hay nada, no sale.
import { t } from './i18n.js';
import { especialesDeHoy, tipoAhora, ahoraPR, esc, precioTexto } from './especialesHoy.js';
import { supabase } from '../shared/supabaseClient.js';

const base = () => (['127.0.0.1', 'localhost'].includes(location.hostname) ? '/public/' : '/');
const link = (tipo) => `${base()}especiales/especialesDiarios.html?tipo=${tipo}`;
const flecha = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';

let datos = null;

async function cargar() {
  const filas = await especialesDeHoy();
  const ids = [...new Set(filas.map((e) => Number(e.idcomercio)))];
  let activos = new Map();
  if (ids.length) {
    const { data } = await supabase.from('Comercios').select('id, nombre, nombreSucursal, municipio, activo').in('id', ids);
    activos = new Map((data || []).filter((c) => c.activo !== false).map((c) => [Number(c.id), c]));
  }
  const vivos = filas.filter((e) => activos.has(Number(e.idcomercio)));
  const de = (tipo) => vivos.filter((e) => e.tipo === tipo);
  datos = { almuerzo: de('almuerzo'), happyhour: de('happyhour'), comercios: activos };
}

function pintar() {
  const seccion = document.getElementById('bannerEspeciales');
  const cont = document.getElementById('bannerContenido');
  if (!seccion || !cont || !datos) return;
  let principal = tipoAhora();
  let otro = principal === 'almuerzo' ? 'happyhour' : 'almuerzo';
  if (!datos[principal].length && datos[otro].length) [principal, otro] = [otro, principal];
  if (!datos[principal].length) { seccion.classList.add('hidden'); return; }
  seccion.classList.remove('hidden');

  const lugares = (lista) => {
    const n = new Set(lista.map((e) => Number(e.idcomercio))).size;
    return n === 1 ? t('esp.unLugar') : t('esp.lugares', { n });
  };
  const etiqueta = principal === 'almuerzo' ? t('esp.hastaLas', { dia: ahoraPR().diaNombre }) : t('esp.desdeLas');
  // Primero los que tienen foto
  const platos = [...datos[principal]].sort((a, b) => Number(!!b.foto) - Number(!!a.foto)).slice(0, 6);

  cont.innerHTML = `
    <a href="${link(principal)}" class="block rounded-[20px] bg-white p-4 text-left shadow-[0_2px_10px_rgba(2,48,71,.08)] border border-slate-100">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="text-[11px] font-semibold uppercase tracking-[.06em] text-[#fb8500]">${esc(etiqueta)}</p>
          <h2 class="text-[22px] font-semibold leading-tight text-[#023047]">${esc(t(principal === 'almuerzo' ? 'esp.almuerzosHoy' : 'esp.happyHoy'))}</h2>
          <p class="text-[13px] text-[#4b6476]">${esc(lugares(datos[principal]))}</p>
        </div>
        <span class="mt-1 inline-flex shrink-0 items-center gap-0.5 text-[14px] font-medium text-[#c2570c]">${esc(t('esp.verTodos'))}${flecha}</span>
      </div>
      <div class="mt-3 flex gap-2.5 overflow-x-auto" style="scrollbar-width:none">
        ${platos.map((e) => {
          const c = datos.comercios.get(Number(e.idcomercio));
          return `<div class="w-[132px] shrink-0">
            ${e.foto ? `<img src="${esc(e.foto)}" alt="" loading="lazy" class="h-24 w-[132px] rounded-xl object-cover bg-[#f1e3cf]">`
              : '<div class="flex h-24 w-[132px] items-center justify-center rounded-xl bg-[#f1e3cf] text-[#c9a979]"><i class="fas fa-utensils"></i></div>'}
            <p class="mt-1.5 line-clamp-2 text-[13px] font-medium leading-tight text-[#023047]">${esc(e.nombre)}</p>
            <p class="text-[14px] font-semibold text-[#fb8500]">${esc(precioTexto(e.precio))}</p>
            <p class="truncate text-[11px] text-[#4b6476]">${esc(c?.nombre || c?.nombreSucursal || '')}</p>
          </div>`;
        }).join('')}
      </div>
    </a>
    ${datos[otro].length ? `
    <a href="${link(otro)}" class="mt-2.5 flex items-center gap-3 rounded-[20px] bg-[#023047] px-4 py-3.5 text-left text-white">
      <div class="min-w-0 flex-1">
        <p class="text-[11px] font-semibold uppercase tracking-[.06em] text-[#ffb703]">${esc(otro === 'almuerzo' ? t('esp.hastaLas', { dia: ahoraPR().diaNombre }) : t('esp.desdeLas'))}</p>
        <p class="text-[16px] font-semibold">${esc(t(otro === 'almuerzo' ? 'esp.almuerzosHoy' : 'esp.happyHoy'))} · ${esc(lugares(datos[otro]))}</p>
      </div>${flecha}
    </a>` : ''}`;
}

async function initEspecialesBanner() {
  const seccion = document.getElementById('bannerEspeciales');
  if (!seccion) return;
  seccion.classList.add('hidden');
  try { await cargar(); } catch (e) { console.warn('[especiales] banner', e?.message || e); return; }
  pintar();
  window.addEventListener('lang:changed', pintar);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initEspecialesBanner, { once: true });
else initEspecialesBanner();
