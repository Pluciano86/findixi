// Datos de "Cerca de mí" (mismas tablas, RPC y filtros que public/js/cercaDeMi.js).
import { normalizarComercioListadoDesdeRpc, resolverPlanComercio } from '@findixi/shared';

import { supabase } from '../../lib/supabase';
import type { CercaCategoriaOption, CercaComercio, CercaPlaya, MunicipioFallback } from './types';

export const PLACEHOLDER_LOGO =
  'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/enpr/imgLogoNoDisponible.jpg';
export const PORTADA_NO_DISPONIBLE =
  'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/imagenesapp/enpr/lugarnodisponible.jpg';
export const PLAYA_PLACEHOLDER =
  'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/imgPlayaNoDisponible.jpg';
export const FALLBACK_USER_IMG = 'https://cdn-icons-png.flaticon.com/512/149/149071.png';

type Row = Record<string, any>;

const texto = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function primeraCategoria(valor: unknown): string {
  if (Array.isArray(valor)) {
    for (const v of valor) {
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (typeof v?.nombre === 'string' && v.nombre.trim()) return v.nombre.trim();
    }
    return '';
  }
  const s = texto(valor);
  if (!s) return '';
  if ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
    return s.slice(1, -1).split(',').map((x) => x.trim().replace(/^"|"$/g, '')).filter(Boolean)[0] || '';
  }
  return s;
}

function primerNumero(valor: unknown): number | null {
  const lista = Array.isArray(valor) ? valor : [valor];
  for (const v of lista) {
    const n = Number(v);
    if (v != null && v !== '' && Number.isFinite(n)) return n;
  }
  return null;
}

/** Categorías del filtro (cargarCategoriasDropdown). */
export async function fetchCercaCategorias(lang: string): Promise<CercaCategoriaOption[]> {
  const { data, error } = await supabase
    .from('Categorias')
    .select('id, nombre, nombre_es, nombre_en, nombre_zh, nombre_fr, nombre_pt, nombre_de, nombre_it, nombre_ko, nombre_ja')
    .or('activa.is.null,activa.eq.true')
    .order('nombre');
  if (error) throw error;
  const code = String(lang || 'es').toLowerCase().split('-')[0];
  return ((data || []) as Row[])
    .filter((c) => c?.id != null)
    .map((c) => ({
      id: Number(c.id),
      label: texto(c[`nombre_${code}`]) || texto(c.nombre) || `Todas las categorías ${c.id}`,
    }));
}

/** fetchCercanosParaCoordenadas de la web (solo activos con plan que sale en "cerca de"). */
export async function fetchComerciosCercanos(params: {
  latitud: number;
  longitud: number;
  radioKm: number;
  categoria: number | null;
  abiertoAhora: boolean | null;
}): Promise<CercaComercio[]> {
  const { latitud: lat, longitud: lon } = params;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
  const { data, error } = await supabase.rpc('buscar_comercios_filtrados', {
    p_texto: null,
    p_municipio: null,
    p_categoria: params.categoria,
    p_subcategoria: null,
    p_activo: true,
    p_latitud: lat,
    p_longitud: lon,
    p_radio: Number.isFinite(params.radioKm) ? params.radioKm : 10,
    p_limit: 30,
    p_offset: 0,
    p_abierto_ahora: typeof params.abiertoAhora === 'boolean' ? params.abiertoAhora : null,
  });
  if (error) throw error;

  const referencia = { lat, lon };
  return ((Array.isArray(data) ? data : []) as Row[])
    .map((record) => normalizarComercioListadoDesdeRpc(record, { referencia }) as Row)
    .filter((c) => resolverPlanComercio(c).aparece_en_cercanos)
    .sort((a, b) => (a.distanciaKm ?? 99) - (b.distanciaKm ?? 99))
    .filter((c) => Number.isFinite(c.latitud) && Number.isFinite(c.longitud) && Number(c.id) > 0)
    .map((c) => {
      const color = texto(c.color_hex);
      const abierto = c.abierto ?? c.abiertoAhora ?? c.abierto_ahora;
      return {
        key: `c:${c.id}`,
        isBeach: false as const,
        id: Number(c.id),
        nombre: String(c.nombre ?? ''),
        descripcion: String(c.descripcion ?? ''),
        municipio: String(c.municipio || c.pueblo || ''),
        telefono: String(c.telefono ?? ''),
        logo: texto(c.logo),
        portada: texto(c.portada),
        latitud: Number(c.latitud),
        longitud: Number(c.longitud),
        abierto: typeof abierto === 'boolean' ? abierto : null,
        categoria: primeraCategoria(c.categoria ?? c.raw?.categoria),
        colorHex: /^#([0-9a-f]{6})$/i.test(color) ? color : null,
        idCategoria: primerNumero(c.idCategoria),
        permitePerfil: Boolean(resolverPlanComercio(c).permite_perfil),
        favorito: false,
      };
    });
}

/** loadBeaches: playas activas dentro de Puerto Rico. */
export async function fetchPlayasMapa(): Promise<CercaPlaya[]> {
  const { data, error } = await supabase
    .from('playas')
    .select('id,nombre,municipio,imagen,latitud,longitud,acceso')
    .or('activo.is.null,activo.eq.true')
    .limit(1000);
  if (error) throw error;
  return ((data || []) as Row[])
    .filter(
      (p) =>
        p.latitud != null &&
        p.longitud != null &&
        Number(p.latitud) >= 17 &&
        Number(p.latitud) <= 19 &&
        Number(p.longitud) >= -68 &&
        Number(p.longitud) <= -65
    )
    .map((p) => ({
      key: `p:${p.id}`,
      isBeach: true as const,
      id: Number(p.id),
      nombre: String(p.nombre ?? ''),
      municipio: String(p.municipio ?? ''),
      imagen: texto(p.imagen),
      logo: texto(p.imagen) || PLAYA_PLACEHOLDER,
      acceso: String(p.acceso ?? ''),
      latitud: Number(p.latitud),
      longitud: Number(p.longitud),
    }));
}

export async function fetchMunicipiosFallback(): Promise<MunicipioFallback[]> {
  const { data, error } = await supabase.from('Municipios').select('id, nombre, latitud, longitud').order('nombre');
  if (error) throw error;
  return ((data || []) as Row[])
    .filter((m) => typeof m?.nombre === 'string' && m.nombre.trim() && Number.isFinite(Number(m.latitud)) && Number.isFinite(Number(m.longitud)))
    .map((m) => ({ id: Number(m.id), nombre: String(m.nombre), latitud: Number(m.latitud), longitud: Number(m.longitud) }));
}

export async function obtenerIdUsuarioActual(): Promise<string | null> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data?.session?.user?.id || null;
  } catch {
    return null;
  }
}

/** Ids de los comercios favoritos de la persona (favoritosusuarios). */
export async function fetchFavoritosUsuarioIds(): Promise<Set<number>> {
  try {
    const userId = await obtenerIdUsuarioActual();
    if (!userId) return new Set();
    const { data, error } = await supabase.from('favoritosusuarios').select('idcomercio').eq('idusuario', userId);
    if (error) throw error;
    return new Set(
      ((data || []) as Row[]).map((r) => Number(r?.idcomercio)).filter((n) => Number.isFinite(n))
    );
  } catch (err) {
    console.warn('[cercademi] No se pudieron cargar favoritos del usuario:', err);
    return new Set();
  }
}

/** Foto de la persona para el pin (obtenerImagenUsuario). */
export async function fetchImagenUsuario(): Promise<string> {
  const userId = await obtenerIdUsuarioActual();
  if (!userId) return FALLBACK_USER_IMG;
  try {
    const { data, error } = await supabase.from('usuarios').select('imagen').eq('id', userId).single();
    const imagen = texto((data as Row | null)?.imagen);
    if (error || !imagen) return FALLBACK_USER_IMG;
    return imagen;
  } catch {
    return FALLBACK_USER_IMG;
  }
}
