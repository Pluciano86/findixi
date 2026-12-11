// Carrusel de fotos de la portada (playas, lugares y comercios) y visor de todas las fotos.
// Mismo diseño en los tres perfiles:
//  - se pasa con el dedo; flechitas solo en computadora;
//  - contador (1 / 5) arriba y puntitos abajo;
//  - cada foto con su crédito;
//  - NO se mueve solo y solo baja la foto que se ve y la próxima (gasta menos datos);
//  - tocar la foto abre el visor a pantalla completa con una tira de fotitos.
import { fotoPequena } from './carruselUtil.js';

const ANCHO_PORTADA = 900;   // la foto grande (propias de Discover: 1280; las demás se achican a 900)
const ANCHO_VISOR = 1280;
const ANCHO_MINIATURA = 160;

const FLECHA_IZQ = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
const FLECHA_DER = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
const EQUIS = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

function estilos() {
  if (document.getElementById('cp-estilos')) return;
  const s = document.createElement('style');
  s.id = 'cp-estilos';
  s.textContent = `
.cp-pista{position:absolute;inset:0;display:flex;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch;z-index:1}
.cp-pista::-webkit-scrollbar{display:none}
.cp-slide{flex:0 0 100%;width:100%;height:100%;scroll-snap-align:center;scroll-snap-stop:always;border:0;padding:0;margin:0;background:#e5e7eb;cursor:zoom-in;display:block}
.cp-slide img{width:100%;height:100%;object-fit:cover;display:block}
.cp-contador{position:absolute;top:12px;right:12px;z-index:3;background:rgba(2,48,71,.72);color:#fff;font:600 12px/1 Kanit,system-ui,sans-serif;padding:5px 10px;border-radius:999px;pointer-events:none}
.cp-flecha{display:none;position:absolute;top:50%;margin-top:-22px;z-index:3;width:44px;height:44px;border-radius:999px;border:0;background:rgba(255,255,255,.88);color:#023047;box-shadow:0 2px 8px rgba(0,0,0,.18);align-items:center;justify-content:center;cursor:pointer}
@media (hover:hover) and (pointer:fine){.cp-flecha{display:flex}}
.cp-izq{left:10px}.cp-der{right:10px}
.cp-credito{position:absolute;right:10px;z-index:3;margin:0;max-width:62%;color:#fff;font:400 10px/1.3 system-ui,sans-serif;text-shadow:0 1px 3px rgba(0,0,0,.85);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;text-decoration:none}
a.cp-credito{pointer-events:auto}
.cp-puntos{position:absolute;left:0;right:0;z-index:3;display:flex;justify-content:center;gap:6px;pointer-events:none}
.cp-punto{width:7px;height:7px;border-radius:999px;background:#fff;opacity:.6;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:width .2s,opacity .2s}
.cp-punto.on{width:18px;opacity:1}
.cp-visor{position:fixed;inset:0;z-index:100000;background:#0b1620;color:#fff;display:flex;flex-direction:column;font-family:Kanit,system-ui,sans-serif}
.cp-v-barra{height:60px;flex:none;display:flex;align-items:center;justify-content:space-between;padding:0 12px 0 16px;padding-top:env(safe-area-inset-top)}
.cp-v-titulo{display:flex;flex-direction:column;min-width:0}
.cp-v-titulo strong{font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cp-v-titulo span{font-size:12px;color:#c7d0d9}
.cp-v-cerrar{width:44px;height:44px;flex:none;border:0;border-radius:999px;background:rgba(255,255,255,.12);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer}
.cp-v-centro{flex:1 1 auto;position:relative;min-height:0}
.cp-v-pista{position:absolute;inset:0;display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none}
.cp-v-pista::-webkit-scrollbar{display:none}
.cp-v-slide{flex:0 0 100%;height:100%;scroll-snap-align:center;scroll-snap-stop:always;display:flex;align-items:center;justify-content:center}
.cp-v-slide img{max-width:100%;max-height:100%;object-fit:contain;display:block}
.cp-v-flecha{position:absolute;top:50%;margin-top:-22px;width:44px;height:44px;border:0;border-radius:999px;background:rgba(0,0,0,.45);color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer;z-index:2}
.cp-v-izq{left:8px}.cp-v-der{right:8px}
.cp-v-credito{margin:8px 16px 0;font-size:12px;color:#c7d0d9;text-align:right;min-height:16px;flex:none}
.cp-v-credito a{color:#c7d0d9}
.cp-v-tira{display:flex;gap:8px;padding:12px 16px calc(20px + env(safe-area-inset-bottom));overflow-x:auto;flex:none;scrollbar-width:none}
.cp-v-tira::-webkit-scrollbar{display:none}
.cp-v-mini{flex:none;width:60px;height:60px;padding:0;border-radius:10px;overflow:hidden;border:2px solid transparent;opacity:.6;background:#1f2a35;cursor:pointer}
.cp-v-mini.on{border-color:#f58220;opacity:1}
.cp-v-mini img{width:100%;height:100%;object-fit:cover;display:block}
`;
  document.head.appendChild(s);
}

function el(tag, clase, html) {
  const e = document.createElement(tag);
  if (clase) e.className = clase;
  if (html) e.innerHTML = html;
  return e;
}

function ponerCredito(nodo, foto) {
  const texto = String(foto?.credito || '').trim();
  nodo.textContent = texto;
  nodo.title = texto;
  nodo.style.display = texto ? '' : 'none';
}

// Índice de la foto que se ve en una pista horizontal.
const indiceVisible = (pista) => (pista.clientWidth ? Math.round(pista.scrollLeft / pista.clientWidth) : 0);
const irA = (pista, i, suave = true) => pista.scrollTo({ left: i * pista.clientWidth, behavior: suave ? 'smooth' : 'auto' });

/**
 * Monta el carrusel dentro de `seccion` (un elemento con position relative y altura fija).
 * fotos: [{ url, credito?, enlace? }]
 * opciones: { titulo, alt, abajo (px desde abajo para puntitos y crédito), puntos (true/false),
 *             auto (true/false: pasa solo), cada (ms entre fotos) }
 *
 * Pasa solo, pero gastando lo menos posible:
 * - solo corre mientras el carrusel se ve en pantalla y la pestaña está abierta;
 * - se detiene si la persona lleva un rato sin tocar ni mover la página;
 * - da una sola vuelta (vuelve a la primera foto) y para;
 * - en cuanto la persona toca o desliza el carrusel, para para siempre;
 * - no corre si el teléfono tiene activado "reducir movimiento".
 */
export function montarCarruselPortada(seccion, fotos, opciones = {}) {
  const lista = (fotos || []).filter((f) => f && f.url);
  if (!seccion || !lista.length) return null;
  estilos();
  const { titulo = '', alt = '', abajo = 42, puntos = true, auto = true, cada = 4500 } = opciones;
  const varias = lista.length > 1;

  seccion.querySelectorAll(':scope > .cp-capa').forEach((n) => n.remove());
  if (getComputedStyle(seccion).position === 'static') seccion.style.position = 'relative';
  const capa = el('div', 'cp-capa');
  capa.style.cssText = 'position:absolute;inset:0';
  seccion.dataset.carrusel = '1';

  const pista = el('div', 'cp-pista');
  pista.setAttribute('aria-label', titulo ? `Fotos de ${titulo}` : 'Fotos');
  const imgs = lista.map((f, i) => {
    const b = el('button', 'cp-slide');
    b.type = 'button';
    b.setAttribute('aria-label', varias ? `Ver foto ${i + 1} de ${lista.length} en grande` : 'Ver la foto en grande');
    const img = document.createElement('img');
    img.alt = alt || titulo || '';
    img.decoding = 'async';
    if (i === 0) { img.src = fotoPequena(f.url, ANCHO_PORTADA); img.fetchPriority = 'high'; }
    b.appendChild(img);
    b.addEventListener('click', () => abrirVisor(lista, i, { titulo, alt }));
    pista.appendChild(b);
    return img;
  });
  capa.appendChild(pista);

  const credito = el(lista.some((f) => f.enlace) ? 'a' : 'p', 'cp-credito');
  credito.style.bottom = `${abajo + 2}px`;
  capa.appendChild(credito);

  let contador = null, marcas = [];
  if (varias) {
    contador = el('span', 'cp-contador');
    const izq = el('button', 'cp-flecha cp-izq', FLECHA_IZQ);
    const der = el('button', 'cp-flecha cp-der', FLECHA_DER);
    izq.type = der.type = 'button';
    izq.setAttribute('aria-label', 'Foto anterior');
    der.setAttribute('aria-label', 'Foto siguiente');
    izq.addEventListener('click', () => irA(pista, (indiceVisible(pista) - 1 + lista.length) % lista.length));
    der.addEventListener('click', () => irA(pista, (indiceVisible(pista) + 1) % lista.length));
    capa.append(contador, izq, der);
    if (puntos && lista.length <= 12) {
      const fila = el('div', 'cp-puntos');
      fila.style.bottom = `${abajo}px`;
      fila.setAttribute('aria-hidden', 'true');
      marcas = lista.map(() => fila.appendChild(el('span', 'cp-punto')));
      capa.appendChild(fila);
    }
  }

  let actual = -1;
  function mostrar(i) {
    if (i === actual) return;
    actual = i;
    // Solo baja la que se ve y las de al lado.
    [i - 1, i, i + 1].forEach((k) => {
      const img = imgs[k];
      if (img && !img.src) img.src = fotoPequena(lista[k].url, ANCHO_PORTADA);
    });
    if (contador) contador.textContent = `${i + 1} / ${lista.length}`;
    marcas.forEach((m, k) => m.classList.toggle('on', k === i));
    ponerCredito(credito, lista[i]);
    if (credito.tagName === 'A') {
      if (lista[i].enlace) { credito.href = lista[i].enlace; credito.target = '_blank'; credito.rel = 'noopener'; }
      else credito.removeAttribute('href');
    }
  }
  let pendiente = false;
  pista.addEventListener('scroll', () => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; mostrar(indiceVisible(pista)); });
  }, { passive: true });

  seccion.appendChild(capa);
  mostrar(0);
  const parar = varias && auto ? pasarSolo(seccion, capa, pista, lista.length, cada) : () => {};
  return { destruir: () => { parar(); capa.remove(); delete seccion.dataset.carrusel; } };
}

const QUIETO_MS = 20000; // sin tocar ni mover la página por 20 s → se detiene

function pasarSolo(seccion, capa, pista, total, cada) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return () => {};
  let visible = false;
  let ultimaActividad = Date.now();
  let pasos = 0;
  let timer = null;
  let obs = null;

  const actividad = () => { ultimaActividad = Date.now(); };
  const eventosPagina = ['scroll', 'pointermove', 'keydown', 'touchstart'];
  eventosPagina.forEach((ev) => window.addEventListener(ev, actividad, { passive: true }));

  function parar() {
    clearInterval(timer);
    timer = null;
    obs?.disconnect();
    eventosPagina.forEach((ev) => window.removeEventListener(ev, actividad));
    ['pointerdown', 'wheel', 'keydown'].forEach((ev) => capa.removeEventListener(ev, parar));
  }
  // La persona tocó el carrusel: desde ahí manda ella.
  ['pointerdown', 'wheel', 'keydown'].forEach((ev) => capa.addEventListener(ev, parar, { passive: true }));

  if ('IntersectionObserver' in window) {
    obs = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0.6 });
    obs.observe(seccion);
  } else {
    visible = true;
  }

  timer = setInterval(() => {
    if (!visible || document.hidden || visor) return;
    if (Date.now() - ultimaActividad > QUIETO_MS) return;
    pasos += 1;
    const siguiente = pasos % total;
    irA(pista, siguiente);
    if (siguiente === 0) parar(); // dio la vuelta completa
  }, cada);

  return parar;
}

// ---------- Visor a pantalla completa ----------
let visor = null;

function cerrarVisor() {
  if (!visor) return;
  visor.remove();
  visor = null;
  document.documentElement.style.overflow = '';
  document.removeEventListener('keydown', teclas);
}

function teclas(e) {
  if (!visor) return;
  if (e.key === 'Escape') cerrarVisor();
  if (e.key === 'ArrowLeft') visor.querySelector('.cp-v-izq')?.click();
  if (e.key === 'ArrowRight') visor.querySelector('.cp-v-der')?.click();
}

export function abrirVisor(fotos, inicio = 0, { titulo = '', alt = '' } = {}) {
  estilos();
  cerrarVisor();
  const lista = fotos.filter((f) => f && f.url);
  if (!lista.length) return;
  const varias = lista.length > 1;

  visor = el('div', 'cp-visor');
  visor.setAttribute('role', 'dialog');
  visor.setAttribute('aria-modal', 'true');
  visor.setAttribute('aria-label', titulo ? `Fotos de ${titulo}` : 'Fotos');

  const barra = el('div', 'cp-v-barra');
  const tit = el('div', 'cp-v-titulo');
  const nombre = el('strong'); nombre.textContent = titulo;
  const cont = el('span');
  tit.append(nombre, cont);
  const cerrar = el('button', 'cp-v-cerrar', EQUIS);
  cerrar.type = 'button';
  cerrar.setAttribute('aria-label', 'Cerrar');
  cerrar.addEventListener('click', cerrarVisor);
  barra.append(tit, cerrar);

  const centro = el('div', 'cp-v-centro');
  const pista = el('div', 'cp-v-pista');
  const imgs = lista.map(() => {
    const s = el('div', 'cp-v-slide');
    const img = document.createElement('img');
    img.alt = alt || titulo || '';
    img.decoding = 'async';
    s.appendChild(img);
    pista.appendChild(s);
    return img;
  });
  centro.appendChild(pista);
  if (varias) {
    const izq = el('button', 'cp-v-flecha cp-v-izq', FLECHA_IZQ);
    const der = el('button', 'cp-v-flecha cp-v-der', FLECHA_DER);
    izq.type = der.type = 'button';
    izq.setAttribute('aria-label', 'Foto anterior');
    der.setAttribute('aria-label', 'Foto siguiente');
    izq.addEventListener('click', () => irA(pista, (indiceVisible(pista) - 1 + lista.length) % lista.length));
    der.addEventListener('click', () => irA(pista, (indiceVisible(pista) + 1) % lista.length));
    centro.append(izq, der);
  }

  const credito = el('p', 'cp-v-credito');
  const tira = el('div', 'cp-v-tira');
  const minis = varias ? lista.map((f, i) => {
    const b = el('button', 'cp-v-mini');
    b.type = 'button';
    b.setAttribute('aria-label', `Ver foto ${i + 1}`);
    const im = document.createElement('img');
    im.alt = '';
    im.loading = 'lazy';
    im.src = fotoPequena(f.url, ANCHO_MINIATURA);
    b.appendChild(im);
    b.addEventListener('click', () => irA(pista, i));
    tira.appendChild(b);
    return b;
  }) : [];

  visor.append(barra, centro, credito);
  if (varias) visor.appendChild(tira);

  let actual = -1;
  function mostrar(i) {
    if (i === actual) return;
    actual = i;
    [i - 1, i, i + 1].forEach((k) => {
      const img = imgs[k];
      if (img && !img.src) img.src = fotoPequena(lista[k].url, ANCHO_VISOR);
    });
    cont.textContent = varias ? `Foto ${i + 1} de ${lista.length}` : '';
    const f = lista[i];
    credito.replaceChildren();
    const texto = String(f.credito || '').trim();
    if (texto && f.enlace) {
      const a = el('a'); a.href = f.enlace; a.target = '_blank'; a.rel = 'noopener'; a.textContent = texto;
      credito.appendChild(a);
    } else credito.textContent = texto;
    minis.forEach((m, k) => m.classList.toggle('on', k === i));
    minis[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  let pendiente = false;
  pista.addEventListener('scroll', () => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; mostrar(indiceVisible(pista)); });
  }, { passive: true });

  document.body.appendChild(visor);
  document.documentElement.style.overflow = 'hidden';
  document.addEventListener('keydown', teclas);
  const inicial = Math.min(Math.max(inicio, 0), lista.length - 1);
  mostrar(inicial);
  requestAnimationFrame(() => irA(pista, inicial, false));
  cerrar.focus();
}
