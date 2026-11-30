// Inicio del panel: resumen de UN negocio (el de ?id= o el único que tiene la persona).
// Con varios negocios y sin ?id= se queda la lista "Tus negocios" de dashboardComercio.js.
import { supabase } from '../shared/supabaseClient.js';
import { renderBusinessChrome } from '../shared/businessChrome.js';
import { resolverPlanComercio } from '../shared/planes.js';
import { fetchResumenInicio } from '../shared/businessAnalytics.js';

const ROLES_ADMIN = new Set(['admin', 'owner', 'superadmin', 'app_admin', 'app_owner', 'app_superadmin']);
const API_IMAGEN = ['localhost', '127.0.0.1'].includes(location.hostname)
  ? 'http://localhost:8888/.netlify/functions/imagen-revisar'
  : 'https://test.findixi.com/.netlify/functions/imagen-revisar';
const PUBLICO = 'https://test.findixi.com';

const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const urlLogo = (l) => (!l ? '' : /^https?:/i.test(l) ? l : supabase.storage.from('galeriacomercios').getPublicUrl(l).data.publicUrl);
const candado = (plan) => `<span class="ml-auto shrink-0 rounded-full bg-[#fff1e0] px-2 py-0.5 text-[11px] font-medium text-[#b45309]"><i class="fa-solid fa-lock mr-1 text-[9px]"></i>${plan}</span>`;

async function misNegocios(userId) {
  const [{ data: rel }, { data: own }] = await Promise.all([
    supabase.from('UsuarioComercios').select('idComercio').eq('idUsuario', userId),
    supabase.from('Comercios').select('id').eq('owner_user_id', userId),
  ]);
  return [...new Set([...(rel || []).map((r) => Number(r.idComercio)), ...(own || []).map((r) => Number(r.id))].filter(Boolean))];
}

function item(ok, texto, extra = '') {
  return `<li class="flex items-center gap-2.5 text-[14px] ${ok ? 'text-[#6b8090]' : ''}">
    <span class="grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full ${ok ? 'bg-[#e8f6ee] text-[#1f7a45]' : 'border-2 border-[#cfd8de]'}">${ok ? '<i class="fa-solid fa-check text-[11px]"></i>' : ''}</span>
    <span>${texto}</span>${extra}</li>`;
}

async function avisoPedidos(id, token) {
  try {
    const r = await fetch(API_IMAGEN, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ accion: 'mis_solicitudes', idComercio: id }),
    }).then((x) => x.json());
    let visto = '';
    try { visto = localStorage.getItem(`findixi_pedidos_visto_${id}`) || ''; } catch { /* sin almacenamiento */ }
    const p = (r?.pedidos || []).find((x) => x.estado !== 'pendiente' && !x.por_ai && x.revisado && x.revisado > visto);
    if (!p) return '';
    const NOMBRE = { logo: 'cambio de logo', galeria: 'foto para la galería', nombre: 'cambio de nombre', coordenadas: 'cambio de ubicación' };
    const ok = p.estado === 'aprobada';
    const titulo = ok ? `Findixi aprobó tu ${NOMBRE[p.campo] || 'pedido'}` : p.estado === 'cancelada' ? 'Findixi quitó un cambio tuyo' : `Findixi no aprobó tu ${NOMBRE[p.campo] || 'pedido'}`;
    const razon = (p.razones || []).join(' ') || (ok ? '' : 'No cumple con las guías de Findixi.');
    return `<section class="tarjeta flex items-start gap-3 border ${ok ? 'border-[#bfe5cf] !bg-[#f1faf4]' : 'border-[#f5c2bd] !bg-[#fff5f4]'}">
      <span class="${ok ? 'text-[#1f7a45]' : 'text-[#a3261b]'} mt-0.5"><i class="fa-solid ${ok ? 'fa-circle-check' : 'fa-circle-xmark'} text-[18px]"></i></span>
      <div class="min-w-0 flex-1"><p class="text-[15px] font-semibold">${esc(titulo)}</p>${razon ? `<p class="text-[14px] text-[#5b4636]">${esc(razon)}</p>` : ''}</div>
      <a href="./editarPerfilComercio.html?id=${id}#fotos" class="whitespace-nowrap text-[13px] font-medium text-[#c2570c] hover:underline">Ver mis pedidos</a></section>`;
  } catch { return ''; }
}

async function pintarInicio(id, user, cuantos) {
  const { data: { session } } = await supabase.auth.getSession();
  const [{ data: c }, { count: horas }, { count: menus }, { data: perfil }, numeros] = await Promise.all([
    supabase.from('Comercios').select('*').eq('id', id).maybeSingle(),
    supabase.from('Horarios').select('idComercio', { count: 'exact', head: true }).eq('idComercio', id),
    supabase.from('menus').select('id', { count: 'exact', head: true }).eq('idComercio', id).eq('activo', true),
    supabase.from('usuarios').select('nombre').eq('id', user.id).maybeSingle(),
    fetchResumenInicio(id, 30).catch(() => null),
  ]);
  if (!c) return false;

  const plan = resolverPlanComercio(c);
  const nivel = Number(plan.nivel || 0);
  const nombre = String(perfil?.nombre || user.user_metadata?.full_name || '').trim().split(/\s+/)[0];
  const logo = urlLogo(c.logo);
  const sale = c.activo === true;
  const redes = ['facebook', 'instagram', 'tiktok', 'webpage'].some((k) => String(c[k] || '').trim());
  const ed = `./editarPerfilComercio.html?id=${id}`;
  const pasos = [
    [!!c.logo, 'Logo', ''],
    [!!c.portada, 'Foto de portada', ''],
    [!!(String(c.telefono || '').trim() && String(c.direccion || '').trim()), 'Teléfono y dirección', ''],
    [(horas || 0) > 0, 'Horario', `<a href="${ed}#horario" class="ml-auto text-[13px] font-medium text-[#c2570c]">Añadir</a>`],
    [!!String(c.descripcion || '').trim(), 'Descripción', nivel >= 1 ? `<a href="${ed}#general" class="ml-auto text-[13px] font-medium text-[#c2570c]">Añadir</a>` : candado('Regular')],
    [redes, 'Redes sociales', nivel >= 1 ? `<a href="${ed}#general" class="ml-auto text-[13px] font-medium text-[#c2570c]">Añadir</a>` : candado('Regular')],
    [(menus || 0) > 0, 'Menú digital', nivel >= 2 ? `<a href="./adminMenuComercio.html?id=${id}" class="ml-auto text-[13px] font-medium text-[#c2570c]">Crear</a>` : candado('Plus')],
  ];
  const hechos = pasos.filter((p) => p[0]).length;
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

  $('inicioNegocio').innerHTML = `
    <div><h1 class="text-[26px] font-semibold leading-tight">¡Hola${nombre ? `, ${esc(nombre)}` : ''}!</h1>
      <p class="text-[14px] text-[#4b6476]">Esto es lo que está pasando con tu negocio.</p></div>

    <section class="tarjeta flex flex-wrap items-center gap-4">
      ${logo ? `<img src="${esc(logo)}" alt="" class="h-16 w-16 rounded-full bg-white object-contain shadow-[0_-6px_10px_-4px_rgba(0,0,0,.3)]">`
        : '<div class="grid h-16 w-16 place-items-center rounded-full bg-[#f1f5f8] text-[#9aaab6]"><i class="fa-solid fa-store"></i></div>'}
      <div class="min-w-0 flex-1 basis-[180px]"><p class="truncate text-[19px] font-semibold">${esc(c.nombre)}</p>
        <p class="text-[13px] text-[#4b6476]">${esc([c.municipio, plan.nombre].filter(Boolean).join(' · '))}</p></div>
      <div class="flex w-full items-center justify-between gap-1.5 sm:w-auto sm:flex-col sm:items-end">
        <span class="rounded-full px-2.5 py-1 text-[13px] font-medium ${sale ? 'bg-[#e8f6ee] text-[#1f7a45]' : 'bg-[#eef2f5] text-[#4b6476]'}">${sale ? 'Sale en Findixi' : 'Todavía no sale en Findixi'}</span>
        <a href="${PUBLICO}/perfilComercio.html?id=${id}" target="_blank" rel="noopener" class="text-[13px] font-medium text-[#c2570c] hover:underline">Ver cómo se ve</a>
      </div>
    </section>

    <div data-reclamo-comercio="${id}" class="hidden"></div>
    <div id="avisoPedidosInicio"></div>

    <div class="grid grid-cols-3 gap-2 sm:gap-3">
      <div class="tarjeta !px-3 sm:!px-4"><p class="text-[12px] sm:text-[13px] text-[#4b6476]">Visitas al perfil</p><p class="mt-0.5 text-[28px] font-semibold leading-tight">${n(numeros?.viewsProfile)}</p><p class="text-[12px] text-[#4b6476]">últimos 30 días</p></div>
      <div class="tarjeta !px-3 sm:!px-4"><p class="text-[12px] sm:text-[13px] text-[#4b6476]">Llamadas y clics</p><p class="mt-0.5 text-[28px] font-semibold leading-tight">${n(numeros?.clicksTotal)}</p><p class="text-[12px] text-[#4b6476]">últimos 30 días</p></div>
      <div class="tarjeta !px-3 sm:!px-4"><p class="text-[12px] sm:text-[13px] text-[#4b6476]">Favoritos</p><p class="mt-0.5 text-[28px] font-semibold leading-tight">${n(numeros?.favoritesLive)}</p><p class="text-[12px] text-[#4b6476]">personas</p></div>
    </div>

    ${hechos < pasos.length ? `<section class="tarjeta">
      <div class="flex items-baseline justify-between"><h2 class="text-[17px] font-semibold">Completa tu perfil</h2><span class="text-[13px] text-[#4b6476]">${hechos} de ${pasos.length}</span></div>
      <div class="my-3 h-2 rounded-full bg-[#e3e9ee]"><div class="h-2 rounded-full bg-[#fb8500]" style="width:${Math.round((hechos / pasos.length) * 100)}%"></div></div>
      <ul class="grid gap-x-6 gap-y-2.5 sm:grid-cols-2">${pasos.map(([ok, t, x]) => item(ok, t, ok ? '' : x)).join('')}</ul>
      <a href="${ed}" class="mt-3 inline-block text-[13px] font-medium text-[#c2570c] hover:underline">Editar mi negocio</a>
    </section>` : ''}

    <section class="tarjeta flex flex-wrap items-center gap-3.5">
      <span class="text-[#fb8500]"><i class="fa-regular fa-sun text-[20px]"></i></span>
      <div class="min-w-[200px] flex-1"><p class="text-[15px] font-semibold">¿Qué hay hoy en tu negocio?</p>
        <p class="text-[13px] text-[#4b6476]">Publica en Lo de Hoy: música en vivo, un especial, lo que sea.</p></div>
      <a href="./publicacionesHoy.html?id=${id}" class="inline-flex min-h-[44px] items-center rounded-xl bg-[#fb8500] px-4 font-semibold text-white">Publicar algo</a>
    </section>`;
  $('inicioNegocio').classList.remove('hidden');
  $('tarjetaUsuario')?.classList.add('hidden');
  $('seccionComercios')?.classList.toggle('hidden', cuantos <= 1);
  window.pintarAvisosReclamo?.();
  if (session?.access_token) avisoPedidos(id, session.access_token).then((html) => { if (html && $('avisoPedidosInicio')) $('avisoPedidosInicio').outerHTML = html; });
  return true;
}

function esqueleto() {
  $('tarjetaUsuario')?.classList.add('hidden');
  if ($('inicioNegocio').dataset.esqueleto) return;
  $('inicioNegocio').dataset.esqueleto = '1';
  $('inicioNegocio').innerHTML = `<div class="animate-pulse space-y-3.5"><div class="h-8 w-48 rounded-lg bg-[#dde5ea]"></div>
    <div class="h-24 rounded-[18px] bg-white"></div><div class="grid grid-cols-3 gap-3"><div class="h-24 rounded-[18px] bg-white"></div><div class="h-24 rounded-[18px] bg-white"></div><div class="h-24 rounded-[18px] bg-white"></div></div></div>`;
  $('inicioNegocio').classList.remove('hidden');
}

(async () => {
  // Con ?id= ya sabemos que es un negocio: el esqueleto sale enseguida
  const conId = Number(new URLSearchParams(location.search).get('id') || 0) > 0;
  if (conId) { esqueleto(); $('seccionComercios')?.classList.add('hidden'); }
  const { data: { session } } = await supabase.auth.getSession();
  const user = session?.user;
  if (!user) { location.href = './login.html'; return; }
  const esAdmin = ROLES_ADMIN.has(String(user.app_metadata?.rol_app || '').toLowerCase());
  const ids = await misNegocios(user.id).catch(() => []);
  let id = Number(new URLSearchParams(location.search).get('id') || 0);
  if (id && !esAdmin && !ids.includes(id)) id = 0;
  if (!id && ids.length === 1) id = ids[0];

  void renderBusinessChrome({ active: 'dashboard', idComercio: id, basePath: '.', title: 'Inicio', showBack: false, showFooter: Boolean(id) });
  if (!id) { // varios negocios: se queda la lista
    $('inicioNegocio').classList.add('hidden'); $('tarjetaUsuario')?.classList.remove('hidden'); $('seccionComercios')?.classList.remove('hidden');
    return;
  }
  if (!new URLSearchParams(location.search).get('id')) history.replaceState(null, '', `?id=${id}`);
  esqueleto();
  const ok = await pintarInicio(id, user, ids.length).catch((e) => { console.warn('[inicio]', e); return false; });
  if (!ok) $('inicioNegocio').classList.add('hidden');
})();
