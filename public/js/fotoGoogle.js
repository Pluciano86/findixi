// Foto de Google para lugares y playas que no tienen foto propia.
//
// Uso: a la <img> de la tarjeta o del perfil se le pone  data-gfoto="l:123"  (lugar)
//      o  data-gfoto="p:45"  (playa). Opcional: data-gw="1000" para el ancho.
// Este módulo vigila la página: cuando esa imagen está a punto de verse en pantalla,
// pide la foto a /.netlify/functions/foto-google y la pone con el crédito del autor.
// Si Google no tiene foto, la imagen por defecto se queda como está.
//
// Solo se pide la foto cuando la tarjeta se va a ver (así se paga menos).

// APAGADO: no se usan fotos de Google hasta saldar la cuenta de Google (decisión de Peter).
// Cada foto mostrada era una consulta pagada a Google. Para prenderlo otra vez: ACTIVO = true.
const ACTIVO = false;

const FUNCION = '/.netlify/functions/foto-google';
const cache = new Map(); // "l:123:480" → Promise<{ok,url,autor,autorUrl}>

function pedir(clave, ancho) {
  const k = `${clave}:${ancho}`;
  if (!cache.has(k)) {
    const [t, id] = clave.split(':');
    const p = fetch(`${FUNCION}?t=${encodeURIComponent(t)}&id=${encodeURIComponent(id)}&w=${ancho}`)
      .then((r) => (r.ok ? r.json() : { ok: false }))
      .catch(() => ({ ok: false }));
    cache.set(k, p);
  }
  return cache.get(k);
}

function ponerCredito(img, autor, autorUrl) {
  const caja = img.parentElement;
  if (!caja) return;
  caja.querySelector(':scope > .gfoto-credito')?.remove();
  if (getComputedStyle(caja).position === 'static') caja.style.position = 'relative';
  const chip = document.createElement(autorUrl ? 'a' : 'span');
  chip.className = 'gfoto-credito';
  if (autorUrl) { chip.href = autorUrl; chip.target = '_blank'; chip.rel = 'noopener nofollow'; }
  chip.addEventListener('click', (e) => e.stopPropagation());
  chip.textContent = `📷 ${autor ? `${autor} · ` : ''}Google Maps`;
  const grande = Number(img.dataset.gw || 0) >= 800;
  chip.style.cssText = `position:absolute;right:${grande ? 8 : 4}px;bottom:${img.dataset.gcreditoAbajo || (grande ? 8 : 4)}px;z-index:5;max-width:90%;` +
    `overflow:hidden;white-space:nowrap;text-overflow:ellipsis;background:rgba(0,0,0,.55);color:#fff;` +
    `font-size:${grande ? 11 : 9}px;line-height:1.3;padding:${grande ? '2px 6px' : '1px 4px'};border-radius:4px;text-decoration:none;font-family:inherit`;
  caja.appendChild(chip);
}

async function cargar(img) {
  if (!ACTIVO) return;
  if (img.dataset.gfotoEstado) return;
  img.dataset.gfotoEstado = 'cargando';
  const ancho = Number(img.dataset.gw) || 480;
  const r = await pedir(img.dataset.gfoto, ancho);
  if (!r?.ok || !r.url) { img.dataset.gfotoEstado = 'sin_foto'; return; }
  const ok = await new Promise((resolve) => {
    const prueba = new Image();
    prueba.onload = () => resolve(true);
    prueba.onerror = () => resolve(false);
    prueba.referrerPolicy = 'no-referrer';
    prueba.src = r.url;
  });
  if (!ok) { img.dataset.gfotoEstado = 'error'; return; }
  img.referrerPolicy = 'no-referrer';
  img.src = r.url;
  img.dataset.gfotoEstado = 'ok';
  img.parentElement?.querySelectorAll(':scope > .playa-no-image-overlay, :scope > [data-no-image-overlay]').forEach((el) => el.remove());
  ponerCredito(img, r.autor, r.autorUrl);
  img.dispatchEvent(new CustomEvent('gfoto:ok', { bubbles: true, detail: r }));
}

let visor = null;
function observar(img) {
  if (img.dataset.gfotoVisto) return;
  img.dataset.gfotoVisto = '1';
  if (!('IntersectionObserver' in window)) { cargar(img); return; }
  visor ||= new IntersectionObserver((entradas) => {
    for (const e of entradas) {
      if (!e.isIntersecting) continue;
      visor.unobserve(e.target);
      cargar(e.target);
    }
  }, { rootMargin: '200px 200px' });
  visor.observe(img);
}

function revisar(raiz = document) {
  if (raiz.nodeType !== 1 && raiz !== document) return;
  if (raiz.matches?.('img[data-gfoto]')) observar(raiz);
  raiz.querySelectorAll?.('img[data-gfoto]').forEach(observar);
}

// Marca una <img> para que use la foto de Google (para código que crea la imagen él mismo).
export function usarFotoGoogle(img, tipo, id, ancho) {
  if (!ACTIVO || !img || !id) return;
  img.dataset.gfoto = `${tipo}:${id}`;
  if (ancho) img.dataset.gw = String(ancho);
  delete img.dataset.gfotoVisto;
  delete img.dataset.gfotoEstado;
  if (img.isConnected) observar(img);
}

if (ACTIVO && typeof window !== 'undefined' && !window.__fotoGoogle) {
  window.__fotoGoogle = true;
  const iniciar = () => {
    revisar(document);
    new MutationObserver((cambios) => {
      for (const c of cambios) {
        c.addedNodes.forEach((n) => revisar(n));
        if (c.type === 'attributes' && c.target.matches?.('img[data-gfoto]')) observar(c.target);
      }
    }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-gfoto'] });
  };
  if (document.body) iniciar();
  else document.addEventListener('DOMContentLoaded', iniciar, { once: true });
}
