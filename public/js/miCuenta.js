// "Mi cuenta" (diseño nuevo). Trabaja junto a cuentaUsuario.js, que maneja sesión, editar perfil,
// teléfono (OTP), mensajes, cupones, pedidos y citas. Aquí: favoritos en pestañas (incluye eventos),
// insignia Up, "Completa tu perfil", idioma y la solicitud para borrar la cuenta.
import { supabase } from '../shared/supabaseClient.js';
import { setLang, getLang, t, translateDom } from './i18n.js';

const LOCALES = { es: 'es-PR', en: 'en-US', fr: 'fr-FR', pt: 'pt-BR', de: 'de-DE', it: 'it-IT', zh: 'zh-CN', ko: 'ko-KR', ja: 'ja-JP' };
const loc = () => LOCALES[(getLang() || 'es').split('-')[0]] || 'es-PR';

const $ = (id) => document.getElementById(id);
const isLocal = ['127.0.0.1', 'localhost'].includes(location.hostname);
const base = isLocal ? '/public' : '';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const fotoOk = (v) => { const t = String(v || '').trim(); return t && !t.endsWith('/') ? t : ''; };
const fmtPR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico', year: 'numeric', month: '2-digit', day: '2-digit' });
const HOY = fmtPR.format(new Date());
const POR_VISTA = 5;
const SIN_FOTO = 'https://placehold.co/96x72/e2e8f0/94a3b8?text=%20';

let uid = null;
let tab = 'comercios';
let expandido = false;
const favs = { comercios: null, lugares: null, playas: null, eventos: null };

function aviso(msg, accion = null) {
  const el = $('aviso');
  el.innerHTML = `${esc(msg)}${accion ? ` <button type="button" class="ml-2 underline font-medium">${esc(accion.texto)}</button>` : ''}`;
  el.classList.remove('hidden');
  if (accion) el.querySelector('button').onclick = () => { el.classList.add('hidden'); accion.fn(); };
  clearTimeout(aviso._t);
  aviso._t = setTimeout(() => el.classList.add('hidden'), accion ? 5000 : 2500);
}
window.addEventListener('cuenta:aviso', (e) => aviso(e.detail));

// ---------- encabezado, Up y "Completa tu perfil" ----------
function pintarPerfil({ perfil, user }) {
  if (!perfil) return;
  uid = user?.id || perfil.id;
  $('badgeUp').classList.toggle('hidden', perfil.membresiaUp !== true);
  const desde = perfil.creado_en || user?.created_at;
  if (desde) $('fechaRegistro').textContent = t('mc.desde', { fecha: new Date(desde).toLocaleDateString(loc(), { month: 'short', year: 'numeric' }).replace('.', '') });
  const muni = $('municipioUsuario');
  if (/no disponible/i.test(muni.textContent)) muni.textContent = '';
  $('sepMunicipio').classList.toggle('hidden', !muni.textContent.trim());
  $('telVerificado').classList.toggle('hidden', perfil.telefono_verificado !== true);

  // formulario: opcionales
  $('inputNacimiento').value = perfil.fechaNacimiento || '';
  $('inputNacimiento').max = HOY;
  marcarGenero(perfil.genero || '');

  const falta = [];
  if (!perfil.imagen || /placehold/.test(perfil.imagen)) falta.push(t('mc.tuFoto'));
  if (!perfil.municipio) falta.push(t('mc.tuPueblo'));
  if (!perfil.fechaNacimiento) falta.push(t('mc.tuCumple'));
  $('completarPerfil').classList.toggle('hidden', !falta.length);
  if (falta.length) $('completarTexto').textContent = t('mc.completa', { cosas: falta.length > 1 ? `${falta.slice(0, -1).join(', ')}${t('mc.y')}${falta.at(-1)}` : falta[0] });
  if (!favs.comercios) cargarFavoritos();
  cargarResumenCupones();
}
window.addEventListener('cuenta:perfil', (e) => pintarPerfil(e.detail));
if (window.__cuentaPerfil) pintarPerfil(window.__cuentaPerfil);

$('completarPerfil').onclick = () => $('btnEditarPerfil').click();

// ---------- editar perfil: extras de la hoja ----------
function marcarGenero(v) {
  $('inputGenero').value = v;
  document.querySelectorAll('#opcionesGenero [data-genero]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.genero === v && (v !== '' || b.dataset.marcado === '1'))));
}
$('opcionesGenero').addEventListener('click', (e) => {
  const b = e.target.closest('[data-genero]');
  if (!b) return;
  document.querySelectorAll('#opcionesGenero [data-genero]').forEach((x) => { x.dataset.marcado = x === b ? '1' : ''; });
  marcarGenero(b.dataset.genero);
});
$('inputFoto').addEventListener('change', () => {
  const f = $('inputFoto').files[0];
  const p = $('previewFoto');
  if (!f) { p.classList.add('hidden'); return; }
  p.src = URL.createObjectURL(f);
  p.classList.remove('hidden');
});
$('btnCancelarX').onclick = () => $('btnCancelar').click();
['modalEditar', 'modalBorrar'].forEach((id) => $(id).addEventListener('click', (e) => { if (e.target.id === id) $(id).classList.add('hidden'); }));

// ---------- cupones: resumen ----------
async function cargarResumenCupones() {
  if (!uid) return;
  const { count, error } = await supabase.from('cuponesUsuarios').select('id', { count: 'exact', head: true }).eq('idUsuario', uid).eq('redimido', false);
  $('cuponesResumen').textContent = error ? t('mc.ver') : count ? t('mc.paraUsarN', { n: count }) : t('mc.ninguno');
  $('cuponesResumen').className = `text-[11px] ${count ? 'text-[#e76f00]' : 'text-slate-400'}`;
}

// ---------- favoritos ----------
async function cargarFavoritos() {
  if (!uid) return;
  const [c, l, p, e] = await Promise.allSettled([favComercios(), favLugares(), favPlayas(), favEventos()]);
  favs.comercios = c.value ?? []; favs.lugares = l.value ?? []; favs.playas = p.value ?? []; favs.eventos = e.value ?? [];
  [c, l, p, e].forEach((r) => { if (r.status === 'rejected') console.warn('Favoritos:', r.reason); });
  // abre en la primera pestaña que tenga algo
  if (!favs[tab].length) tab = ['comercios', 'lugares', 'playas', 'eventos'].find((k) => favs[k].length) || 'comercios';
  pintarFavoritos();
}

async function favComercios() {
  const { data, error } = await supabase.from('favoritosusuarios').select('idcomercio, creado_en, Comercios ( id, nombre, municipio, activo )').eq('idusuario', uid).order('creado_en', { ascending: false });
  if (error) throw error;
  const filas = (data || []).filter((x) => x.Comercios && x.Comercios.activo !== false);
  const ids = filas.map((x) => x.Comercios.id);
  const logos = new Map();
  if (ids.length) {
    const { data: imgs } = await supabase.from('imagenesComercios').select('idComercio, imagen').in('idComercio', ids).eq('logo', true);
    (imgs || []).forEach((i) => logos.set(i.idComercio, i.imagen?.startsWith('http') ? i.imagen : supabase.storage.from('galeriacomercios').getPublicUrl(i.imagen).data.publicUrl));
  }
  return filas.map((x) => ({ id: x.Comercios.id, nombre: x.Comercios.nombre, sub: x.Comercios.municipio || '', foto: logos.get(x.Comercios.id) || '', redonda: true,
    href: `${base}/perfilComercio.html?id=${x.Comercios.id}`, tabla: 'favoritosusuarios', col: 'idcomercio' }));
}

async function favLugares() {
  const { data, error } = await supabase.from('favoritosLugares').select('idlugar, creado_en, LugaresTuristicos ( id, nombre, municipio, activo, imagen )').eq('idusuario', uid).order('creado_en', { ascending: false });
  if (error) throw error;
  return (data || []).filter((x) => x.LugaresTuristicos && x.LugaresTuristicos.activo !== false).map((x) => ({
    id: x.LugaresTuristicos.id, nombre: x.LugaresTuristicos.nombre, sub: x.LugaresTuristicos.municipio || '', foto: fotoOk(x.LugaresTuristicos.imagen),
    href: `${base}/perfilLugar.html?id=${x.LugaresTuristicos.id}`, tabla: 'favoritosLugares', col: 'idlugar' }));
}

async function favPlayas() {
  const { data, error } = await supabase.from('favoritosPlayas').select('idplaya, creado_en, playa:playas ( id, nombre, municipio, activo, imagen, costa )').eq('idusuario', uid).order('creado_en', { ascending: false });
  if (error) throw error;
  const filas = (data || []).filter((x) => x.playa && x.playa.activo !== false);
  const portadas = new Map();
  if (filas.length) {
    const { data: imgs } = await supabase.from('imagenesPlayas').select('idPlaya, imagen').in('idPlaya', filas.map((x) => x.playa.id)).eq('portada', true);
    (imgs || []).forEach((i) => portadas.set(Number(i.idPlaya), i.imagen));
  }
  return filas.map((x) => ({ id: x.playa.id, nombre: x.playa.nombre, sub: [x.playa.municipio, x.playa.costa ? t('mc.costa', { c: x.playa.costa }) : ''].filter(Boolean).join(' · '),
    foto: fotoOk(portadas.get(Number(x.playa.id))) || fotoOk(x.playa.imagen), href: `${base}/perfilPlaya.html?id=${x.playa.id}`, tabla: 'favoritosPlayas', col: 'idplaya' }));
}

async function favEventos() {
  const { data, error } = await supabase.from('favoritosEventos')
    .select('idevento, creado_en, evento:eventos ( id, nombre, imagen, activo, eventos_municipios ( Municipios ( nombre ), eventoFechas ( fecha ) ) )')
    .eq('idusuario', uid).order('creado_en', { ascending: false });
  if (error) { if (/favoritosEventos/i.test(error.message || '')) return []; throw error; }
  return (data || []).filter((x) => x.evento).map((x) => {
    const sedes = x.evento.eventos_municipios || [];
    const fechas = sedes.flatMap((s) => (s.eventoFechas || []).map((f) => f.fecha)).sort();
    const prox = fechas.find((f) => f >= HOY);
    const pueblos = [...new Set(sedes.map((s) => s.Municipios?.nombre).filter(Boolean))];
    const cuando = prox ? (prox === HOY ? t('mc.hoy') : new Date(`${prox}T12:00:00`).toLocaleDateString(loc(), { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\./g, '')) : t('mc.yaPaso');
    return { id: x.evento.id, nombre: x.evento.nombre, sub: [cuando, pueblos.length > 1 ? t('mc.pueblosN', { n: pueblos.length }) : pueblos[0]].filter(Boolean).join(' · '),
      pasado: !prox, foto: fotoOk(x.evento.imagen), href: `${base}/perfilEvento.html?id=${x.evento.id}`, tabla: 'favoritosEventos', col: 'idevento' };
  }).sort((a, b) => Number(a.pasado) - Number(b.pasado));
}

const VACIO = {
  comercios: ['fa-store', 'mc.vacioComercios', 'mc.ctaComercios', '/index.html'],
  lugares: ['fa-location-dot', 'mc.vacioLugares', 'mc.ctaLugares', '/listadoLugares.html'],
  playas: ['fa-umbrella-beach', 'mc.vacioPlayas', 'mc.ctaPlayas', '/listadoPlayas.html'],
  eventos: ['fa-calendar-days', 'mc.vacioEventos', 'mc.ctaEventos', '/listadoEventos.html'],
};

function pintarFavoritos() {
  const total = Object.values(favs).reduce((a, l) => a + (l?.length || 0), 0);
  $('favTotal').textContent = total ? t('mc.guardados', { n: total }) : '';
  document.querySelectorAll('#favTabs [data-fav]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.fav === tab));
    const n = favs[b.dataset.fav]?.length || 0;
    b.querySelector('small').textContent = n ? n : '';
  });
  const lista = favs[tab] || [];
  $('favBuscarWrap').classList.toggle('hidden', lista.length < 8);
  const q = norm($('favBuscar').value);
  const filtrada = q ? lista.filter((x) => norm(`${x.nombre} ${x.sub}`).includes(q)) : lista;
  const mostrar = expandido || q ? filtrada : filtrada.slice(0, POR_VISTA);
  if (!lista.length) {
    const [ic, txt, cta, href] = VACIO[tab];
    $('favLista').innerHTML = `<div class="py-6 text-center"><i class="fa-solid ${ic} text-[22px] text-slate-300"></i><p class="mt-1.5 text-[13px] text-slate-500">${esc(t(txt))}</p><a href="${base}${href}" class="inline-block mt-2 text-[13px] font-medium text-[#1e6f86]">${esc(t(cta))}</a></div>`;
  } else {
    $('favLista').innerHTML = mostrar.map((x, i) => `<div class="flex items-center gap-3 py-2.5">
      <a href="${x.href}" class="flex items-center gap-3 min-w-0 flex-1">
        <img src="${esc(x.foto || SIN_FOTO)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${SIN_FOTO}'" class="${x.redonda ? 'w-11 h-11 rounded-full object-contain p-0.5 border border-slate-200' : 'w-14 h-11 rounded-xl object-cover'} bg-slate-100 shrink-0 ${x.pasado ? 'grayscale opacity-60' : ''}">
        <span class="min-w-0"><span class="block text-[14px] font-medium truncate ${x.pasado ? 'text-slate-400' : 'text-slate-800'}">${esc(x.nombre)}</span><span class="block text-[12px] text-slate-500 truncate">${esc(x.sub)}</span></span>
      </a>
      <button type="button" data-quitar="${i}" class="w-9 h-9 shrink-0 rounded-full text-[#e11d48] hover:bg-rose-50" aria-label="${esc(t('mc.quitarFav'))}"><i class="fa-solid fa-heart"></i></button>
    </div>`).join('') || `<p class="py-5 text-center text-[13px] text-slate-400">${esc(t('mc.nadaNombre'))}</p>`;
  }
  const resto = filtrada.length - mostrar.length;
  $('favVerMas').classList.toggle('hidden', !(resto > 0 || (expandido && filtrada.length > POR_VISTA && !q)));
  $('favVerMas').textContent = resto > 0 ? t('mc.verTodos', { n: filtrada.length }) : t('mc.verMenos');
  $('favLista').dataset.vista = JSON.stringify(mostrar.map((x) => x.id));
}

$('favTabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-fav]');
  if (!b || !favs.comercios) return;
  tab = b.dataset.fav; expandido = false; $('favBuscar').value = '';
  pintarFavoritos();
});
$('favBuscar').addEventListener('input', pintarFavoritos);
$('favVerMas').onclick = () => { expandido = !expandido; pintarFavoritos(); };
$('favLista').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-quitar]');
  if (!b) return;
  const ids = JSON.parse($('favLista').dataset.vista || '[]');
  const id = ids[Number(b.dataset.quitar)];
  const lista = favs[tab];
  const pos = lista.findIndex((x) => x.id === id);
  if (pos < 0) return;
  const item = lista[pos];
  const t = tab;
  b.disabled = true;
  const { error } = await supabase.from(item.tabla).delete().eq('idusuario', uid).eq(item.col, item.id);
  if (error) { b.disabled = false; aviso(t('mc.noQuitar')); return; }
  lista.splice(pos, 1);
  pintarFavoritos();
  aviso(t('mc.quitaste', { nombre: item.nombre }), { texto: t('mc.deshacer'), fn: async () => {
    const { error: e2 } = await supabase.from(item.tabla).insert({ idusuario: uid, [item.col]: item.id });
    if (e2) { aviso(t('mc.noDeshacer')); return; }
    favs[t].splice(pos, 0, item);
    pintarFavoritos();
  } });
});

// ---------- idioma ----------
const selIdioma = $('selIdioma');
selIdioma.value = (getLang() || 'es').split('-')[0];
if (!selIdioma.value) selIdioma.value = 'es';
selIdioma.addEventListener('change', () => { setLang(selIdioma.value); aviso(t('mc.idiomaCambiado')); });

// ---------- pedir que borren la cuenta (no borra nada al instante; el admin la atiende) ----------
async function revisarSolicitud() {
  if (!uid) return;
  const { data } = await supabase.from('solicitudes_borrar_cuenta').select('id, estado, creado').eq('usuario_id', uid).eq('estado', 'pendiente').maybeSingle();
  if (data) {
    $('textoBorrar').setAttribute('data-i18n', 'mc.borrarPendiente');
    $('textoBorrar').textContent = t('mc.borrarPendiente');
    $('btnBorrarCuenta').dataset.pendiente = '1';
  }
}
window.addEventListener('cuenta:perfil', revisarSolicitud);
if (window.__cuentaPerfil) revisarSolicitud();

$('btnBorrarCuenta').onclick = () => {
  if ($('btnBorrarCuenta').dataset.pendiente) { aviso(t('mc.yaRecibimos')); return; }
  $('errorBorrar').classList.add('hidden');
  $('modalBorrar').classList.remove('hidden');
};
['btnCerrarBorrar', 'btnCancelarBorrar'].forEach((id) => { $(id).onclick = () => $('modalBorrar').classList.add('hidden'); });
$('btnConfirmarBorrar').onclick = async () => {
  const btn = $('btnConfirmarBorrar');
  btn.disabled = true; btn.textContent = t('mc.enviando');
  const email = window.__cuentaPerfil?.perfil?.email || window.__cuentaPerfil?.user?.email || null;
  const { error } = await supabase.from('solicitudes_borrar_cuenta').insert({ usuario_id: uid, email, motivo: $('motivoBorrar').value.trim().slice(0, 500) || null });
  btn.disabled = false; btn.textContent = t('mc.borrarBoton');
  if (error) {
    $('errorBorrar').textContent = t('mc.noEnviar');
    $('errorBorrar').classList.remove('hidden');
    return;
  }
  $('modalBorrar').classList.add('hidden');
  $('textoBorrar').setAttribute('data-i18n', 'mc.borrarPendiente');
  $('textoBorrar').textContent = t('mc.borrarPendiente');
  $('btnBorrarCuenta').dataset.pendiente = '1';
  aviso(t('mc.enviada'));
};

// Traducir la página y volver a pintar lo dinámico al cambiar de idioma
translateDom();
window.addEventListener('lang:changed', () => {
  if (window.__cuentaPerfil) pintarPerfil(window.__cuentaPerfil);
  if (favs.comercios) pintarFavoritos();
  cargarResumenCupones();
});
