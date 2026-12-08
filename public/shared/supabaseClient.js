import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.50.0/+esm';

const hasProcessEnv = typeof process !== 'undefined' && typeof process.env !== 'undefined';
const browserEnv = typeof window !== 'undefined' ? (window.__ENV__ || window.ENV || {}) : {};
const FALLBACK_URL = 'https://zgjaxanqfkweslkxtayt.supabase.co';
const FALLBACK_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpnamF4YW5xZmt3ZXNsa3h0YXl0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NDcyNzk3NjgsImV4cCI6MjA2Mjg1NTc2OH0.Abif2Fu2uHyby--t_TAacEbjG8jCxmgsCbLx6AinT6c';

function normalizeBaseUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    return new URL(raw).origin.replace(/\/+$/, '');
  } catch (_error) {
    return '';
  }
}

function readFirstEnv(keys = []) {
  for (const key of keys) {
    const browserValue = browserEnv[key];
    if (typeof browserValue === 'string' && browserValue.trim()) return browserValue.trim();
  }

  if (hasProcessEnv) {
    for (const key of keys) {
      const processValue = process.env[key];
      if (typeof processValue === 'string' && processValue.trim()) return processValue.trim();
    }
  }

  return '';
}

function readFirstLocalStorage(keys = []) {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return '';
  for (const key of keys) {
    const storageValue = localStorage.getItem(key);
    if (typeof storageValue === 'string' && storageValue.trim()) return storageValue.trim();
  }
  return '';
}

function isLocalHostRuntime() {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function isLikelyNetlifyDevRuntime() {
  if (typeof window === 'undefined') return false;
  const port = String(window.location.port || '');
  return port === '8888' || port === '8889';
}

async function fetchRuntimeSupabaseConfig() {
  if (typeof window === 'undefined' || typeof fetch !== 'function') {
    return { url: '', key: '' };
  }

  if (isLocalHostRuntime() && !isLikelyNetlifyDevRuntime()) {
    const localUrl = normalizeBaseUrl(
      readFirstLocalStorage(['SUPABASE_URL', 'FINDIXI_SUPABASE_URL', 'VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL'])
    );
    const localKey = readFirstLocalStorage([
      'SUPABASE_ANON_KEY',
      'SUPABASE_KEY',
      'FINDIXI_SUPABASE_ANON_KEY',
      'VITE_SUPABASE_ANON_KEY',
      'NEXT_PUBLIC_SUPABASE_ANON_KEY',
    ]);
    return { url: localUrl, key: localKey };
  }

  const endpoints = ['/.netlify/functions/supabase-browser-config', '/api/supabase-browser-config'];

  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });

      if (!response.ok) continue;
      const payload = await response.json();
      const url = normalizeBaseUrl(payload?.supabaseUrl || payload?.url || '');
      const key = String(payload?.supabaseAnonKey || payload?.anonKey || '').trim();
      if (url && key) return { url, key };
    } catch (_error) {
      // Intentar siguiente endpoint.
    }
  }

  return { url: '', key: '' };
}

function readLocalRuntimeConfig() {
  if (!isLocalHostRuntime() || isLikelyNetlifyDevRuntime()) {
    return { url: '', key: '' };
  }

  const url = normalizeBaseUrl(
    readFirstLocalStorage(['SUPABASE_URL', 'FINDIXI_SUPABASE_URL', 'VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL'])
  );
  const key = readFirstLocalStorage([
    'SUPABASE_ANON_KEY',
    'SUPABASE_KEY',
    'FINDIXI_SUPABASE_ANON_KEY',
    'VITE_SUPABASE_ANON_KEY',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  ]);

  return { url, key };
}

const envUrl = normalizeBaseUrl(
  readFirstEnv([
    'SUPABASE_URL',
    'FINDIXI_SUPABASE_URL',
    'VITE_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_URL',
  ])
);

const envKey = readFirstEnv([
  'SUPABASE_ANON_KEY',
  'SUPABASE_KEY',
  'FINDIXI_SUPABASE_ANON_KEY',
  'VITE_SUPABASE_ANON_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
]);

const localRuntimeConfig = readLocalRuntimeConfig();

export let SUPABASE_URL = envUrl || localRuntimeConfig.url || FALLBACK_URL;
export let SUPABASE_ANON_KEY = envKey || localRuntimeConfig.key || FALLBACK_KEY;

// Si el celular pierde la conexión un momento (señal débil), las lecturas se reintentan solas
// antes de dar error. Solo GET/HEAD: guardar o borrar nunca se repite.
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function fetchConReintento(input, init = {}) {
  const metodo = String(init?.method || (input && input.method) || 'GET').toUpperCase();
  const reintentable = metodo === 'GET' || metodo === 'HEAD';
  for (let intento = 0; ; intento++) {
    try {
      return await fetch(input, init);
    } catch (err) {
      if (!reintentable || intento >= 2 || err?.name === 'AbortError') throw err;
      await esperar(700 * (intento + 1));
    }
  }
}
const opcionesCliente = { global: { fetch: fetchConReintento } };

// Fotos de Supabase que fallan por la señal: se vuelven a pedir una vez
if (typeof document !== 'undefined') {
  document.addEventListener('error', (ev) => {
    const img = ev.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.reintento) return;
    const src = img.currentSrc || img.src || '';
    if (!/supabase\.co\/storage|\/\.netlify\/images/.test(src)) return;
    img.dataset.reintento = '1';
    setTimeout(() => {
      if (img.src !== src) return; // otro código ya puso otra foto
      img.src = src + (src.includes('?') ? '&' : '?') + 'r=1';
    }, 1500);
  }, true);
}

export let supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, opcionesCliente);

const hasLocalRuntimeConfig = Boolean(localRuntimeConfig.url && localRuntimeConfig.key);
const shouldTryRuntimeFetch =
  typeof window !== 'undefined' &&
  typeof fetch === 'function' &&
  (!envUrl || !envKey) &&
  !hasLocalRuntimeConfig;

if (shouldTryRuntimeFetch) {
  fetchRuntimeSupabaseConfig()
    .then((runtimeConfig) => {
      const hasRuntimeConfig = Boolean(runtimeConfig.url && runtimeConfig.key);
      if (!hasRuntimeConfig) {
        if (typeof console !== 'undefined') {
          console.warn(
            '[Findixi] Usando fallback de Supabase. Para override: window.__ENV__ o /.netlify/functions/supabase-browser-config.'
          );
        }
        return;
      }

      if (runtimeConfig.url === SUPABASE_URL && runtimeConfig.key === SUPABASE_ANON_KEY) return;

      SUPABASE_URL = runtimeConfig.url;
      SUPABASE_ANON_KEY = runtimeConfig.key;
      supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, opcionesCliente);
    })
    .catch(() => {
      if (typeof console !== 'undefined') {
        console.warn(
          '[Findixi] Usando fallback de Supabase. Para override: window.__ENV__ o /.netlify/functions/supabase-browser-config.'
        );
      }
    });
}
