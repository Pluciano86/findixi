// Lectores de menús en la web de un comercio. Cada lector devuelve una lista de platos:
// { id, seccion, nombre, descripcion, precio, precio_texto, disponible }
// No se importan fotos: solo texto (nombre, descripción, precio).

const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
export const limpiarTexto = (html) => String(html || '')
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&(#?\w+);/g, (m, e) => (ENTIDADES[e] ?? (e[0] === '#' ? String.fromCharCode(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : m)))
  .replace(/\s+/g, ' ')
  .trim();

export function leerPrecio(texto) {
  const t = limpiarTexto(texto);
  if (!t || /^\$?\s*\?+$/.test(t)) return { precio: null, precio_texto: null };
  const m = t.replace(/,/g, '').match(/^\$?\s*(\d+(?:\.\d{1,2})?)$/);
  if (m) return { precio: m[1], precio_texto: null };
  return { precio: null, precio_texto: t.slice(0, 60) };
}

const tituloSeccion = (s) => {
  const t = limpiarTexto(s);
  if (!t) return 'Menú';
  // "aperitivos" -> "Aperitivos"; "ESPECIALIDADES DEL CHEF" se respeta tal cual viene
  return t[0].toUpperCase() + t.slice(1);
};

// 1) Plataforma de Grupo Sazón: /r/<slug> tiene una API pública con el menú.
async function leerSazon(url, fetchImpl) {
  const u = new URL(url);
  const slug = (u.pathname.match(/\/r\/([^/?#]+)/) || [])[1];
  if (!slug) throw new Error('slug_no_encontrado');
  const res = await fetchImpl(`${u.origin}/api/public/menu-items?restaurant=${encodeURIComponent(slug)}`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`http_${res.status}`);
  const data = await res.json();
  const list = Array.isArray(data) ? data : (data.items || data.data || []);
  return list
    .filter((x) => x && x.name)
    .sort((a, b) => (Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0))
    .map((x) => ({
      id: String(x.id || '').slice(0, 8),
      seccion: tituloSeccion(x.category),
      nombre: limpiarTexto(x.name),
      descripcion: limpiarTexto(x.description),
      ...leerPrecio(x.price != null ? `$${x.price}` : ''),
      disponible: x.isAvailable !== false,
    }));
}

// 2) Páginas con secciones <section class="menu-category"> y platos <li class="dish"> (ej. Bahías).
export function leerHtmlPlatos(html) {
  const out = [];
  const secciones = String(html).split(/<section\b[^>]*class="[^"]*menu-category[^"]*"[^>]*>/i).slice(1);
  for (const sec of secciones) {
    const titulo = tituloSeccion((sec.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i) || [])[1]);
    const platos = sec.split(/<li\b[^>]*class="[^"]*\bdish\b[^"]*"[^>]*>/i).slice(1);
    for (const p of platos) {
      const nombre = limpiarTexto((p.match(/class="[^"]*dish-name[^"]*"[^>]*>([\s\S]*?)<\/span>/i) || [])[1]);
      if (!nombre) continue;
      out.push({
        id: (p.match(/data-item-id="([^"]+)"/i) || [])[1] || '',
        seccion: titulo,
        nombre,
        descripcion: limpiarTexto((p.match(/class="[^"]*dish-detail[^"]*"[^>]*>([\s\S]*?)<\/(?:span|p|div)>/i) || [])[1]),
        ...leerPrecio((p.match(/class="[^"]*dish-price"[^>]*>([\s\S]*?)<\/span>/i) || [])[1]),
        disponible: true,
      });
    }
  }
  return out;
}

// 2b) Páginas con <section class="menu-section"> + <h2> y platos <article class="dish"> (ej. Campioni).
//     Precio en <span class="amount">, o varias opciones en <dl class="variants"><dt>Opción</dt><dd>$14</dd>.
export function leerHtmlArticulos(html) {
  const out = [];
  const secciones = String(html).split(/<section\b[^>]*>/i).slice(1);
  for (const sec of secciones) {
    const cuerpo = sec.split(/<\/section>/i)[0];
    const platos = cuerpo.split(/<(?:article|li|div)\b[^>]*class="[^"]*\b(?:dish|menu-item)\b[^"]*"[^>]*>/i).slice(1);
    if (!platos.length) continue;
    const titulo = tituloSeccion((cuerpo.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i) || [])[1]);
    for (const p of platos) {
      const nombre = limpiarTexto((p.match(/<h[3-5]\b[^>]*>([\s\S]*?)<\/h[3-5]>/i) || [])[1]);
      if (!nombre) continue;
      let descripcion = limpiarTexto((p.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i) || [])[1]);
      let precio = leerPrecio((p.match(/class="[^"]*\b(?:amount|price|precio|dish-price)\b[^"]*"[^>]*>([\s\S]*?)<\/(?:span|div|p|strong)>/i) || [])[1]);
      const opciones = [...p.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)]
        .map((m) => [limpiarTexto(m[1]), limpiarTexto(m[2])]).filter(([a, b]) => a && b);
      if (opciones.length && !precio.precio && !precio.precio_texto) {
        const numeros = opciones.map(([, b]) => Number(b.replace(/[^\d.]/g, ''))).filter((n) => n > 0);
        precio = numeros.length ? { precio: null, precio_texto: `Desde $${Math.min(...numeros).toFixed(2)}` } : { precio: null, precio_texto: null };
        descripcion = [descripcion, `Opciones: ${opciones.map(([a, b]) => `${a} ${b}`).join(' · ')}`].filter(Boolean).join(' ');
      }
      out.push({ id: '', seccion: titulo, nombre, descripcion, ...precio, disponible: true });
    }
  }
  return out;
}

// 3) Formato estándar schema.org Menu (JSON-LD), para webs que lo publiquen.
export function leerJsonLd(html) {
  const out = [];
  const bloques = [...String(html).matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const visitar = (nodo, seccion) => {
    if (!nodo || typeof nodo !== 'object') return;
    if (Array.isArray(nodo)) return nodo.forEach((n) => visitar(n, seccion));
    const tipo = [].concat(nodo['@type'] || []).join(',');
    if (/MenuSection/.test(tipo)) return visitar(nodo.hasMenuItem || [], tituloSeccion(nodo.name)) || visitar(nodo.hasMenuSection || [], tituloSeccion(nodo.name));
    if (/MenuItem/.test(tipo)) {
      const oferta = [].concat(nodo.offers || [])[0] || {};
      out.push({ id: String(nodo['@id'] || ''), seccion: seccion || 'Menú', nombre: limpiarTexto(nodo.name), descripcion: limpiarTexto(nodo.description),
        ...leerPrecio(oferta.price != null ? `$${oferta.price}` : ''), disponible: true });
      return;
    }
    Object.values(nodo).forEach((v) => visitar(v, seccion));
  };
  for (const b of bloques) { try { visitar(JSON.parse(b), null); } catch { /* bloque inválido */ } }
  return out.filter((x) => x.nombre);
}

export async function leerMenuWeb(url, fetchImpl = fetch) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  if (host === 'gruposazonpr.com') return { lector: 'sazon', platos: await leerSazon(url, fetchImpl) };
  const res = await fetchImpl(url, { headers: { 'user-agent': 'FindixiMenuBot/1.0 (+https://findixi.com)' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`http_${res.status}`);
  const html = await res.text();
  const jsonld = leerJsonLd(html);
  if (jsonld.length) return { lector: 'schema.org', platos: jsonld };
  const platos = leerHtmlPlatos(html);
  if (platos.length) return { lector: 'html', platos };
  const articulos = leerHtmlArticulos(html);
  if (articulos.length) return { lector: 'html-articulos', platos: articulos };
  throw new Error('formato_no_reconocido');
}
