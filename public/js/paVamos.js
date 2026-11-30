// "¿En qué te puedo ayudar hoy?" — chat UI for the FE v2 engine (/.netlify/functions/fe-chat).
// All text from the server is inserted with textContent (never innerHTML).
import { supabase } from '../shared/supabaseClient.js';
import { fotoPlaya, PLAYA_PLACEHOLDER, textoSinImagen } from './playaSinImagen.js';
import { rotarEjemplos } from './ejemplosRotativos.js';
import { t, getLang, translateDom } from './i18n.js';

const ENDPOINT = '/.netlify/functions/fe-chat';
const STORE_KEY = 'findixi-pv-chat';
const $ = (s) => document.querySelector(s);
const form = $('#pv-form'), input = $('#pv-question'), send = $('#pv-send'), log = $('#pv-conversation');
const scroller = $('#pv-scroll'), intro = $('#pv-intro');
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

// Conversation kept per browser tab so it survives reloads and logging in.
let saved = (() => { try { return JSON.parse(sessionStorage.getItem(STORE_KEY)) || {}; } catch { return {}; } })();
let session = saved.session || null;
let messages = saved.messages || [];
const persist = () => { try { sessionStorage.setItem(STORE_KEY, JSON.stringify({ session, messages: messages.slice(-30) })); } catch { /* private mode */ } };

const scrollDown = () => { scroller.scrollTop = scroller.scrollHeight; };
const footerSync = () => { const f = document.querySelector('#footerContainer footer'); document.querySelector('.pv-shell').style.setProperty('--pv-footer', `${f?.getBoundingClientRect().height || 110}px`); };
new MutationObserver(footerSync).observe(document.querySelector('#footerContainer'), { childList: true, subtree: true });
window.addEventListener('resize', footerSync); footerSync();

function bubble(role, text) {
  const row = el('div', `pv-msg pv-${role}`);
  const b = el('div', 'pv-bubble', text);
  row.append(b); log.append(row); scrollDown();
  return b;
}

const safeUrl = (u, allowRelative = false) => {
  if (typeof u !== 'string' || !u.trim() || u === 'null') return null;
  try {
    if (/^https:\/\//i.test(u)) return new URL(u).href;
    if (allowRelative && u.startsWith('/')) return new URL(u, window.location.origin).href;
  } catch { /* invalid */ }
  return null;
};

// Renders **bold** safely (text nodes only) and strips any other markdown symbols.
function richText(node, text) {
  node.replaceChildren();
  String(text || '').split(/(\*\*[^*]+\*\*)/g).forEach((part) => {
    if (/^\*\*[^*]+\*\*$/.test(part)) node.append(el('strong', null, part.slice(2, -2)));
    else if (part) node.append(document.createTextNode(part.replace(/(^|\s)[*_#]{1,3}(?=\S)|(?<=\S)[*_]{1,3}(?=\s|$)/g, '$1')));
  });
}

const SEA = { tranquilo: 1, moderado: 1, picado: 1, aviso: 1 };

function card(c) {
  const a = el('article', 'pv-card');
  const cover = safeUrl(c.portada);
  if (c.tipo === 'playa') {
    // Playa: su foto, o la imagen por defecto con el texto "Imagen no disponible" en el idioma activo.
    const img = el('img', 'pv-cover'); img.alt = ''; img.loading = 'lazy'; a.append(img);
    const sinFoto = () => {
      img.onerror = null; img.src = PLAYA_PLACEHOLDER;
      textoSinImagen(a, true, 'md');
      const o = a.querySelector('.playa-no-image-overlay'); if (o) { o.style.zIndex = '2'; o.style.bottom = '45%'; }
    };
    const foto = fotoPlaya(cover || '');
    if (foto) { img.onerror = sinFoto; img.src = foto; } else sinFoto();
  } else if (cover) { const img = el('img', 'pv-cover'); img.src = cover; img.alt = ''; img.loading = 'lazy'; img.onerror = () => img.remove(); a.append(img); }
  let badge = null;
  if (c.tipo === 'playa' && c.mar?.estado && SEA[c.mar.estado]) badge = el('span', `pv-badge ${c.mar.estado}`, t(`pv.mar.${c.mar.estado}`) + (c.mar.olas_pies != null ? ` · ${t('pv.pies', { n: c.mar.olas_pies })}` : ''));
  else if (c.tipo === 'evento' && c.fecha) badge = el('span', 'pv-badge', new Date(c.fecha + 'T12:00:00').toLocaleDateString(getLang() === 'es' ? 'es-PR' : getLang(), { weekday: 'short', day: 'numeric', month: 'short' }) + (c.horainicio ? ` · ${c.horainicio.slice(0, 5)}` : ''));
  else if (c.gratis === true) badge = el('span', 'pv-badge', t('pv.gratis'));
  a.append(badge || el('span'));
  const foot = el('div', 'pv-card-foot');
  const id = el('div', 'pv-id');
  // El círculo del logo es solo para comercios; playas, lugares y eventos no lo llevan.
  if (c.tipo === 'comercio') {
    const logoUrl = safeUrl(c.logo);
    if (logoUrl) { const l = el('img', 'pv-logo'); l.src = logoUrl; l.alt = ''; l.onerror = () => l.replaceWith(el('span', 'pv-logo')); id.append(l); } else id.append(el('span', 'pv-logo'));
  }
  const names = el('div');
  names.append(el('strong', null, c.nombre + (c.nombreSucursal ? ` · ${c.nombreSucursal}` : '')));
  names.append(el('span', null, [c.municipio, c.minutos_aprox ? `${c.minutos_aprox} min` : null].filter(Boolean).join(' · ')));
  id.append(names);
  const actions = el('div', 'pv-actions');
  const lat = Number(c.latitud), lon = Number(c.longitud);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    const go = el('a', 'go', t('pv.comoLlegar'));
    go.href = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`; go.target = '_blank'; go.rel = 'noopener';
    actions.append(go);
  }
  const more = c.tipo === 'evento' && safeUrl(c.boleteria) ? safeUrl(c.boleteria) : safeUrl(c.perfil, true);
  if (more) { const see = el('a', 'see', c.tipo === 'evento' && c.boleteria ? t('pv.boletos') : t('pv.ver')); see.href = more; if (!more.startsWith(window.location.origin)) { see.target = '_blank'; see.rel = 'noopener'; } actions.append(see); }
  foot.append(id, actions);
  a.append(foot);

  // Toda la tarjeta abre el perfil en Findixi (comercio, lugar, playa o evento).
  // Los botones de adentro (Cómo llegar, Boletos) siguen haciendo lo suyo.
  const perfil = safeUrl(c.perfil, true);
  if (perfil) {
    a.classList.add('pv-card-link');
    a.setAttribute('role', 'link');
    a.setAttribute('tabindex', '0');
    a.setAttribute('aria-label', c.nombre || t('pv.verPerfil'));
    const abrir = (ev) => {
      if (ev.target.closest('a, button')) return;
      ev.preventDefault();
      window.location.href = perfil;
    };
    a.addEventListener('click', abrir);
    a.addEventListener('keydown', (ev) => { if (ev.key === 'Enter' || ev.key === ' ') abrir(ev); });
  }
  return a;
}

function showCards(cards) {
  if (!cards?.length) return;
  const row = el('div', 'pv-cards');
  cards.forEach((c) => row.append(card(c)));
  log.append(row); scrollDown();
}

// Un plan trae renglones con hora ("9:00 am – …"). Después de un plan no se repite "Planifica mi día".
const esPlan = (texto) => (String(texto || '').match(/^\s*\d{1,2}(:\d{2})?\s*(am|pm|a\.\s?m\.|p\.\s?m\.)?\s*[–-]/gim) || []).length >= 2;

function followUps(lastCards, pregunta = '', respuesta = '') {
  const box = el('div', 'pv-chips');
  let ideas = esPlan(respuesta)
    ? [t('pv.idea.cambiaParada'), t('pv.idea.masBarato'), t('pv.idea.planManana')]
    : lastCards?.some((c) => c.tipo === 'playa')
      ? [t('pv.idea.almorzar'), t('pv.idea.masCerca'), t('pv.idea.armaDia')]
      : [t('pv.idea.otra'), t('pv.idea.queMas'), t('pv.idea.armaDia')];
  // Nunca sugerir lo mismo que la persona acaba de pedir.
  const norm = (x) => String(x || '').toLowerCase().trim();
  ideas = ideas.filter((i) => norm(i) !== norm(pregunta));
  ideas.forEach((idea, i) => { const b = el('button', i === ideas.length - 1 ? 'pv-primary' : null, idea); b.type = 'button'; b.onclick = () => ask(idea); box.append(b); });
  log.append(box); scrollDown();
  return box;
}

let position = null;
async function maybeLocation(text) {
  const wants = /\bcerca\b|aqu[ií]|por aqu[ií]|donde estoy|near me|close by|nearby|près|perto|in der nähe|vicino|附近|近く|근처/i.test(text);
  let granted = false;
  try { granted = (await navigator.permissions?.query({ name: 'geolocation' }))?.state === 'granted'; } catch { /* unsupported */ }
  if (!wants && !granted) return position;
  if (position && Date.now() - position.at < 5 * 60 * 1000) return position;
  position = await new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition((p) => resolve({ latitud: p.coords.latitude, longitud: p.coords.longitude, at: Date.now() }), () => resolve(null), { timeout: 6000, maximumAge: 300000 });
  });
  return position;
}

async function* readEvents(response) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let i;
    while ((i = buffer.indexOf('\n\n')) !== -1) {
      const raw = buffer.slice(0, i); buffer = buffer.slice(i + 2);
      const event = raw.match(/^event: (.+)$/m)?.[1];
      const data = raw.match(/^data: (.+)$/m)?.[1];
      if (event && data) { try { yield [event, JSON.parse(data)]; } catch { /* skip */ } }
    }
  }
}

let busy = false, lastChips = null;
async function ask(text) {
  text = String(text || '').trim();
  if (!text || busy) return;
  busy = true; send.disabled = true; intro.hidden = true; lastChips?.remove();
  bubble('user', text); messages.push({ role: 'user', text });
  input.value = ''; input.style.height = 'auto';
  const answer = bubble('guide', ''); answer.classList.add('pv-typing');
  const status = el('p', 'pv-status', t('pv.pensando')); answer.parentElement.after(status);
  let full = '', cards = [];
  try {
    const { data: { session: auth } } = await supabase.auth.getSession();
    const loc = await maybeLocation(text);
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: `Bearer ${auth.access_token}` } : {}) },
      body: JSON.stringify({ question: text, lang: getLang(), session, userLocation: loc ? { latitud: loc.latitud, longitud: loc.longitud } : null }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      answer.textContent = response.status === 429 ? t('pv.err.429') : t('pv.err.conectar');
      return;
    }
    for await (const [event, data] of readEvents(response)) {
      if (event === 'text') { full += data; richText(answer, full); scrollDown(); status.textContent = ''; }
      else if (event === 'status') { const k = `pv.st.${data}`; const s = t(k); status.textContent = s === k ? (/^[a-z_]+$/.test(String(data)) ? t('pv.st.default') : data) : s; }
      else if (event === 'cards') cards = data;
      else if (event === 'done') session = data.session;
      else if (event === 'error') answer.textContent = full || (data.error === 'timeout' ? t('pv.err.timeout') : t('pv.err.completar'));
    }
    if (!full && !answer.textContent) answer.textContent = t('pv.err.completar');
    messages.push({ role: 'guide', text: answer.textContent, cards });
    showCards(cards);
    lastChips = followUps(cards, text, answer.textContent);
  } catch {
    answer.textContent = t('pv.err.internet');
  } finally {
    answer.classList.remove('pv-typing'); status.remove();
    busy = false; send.disabled = false; persist(); syncReset(); input.focus();
  }
}

form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = `${Math.min(input.scrollHeight, 120)}px`; });
translateDom(document.querySelector('.pv-main') || document);
window.addEventListener('lang:changed', () => translateDom(document.querySelector('.pv-main') || document));
rotarEjemplos(input);
document.querySelectorAll('#pv-examples button').forEach((b) => { b.onclick = () => ask(b.textContent); });
// La X termina la conversación: borra lo hablado y vuelve al principio.
// Si no hay conversación, la X cierra la guía y regresa al Inicio.
const resetBtn = $('#pv-reset');
const syncReset = () => { resetBtn.dataset.vacio = messages.length ? '' : '1'; };
resetBtn.onclick = () => {
  if (busy) return;
  if (!messages.length) { if (history.length > 1 && document.referrer.startsWith(location.origin)) history.back(); else location.href = '/index.html'; return; }
  session = null; messages = []; persist(); log.replaceChildren(); intro.hidden = false; lastChips = null;
  input.value = ''; input.style.height = 'auto'; scroller.scrollTop = 0; syncReset();
};
syncReset();

// Restore a conversation (e.g. after logging in) and accept ?q= from the home page.
if (messages.length) {
  intro.hidden = true;
  for (const m of messages) { const b = bubble(m.role, ''); richText(b, m.text); if (m.cards) showCards(m.cards); }
}
let draft = new URLSearchParams(location.search).get('q');
try { draft = draft || sessionStorage.getItem('findixiExperienceDraft'); sessionStorage.removeItem('findixiExperienceDraft'); } catch { /* storage blocked */ }
if (location.search) history.replaceState(null, '', location.pathname);
if (draft) ask(draft.slice(0, 1000));
