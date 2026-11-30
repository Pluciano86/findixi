import { supabase } from './supabaseClient.js';
import { resolverCtaPrincipalComercio } from './utils.js';

const BUSINESS_LOGO_URL = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/FindixiBusiness.png';
const DEFAULT_PRIMARY = {
  profileType: 'menu',
  label: 'Menu',
};
const SELECT_COMERCIO_BASE = 'id, categoria, plan_nivel, plan_nombre, logo';
let categoriasProfilePromise = null;
const RESTAURANTE_KEYWORDS = [
  'restaurante',
  'restaurantes',
  'restaurant',
  'restaurants',
  'restaurantes y jangueo',
  'comida',
  'food',
  'cafe',
  'cafeteria',
  'bar',
  'panaderia',
  'pizzeria',
  'pizza',
  'burger',
  'taco',
  'sushi',
];
const JANGUEO_KEYWORDS = [
  'jangueo',
  'jangueos',
  'night',
  'nightlife',
  'discoteca',
  'club',
  'lounge',
  'pub',
  'cocktail',
  'coctel',
  'barra',
];
const BEAUTY_KEYWORDS = [
  'beauty',
  'belleza',
  'barber',
  'barberia',
  'salon',
  'studio',
  'estudio',
  'spa',
  'nails',
  'unas',
  'estetica',
  'cosmetica',
  'maquillaje',
];
const FASHION_KEYWORDS = [
  'ropa',
  'accesorio',
  'accesorios',
  'moda',
  'boutique',
  'fashion',
  'zapateria',
  'joyeria',
  'cartera',
  'carteras',
];

function normalizeText(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function addStylesOnce() {
  if (document.getElementById('fx-business-chrome-styles')) return;

  const style = document.createElement('style');
  style.id = 'fx-business-chrome-styles';
  style.textContent = `
    body.fx-business-shell { padding-top: 70px; padding-bottom: 88px; }
    body.fx-business-shell.fx-business-shell-no-footer { padding-bottom: 16px; }
    .fx-business-header {
      position: fixed; top: 0; left: 0; right: 0; z-index: 40; height: 64px;
      background: #023047; border-bottom: 3px solid #f58220; color: #fff;
      display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 0 16px;
      font-family: 'Kanit', sans-serif;
    }
    .fx-business-header-left { display: flex; align-items: center; gap: 6px; min-width: 0; }
    .fx-business-header-left a { display: flex; align-items: center; }
    .fx-business-logo { height: 40px; width: auto; max-width: 180px; object-fit: contain; }
    .fx-business-header-btn {
      display: inline-flex; align-items: center; justify-content: center; min-width: 44px; min-height: 44px;
      color: #fff; border: 0; background: transparent; font: 600 14px 'Kanit', sans-serif; cursor: pointer; text-decoration: none; border-radius: 10px;
    }
    .fx-business-header-btn:hover { background: rgba(255,255,255,0.1); }
    .fx-business-header-btn.back { font-size: 22px; }
    .fx-business-header-btn.logout { gap: 6px; padding: 0 10px; }
    .fx-ico { width: 22px; height: 22px; flex-shrink: 0; }

    /* Celular: barra abajo con 4 íconos + Más */
    .fx-business-tabbar {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; background: #fff; border-top: 1px solid #e3eaef;
      display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); padding: 6px 6px calc(10px + env(safe-area-inset-bottom));
      font-family: 'Kanit', sans-serif;
    }
    .fx-tab {
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: 56px;
      color: #64748b; font-size: 11px; text-decoration: none; background: none; border: 0; cursor: pointer; font-family: inherit;
    }
    .fx-tab .fx-tab-ico { display: flex; padding: 3px 14px; border-radius: 999px; }
    .fx-tab.active { color: #c2570c; font-weight: 600; }
    .fx-tab.active .fx-tab-ico { background: #fff1e0; }
    .fx-sheet-backdrop { position: fixed; inset: 0; z-index: 50; background: rgba(2,48,71,0.45); }
    .fx-sheet {
      position: fixed; left: 0; right: 0; bottom: 0; z-index: 51; background: #fff; border-radius: 24px 24px 0 0;
      padding: 10px 16px calc(24px + env(safe-area-inset-bottom)); font-family: 'Kanit', sans-serif; color: #0f2a3a;
      box-shadow: 0 -12px 30px -16px rgba(2,48,71,0.5); max-height: 80vh; overflow: auto;
    }
    .fx-sheet-handle { display: block; width: 40px; height: 5px; border-radius: 999px; background: #d5dee5; margin: 0 auto 10px; }
    .fx-sheet h2 { margin: 0 4px 6px; font-size: 18px; font-weight: 600; color: #023047; }
    .fx-sheet-close { margin-top: 10px; width: 100%; min-height: 46px; border-radius: 999px; border: 1px solid #d5dee5; background: #fff; font: 500 15px 'Kanit', sans-serif; color: #023047; cursor: pointer; }

    /* Opción de menú (lado izquierdo y ventanita del celular) */
    .fx-nav-item {
      display: flex; align-items: center; gap: 12px; padding: 11px 12px; border-radius: 12px; min-height: 44px; box-sizing: border-box;
      color: #0f2a3a; font: 400 15px 'Kanit', sans-serif; text-decoration: none; background: none; border: 0; width: 100%; text-align: left; cursor: pointer;
    }
    .fx-nav-item:hover { background: #f1f5f8; }
    .fx-nav-item .fx-ico { color: #1e6f86; }
    .fx-nav-item.locked { color: #64748b; }
    .fx-nav-item.active { background: #fff1e0; color: #c2570c; font-weight: 600; }
    .fx-nav-item.active .fx-ico { color: #c2570c; }
    .fx-nav-item.danger, .fx-nav-item.danger .fx-ico { color: #b91c1c; }
    .fx-nav-item span.fx-label { flex: 1; }
    .fx-lock { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 500; color: #9a4508; background: #fff1e0; border-radius: 999px; padding: 2px 8px; }
    .fx-lock svg { width: 11px; height: 11px; }
    .fx-sep { height: 1px; background: #e3eaef; margin: 8px 0; }

    /* Computadora: menú al lado */
    .fx-business-sidebar { display: none; }
    @media (min-width: 1024px) {
      body.fx-business-shell:not(.fx-business-shell-no-footer) { padding-left: 248px; padding-bottom: 24px; }
      .fx-business-tabbar { display: none; }
      .fx-business-header-btn.back { display: none; }
      .fx-business-sidebar {
        display: flex; flex-direction: column; gap: 2px; position: fixed; top: 67px; bottom: 0; left: 0; width: 248px; z-index: 39;
        background: #fff; border-right: 1px solid #e3eaef; padding: 18px 14px; box-sizing: border-box; overflow-y: auto; font-family: 'Kanit', sans-serif;
      }
      .fx-biz-card {
        display: flex; align-items: center; gap: 10px; padding: 10px; border: 1px solid #e3eaef; border-radius: 14px; margin-bottom: 12px;
        text-decoration: none; color: #0f2a3a;
      }
      .fx-biz-card:hover { border-color: #3ea6c4; }
      .fx-biz-logo { width: 40px; height: 40px; border-radius: 12px; background: #023047; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 600; font-size: 15px; flex-shrink: 0; overflow: hidden; }
      .fx-biz-logo img { width: 100%; height: 100%; object-fit: cover; }
      .fx-biz-name { font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .fx-biz-plan { font-size: 12px; color: #1e6f86; }
      .fx-sidebar-bottom { margin-top: auto; padding-top: 12px; border-top: 1px solid #e3eaef; display: flex; flex-direction: column; gap: 2px; }
    }
  `;
  document.head.appendChild(style);
}

function withBasePath(basePath = '.', fileName = '', idComercio = 0) {
  const base = String(basePath || '.').replace(/\/+$/, '') || '.';
  const id = Number(idComercio);
  const prefix = base === '.' ? './' : `${base}/`;
  const suffix = Number.isFinite(id) && id > 0 ? `?id=${id}` : '';
  return `${prefix}${String(fileName || '').replace(/^\/+/, '')}${suffix}`;
}

function parseCategoriaTokens(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value.flatMap((item) => parseCategoriaTokens(item));
  if (typeof value === 'object') {
    const id = Number(value?.id);
    if (Number.isFinite(id) && id > 0) return [String(id)];
    if (value?.nombre) return [String(value.nombre)];
    return [];
  }
  const raw = String(value || '').trim();
  if (!raw) return [];
  return raw
    .split(/[|,;/]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function isMissingColumnError(error) {
  const msg = String(error?.message || '').toLowerCase();
  return msg.includes('column') && msg.includes('does not exist');
}

async function fetchCategoriasProfileMap() {
  if (!categoriasProfilePromise) {
    categoriasProfilePromise = (async () => {
      const byIdType = new Map();
      const byNameType = new Map();
      const byIdName = new Map();
      const attempts = [
        { select: 'id, nombre, tipo_perfil', hasTipoPerfil: true },
        { select: 'id, nombre', hasTipoPerfil: false },
      ];

      for (const attempt of attempts) {
        const { data, error } = await supabase.from('Categorias').select(attempt.select);
        if (error) {
          if (isMissingColumnError(error)) continue;
          return { byIdType, byNameType, byIdName };
        }

        (Array.isArray(data) ? data : []).forEach((row) => {
          const id = Number(row?.id);
          const nombre = String(row?.nombre || '').trim();
          const tipo = attempt.hasTipoPerfil ? normalizeText(row?.tipo_perfil) : '';
          if (Number.isFinite(id) && id > 0 && nombre) byIdName.set(id, normalizeText(nombre));
          if (!['menu', 'servicios', 'tienda'].includes(tipo)) return;
          if (Number.isFinite(id) && id > 0) byIdType.set(id, tipo);
          if (nombre) byNameType.set(normalizeText(nombre), tipo);
        });
        return { byIdType, byNameType, byIdName };
      }

      return { byIdType, byNameType, byIdName };
    })();
  }
  return categoriasProfilePromise;
}

async function fetchComercioLite(idComercio) {
  const id = Number(idComercio);
  if (!Number.isFinite(id) || id <= 0) return null;

  const attempts = [
    `${SELECT_COMERCIO_BASE}, nombre, idCategoria, idcategoria, categorias, subCategorias, tipo_perfil, tiendaFisica, tiendaOnline`,
    `${SELECT_COMERCIO_BASE}, nombre, idCategoria, idcategoria, categorias, subCategorias, tipo_perfil`,
    `${SELECT_COMERCIO_BASE}, nombre, idCategoria, idcategoria, categorias, subCategorias`,
    `${SELECT_COMERCIO_BASE}, nombre, idCategoria, idcategoria`,
    `${SELECT_COMERCIO_BASE}, nombre, idCategoria`,
    `${SELECT_COMERCIO_BASE}, nombre, idcategoria`,
    `${SELECT_COMERCIO_BASE}, nombre`,
    SELECT_COMERCIO_BASE,
  ];

  for (const selectExpr of attempts) {
    const { data, error } = await supabase.from('Comercios').select(selectExpr).eq('id', id).maybeSingle();
    if (!error) return data || null;
    if (!isMissingColumnError(error)) return null;
  }

  return null;
}

function resolveCategoryProfileTypes(comercio = null, categoriasMap = { byIdType: new Map(), byNameType: new Map() }) {
  if (!comercio) return [];
  const tokens = [
    ...parseCategoriaTokens(comercio?.idCategoria),
    ...parseCategoriaTokens(comercio?.idcategoria),
    ...parseCategoriaTokens(comercio?.categoria),
    ...parseCategoriaTokens(comercio?.categorias),
    ...parseCategoriaTokens(comercio?.subCategorias),
    ...parseCategoriaTokens(comercio?.nombre),
  ];

  const profileTypes = [];
  tokens.forEach((token) => {
    const asNumber = Number(token);
    if (Number.isFinite(asNumber) && categoriasMap.byIdType.has(asNumber)) {
      profileTypes.push(categoriasMap.byIdType.get(asNumber));
      return;
    }
    const typeByName = categoriasMap.byNameType.get(normalizeText(token));
    if (typeByName) profileTypes.push(typeByName);
  });

  return Array.from(new Set(profileTypes.filter((item) => ['menu', 'servicios', 'tienda'].includes(item))));
}

function resolveCategorySignals(comercio = null, categoriasMap = { byIdName: new Map() }) {
  if (!comercio) {
    return {
      isRestaurantOrJangueo: false,
      isBeauty: false,
      isFashion: false,
    };
  }

  const tokens = [
    ...parseCategoriaTokens(comercio?.idCategoria),
    ...parseCategoriaTokens(comercio?.idcategoria),
    ...parseCategoriaTokens(comercio?.categoria),
    ...parseCategoriaTokens(comercio?.categorias),
    ...parseCategoriaTokens(comercio?.subCategorias),
    ...parseCategoriaTokens(comercio?.nombre),
  ];

  const normalizedTokens = [];
  tokens.forEach((token) => {
    const normalized = normalizeText(token);
    if (normalized) normalizedTokens.push(normalized);
    const asNumber = Number(token);
    if (Number.isFinite(asNumber) && categoriasMap.byIdName.has(asNumber)) {
      normalizedTokens.push(categoriasMap.byIdName.get(asNumber));
    }
  });

  const allText = normalizedTokens.join(' ');
  const hasAny = (keywords = []) => keywords.some((term) => allText.includes(term));

  const isRestaurantOrJangueo = hasAny(RESTAURANTE_KEYWORDS) || hasAny(JANGUEO_KEYWORDS);
  const isBeauty = hasAny(BEAUTY_KEYWORDS);
  const isFashion = hasAny(FASHION_KEYWORDS);

  return {
    isRestaurantOrJangueo,
    isBeauty,
    isFashion,
  };
}

async function resolvePrimaryCta({ idComercio = 0, basePath = '.' } = {}) {
  const id = Number(idComercio);
  if (!Number.isFinite(id) || id <= 0) {
    return {
      ...DEFAULT_PRIMARY,
      href: withBasePath(basePath, 'adminMenuComercio.html', 0),
      isRestaurantOrJangueo: false,
      isBeauty: false,
      isFashion: false,
    };
  }

  const [comercio, categoriasMap] = await Promise.all([fetchComercioLite(id), fetchCategoriasProfileMap()]);
  const categoryProfileTypes = resolveCategoryProfileTypes(comercio, categoriasMap);
  const categorySignals = resolveCategorySignals(comercio, categoriasMap);
  const resolved = resolverCtaPrincipalComercio(comercio || { id }, { idComercio: id, categoryProfileTypes });
  let profileType = ['menu', 'servicios', 'tienda'].includes(resolved?.profileType) ? resolved.profileType : 'menu';
  if (profileType === 'menu' && categorySignals.isBeauty) profileType = 'servicios';
  if (profileType === 'menu' && categorySignals.isFashion) profileType = 'tienda';
  const label = String(resolved?.label || DEFAULT_PRIMARY.label);

  if (profileType === 'servicios') {
    return {
      profileType,
      label,
      href: withBasePath(basePath, 'staff.html', id),
      comercio,
      ...categorySignals,
    };
  }

  if (profileType === 'tienda') {
    return {
      profileType,
      label,
      href: withBasePath(basePath, 'editarPerfilComercio.html', id),
      comercio,
      ...categorySignals,
    };
  }

  return {
    profileType: 'menu',
    label,
    href: withBasePath(basePath, 'adminMenuComercio.html', id),
    comercio,
    ...categorySignals,
  };
}

const ICONOS = {
  dashboard: 'M3 11l9-8 9 8M5 10v10h14V10',
  profile: 'M4 9l1-5h14l1 5M4 9v11h16V9M4 9h16M9 20v-6h6v6',
  menu: 'M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4zM9 9h6M9 13h6',
  staff: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3a4 4 0 0 1 0 8M22 21a7 7 0 0 0-4-6.3',
  tienda: 'M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0',
  specials: 'M20 12l-8 8-8-8V4h8zM8 8h.01',
  today: 'M12 3v2M12 19v2M3 12h2M19 12h2M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  orders: 'M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0',
  citas: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  stats: 'M4 20V11M10 20V5M16 20v-6M2 20h20',
  plans: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  lock: 'M6 11h12v9H6zM8 11V7a4 4 0 0 1 8 0v4',
};
const icono = (d, cls = 'fx-ico') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
const escapar = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function buildNavItems({ idComercio = 0, basePath = '.', primaryCta, active = '' }) {
  const profileType = String(primaryCta?.profileType || 'menu');
  const isRestaurantOrJangueo = primaryCta?.isRestaurantOrJangueo === true;
  const isFashion = primaryCta?.isFashion === true;
  const isServicesMode = profileType === 'servicios';
  const isFashionStore = profileType === 'tienda' && isFashion;
  const showSpecials = isRestaurantOrJangueo || profileType === 'menu';
  const nivel = Number(primaryCta?.comercio?.plan_nivel ?? 0) || 0;

  const primaryLabel =
    profileType === 'servicios'
      ? 'Staff'
      : profileType === 'tienda'
        ? 'Tienda'
        : 'Menú';
  const primaryHref =
    profileType === 'servicios'
      ? withBasePath(basePath, 'staff.html', idComercio)
      : profileType === 'tienda'
        ? withBasePath(basePath, 'editarPerfilComercio.html', idComercio)
        : String(primaryCta?.href || withBasePath(basePath, 'adminMenuComercio.html', idComercio));

  const ordersLabel = isServicesMode ? 'Citas' : 'Pedidos';
  const ordersHref = isServicesMode
    ? `${withBasePath(basePath, 'staffServicios.html', idComercio)}#citas`
    : withBasePath(basePath, 'ordenesPickup.html', idComercio);
  // Lo que el plan no incluye sale con candado (no se esconde)
  const candado = (minimo, nombre) => (nivel < minimo ? nombre : '');

  const navItems = [
    { key: 'dashboard', label: 'Inicio', icon: ICONOS.dashboard, href: withBasePath(basePath, 'index.html', idComercio), tab: true },
    { key: 'profile', label: 'Perfil', icon: ICONOS.profile, href: withBasePath(basePath, 'editarPerfilComercio.html', idComercio), tab: true },
    {
      key: 'primary', label: primaryLabel, href: primaryHref, tab: true,
      icon: profileType === 'servicios' ? ICONOS.staff : profileType === 'tienda' ? ICONOS.tienda : ICONOS.menu,
      lock: profileType === 'menu' ? candado(2, 'Plus') : '',
    },
    ...(showSpecials
      ? [{ key: 'specials', label: 'Especiales', icon: ICONOS.specials, href: withBasePath(basePath, 'especiales/adminEspeciales.html', idComercio), lock: candado(2, 'Plus') }]
      : []),
    { key: 'today', label: 'Lo de Hoy', icon: ICONOS.today, href: withBasePath(basePath, 'publicacionesHoy.html', idComercio), tab: true },
    ...(isFashionStore ? [] : [{
      key: 'orders', label: ordersLabel, icon: isServicesMode ? ICONOS.citas : ICONOS.orders, href: ordersHref,
      lock: isServicesMode ? '' : candado(3, 'Premium'),
    }]),
    { key: 'stats', label: 'Estadísticas', icon: ICONOS.stats, href: withBasePath(basePath, 'estadisticas.html', idComercio) },
  ];

  const activeKey = String(active || '').trim() === 'promo' ? 'plans' : String(active || '').trim();
  return navItems.map((item) => ({ ...item, active: item.key === activeKey }));
}

async function cerrarSesion(basePath) {
  try {
    await supabase.auth.signOut();
  } catch (_error) {
    // noop
  }
  window.location.href = withBasePath(basePath, 'login.html');
}

function mountHeader({ basePath = '.', title = '', showBack = true } = {}) {
  const host = document.getElementById('businessChromeHeader');
  if (!host) return;

  const fallbackHref = withBasePath(basePath, 'index.html');
  host.innerHTML = `
    <header class="fx-business-header">
      <div class="fx-business-header-left">
        ${showBack ? `<button type="button" class="fx-business-header-btn back" id="fxBusinessBackBtn" aria-label="Volver">←</button>` : ''}
        <a href="${fallbackHref}" aria-label="Findixi Business, inicio"><img src="${BUSINESS_LOGO_URL}" alt="Findixi Business" class="fx-business-logo" /></a>
      </div>
      <button type="button" class="fx-business-header-btn logout" id="fxBusinessLogoutBtn">${icono(ICONOS.logout)}<span>Salir</span></button>
    </header>
  `;

  document.getElementById('fxBusinessBackBtn')?.addEventListener('click', () => {
    if (window.history.length > 1) {
      window.history.back();
      return;
    }
    window.location.href = fallbackHref;
  });
  document.getElementById('fxBusinessLogoutBtn')?.addEventListener('click', () => cerrarSesion(basePath));

  if (title) {
    document.title = String(title).trim();
  }
}

function itemHtml(item) {
  const lock = item.lock ? `<span class="fx-lock">${icono(ICONOS.lock, '')}${escapar(item.lock)}</span>` : '';
  const cls = `fx-nav-item${item.active ? ' active' : ''}${item.lock ? ' locked' : ''}`;
  return `<a href="${item.href}" class="${cls}" data-key="${item.key}"${item.active ? ' aria-current="page"' : ''}>${icono(item.icon)}<span class="fx-label">${escapar(item.label)}</span>${lock}</a>`;
}

function mountFooter(navItems = [], { basePath = '.', idComercio = 0, comercio = null } = {}) {
  const host = document.getElementById('businessChromeFooter');
  if (!host) return;
  const planesHref = withBasePath(basePath, 'paquetes.html', idComercio);
  const planesActivo = navItems.every((i) => !i.active) && /paquetes/i.test(location.pathname);
  const nombre = String(comercio?.nombre || 'Mi negocio');
  const planNombre = String(comercio?.plan_nombre || '') || ['Findixi Basic', 'Findixi Regular', 'Findixi Plus', 'Findixi Premium'][Number(comercio?.plan_nivel) || 0];
  const logo = String(comercio?.logo || '').trim();
  const logoUrl = logo ? (logo.startsWith('http') ? logo : `https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/${logo}`) : '';
  const iniciales = nombre.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || 'N';
  const tabs = navItems.filter((i) => i.tab).slice(0, 4);
  const resto = navItems.filter((i) => !tabs.includes(i));
  const masActivo = resto.some((i) => i.active) || planesActivo;
  const planesItem = { key: 'plans', label: 'Planes', icon: ICONOS.plans, href: planesHref, active: planesActivo };

  host.innerHTML = `
    <nav class="fx-business-sidebar" aria-label="Menú del negocio">
      <a class="fx-biz-card" href="${withBasePath(basePath, 'index.html', idComercio)}">
        <span class="fx-biz-logo">${logoUrl ? `<img src="${escapar(logoUrl)}" alt="">` : escapar(iniciales)}</span>
        <span style="display:flex;flex-direction:column;min-width:0;flex:1">
          <span class="fx-biz-name">${escapar(nombre)}</span>
          <span class="fx-biz-plan">${escapar(planNombre)}</span>
        </span>
      </a>
      ${navItems.map(itemHtml).join('')}
      <div class="fx-sidebar-bottom">
        ${itemHtml(planesItem)}
        <button type="button" class="fx-nav-item" data-salir>${icono(ICONOS.logout)}<span class="fx-label">Cerrar sesión</span></button>
      </div>
    </nav>
    <nav class="fx-business-tabbar" aria-label="Menú del negocio">
      ${tabs.map((t) => `<a href="${t.href}" class="fx-tab${t.active ? ' active' : ''}"${t.active ? ' aria-current="page"' : ''}><span class="fx-tab-ico">${icono(t.icon)}</span>${escapar(t.label)}</a>`).join('')}
      <button type="button" class="fx-tab${masActivo ? ' active' : ''}" data-mas aria-haspopup="dialog"><span class="fx-tab-ico">${icono(ICONOS.more)}</span>Más</button>
    </nav>
    <div class="fx-sheet-backdrop" data-cerrar-mas hidden></div>
    <section class="fx-sheet" role="dialog" aria-modal="true" aria-labelledby="fxMasTitulo" hidden>
      <span class="fx-sheet-handle"></span>
      <h2 id="fxMasTitulo">Más opciones</h2>
      ${resto.map(itemHtml).join('')}
      ${itemHtml(planesItem)}
      <div class="fx-sep"></div>
      <button type="button" class="fx-nav-item danger" data-salir>${icono(ICONOS.logout)}<span class="fx-label">Cerrar sesión</span></button>
      <button type="button" class="fx-sheet-close" data-cerrar-mas>Cerrar</button>
    </section>
  `;

  const sheet = host.querySelector('.fx-sheet');
  const fondo = host.querySelector('.fx-sheet-backdrop');
  const btnMas = host.querySelector('[data-mas]');
  const abrir = (si) => {
    sheet.hidden = !si;
    fondo.hidden = !si;
    btnMas.setAttribute('aria-expanded', String(si));
    if (si) sheet.querySelector('a,button')?.focus();
    else btnMas.focus();
  };
  btnMas.addEventListener('click', () => abrir(true));
  host.querySelectorAll('[data-cerrar-mas]').forEach((el) => el.addEventListener('click', () => abrir(false)));
  sheet.addEventListener('keydown', (e) => { if (e.key === 'Escape') abrir(false); });
  host.querySelectorAll('[data-salir]').forEach((el) => el.addEventListener('click', () => cerrarSesion(basePath)));
}

export async function renderBusinessChrome({
  active = '',
  idComercio = 0,
  basePath = '.',
  title = '',
  showBack = true,
  showFooter = true,
} = {}) {
  addStylesOnce();
  document.body.classList.add('fx-business-shell');
  document.body.classList.toggle('fx-business-shell-no-footer', !showFooter);

  // Se pinta enseguida con lo último que se vio de este negocio (si hay) y luego se refresca
  const claveCache = `fx_biz_chrome_${Number(idComercio) || 0}_${basePath}`;
  const pintar = (cta) => {
    const items = buildNavItems({ idComercio, basePath, primaryCta: cta, active });
    mountHeader({ basePath, title, showBack });
    if (showFooter) {
      mountFooter(items, { basePath, idComercio, comercio: cta?.comercio || null });
    } else {
      const host = document.getElementById('businessChromeFooter');
      if (host) host.innerHTML = '';
    }
    return items;
  };
  let guardado = null;
  try { guardado = JSON.parse(sessionStorage.getItem(claveCache) || 'null'); } catch { guardado = null; }
  if (guardado) pintar(guardado);
  else mountHeader({ basePath, title, showBack });

  const primaryCta = await resolvePrimaryCta({ idComercio, basePath });
  try { sessionStorage.setItem(claveCache, JSON.stringify(primaryCta)); } catch { /* sin almacenamiento */ }
  const navItems = pintar(primaryCta);
  return { primaryCta, navItems };
}
