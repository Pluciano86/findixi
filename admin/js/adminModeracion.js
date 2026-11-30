import { supabase } from '../shared/supabaseClient.js';

const filtroEstado = document.getElementById('filtroEstado');
const filtroTipo = document.getElementById('filtroTipo');
const btnRefrescar = document.getElementById('btnRefrescarModeracion');
const feedback = document.getElementById('moderacionFeedback');
const solicitudesList = document.getElementById('solicitudesList');
const disputasList = document.getElementById('disputasList');
const solicitudesCount = document.getElementById('solicitudesCount');
const disputasCount = document.getElementById('disputasCount');
const solicitudesSection = document.getElementById('solicitudesSection');
const disputasSection = document.getElementById('disputasSection');

let currentUserId = null;
let loading = false;

function showFeedback(type, message) {
  if (!feedback) return;
  const tones = {
    success: 'bg-emerald-50 border border-emerald-200 text-emerald-800',
    warning: 'bg-amber-50 border border-amber-200 text-amber-800',
    error: 'bg-red-50 border border-red-200 text-red-700',
    info: 'bg-sky-50 border border-sky-200 text-sky-800',
  };
  feedback.className = `text-sm rounded-xl px-4 py-3 ${tones[type] || tones.info}`;
  feedback.textContent = message;
  feedback.classList.remove('hidden');
}

function clearFeedback() {
  if (!feedback) return;
  feedback.classList.add('hidden');
  feedback.textContent = '';
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return '—';
  return d.toLocaleString('es-PR', { dateStyle: 'medium', timeStyle: 'short' });
}

function escapeHtml(value) {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function prettyJson(value) {
  try {
    return JSON.stringify(value || {}, null, 2);
  } catch {
    return '{}';
  }
}

async function cargarUsuario() {
  try {
    const {
      data: { user } = {},
    } = await supabase.auth.getUser();
    currentUserId = user?.id || null;
  } catch {
    currentUserId = null;
  }
}

function buildEstadoBadge(estado) {
  const value = String(estado || 'pendiente').toLowerCase();
  const tone = {
    pendiente: 'bg-amber-100 text-amber-700',
    aprobada: 'bg-emerald-100 text-emerald-700',
    rechazada: 'bg-red-100 text-red-700',
    cancelada: 'bg-gray-200 text-gray-700',
  };
  return `<span class="text-xs px-2 py-0.5 rounded-full ${tone[value] || tone.pendiente}">${escapeHtml(value)}</span>`;
}

function setLoadingState(isLoading) {
  loading = isLoading;
  btnRefrescar.disabled = isLoading;
  btnRefrescar.classList.toggle('opacity-60', isLoading);
  btnRefrescar.textContent = isLoading ? 'Cargando...' : 'Refrescar';
}

async function fetchComerciosByIds(ids = []) {
  const unicos = Array.from(new Set((ids || []).map((x) => Number(x)).filter((x) => Number.isFinite(x))));
  if (!unicos.length) return new Map();

  const { data, error } = await supabase
    .from('Comercios')
    .select('id, nombre, telefono, direccion, logo')
    .in('id', unicos);
  if (error) throw error;

  const map = new Map();
  (data || []).forEach((row) => map.set(Number(row.id), row));
  return map;
}

async function cargarSolicitudes(estado) {
  if (!solicitudesList) return [];
  let query = supabase
    .from('solicitudes_cambio_comercio')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(150);

  if (estado && estado !== 'all') {
    query = query.eq('estado', estado);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function cargarDisputas(estado) {
  if (!disputasList) return [];
  let query = supabase
    .from('disputas_comercio')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(150);

  if (estado && estado !== 'all') {
    query = query.eq('estado', estado);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

function mostrarValor(valor, clases) {
  const v = { ...(valor || {}) };
  Object.keys(v).forEach((k) => { if (/^s0\d$/i.test(k) || ['ai', 'original', 'nombre_archivo', 'acomodado', 'fondo', 'color', 'apelacion_de'].includes(k)) delete v[k]; });
  const claves = Object.keys(v);
  const esImagen = (x) => typeof x === 'string' && /^https?:\/\/.+\.(png|jpe?g|webp|gif|avif|svg)(\?.*)?$/i.test(x);
  if (claves.length && claves.every((k) => esImagen(v[k]) || v[k] == null)) {
    return claves.map((k) => k === 'logo'
      ? `<div class="flex flex-col items-center gap-2 rounded-lg border ${clases} p-4"><div class="w-36 h-36 rounded-full overflow-hidden bg-white shadow-[0px_-12px_18px_-7px_rgba(0,0,0,0.3)] ring-1 ring-black/5 flex items-center justify-center">${v[k]
          ? `<a href="${escapeHtml(v[k])}" target="_blank" rel="noopener" class="block w-full h-full"><img src="${escapeHtml(v[k])}" alt="logo" class="w-full h-full object-contain"></a>`
          : '<span class="text-sm text-gray-400">Sin logo</span>'}</div>${v[k] ? `<a href="${escapeHtml(v[k])}" target="_blank" rel="noopener" class="text-xs text-sky-700 underline">Ver imagen completa</a>` : ''}</div>`
      : v[k]
      ? `<a href="${escapeHtml(v[k])}" target="_blank" rel="noopener" class="block rounded-lg border ${clases} p-2"><img src="${escapeHtml(v[k])}" alt="${escapeHtml(k)}" class="max-h-48 mx-auto object-contain"></a>`
      : `<div class="rounded-lg border ${clases} p-4 text-sm text-gray-500 text-center">Sin ${escapeHtml(k)}</div>`).join('');
  }
  delete v.motivo; // el motivo del dueño sale aparte
  const caja = (html) => `<div class="rounded-lg border ${clases} p-3">${html}</div>`;
  // Nombre: el texto grande
  if ('nombre' in v && Object.keys(v).every((k) => ['nombre'].includes(k))) {
    return caja(`<p class="text-lg font-semibold text-gray-900 break-words">${escapeHtml(v.nombre || '—')}</p>`);
  }
  // Ubicación: coordenadas con enlace al mapa
  if ('latitud' in v || 'longitud' in v) {
    const lat = Number(v.latitud), lon = Number(v.longitud);
    const hay = Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon);
    return caja(`${hay ? `<p class="text-sm text-gray-900">${lat.toFixed(5)}, ${lon.toFixed(5)}</p>
      <a href="https://www.google.com/maps?q=${lat},${lon}" target="_blank" rel="noopener" class="text-xs text-sky-700 underline">Ver en el mapa</a>` : '<p class="text-sm text-gray-500">Sin coordenadas</p>'}
      ${v.enlace ? `<p class="text-xs text-gray-600 mt-1 break-all">Enlace que mandó: <a href="${escapeHtml(v.enlace)}" target="_blank" rel="noopener" class="text-sky-700 underline">${escapeHtml(v.enlace)}</a></p>` : ''}`);
  }
  // Cualquier otra cosa: etiqueta y valor (nunca el JSON crudo)
  const claves2 = Object.keys(v);
  if (!claves2.length) return caja('<p class="text-sm text-gray-500">—</p>');
  const bonito = (k) => k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const valorTxt = (x) => (x == null || x === '' ? '—' : typeof x === 'object' ? Object.entries(x).map(([a, b]) => `${bonito(a)}: ${typeof b === 'object' ? JSON.stringify(b) : b}`).join(' · ') : String(x));
  return caja(`<dl class="space-y-1">${claves2.map((k) => `<div><dt class="text-xs text-gray-500">${escapeHtml(bonito(k))}</dt><dd class="text-sm text-gray-900 break-words">${escapeHtml(valorTxt(v[k]))}</dd></div>`).join('')}</dl>`);
}

const NOMBRE_CAMPO = { logo: 'Logo', galeria: 'Foto de galería', nombre: 'Nombre', coordenadas: 'Ubicación', verificacion_contacto_social: 'Verificación de contacto' };

function notaAI(req) {
  const ai = req.valor_solicitado?.ai;
  if (!ai) return '';
  if (ai.aprobado) return '<p class="text-sm mt-3 rounded-lg bg-emerald-50 text-emerald-800 px-3 py-2"><span class="font-semibold">Aprobado por la AI</span> · ya está puesto en el negocio</p>';
  const razones = (ai.razones || []).map((r) => `<li>${escapeHtml(r)}</li>`).join('');
  const titulo = req.estado === 'pendiente' ? 'Apelación · la AI lo rechazó' : 'Rechazado por la AI';
  return `<div class="text-sm mt-3 rounded-lg bg-red-50 text-red-900 px-3 py-2"><p class="font-semibold">${titulo}:</p><ul class="list-disc pl-5">${razones}</ul></div>`;
}

function renderSolicitudes(items = [], comercioMap = new Map()) {
  if (!solicitudesList) return;
  solicitudesCount.textContent = String(items.length);
  if (!items.length) {
    solicitudesList.innerHTML = '<p class="text-sm text-gray-500">No hay solicitudes para este filtro.</p>';
    return;
  }

  solicitudesList.innerHTML = items
    .map((req) => {
      const comercio = comercioMap.get(Number(req.idComercio)) || {};
      const puedeResolver = String(req.estado || '') === 'pendiente';
      return `
        <article class="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p class="text-sm font-semibold text-gray-900">${escapeHtml(comercio.nombre || req.nombre_comercio || 'Comercio')}</p>
              <p class="text-xs text-gray-500">ID comercio: ${escapeHtml(req.idComercio)} · ${escapeHtml(NOMBRE_CAMPO[req.campo] || req.campo)}</p>
            </div>
            ${buildEstadoBadge(req.estado)}
          </div>

          ${req.campo === 'galeria'
            ? `<div class="mt-3"><p class="text-xs font-semibold text-gray-600 mb-1">Foto que quiere subir</p>${mostrarValor(req.valor_solicitado, 'bg-sky-50 border-sky-100')}</div>`
            : `<div class="grid md:grid-cols-2 gap-3 mt-3">
            <div>
              <p class="text-xs font-semibold text-gray-600 mb-1">${req.estado === 'aprobada' ? 'Antes' : 'Ahora'}</p>
              ${mostrarValor(req.valor_actual, 'bg-gray-50 border-gray-200')}
            </div>
            <div>
              <p class="text-xs font-semibold text-gray-600 mb-1">${req.estado === 'aprobada' ? 'Nuevo' : 'Lo que pide'}</p>
              ${mostrarValor(req.valor_solicitado, 'bg-sky-50 border-sky-100')}
            </div>
          </div>`}

          ${notaAI(req)}
          ${req.motivo ? `<p class="text-sm text-gray-700 mt-2 rounded-lg bg-sky-50 px-3 py-2"><span class="font-semibold">El dueño dice:</span> ${escapeHtml(req.motivo)}</p>` : ''}
          ${req.nota_revision && req.nota_revision !== 'AI' ? `<p class="text-xs text-gray-500 mt-2">Nota: ${escapeHtml(req.nota_revision)}</p>` : ''}
          <p class="text-xs text-gray-500 mt-1">Creada: ${escapeHtml(formatDate(req.created_at))}</p>

          ${
            puedeResolver
              ? `<div class="flex gap-2 mt-3">
                   <button data-action="aprobar-solicitud" data-id="${escapeHtml(req.id)}" class="px-3 py-2 text-sm rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">Aprobar</button>
                   <button data-action="rechazar-solicitud" data-id="${escapeHtml(req.id)}" class="px-3 py-2 text-sm rounded-lg bg-red-600 text-white hover:bg-red-700">Rechazar</button>
                 </div>`
              : `<div class="flex items-center gap-3 mt-2"><p class="text-xs text-gray-500">Revisada: ${escapeHtml(formatDate(req.revisado_en))}</p>${req.estado === 'aprobada' && req.campo === 'logo' && req.nota_revision === 'AI' ? `<button data-action="quitar-logo" data-id="${escapeHtml(req.id)}" class="px-3 py-1.5 text-xs rounded-lg border border-red-300 text-red-700 hover:bg-red-50">Quitar este logo</button>` : ''}</div>`
          }
        </article>
      `;
    })
    .join('');
}

function renderDisputas(items = [], comercioMap = new Map()) {
  if (!disputasList) return;
  disputasCount.textContent = String(items.length);
  if (!items.length) {
    disputasList.innerHTML = '<p class="text-sm text-gray-500">No hay disputas para este filtro.</p>';
    return;
  }

  disputasList.innerHTML = items
    .map((item) => {
      const comercio = comercioMap.get(Number(item.idComercio)) || {};
      const puedeResolver = String(item.estado || '') === 'pendiente';
      return `
        <article class="bg-white border border-gray-200 rounded-xl p-4 shadow-sm">
          <div class="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <p class="text-sm font-semibold text-gray-900">${escapeHtml(comercio.nombre || item.nombre_comercio || 'Comercio')}</p>
              <p class="text-xs text-gray-500">ID comercio: ${escapeHtml(item.idComercio)} · Solicitante: ${escapeHtml(item.contacto_nombre || '—')}</p>
            </div>
            ${buildEstadoBadge(item.estado)}
          </div>

          <p class="text-sm text-gray-700 mt-2"><span class="font-semibold">Email:</span> ${escapeHtml(item.contacto_email || '—')}</p>
          <p class="text-sm text-gray-700"><span class="font-semibold">Teléfono:</span> ${escapeHtml(item.contacto_telefono || '—')}</p>
          <p class="text-sm text-gray-700 mt-1"><span class="font-semibold">Mensaje:</span> ${escapeHtml(item.mensaje || '—')}</p>
          <p class="text-xs text-gray-500 mt-2">Creada: ${escapeHtml(formatDate(item.created_at))}</p>

          <div class="flex flex-wrap gap-2 mt-3">
            <a href="./editarComercio.html?id=${escapeHtml(item.idComercio)}" class="px-3 py-2 text-sm rounded-lg bg-slate-100 text-slate-800 hover:bg-slate-200">
              Ver comercio
            </a>
            ${
              puedeResolver
                ? `
                  <button data-action="aprobar-disputa" data-id="${escapeHtml(item.id)}" class="px-3 py-2 text-sm rounded-lg bg-emerald-600 text-white hover:bg-emerald-700">Aprobar reclamo</button>
                  <button data-action="rechazar-disputa" data-id="${escapeHtml(item.id)}" class="px-3 py-2 text-sm rounded-lg bg-red-600 text-white hover:bg-red-700">Rechazar</button>
                `
                : `<span class="text-xs text-gray-500 self-center">Revisada: ${escapeHtml(formatDate(item.revisado_en))}</span>`
            }
          </div>
        </article>
      `;
    })
    .join('');
}

async function refreshData() {
  if (loading) return;
  clearFeedback();
  setLoadingState(true);
  try {
    const estado = filtroEstado?.value || 'pendiente';
    const tipo = filtroTipo?.value || 'solicitudes';
    const showSolicitudes = tipo === 'solicitudes' || tipo === 'all';
    const showDisputas = tipo === 'disputas' || tipo === 'all';

    solicitudesSection?.classList.toggle('hidden', !showSolicitudes);
    disputasSection?.classList.toggle('hidden', !showDisputas);

    const [solicitudes, disputas] = await Promise.all([
      showSolicitudes ? cargarSolicitudes(estado) : Promise.resolve([]),
      showDisputas ? cargarDisputas(estado) : Promise.resolve([]),
    ]);

    const idsComercio = [
      ...solicitudes.map((x) => x.idComercio),
      ...disputas.map((x) => x.idComercio),
    ];
    const comercioMap = await fetchComerciosByIds(idsComercio);

    renderSolicitudes(solicitudes, comercioMap);
    renderDisputas(disputas, comercioMap);
  } catch (error) {
    console.error('Error cargando moderación:', error);
    showFeedback('error', 'No se pudo cargar la moderación. Verifica permisos y tablas.');
  } finally {
    setLoadingState(false);
  }
}

const API_IMAGEN = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:8888/.netlify/functions/imagen-revisar'
  : 'https://test.findixi.com/.netlify/functions/imagen-revisar';

async function llamarServidor(datos) {
  const { data: { session } } = await supabase.auth.getSession();
  const r = await fetch(API_IMAGEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token || ''}` },
    body: JSON.stringify(datos),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.ok === false) throw new Error(d.error || `Error ${r.status}`);
  return d;
}

async function resolverSolicitud(id, decision) {
  const nota = prompt(`Nota de revisión (${decision}):`, '');
  if (nota === null) throw new Error('cancelado');
  await llamarServidor({ accion: 'admin_resolver', id, decision, nota });
}

async function resolverDisputa(id, decision) {
  const nota = prompt(`Nota de revisión (${decision}):`, '') || null;
  const { error } = await supabase.rpc('fn_admin_resolver_disputa_comercio', {
    p_disputa_id: id,
    p_decision: decision,
    p_revisado_por: currentUserId,
    p_nota_revision: nota,
  });
  if (error) throw error;
}

async function handleActionClick(event) {
  const button = event.target.closest('[data-action]');
  if (!button) return;

  const action = button.getAttribute('data-action');
  const id = button.getAttribute('data-id');
  if (!action || !id) return;

  button.disabled = true;
  try {
    if (action === 'aprobar-solicitud') {
      await resolverSolicitud(id, 'aprobada');
      showFeedback('success', 'Solicitud aprobada y aplicada al comercio.');
    } else if (action === 'rechazar-solicitud') {
      await resolverSolicitud(id, 'rechazada');
      showFeedback('warning', 'Solicitud rechazada.');
    } else if (action === 'quitar-logo') {
      if (!confirm('¿Quitar este logo y volver al que tenía antes?')) return;
      await llamarServidor({ accion: 'admin_quitar', id });
      showFeedback('warning', 'Logo quitado. El negocio volvió a su logo anterior.');
    } else if (action === 'aprobar-disputa') {
      await resolverDisputa(id, 'aprobada');
      showFeedback('success', 'Disputa aprobada y comercio actualizado.');
    } else if (action === 'rechazar-disputa') {
      await resolverDisputa(id, 'rechazada');
      showFeedback('warning', 'Disputa rechazada.');
    }
    await refreshData();
  } catch (error) {
    if (error?.message === 'cancelado') return;
    console.error('Error resolviendo acción:', error);
    showFeedback('error', `No se pudo completar la acción: ${error?.message || 'error desconocido'}`);
  } finally {
    button.disabled = false;
  }
}

function wireEvents() {
  btnRefrescar?.addEventListener('click', refreshData);
  filtroEstado?.addEventListener('change', refreshData);
  filtroTipo?.addEventListener('change', refreshData);
  solicitudesList?.addEventListener('click', handleActionClick);
  disputasList?.addEventListener('click', handleActionClick);
}

async function init() {
  await cargarUsuario();
  wireEvents();
  await refreshData();
}

init();
