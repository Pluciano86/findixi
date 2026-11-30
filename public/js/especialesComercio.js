// Especiales de hoy dentro del perfil del negocio.
// Sale solo los días que hay. Si tiene almuerzo y happy hour, se escoge con botones.
import { supabase } from '../shared/supabaseClient.js';
import { resolverPlanComercio } from '../shared/planes.js';
import { t } from './i18n.js';
import { especialesDeHoy, tipoAhora, ahoraPR, esc, precioTexto } from './especialesHoy.js';

const idComercio = Number(new URLSearchParams(window.location.search).get('id') || 0);
const $ = (i) => document.getElementById(i);
let porTipo = { almuerzo: [], happyhour: [] };
let tipo = 'almuerzo';

function pintar() {
  const caja = $('especialesBox');
  const tipos = ['almuerzo', 'happyhour'].filter((k) => porTipo[k].length);
  if (!caja || !tipos.length) { caja?.classList.add('hidden'); return; }
  if (!tipos.includes(tipo)) tipo = tipos[0];
  caja.classList.remove('hidden');
  $('tituloEspecialesBox').textContent = t('esp.titulo');
  $('horarioEspeciales').innerHTML = `<i class="far fa-clock mr-1"></i>${esc(t(tipo === 'almuerzo' ? 'esp.horarioAlmuerzo' : 'esp.horarioHappy'))}`;

  const botones = $('botonesEspeciales');
  botones.classList.toggle('hidden', tipos.length < 2);
  botones.classList.toggle('flex', tipos.length > 1);
  botones.innerHTML = tipos.map((k) => `<button type="button" data-tipo-esp="${k}" aria-pressed="${k === tipo}"
      class="rounded-full border px-3 py-1.5 text-[13px] font-medium ${k === tipo ? 'border-[#023047] bg-[#023047] text-white' : 'border-[#d6dee5] bg-white text-[#4b6476]'}">
      ${esc(t(k === 'almuerzo' ? 'esp.almuerzos' : 'esp.happys'))}</button>`).join('');

  const dia = ahoraPR().diaNombre;
  $('listaEspecialesPerfil').innerHTML = porTipo[tipo].map((e) => `
    <div class="flex items-center gap-3 border-t border-[#eef2f5] py-2.5 first:border-t-0">
      ${e.foto ? `<img src="${esc(e.foto)}" alt="" loading="lazy" class="h-[76px] w-[76px] shrink-0 rounded-xl bg-[#f1e3cf] object-cover">`
        : '<span class="flex h-[76px] w-[76px] shrink-0 items-center justify-center rounded-xl bg-[#f1e3cf] text-[#c9a979]"><i class="fas fa-utensils"></i></span>'}
      <div class="min-w-0 flex-1">
        <p class="text-[15px] font-semibold leading-tight">${esc(e.nombre)}</p>
        ${e.descripcion ? `<p class="mt-0.5 text-[12.5px] text-[#4b6476]">${esc(e.descripcion)}</p>` : ''}
        ${e.permanente ? `<span class="mt-1 inline-block rounded-full bg-[#eef6fa] px-2 py-0.5 text-[11px] text-[#2a7fa3]">${esc(t('esp.todasSemanas', { dia }))}</span>` : ''}
      </div>
      <p class="shrink-0 text-[16px] font-semibold text-[#fb8500]">${esc(precioTexto(e.precio))}</p>
    </div>`).join('');
}

async function cargarEspecialesComercio() {
  if (!idComercio) return;
  try {
    const { data: c } = await supabase.from('Comercios')
      .select('plan_id, plan_nivel, plan_nombre, permite_especiales, estado_propiedad, estado_verificacion, propietario_verificado, habilitado_por_admin')
      .eq('id', idComercio).maybeSingle();
    if (c && !resolverPlanComercio(c).permite_especiales) return;
    const filas = await especialesDeHoy({ idComercio });
    porTipo = { almuerzo: filas.filter((e) => e.tipo === 'almuerzo'), happyhour: filas.filter((e) => e.tipo === 'happyhour') };
    tipo = tipoAhora();
    pintar();
  } catch (e) {
    console.warn('[especiales] perfil', e?.message || e);
  }
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-tipo-esp]');
  if (!b) return;
  tipo = b.dataset.tipoEsp;
  pintar();
});
window.addEventListener('lang:changed', pintar);

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', cargarEspecialesComercio, { once: true });
else cargarEspecialesComercio();
