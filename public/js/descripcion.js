import { supabase } from '../shared/supabaseClient.js';
import { getLang, t } from './i18n.js';
import { getComercioDescripcionI18n } from '../shared/comercioI18n.js';

import { espacioActual } from './espacioActual.js';
const idComercio = new URLSearchParams(window.location.search).get('id');

let comercioBase = null;

const tr = (key, fallback, vars) => {
  const v = t(key, vars);
  return v === key ? fallback : v;
};

async function cargarDescripcion() {
  const esp = await espacioActual;
  if (esp && !comercioBase) comercioBase = { nombre: esp.nombre, descripcion: esp.descripcion || '', esEspacio: true };
  if (!comercioBase) {
    const { data, error } = await supabase
      .from('Comercios')
      .select('nombre, descripcion')
      .eq('id', idComercio)
      .single();

    if (error || !data) {
      console.error('Error cargando descripción:', error);
      return;
    }
    comercioBase = data;
  }

  const seccionDescripcion = document.getElementById('seccionDescripcion');
  const tituloEl = document.getElementById('tituloDescripcion');
  const destacadaEl = document.getElementById('descripcionDestacada');
  const descripcionEl = document.getElementById('descripcionTexto');
  const toggleBtn = document.getElementById('toggleDescripcion');

  if (!descripcionEl || !toggleBtn) return;

  const lang = getLang();
  let descripcionTexto = comercioBase.descripcion || '';
  if (lang && lang !== 'es' && !comercioBase.esEspacio) {
    const traducida = await getComercioDescripcionI18n(idComercio, lang);
    if (traducida) descripcionTexto = traducida;
  }

  // Limpia caracteres invisibles que quedan al copiar de otras páginas
  const descripcionPlano = String(descripcionTexto || '')
    .replace(/[￼�​‌‍﻿]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  if (!descripcionPlano) {
    descripcionEl.innerHTML = '';
    if (destacadaEl) destacadaEl.textContent = '';
    toggleBtn.classList.add('hidden');
    seccionDescripcion?.classList.add('hidden');
    return;
  }

  seccionDescripcion?.classList.remove('hidden');
  if (tituloEl) tituloEl.textContent = `${tr('perfilComercio.sobre', 'Sobre')} ${comercioBase.nombre || ''}`.trim();

  // Primera oración resaltada; el resto más suave
  const match = descripcionPlano.match(/^([\s\S]+?[.!?])\s+([\s\S]+)$/);
  const primera = match ? match[1].trim() : descripcionPlano;
  const resto = match ? match[2].trim() : '';

  if (destacadaEl) destacadaEl.textContent = primera;
  descripcionEl.innerHTML = escapeHtml(resto).replace(/\n/g, '<br>');
  descripcionEl.classList.toggle('hidden', !resto);

  let expandido = false;
  const textoBoton = () => expandido
    ? `${tr('perfilComercio.leerMenos', 'Leer menos')} <i class="fas fa-chevron-up text-[11px]"></i>`
    : `${tr('perfilComercio.leerMas', 'Leer más')} <i class="fas fa-chevron-down text-[11px]"></i>`;

  descripcionEl.classList.add('line-clamp-3');
  requestAnimationFrame(() => {
    const desborda = resto && descripcionEl.scrollHeight > descripcionEl.clientHeight + 2;
    toggleBtn.classList.toggle('hidden', !desborda);
  });
  toggleBtn.innerHTML = textoBoton();

  toggleBtn.onclick = () => {
    expandido = !expandido;
    descripcionEl.classList.toggle('line-clamp-3', !expandido);
    toggleBtn.innerHTML = textoBoton();
  };
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

document.addEventListener('DOMContentLoaded', cargarDescripcion);
window.addEventListener('lang:changed', cargarDescripcion);
