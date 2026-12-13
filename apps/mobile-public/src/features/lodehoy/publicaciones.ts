// Publicaciones de los comercios en Lo de Hoy (port de public/js/lodehoy.js)
// y del teaser del inicio (public/js/lodehoyTeaserIndex.js).
import { DEFAULT_APP_BASE_URLS } from '@findixi/shared';

import { supabase } from '../../lib/supabase';
import { inicioVentanaLoDeHoyISO } from './prTime';

const PUBLIC_BUCKET_BASE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios';
export const DEFAULT_LOGO = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/iconoPerfil.png';
export const SHARE_ICON_URL = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/send.svg';
export const LIKE_ON_ICON_URL = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/likeit.svg';
export const LIKE_OFF_ICON_URL = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/nolikeit.svg';
const LIKES_TABLE = 'lodehoy_likes_comercio';
const WEB_BASE: string = (DEFAULT_APP_BASE_URLS as any)?.public || 'https://test.findixi.com';

export const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const normalizeText = (value: unknown) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

function encodeStoragePath(path: string): string {
  const clean = String(path || '')
    .trim()
    .replace(/^https?:\/\/[^/]+\/storage\/v1\/object\/public\/galeriacomercios\//i, '')
    .replace(/^\/+/, '')
    .replace(/^public\//i, '')
    .replace(/^galeriacomercios\//i, '');
  return clean
    .split('/')
    .filter(Boolean)
    .map((part) => encodeURIComponent(part))
    .join('/');
}

export function buildStoragePublicUrl(path: string | null | undefined): string {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  const encoded = encodeStoragePath(path);
  return encoded ? `${PUBLIC_BUCKET_BASE}/${encoded}` : '';
}

export function getComercioLogoUrl(logo: string | null | undefined): string {
  if (!logo) return DEFAULT_LOGO;
  if (/^https?:\/\//i.test(logo)) return logo;
  return buildStoragePublicUrl(logo) || DEFAULT_LOGO;
}

export const getProfileUrl = (comercioId: number) => `${WEB_BASE}/perfilComercio.html?id=${comercioId}`;
export const getPostUrl = (postId: number) => `${WEB_BASE}/lodehoy.html?post=${postId}`;

export type Publicacion = {
  id: number;
  idcomercio: number;
  titulo?: string | null;
  texto?: string | null;
  media_path: string | null;
  media_tipo: string | null;
  media_has_audio?: boolean | null;
  created_at: string;
  expira_en: string;
  clip_start_sec?: number | null;
  clip_end_sec?: number | null;
};

export type ComercioPub = {
  id: number;
  nombre?: string | null;
  logo?: string | null;
  municipio?: string | null;
  idArea: number | null;
  idMunicipio: number | null;
  latitud: number;
  longitud: number;
  categoria?: string | null;
};

export type PublicacionesData = {
  publicaciones: Publicacion[];
  comercioById: Map<number, ComercioPub>;
  categoriasByComercio: Map<number, number[]>;
  categoriaNombreById: Map<number, string>;
  likesCountByComercio: Map<number, number>;
  areasCatalog: { idArea: number; nombre: string }[];
  municipiosCatalog: { id: number; nombre: string; idArea: number | null }[];
  error: string | null;
};

async function loadGeoCatalogs() {
  const areasAttempts = [
    { columns: 'idArea,nombre_es,nombre', order: 'nombre_es' },
    { columns: 'idArea,nombre', order: 'nombre' },
  ];
  let areasCatalog: PublicacionesData['areasCatalog'] = [];
  for (const attempt of areasAttempts) {
    const { data, error } = await supabase.from('Area').select(attempt.columns).order(attempt.order, { ascending: true });
    if (!error) {
      areasCatalog = ((data || []) as any[]).map((row) => ({
        idArea: Number(row.idArea),
        nombre: String(row?.nombre_es || row?.nombre || '').trim(),
      }));
      break;
    }
  }
  let municipiosCatalog: PublicacionesData['municipiosCatalog'] = [];
  for (const columns of ['id,nombre,idArea', 'id,nombre']) {
    const { data, error } = await supabase.from('Municipios').select(columns).order('nombre', { ascending: true });
    if (!error) {
      municipiosCatalog = ((data || []) as any[]).map((row) => ({
        id: Number(row.id),
        nombre: String(row.nombre || ''),
        idArea: toNumber(row?.idArea),
      }));
      break;
    }
  }
  return { areasCatalog, municipiosCatalog };
}

async function loadComercios(comercioIds: number[]): Promise<Map<number, ComercioPub>> {
  const map = new Map<number, ComercioPub>();
  if (!comercioIds.length) return map;
  const attempts = [
    'id,nombre,logo,municipio,idArea,idMunicipio,latitud,longitud,categoria',
    'id,nombre,logo,municipio,idArea,idMunicipio,latitud,longitud',
    'id,nombre,logo,municipio',
  ];
  for (const columns of attempts) {
    const { data, error } = await supabase.from('Comercios').select(columns).in('id', comercioIds);
    if (error) continue;
    ((data || []) as any[]).forEach((row) => {
      const id = toNumber(row?.id);
      if (!id) return;
      map.set(id, {
        ...row,
        id,
        idArea: toNumber(row?.idArea),
        idMunicipio: toNumber(row?.idMunicipio),
        latitud: Number(row?.latitud),
        longitud: Number(row?.longitud),
      });
    });
    break;
  }
  return map;
}

async function loadCategorias(comercioIds: number[]) {
  const categoriasByComercio = new Map<number, number[]>();
  const categoriaNombreById = new Map<number, string>();
  if (!comercioIds.length) return { categoriasByComercio, categoriaNombreById };
  const embedded = await supabase
    .from('Comercios')
    .select('id, ComercioCategorias ( idCategoria, categoria:Categorias ( id, nombre ) )')
    .in('id', comercioIds);
  if (!embedded.error) {
    ((embedded.data || []) as any[]).forEach((comercio) => {
      const comercioId = toNumber(comercio?.id);
      if (!comercioId) return;
      const ids: number[] = [];
      (Array.isArray(comercio.ComercioCategorias) ? comercio.ComercioCategorias : []).forEach((rel: any) => {
        const categoriaId = toNumber(rel?.idCategoria ?? rel?.idcategoria ?? rel?.id_categoria);
        if (!categoriaId) return;
        ids.push(categoriaId);
        const catName = String(rel?.categoria?.nombre || '').trim();
        if (catName) categoriaNombreById.set(categoriaId, catName);
      });
      categoriasByComercio.set(comercioId, Array.from(new Set(ids)));
    });
    return { categoriasByComercio, categoriaNombreById };
  }
  const { data, error } = await supabase
    .from('ComercioCategorias')
    .select('idComercio,idCategoria')
    .in('idComercio', comercioIds);
  const categoriaIds = new Set<number>();
  if (!error) {
    ((data || []) as any[]).forEach((rel) => {
      const comercioId = toNumber(rel?.idComercio);
      const categoriaId = toNumber(rel?.idCategoria);
      if (!comercioId || !categoriaId) return;
      const current = categoriasByComercio.get(comercioId) || [];
      if (!current.includes(categoriaId)) current.push(categoriaId);
      categoriasByComercio.set(comercioId, current);
      categoriaIds.add(categoriaId);
    });
  }
  if (categoriaIds.size) {
    const res = await supabase.from('Categorias').select('id,nombre').in('id', Array.from(categoriaIds));
    if (!res.error) {
      ((res.data || []) as any[]).forEach((c) => {
        const id = toNumber(c?.id);
        if (id) categoriaNombreById.set(id, String(c?.nombre || `Categoría ${id}`));
      });
    }
  }
  return { categoriasByComercio, categoriaNombreById };
}

/** Me gusta de hoy (desde las 5 a. m. de PR), contando personas distintas por comercio. */
export async function loadLikesCount(comercioIds: number[], { soloHoy = true } = {}): Promise<Map<number, number>> {
  const counter = new Map<number, number>(comercioIds.map((id) => [id, 0]));
  if (!comercioIds.length) return counter;
  let query = supabase.from(LIKES_TABLE).select('idcomercio,idusuario').in('idcomercio', comercioIds);
  if (soloHoy) query = query.gte('created_at', inicioVentanaLoDeHoyISO());
  let { data, error } = await query;
  if (soloHoy && error && String(error.message || '').toLowerCase().includes('created_at')) {
    ({ data, error } = await supabase.from(LIKES_TABLE).select('idcomercio,idusuario').in('idcomercio', comercioIds));
  }
  if (error) return counter;
  const users = new Map<number, Set<string>>();
  ((data || []) as any[]).forEach((row) => {
    const comercioId = toNumber(row?.idcomercio);
    const userId = String(row?.idusuario || '').trim();
    if (!comercioId || !userId) return;
    if (!users.has(comercioId)) users.set(comercioId, new Set());
    users.get(comercioId)!.add(userId);
  });
  users.forEach((set, id) => counter.set(id, set.size));
  return counter;
}

export async function loadLikesDelUsuario(userId: string, comercioIds: number[]): Promise<Set<number>> {
  if (!userId || !comercioIds.length) return new Set();
  let { data, error } = await supabase
    .from(LIKES_TABLE)
    .select('idcomercio')
    .eq('idusuario', userId)
    .in('idcomercio', comercioIds)
    .gte('created_at', inicioVentanaLoDeHoyISO());
  if (error && String(error.message || '').toLowerCase().includes('created_at')) {
    ({ data, error } = await supabase
      .from(LIKES_TABLE)
      .select('idcomercio')
      .eq('idusuario', userId)
      .in('idcomercio', comercioIds));
  }
  if (error) return new Set();
  return new Set(((data || []) as any[]).map((r) => toNumber(r.idcomercio)).filter((x): x is number => Boolean(x)));
}

export async function loadFavoritosDelUsuario(userId: string): Promise<Set<number>> {
  const { data, error } = await supabase.from('favoritosusuarios').select('idcomercio').eq('idusuario', userId);
  if (error) return new Set();
  return new Set(((data || []) as any[]).map((r) => toNumber(r.idcomercio)).filter((x): x is number => Boolean(x)));
}

/** Pone o quita el Me gusta. Devuelve el estado nuevo o null si falló. */
export async function toggleLike(userId: string, comercioId: number, liked: boolean): Promise<boolean | null> {
  if (liked) {
    const { error } = await supabase.from(LIKES_TABLE).delete().eq('idusuario', userId).eq('idcomercio', comercioId);
    return error ? null : false;
  }
  const { error } = await supabase.from(LIKES_TABLE).insert([{ idusuario: userId, idcomercio: comercioId }]);
  if (error && error.code !== '23505') return null;
  return true;
}

/** Pone o quita el favorito del comercio. Devuelve el estado nuevo o null si falló. */
export async function toggleFavorito(userId: string, comercioId: number, fav: boolean): Promise<boolean | null> {
  if (fav) {
    const { error } = await supabase.from('favoritosusuarios').delete().eq('idusuario', userId).eq('idcomercio', comercioId);
    return error ? null : false;
  }
  const { error } = await supabase.from('favoritosusuarios').insert([{ idusuario: userId, idcomercio: comercioId }]);
  return error ? null : true;
}

async function loadPostsActivos(attempts: string[], limit: number): Promise<{ data: Publicacion[]; error: any }> {
  const nowIso = new Date().toISOString();
  let error: any = null;
  for (const columns of attempts) {
    const response = await supabase
      .from('publicaciones_hoy')
      .select(columns)
      .gt('expira_en', nowIso)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (!response.error) return { data: ((response.data || []) as unknown) as Publicacion[], error: null };
    error = response.error;
    const msg = String(response.error.message || '').toLowerCase();
    if (!msg.includes('clip_start_sec') && !msg.includes('clip_end_sec') && !msg.includes('media_has_audio') && !msg.includes('titulo')) {
      break;
    }
  }
  return { data: [], error };
}

export async function cargarPublicaciones(): Promise<PublicacionesData> {
  const vacio: PublicacionesData = {
    publicaciones: [],
    comercioById: new Map(),
    categoriasByComercio: new Map(),
    categoriaNombreById: new Map(),
    likesCountByComercio: new Map(),
    areasCatalog: [],
    municipiosCatalog: [],
    error: null,
  };
  const { data, error } = await loadPostsActivos(
    [
      'id,idcomercio,titulo,texto,media_path,media_tipo,media_has_audio,created_at,expira_en,clip_start_sec,clip_end_sec',
      'id,idcomercio,titulo,texto,media_path,media_tipo,created_at,expira_en,clip_start_sec,clip_end_sec',
      'id,idcomercio,titulo,texto,media_path,media_tipo,created_at,expira_en',
      'id,idcomercio,texto,media_path,media_tipo,created_at,expira_en',
    ],
    120
  );
  if (error) {
    return { ...vacio, error: 'No se pudieron cargar las publicaciones. Intenta de nuevo.' };
  }
  const publicaciones = data;
  const { areasCatalog, municipiosCatalog } = await loadGeoCatalogs();
  const comercioIds = [...new Set(publicaciones.map((r) => toNumber(r.idcomercio)).filter((x): x is number => Boolean(x)))];
  const [comercioById, cats, likesCountByComercio] = await Promise.all([
    loadComercios(comercioIds),
    loadCategorias(comercioIds),
    loadLikesCount(comercioIds),
  ]);
  // Si la relación no trae categorías, se intenta con el texto viejo "categoria" del comercio
  comercioById.forEach((comercio, comercioId) => {
    const actuales = cats.categoriasByComercio.get(comercioId);
    if (Array.isArray(actuales) && actuales.length) return;
    const tokens = typeof comercio?.categoria === 'string'
      ? comercio.categoria.split(',').map((x) => x.trim()).filter(Boolean)
      : [];
    if (!tokens.length) return;
    const knownIds: number[] = [];
    cats.categoriaNombreById.forEach((nombre, id) => {
      if (tokens.some((tk) => normalizeText(tk) === normalizeText(nombre))) knownIds.push(id);
    });
    if (knownIds.length) cats.categoriasByComercio.set(comercioId, knownIds);
  });
  return {
    publicaciones,
    comercioById,
    categoriasByComercio: cats.categoriasByComercio,
    categoriaNombreById: cats.categoriaNombreById,
    likesCountByComercio,
    areasCatalog,
    municipiosCatalog,
    error: null,
  };
}

/* ---------- Teaser del inicio ---------- */
export type TeaserPost = Publicacion & {
  likeCount: number;
  comercioNombre: string;
  comercioLogo: string;
  comercioIdArea: number | null;
  comercioIdMunicipio: number | null;
};

const MAX_RENDER = 10;
const TOP_POOL = 40;
const FETCH_LIMIT = 120;
const MAX_PER_COMERCIO = 2;

function shuffle<T>(list: T[]): T[] {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickRandomTopPosts(posts: TeaserPost[]): TeaserPost[] {
  const sorted = [...posts].sort((a, b) => {
    if (b.likeCount !== a.likeCount) return b.likeCount - a.likeCount;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
  const randomized = shuffle(sorted.slice(0, Math.min(TOP_POOL, sorted.length)));
  const selected: TeaserPost[] = [];
  const perComercio = new Map<number | null, number>();
  for (const item of randomized) {
    if (selected.length >= MAX_RENDER) break;
    const comercioId = toNumber(item.idcomercio);
    const used = perComercio.get(comercioId) || 0;
    if (used >= MAX_PER_COMERCIO) continue;
    selected.push(item);
    perComercio.set(comercioId, used + 1);
  }
  if (selected.length < Math.min(MAX_RENDER, randomized.length)) {
    for (const item of randomized) {
      if (selected.length >= MAX_RENDER) break;
      if (selected.some((it) => it.id === item.id)) continue;
      selected.push(item);
    }
  }
  return selected;
}

export async function cargarTeaserLoDeHoy(filters: { idArea?: number | null; idMunicipio?: number | null } = {}): Promise<TeaserPost[]> {
  const { data: postsRaw, error } = await loadPostsActivos(
    ['id,idcomercio,titulo,texto,media_path,media_tipo,created_at,expira_en', 'id,idcomercio,texto,media_path,media_tipo,created_at,expira_en'],
    FETCH_LIMIT
  );
  if (error) throw error;
  if (!postsRaw.length) return [];
  const comercioIds = [...new Set(postsRaw.map((r) => toNumber(r.idcomercio)).filter((x): x is number => Boolean(x)))];
  const comercioMap = new Map<number, any>();
  const attempts = [
    'id,nombre,logo,municipio,idArea,idMunicipio',
    'id,nombre,logo,municipio',
    'id,nombre,logo,idArea,idMunicipio',
    'id,nombre,logo',
    'id,nombre,idArea,idMunicipio',
    'id,nombre',
  ];
  const [, likesMap] = await Promise.all([
    (async () => {
      for (const columns of attempts) {
        const response = await supabase.from('Comercios').select(columns).in('id', comercioIds);
        if (response.error) continue;
        ((response.data || []) as any[]).forEach((row) => {
          const id = toNumber(row?.id);
          if (!id) return;
          comercioMap.set(id, {
            ...row,
            _idArea: toNumber(row?.idArea ?? row?.idarea ?? row?.id_area),
            _idMunicipio: toNumber(row?.idMunicipio ?? row?.idmunicipio ?? row?.id_municipio),
          });
        });
        return;
      }
    })(),
    loadLikesCount(comercioIds, { soloHoy: false }),
  ]);
  const enriched: TeaserPost[] = postsRaw
    .filter((row) => row?.media_path && row?.media_tipo)
    .map((row) => {
      const comercioId = toNumber(row.idcomercio) || 0;
      const comercio = comercioMap.get(comercioId) || {};
      const logoRaw = String(comercio.logo || '').trim();
      const logoUrl = logoRaw ? (logoRaw.startsWith('http') ? logoRaw : buildStoragePublicUrl(logoRaw)) : DEFAULT_LOGO;
      return {
        ...row,
        likeCount: Number(likesMap.get(comercioId) || 0),
        comercioNombre: comercio.nombre || 'Comercio',
        comercioLogo: logoUrl || DEFAULT_LOGO,
        comercioIdArea: toNumber(comercio._idArea),
        comercioIdMunicipio: toNumber(comercio._idMunicipio),
      };
    });
  const idMunicipio = filters.idMunicipio && filters.idMunicipio > 0 ? filters.idMunicipio : null;
  const idArea = filters.idArea && filters.idArea > 0 ? filters.idArea : null;
  const filtered = enriched.filter((row) => {
    if (idMunicipio) return row.comercioIdMunicipio === idMunicipio;
    if (idArea) return row.comercioIdArea === idArea;
    return true;
  });
  return pickRandomTopPosts(filtered);
}
