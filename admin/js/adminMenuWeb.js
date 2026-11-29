// Admin: enlace del menú en la web del comercio (tabla comercio_menu_web).
import { supabase, idComercio } from '../shared/supabaseClient.js';

const $ = (id) => document.getElementById(id);
const id = Number(idComercio);
const estado = (txt, error = false) => { const el = $('estadoMenuWeb'); if (el) { el.textContent = txt; el.className = `text-xs ${error ? 'text-red-600' : 'text-gray-600'}`; } };
const valida = (u) => { if (!u) return ''; try { const x = new URL(u); return x.protocol === 'https:' ? x.href : null; } catch { return null; } };

async function cargar() {
  if (!Number.isFinite(id) || id <= 0 || !$('bloqueMenuWeb')) return;
  const { data, error } = await supabase.from('comercio_menu_web').select('*').eq('comercio_id', id).maybeSingle();
  if (error) return estado('No se pudo cargar el menú web.', true);
  if (!data) return estado('Sin menú web.');
  $('menuWebUrl').value = data.url || '';
  $('menuWebOrdenar').value = data.ordenar_url || '';
  $('menuWebModo').value = data.modo || 'findixi';
  $('menuWebImportar').checked = data.importar !== false;
  const cuando = data.actualizado ? new Date(data.actualizado).toLocaleString('es-PR') : 'todavía no';
  estado(`Última copia: ${cuando}${data.estado ? ` · ${data.estado}` : ''}${data.productos != null ? ` · ${data.productos} platos` : ''}`);
}

async function guardar() {
  const url = valida($('menuWebUrl').value.trim());
  const ordenar = valida($('menuWebOrdenar').value.trim());
  if (!url) return estado('Escribe un enlace válido que empiece con https://', true);
  if (ordenar === null) return estado('El enlace para ordenar debe empezar con https://', true);
  const fila = { comercio_id: id, url, ordenar_url: ordenar || null, modo: $('menuWebModo').value, importar: $('menuWebImportar').checked };
  const { error } = await supabase.from('comercio_menu_web').upsert(fila, { onConflict: 'comercio_id' });
  if (error) return estado(`No se pudo guardar: ${error.message}`, true);
  if (fila.importar) {
    estado('Guardado. Copiando el menú…');
    await copiarAhora();
  } else {
    estado('Guardado.');
  }
}

function endpoints() {
  const base = String(window.FINDIXI_FUNCTIONS_BASE_URL || '').trim().replace(/\/+$/, '');
  const host = location.hostname;
  const urls = [];
  if (base) urls.push(`${base}/.netlify/functions/menu-web-copiar`);
  if (['localhost', '127.0.0.1'].includes(host) && location.port !== '8888') urls.push('http://localhost:8888/.netlify/functions/menu-web-copiar');
  urls.push('/.netlify/functions/menu-web-copiar');
  if (host !== 'test.findixi.com') urls.push('https://test.findixi.com/.netlify/functions/menu-web-copiar');
  return [...new Set(urls)];
}

const MOTIVOS = {
  tiene_menu_findixi: 'No se copió: este comercio tiene un menú creado a mano en Findixi.',
  sin_platos: 'No se copió: la web no devolvió platos.',
};

async function copiarAhora() {
  const btn = $('btnCopiarMenuWeb');
  if (btn) btn.disabled = true;
  try {
    const { data } = await supabase.auth.getSession();
    const token = data?.session?.access_token;
    if (!token) return estado('Inicia sesión de nuevo para copiar el menú.', true);
    let ultimo = 'No se pudo conectar con el servidor.';
    for (const url of endpoints()) {
      try {
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ comercio_id: id }) });
        const json = await res.json().catch(() => ({}));
        if (res.status === 404 && !json?.error) continue;
        if (json?.ok) {
          estado(`Menú copiado: ${json.platos} platos (${json.nuevos} nuevos, ${json.actualizados} actualizados, ${json.desactivados} desactivados).`);
          return;
        }
        ultimo = MOTIVOS[json?.motivo] || json?.error || `Error ${res.status}`;
        break;
      } catch (e) { ultimo = e.message; }
    }
    estado(ultimo, true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

$('btnGuardarMenuWeb')?.addEventListener('click', guardar);
$('btnCopiarMenuWeb')?.addEventListener('click', copiarAhora);
cargar();
