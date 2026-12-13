// Traducción de la ficha de una playa (port de public/shared/playaI18n.js).
// Usa la función de Netlify playa-traduccion del sitio web; se guarda en memoria.
import { DEFAULT_APP_BASE_URLS } from '@findixi/shared';

import type { FichaCampos } from './components/FichaPlayaCard';

const ENDPOINT = `${DEFAULT_APP_BASE_URLS.public}/.netlify/functions/playa-traduccion`;
const cachePlayas = new Map<string, FichaCampos>();

const normalizeLang = (lang: string | null | undefined) => (lang || 'es').toLowerCase().split('-')[0];

export async function getPlayaI18n(idPlaya: number, lang: string | null | undefined): Promise<FichaCampos | null> {
  const normLang = normalizeLang(lang);
  if (normLang === 'es' || idPlaya == null) return null;

  const cacheKey = `${idPlaya}:${normLang}`;
  const guardado = cachePlayas.get(cacheKey);
  if (guardado) return guardado;

  try {
    const resp = await fetch(`${ENDPOINT}?id=${encodeURIComponent(String(idPlaya))}&lang=${encodeURIComponent(normLang)}`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = (await resp.json()) as { ok?: boolean; error?: string; data?: FichaCampos };
    if (!json?.ok) throw new Error(json?.error || 'Traducción de playa fallida');
    const data = json.data || {};
    cachePlayas.set(cacheKey, data);
    return data;
  } catch (e) {
    console.warn('getPlayaI18n falló, se usa el español', e);
    return null;
  }
}
