// Reclamos de negocios: ver documentos (Registro de Comerciante + identificación) y aprobar o rechazar.
import { supabase } from '../shared/supabaseClient.js';

const API = (() => {
  if (['localhost', '127.0.0.1'].includes(location.hostname)) return 'http://localhost:8888/.netlify/functions/reclamo-comercio';
  return 'https://test.findixi.com/.netlify/functions/reclamo-comercio';
})();
const $ = (id) => document.getElementById(id);
let reclamos = [];

const ETIQUETA = {
  provisional: ['Provisional', 'bg-orange-100 text-orange-800'],
  en_revision: ['Registro subido · revisar', 'bg-sky-100 text-sky-800'],
  pendiente_revision: ['Sin teléfono · revisar documentos', 'bg-amber-100 text-amber-900'],
  aprobado: ['Aprobado', 'bg-emerald-100 text-emerald-800'],
  rechazado: ['Rechazado', 'bg-red-100 text-red-700'],
  vencido: ['Venció (14 días)', 'bg-slate-200 text-slate-700'],
  cancelado: ['Cancelado', 'bg-slate-200 text-slate-700'],
};
const METODO = { telefono_sms: 'Código por texto', telefono_llamada: 'Código por llamada', documento: 'Documentos (plan B)' };

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fecha = (v) => (v ? new Date(v).toLocaleString('es-PR', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

function aviso(msg, tipo = 'ok') {
  const el = $('reclamosFeedback');
  el.textContent = msg || '';
  el.className = `text-sm rounded-xl px-4 py-3 ${tipo === 'error' ? 'bg-red-50 border border-red-200 text-red-700' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'}`;
  el.classList.toggle('hidden', !msg);
}

async function api(accion, extra = {}) {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) return { ok: false, error: 'Entra como admin.' };
  const r = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ accion, ...extra }),
  });
  return r.json().catch(() => ({ ok: false, error: 'No se pudo conectar.' }));
}

function pintar() {
  const filtro = $('filtroReclamos').value;
  const lista = reclamos.filter((r) => {
    if (filtro === 'revisar') return ['en_revision', 'pendiente_revision'].includes(r.estado);
    if (filtro === 'provisional') return r.estado === 'provisional';
    return true;
  });
  const porRevisar = reclamos.filter((r) => ['en_revision', 'pendiente_revision'].includes(r.estado)).length;
  $('reclamosCount').textContent = String(porRevisar);
  if (!lista.length) {
    $('reclamosList').innerHTML = '<p class="text-sm text-gray-500 bg-white border border-gray-100 rounded-2xl p-4">No hay reclamos aquí.</p>';
    return;
  }
  $('reclamosList').innerHTML = lista.map((r) => {
    const [txt, color] = ETIQUETA[r.estado] || [r.estado, 'bg-slate-100'];
    const c = r.comercio || {};
    const u = r.usuario || {};
    const decidir = ['provisional', 'en_revision', 'pendiente_revision'].includes(r.estado);
    return `
      <article class="bg-white border border-gray-100 rounded-2xl shadow-sm p-4 space-y-3" data-id="${r.id}">
        <div class="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <p class="text-base font-semibold text-gray-900">${esc(c.nombre || `Comercio #${r.idComercio}`)} <span class="text-gray-400 font-normal">#${r.idComercio}</span></p>
            <p class="text-sm text-gray-600">${esc(c.municipio || '')}${c.telefono ? ` · ${esc(c.telefono)}` : ''}</p>
          </div>
          <span class="text-xs px-2.5 py-1 rounded-full ${color}">${txt}</span>
        </div>
        <div class="grid sm:grid-cols-2 gap-2 text-sm text-gray-700">
          <p><b class="font-semibold">Persona:</b> ${esc([u.nombre, u.apellido].filter(Boolean).join(' ') || '—')}</p>
          <p><b class="font-semibold">Email:</b> ${esc(u.email || '—')}</p>
          <p><b class="font-semibold">Cómo verificó:</b> ${METODO[r.metodo] || esc(r.metodo)}${r.telefono_verificado ? ` (${esc(r.telefono_verificado)})` : ''}</p>
          <p><b class="font-semibold">Fecha:</b> ${fecha(r.created_at)}${r.estado === 'provisional' && r.dias_restantes != null ? ` · quedan ${r.dias_restantes} días` : ''}</p>
          ${r.nota ? `<p class="sm:col-span-2"><b class="font-semibold">Nota:</b> ${esc(r.nota)}</p>` : ''}
          ${r.nota_revision ? `<p class="sm:col-span-2"><b class="font-semibold">Nota de revisión:</b> ${esc(r.nota_revision)}</p>` : ''}
        </div>
        <div class="flex flex-wrap gap-2">
          ${r.registro_subido ? '<button type="button" data-doc="registro" class="px-3 py-1.5 rounded-lg border text-sm"><i class="fa-regular fa-file-lines mr-1"></i>Ver Registro de Comerciante</button>' : '<span class="text-sm text-gray-500">Sin Registro todavía</span>'}
          ${r.identificacion_subida ? '<button type="button" data-doc="identificacion" class="px-3 py-1.5 rounded-lg border text-sm"><i class="fa-regular fa-id-card mr-1"></i>Ver identificación</button>' : ''}
        </div>
        ${decidir ? `
        <div class="flex flex-wrap items-center gap-2 pt-1 border-t border-gray-100">
          <input type="text" class="nota flex-1 min-w-[200px] border rounded-lg px-3 py-2 text-sm" placeholder="Nota (opcional, ej: el nombre no coincide)" aria-label="Nota de revisión">
          <button type="button" data-decision="aprobar" class="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-semibold">Aprobar dueño</button>
          <button type="button" data-decision="rechazar" class="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-semibold">Rechazar</button>
        </div>` : ''}
      </article>`;
  }).join('');
}

async function cargar() {
  $('reclamosList').innerHTML = '<p class="text-sm text-gray-500">Cargando reclamos…</p>';
  const r = await api('admin_listar');
  if (!r.ok) {
    $('reclamosList').innerHTML = '';
    aviso(r.error || 'No se pudieron cargar los reclamos.', 'error');
    return;
  }
  reclamos = r.reclamos || [];
  pintar();
}

$('filtroReclamos').addEventListener('change', pintar);
$('reclamosList').addEventListener('click', async (e) => {
  const card = e.target.closest('article[data-id]');
  if (!card) return;
  const idReclamo = Number(card.dataset.id);
  const doc = e.target.closest('[data-doc]');
  if (doc) {
    const ventana = window.open('', '_blank');
    const r = await api('admin_ver_documento', { idReclamo, tipo: doc.dataset.doc });
    if (r.ok && ventana) ventana.location.href = r.url;
    else { ventana?.close(); aviso(r.error || 'No se pudo abrir el documento.', 'error'); }
    return;
  }
  const btn = e.target.closest('[data-decision]');
  if (!btn) return;
  const aprobar = btn.dataset.decision === 'aprobar';
  const rec = reclamos.find((x) => x.id === idReclamo);
  const nombre = rec?.comercio?.nombre || 'este negocio';
  const ok = aprobar
    ? window.confirm(`¿Aprobar a esta persona como dueña de ${nombre}?`)
    : window.confirm(`¿Rechazar este reclamo de ${nombre}? Si tenía acceso, se le quita (la información del negocio no se borra).`);
  if (!ok) return;
  card.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  const r = await api('admin_decidir', { idReclamo, decision: aprobar ? 'aprobar' : 'rechazar', nota: card.querySelector('.nota')?.value || '' });
  if (!r.ok) {
    aviso(r.error || 'No se pudo guardar.', 'error');
    card.querySelectorAll('button').forEach((b) => { b.disabled = false; });
    return;
  }
  aviso(aprobar ? `Listo: ${nombre} ya tiene dueño aprobado.` : `Reclamo de ${nombre} rechazado.`);
  cargar();
});

cargar();
