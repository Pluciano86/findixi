// Cuentas de Instagram que Findixi vigila para buscar eventos. No se borran: se pausan.
import { supabase } from '../shared/supabaseClient.js';

const FN_EVENTOS = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://localhost:8888/.netlify/functions/eventos-instagram' : 'https://test.findixi.com/.netlify/functions/eventos-instagram';
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let municipios = [];

function toast(msg, ok = true) {
  const t = $('toast');
  t.textContent = msg;
  t.className = `fixed top-20 left-1/2 -translate-x-1/2 z-[80] rounded-xl px-4 py-2 text-[14px] text-white shadow-lg ${ok ? 'bg-green-600' : 'bg-red-600'}`;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.add('hidden'), ok ? 3000 : 6000);
}

async function cargar() {
  const [{ data: fuentes, error }, { data: sug }] = await Promise.all([
    supabase.from('fuentes_eventos').select('*').is('eliminada_en', null).order('creado_en'),
    supabase.from('eventos_sugeridos').select('fuente_id,estado').in('estado', ['pendiente', 'publicado', 'descartado', 'pasado']),
  ]);
  if (error) { $('tabla').innerHTML = `<tr><td colspan="6" class="px-4 py-4 text-red-700">No se pudo cargar: ${esc(error.message)}</td></tr>`; return; }
  if (!fuentes?.length) { $('tabla').innerHTML = '<tr><td colspan="6" class="px-4 py-4 text-slate-500">Todavía no hay cuentas.</td></tr>'; return; }
  $('tabla').innerHTML = fuentes.map((f) => {
    const mias = (sug || []).filter((s) => s.fuente_id === f.id);
    const pub = mias.filter((s) => s.estado === 'publicado').length;
    const pueblo = municipios.find((m) => m.id === f.municipio_id)?.nombre || '—';
    const est = f.ultimo_error ? '<span class="chip bg-red-100 text-red-800">Con problema</span>' : f.activo ? '<span class="chip bg-green-100 text-green-800">Activa</span>' : '<span class="chip bg-amber-100 text-amber-800">Pausada</span>';
    const rev = f.ultima_revision ? new Date(f.ultima_revision).toLocaleString('es-PR', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
    return `<tr class="border-t border-slate-100">
      <td class="px-4 py-3"><a class="font-semibold text-slate-900 underline-offset-2 hover:underline" href="https://www.instagram.com/${esc(f.usuario)}/" target="_blank" rel="noopener">@${esc(f.usuario)}</a>
        <p class="m-0 text-[12px] ${f.ultimo_error ? 'text-red-700' : 'text-slate-500'}">${esc(f.ultimo_error || [f.nombre, f.total_posts ? `${f.total_posts.toLocaleString('es-PR')} posts` : ''].filter(Boolean).join(' · '))}</p></td>
      <td class="px-4 py-3">${esc(pueblo)}</td>
      <td class="px-4 py-3">${esc(rev)}</td>
      <td class="px-4 py-3">${mias.length} · ${pub} publicados</td>
      <td class="px-4 py-3">${est}</td>
      <td class="px-4 py-3 text-right whitespace-nowrap">
        <button type="button" class="btn-borde" data-revisar="${f.id}">Revisar</button>
        <button type="button" class="btn-suave" data-activo="${f.id}" data-v="${f.activo ? 0 : 1}">${f.activo ? 'Pausar' : 'Activar'}</button>
        <button type="button" class="btn-suave text-red-700" data-eliminar="${f.id}" data-usuario="${esc(f.usuario)}" aria-label="Eliminar @${esc(f.usuario)}">Eliminar</button>
      </td></tr>`;
  }).join('');
}

$('tabla').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  b.disabled = true;
  try {
    if (b.dataset.eliminar) {
      // Se pide confirmar en el mismo botón (segundo toque), sin ventanas del navegador
      if (b.dataset.seguro !== '1') {
        b.dataset.seguro = '1'; b.textContent = '¿Seguro? Toca otra vez'; b.disabled = false;
        setTimeout(() => { if (b.isConnected) { b.dataset.seguro = ''; b.textContent = 'Eliminar'; } }, 4000);
        return;
      }
      const { error } = await supabase.from('fuentes_eventos').update({ activo: false, eliminada_en: new Date().toISOString() }).eq('id', b.dataset.eliminar);
      if (error) throw error;
      toast(`@${b.dataset.usuario} eliminada. Findixi ya no la vigila.`);
    } else if (b.dataset.activo) {
      const { error } = await supabase.from('fuentes_eventos').update({ activo: b.dataset.v === '1' }).eq('id', b.dataset.activo);
      if (error) throw error;
      toast(b.dataset.v === '1' ? 'Cuenta activada.' : 'Cuenta pausada.');
    } else if (b.dataset.revisar) {
      b.textContent = 'Revisando…';
      const { data: { session } } = await supabase.auth.getSession();
      let eventos = 0, errores = [];
      for (let vuelta = 0; vuelta < 8; vuelta++) {
        const r = await fetch(FN_EVENTOS, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` }, body: JSON.stringify({ fuente_id: Number(b.dataset.revisar) }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || !j.ok) throw new Error(j.error || 'No se pudo revisar.');
        eventos += j.eventos || 0; errores.push(...(j.errores || []));
        if (!j.pendientes_por_tiempo) break;
      }
      if (errores.length) toast(errores[0], false); else toast(eventos ? `${eventos} evento(s) nuevo(s) en Por aprobar.` : 'Revisada: no hay eventos nuevos.');
    }
    await cargar();
  } catch (err) { toast(err?.message || 'No se pudo.', false); await cargar(); }
});

$('formNueva').addEventListener('submit', async (e) => {
  e.preventDefault();
  const usuario = $('nuevoUsuario').value.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').split(/[/?#]/)[0].toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(usuario)) { toast('Escribe la cuenta como @usuario.', false); return; }
  const { error } = await supabase.from('fuentes_eventos').insert({ usuario, municipio_id: Number($('nuevoPueblo').value) || null });
  if (error && /duplicate|unique/i.test(error.message)) {
    // Si se había eliminado antes, vuelve a la lista
    const { data: vuelta } = await supabase.from('fuentes_eventos').update({ eliminada_en: null, activo: true, municipio_id: Number($('nuevoPueblo').value) || null }).eq('usuario', usuario).not('eliminada_en', 'is', null).select('id');
    if (!vuelta?.length) { toast('Esa cuenta ya está en la lista.', false); return; }
  } else if (error) { toast(`No se pudo: ${error.message}`, false); return; }
  $('nuevoUsuario').value = '';
  toast(`@${usuario} añadida. Dale a "Revisar" para probarla.`);
  await cargar();
});

const { data: m } = await supabase.from('Municipios').select('id,nombre').order('nombre');
municipios = m || [];
$('nuevoPueblo').innerHTML = '<option value="">Ninguno en particular</option>' + municipios.map((x) => `<option value="${x.id}">${esc(x.nombre)}</option>`).join('');
await cargar();
