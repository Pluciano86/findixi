// Traducción de la ficha de una playa (descripción, cómo llegar y datos de la ficha)
// vía la función de Netlify playa-traduccion. Se guarda en memoria mientras la página está abierta.
const ENDPOINT = "/.netlify/functions/playa-traduccion";
const cachePlayas = new Map(); // key: `${idPlaya}:${lang}`

const normalizeLang = (lang) => (lang || "es").toLowerCase().split("-")[0];

export async function getPlayaI18n(idPlaya, lang) {
  const normLang = normalizeLang(lang);
  if (normLang === "es" || idPlaya == null) return null;

  const cacheKey = `${idPlaya}:${normLang}`;
  if (cachePlayas.has(cacheKey)) return cachePlayas.get(cacheKey);

  try {
    const resp = await fetch(`${ENDPOINT}?id=${encodeURIComponent(idPlaya)}&lang=${encodeURIComponent(normLang)}`);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();
    if (!json?.ok) throw new Error(json?.error || "Traducción de playa fallida");
    const data = json.data || {};
    cachePlayas.set(cacheKey, data);
    return data;
  } catch (e) {
    console.warn("getPlayaI18n falló, se usa el español", e);
    return null;
  }
}
