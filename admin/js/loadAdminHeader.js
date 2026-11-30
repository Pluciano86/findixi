import { resolvePath, applyResolvedPaths } from '../shared/pathResolver.js';
import { supabase } from '../shared/supabaseClient.js';

const USER_PLACEHOLDER = 'https://placehold.co/64x64?text=U';
const SUPABASE_PUBLIC_STORAGE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/';

async function fetchHeaderTemplate() {
  const response = await fetch('./shared/adminHeader.html');
  if (!response.ok) {
    throw new Error(`No se pudo cargar el header (${response.status})`);
  }
  return response.text();
}

export async function loadAdminHeader(containerId = 'headerContainer') {
  const container = document.getElementById(containerId);
  if (!container) return;

  try {
    const html = await fetchHeaderTemplate();
    container.innerHTML = html;
  } catch (error) {
    console.error('Error cargando el header de administración:', error);
    return;
  }

  applyResolvedPaths(container);
  markActiveSidebarLink(container);
  hydrateSidebarUser(container).catch((error) => {
    console.warn('No se pudo cargar el usuario en sidebar:', error);
  });

  // Celular: "Más" abre la ventanita con el resto de las opciones
  const sheet = container.querySelector('.fxa-sheet');
  const fondo = container.querySelector('.fxa-sheet-bg');
  const btnMas = container.querySelector('[data-mas]');
  if (sheet && fondo && btnMas) {
    const abrir = (si) => {
      sheet.hidden = !si;
      fondo.hidden = !si;
      btnMas.setAttribute('aria-expanded', String(si));
      if (si) sheet.querySelector('a,button')?.focus();
    };
    btnMas.addEventListener('click', () => abrir(true));
    container.querySelectorAll('[data-cerrar-mas]').forEach((el) => el.addEventListener('click', () => abrir(false)));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) { abrir(false); btnMas.focus(); } });
    // Si la página abierta está dentro de "Más", se marca "Más"
    btnMas.classList.toggle('is-active', Boolean(sheet.querySelector('a.is-active')));
  }

  container.querySelectorAll('[data-salir]').forEach((el) => el.addEventListener('click', async () => {
    try { await supabase.auth.signOut(); } catch (_e) { /* noop */ }
    window.location.href = resolvePath('login.html') || './login.html';
  }));

  pintarPendientesModeracion(container).catch(() => {});
  pintarEventosPorAprobar(container).catch(() => {});

  // Asegurar que otros elementos con data-resolve-path en el documento también se actualicen.
  applyResolvedPaths(document);
}

function normalizePathname(pathname) {
  let value = String(pathname || '').trim().toLowerCase();
  if (!value) return '/';
  value = value.split('?')[0].split('#')[0];
  if (!value.startsWith('/')) value = `/${value}`;
  value = value.replace(/\/+/g, '/');
  if (value.endsWith('/admin')) value = `${value}/index.html`;
  if (value.endsWith('/')) value = `${value}index.html`;
  return value;
}

function pageKey(pathname) {
  const normalized = normalizePathname(pathname);
  const last = normalized.split('/').filter(Boolean).pop() || 'index.html';
  return last.replace(/\.html$/i, '');
}

function markActiveSidebarLink(container) {
  const links = Array.from(container.querySelectorAll('a[data-sidebar-link]'));
  if (!links.length) return;

  const currentPath = normalizePathname(window.location.pathname);
  const currentKey = pageKey(currentPath);

  links.forEach((link) => {
    const href = link.getAttribute('href');
    if (!href || href === '#') {
      link.classList.remove('is-active');
      return;
    }

    let targetPath = '';
    try {
      targetPath = normalizePathname(new URL(href, window.location.origin).pathname);
    } catch (_error) {
      link.classList.remove('is-active');
      return;
    }

    const targetKey = pageKey(targetPath);
    const isActive = currentPath === targetPath || currentKey === targetKey;
    link.classList.toggle('is-active', isActive);
  });
}

function resolveUserImagePath(imageValue) {
  const raw = String(imageValue || '').trim();
  if (!raw) return USER_PLACEHOLDER;
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  return `${SUPABASE_PUBLIC_STORAGE}${raw}`;
}

async function hydrateSidebarUser(container) {
  const photoEl = container.querySelector('#sidebarUserPhoto');
  const nameEl = container.querySelector('#sidebarUserName');
  const roleEl = container.querySelector('#sidebarUserRole');
  if (!photoEl || !nameEl || !roleEl) return;

  photoEl.src = USER_PLACEHOLDER;
  nameEl.textContent = 'Usuario';
  roleEl.textContent = 'Sin sesión';

  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;

  const user = authData?.user;
  if (!user) return;

  let displayName = String(user.user_metadata?.full_name || '').trim() || (user.email || 'Usuario');
  let displayRole = String(user.user_metadata?.rol_app || user.app_metadata?.rol_app || '').trim() || 'Admin';
  let image = String(user.user_metadata?.avatar_url || '').trim();

  const { data: profile, error: profileError } = await supabase
    .from('usuarios')
    .select('nombre, apellido, imagen, rol_app')
    .eq('id', user.id)
    .maybeSingle();

  if (!profileError && profile) {
    const fullName = `${profile.nombre || ''} ${profile.apellido || ''}`.trim();
    if (fullName) displayName = fullName;
    if (profile.rol_app) displayRole = String(profile.rol_app).trim();
    if (profile.imagen) image = profile.imagen;
  }

  photoEl.src = resolveUserImagePath(image);
  photoEl.onerror = () => {
    photoEl.src = USER_PLACEHOLDER;
  };
  nameEl.textContent = displayName;
  roleEl.textContent = displayRole;
}

// Numerito naranja en Moderación: reclamos de negocios por revisar
async function pintarPendientesModeracion(container) {
  const { count, error } = await supabase
    .from('reclamos_comercio')
    .select('id', { count: 'exact', head: true })
    .in('estado', ['en_revision', 'pendiente_revision']);
  if (error) return;
  container.querySelectorAll('[data-badge-moderacion]').forEach((el) => {
    el.textContent = count > 99 ? '99+' : String(count || '');
    el.hidden = !count;
    el.setAttribute('aria-label', `${count} por revisar`);
  });
}

export { resolvePath };

// Asistente de IA (botón flotante) en todas las páginas del admin.
import('./asistenteAdmin.js').catch((e) => console.warn('Asistente no disponible', e));

async function pintarEventosPorAprobar(container) {
  const { count, error } = await supabase
    .from('eventos_sugeridos')
    .select('id', { count: 'exact', head: true })
    .eq('estado', 'pendiente');
  if (error) return;
  container.querySelectorAll('[data-badge-eventos]').forEach((el) => {
    el.textContent = count > 99 ? '99+' : String(count || '');
    el.hidden = !count;
    el.setAttribute('aria-label', `${count} por aprobar`);
  });
}
