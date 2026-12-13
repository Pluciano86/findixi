import * as Location from 'expo-location';
import {
  compareByNearestUpcomingDate,
  getLatestISODate,
  getNearestUpcomingISODate,
} from '@findixi/shared';

import { supabase } from '../../lib/supabase';
import type { LanguageCode } from '../../i18n/languages';
import { fechaPR, fetchCarruselComercios, GALLERY_BASE } from './comerciosHome';
import type {
  HomeAreaCard,
  HomeBannerItem,
  HomeCategoryItem,
  HomeEventoFechaItem,
  HomeEventoCard,
  HomeIndexData,
} from './types';

const PLACEHOLDER_IMAGE = 'https://placehold.co/800x500?text=Findixi';
const PLACEHOLDER_AREA = 'https://via.placeholder.com/500x360?text=Area';
const PLACEHOLDER_CATEGORY = 'https://via.placeholder.com/150';

const CATEGORIA_RESTAURANTES_ID = 1;
const CATEGORIA_JANGUEO_ID = 11;

const LANGUAGE_CODES: readonly LanguageCode[] = ['es', 'en', 'zh', 'fr', 'pt', 'de', 'it', 'ko', 'ja'];

function normalizeString(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value === null || value === undefined) return '';
  return String(value).trim();
}

function toStorageUrl(pathOrUrl: unknown, fallback = PLACEHOLDER_IMAGE): string {
  const raw = normalizeString(pathOrUrl);
  if (!raw) return fallback;
  if (/^https?:\/\//i.test(raw)) return raw;
  const clean = raw.replace(/^public\//i, '').replace(/^\/+/, '');
  return `${GALLERY_BASE}${clean}`;
}

function toSafeNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) ? num : fallback;
}

function buildLocalizedLabels(record: Record<string, unknown>): Partial<Record<LanguageCode, string>> {
  return LANGUAGE_CODES.reduce<Partial<Record<LanguageCode, string>>>((acc, code) => {
    const key = `nombre_${code}`;
    const value = normalizeString(record[key]);
    if (value) acc[code] = value;
    return acc;
  }, {});
}

// ---------- Banners (public/js/bannerCarousel.js) ----------
// Los banners de "toda la isla" salen siempre. Los de un área o un pueblo salen cuando sabemos
// dónde está la persona: su ubicación (solo si ya dio permiso; nunca se pregunta) o el pueblo de su perfil.
type BannerContexto = { idMunicipio: number | null; idArea: number | null };
const SIN_CONTEXTO: BannerContexto = { idMunicipio: null, idArea: null };

type MunicipioRow = { id: number; nombre: string; idArea: number | null; latitud: number | null; longitud: number | null };
let municipiosPromise: Promise<MunicipioRow[]> | null = null;
function cargarMunicipios(): Promise<MunicipioRow[]> {
  if (!municipiosPromise) {
    municipiosPromise = (async () => {
      try {
        const { data } = await supabase.from('Municipios').select('id, nombre, idArea, latitud, longitud');
        return (data || []) as MunicipioRow[];
      } catch {
        return [];
      }
    })();
  }
  return municipiosPromise;
}

async function buscarContextoBanners(): Promise<BannerContexto> {
  const municipios = await cargarMunicipios();
  const porId = (id: unknown) => municipios.find((m) => Number(m.id) === Number(id)) || null;
  const conArea = (m: MunicipioRow | null): BannerContexto | null =>
    m ? { idMunicipio: Number(m.id), idArea: m.idArea != null ? Number(m.idArea) : null } : null;

  try {
    const permiso = await Location.getForegroundPermissionsAsync();
    if (permiso.status === 'granted') {
      const pos =
        (await Location.getLastKnownPositionAsync({ maxAge: 15 * 60 * 1000 }).catch(() => null)) ||
        ((await Promise.race([
          Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null),
          new Promise<null>((ok) => setTimeout(() => ok(null), 3000)),
        ])) as Location.LocationObject | null);
      if (pos) {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        let mejor: MunicipioRow | null = null;
        let dist = Infinity;
        for (const m of municipios) {
          const la = Number(m.latitud);
          const lo = Number(m.longitud);
          if (m.latitud == null || m.longitud == null || !Number.isFinite(la) || !Number.isFinite(lo)) continue;
          const d = (la - lat) ** 2 + ((lo - lon) * Math.cos((lat * Math.PI) / 180)) ** 2;
          if (d < dist) {
            dist = d;
            mejor = m;
          }
        }
        // Solo si está en Puerto Rico (a menos de ~40 km del pueblo más cercano)
        if (mejor && Math.sqrt(dist) * 111 < 40) return conArea(mejor) || SIN_CONTEXTO;
      }
    }
  } catch {
    /* sin ubicación */
  }

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.user?.id) {
      const { data: u } = await supabase.from('usuarios').select('nombre, imagen, municipio').eq('id', session.user.id).maybeSingle();
      const municipio = (u as Record<string, unknown> | null)?.municipio;
      if (municipio && porId(municipio)) return conArea(porId(municipio)) || SIN_CONTEXTO;
    }
  } catch {
    /* sin perfil */
  }
  return SIN_CONTEXTO;
}

let contextoPromise: Promise<BannerContexto> | null = null;
// Nunca puede trancar la página: si en 2.5 s no sabemos el pueblo, salen los de Todo PR.
function contextoBanners(): Promise<BannerContexto> {
  if (contextoPromise) return contextoPromise;
  const limite = new Promise<BannerContexto>((ok) => setTimeout(() => ok(SIN_CONTEXTO), 2500));
  contextoPromise = Promise.race([buscarContextoBanners().catch(() => SIN_CONTEXTO), limite]);
  return contextoPromise;
}

export async function fetchGlobalBanners(): Promise<HomeBannerItem[]> {
  const [{ data, error }, ctx] = await Promise.all([
    supabase
      .from('banners')
      .select('id, titulo, descripcion, tipo, idArea, idMunicipio, imagenurl, videourl, activo, fechaInicio, fechaFin, created_at, urlExterna, idComercio')
      .in('tipo', ['global', 'area', 'municipio'])
      .eq('activo', true),
    contextoBanners(),
  ]);

  if (error || !Array.isArray(data)) return [];

  // Fechas en hora de Puerto Rico (el banner dura todo su último día)
  const hoy = fechaPR(0);
  const aplica = (b: Record<string, unknown>) => {
    if (b.tipo === 'global') return true;
    if (b.tipo === 'municipio') return ctx.idMunicipio != null && Number(b.idMunicipio) === ctx.idMunicipio;
    if (b.tipo === 'area') return ctx.idArea != null && Number(b.idArea) === ctx.idArea;
    return false;
  };
  const cercania: Record<string, number> = { municipio: 0, area: 1, global: 2 };

  return (data as Record<string, unknown>[])
    .filter((banner) => {
      const inicio = banner.fechaInicio ? String(banner.fechaInicio).slice(0, 10) : null;
      const fin = banner.fechaFin ? String(banner.fechaFin).slice(0, 10) : null;
      if (inicio && inicio > hoy) return false;
      if (fin && fin < hoy) return false;
      return aplica(banner);
    })
    // Primero los del pueblo, luego los del área, luego los de toda la isla
    .sort((a, b) => (cercania[String(a.tipo)] ?? 3) - (cercania[String(b.tipo)] ?? 3))
    .map((record): HomeBannerItem | null => {
      const imageUrl = normalizeString(record.imagenurl);
      const videoUrl = normalizeString(record.videourl);
      if (!imageUrl && !videoUrl) return null;
      return {
        id: toSafeNumber(record.id),
        title: normalizeString(record.titulo) || 'Banner',
        subtitle: normalizeString(record.descripcion),
        imageUrl,
        idComercio: typeof record.idComercio === 'number' ? record.idComercio : null,
        externalUrl: normalizeString(record.urlExterna) || null,
        mediaType: videoUrl ? 'video' : 'image',
        videoUrl: videoUrl || null,
      };
    })
    .filter((row): row is HomeBannerItem => Boolean(row));
}

function toOrderValue(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return Number.MAX_SAFE_INTEGER;
  return Math.floor(parsed);
}

// public/js/categoriasIndex.js: las categorías apagadas en el admin (activa = false) no salen;
// orden por la columna "orden" (las que no tienen van al final) y luego por id.
async function fetchCategories(): Promise<HomeCategoryItem[]> {
  const queryAttempts = [
    'id, activa, orden, imagen, nombre, nombre_es, nombre_en, nombre_zh, nombre_fr, nombre_pt, nombre_de, nombre_it, nombre_ko, nombre_ja',
    'id, imagen, nombre, nombre_es, nombre_en, nombre_pt',
    'id, nombre',
  ];

  let data: Record<string, unknown>[] | null = null;
  for (const columns of queryAttempts) {
    const result = await supabase.from('Categorias').select(columns).order('id', { ascending: true });
    if (!result.error) {
      data = (result.data || []) as unknown as Record<string, unknown>[];
      break;
    }
  }
  if (!data) return [];

  const sorted = data
    .filter((c) => c.activa !== false)
    .sort((a, b) => {
      const orderDiff = toOrderValue(a.orden) - toOrderValue(b.orden);
      if (orderDiff !== 0) return orderDiff;
      return toSafeNumber(a.id) - toSafeNumber(b.id);
    });

  return sorted.map((record) => {
    const imageUrl = normalizeString(record.imagen);
    const labels = buildLocalizedLabels(record);
    const fallbackLabel = labels.es || normalizeString(record.nombre) || 'Categoria';

    return {
      id: toSafeNumber(record.id),
      labels,
      fallbackLabel,
      imageUrl: imageUrl || PLACEHOLDER_CATEGORY,
      colorHex: null,
      iconName: null,
    } satisfies HomeCategoryItem;
  });
}

// ---------- Eventos (public/js/eventosCarousel.js, home sin filtro de área) ----------
const MAX_EVENTOS_CAROUSEL = 20;
const EVENTO_PLACEHOLDER = 'https://placehold.co/1280x720?text=Sin+Imagen';

function splitUrlParts(url: string): { base: string; suffix: string } {
  const trimmed = String(url || '').trim();
  if (!trimmed) return { base: '', suffix: '' };
  const hashIdx = trimmed.indexOf('#');
  const qIdx = trimmed.indexOf('?');
  let cutIdx = -1;
  if (qIdx >= 0 && hashIdx >= 0) cutIdx = Math.min(qIdx, hashIdx);
  else cutIdx = qIdx >= 0 ? qIdx : hashIdx;
  if (cutIdx < 0) return { base: trimmed, suffix: '' };
  return { base: trimmed.slice(0, cutIdx), suffix: trimmed.slice(cutIdx) };
}

/** shared/eventoImage.js → toHorizontalEventImage */
export function toHorizontalEventImage(url: string): string {
  const { base, suffix } = splitUrlParts(url);
  if (!base) return '';
  let normalized = base;
  normalized = normalized.replace(/\/(?:xs|s|m)_poster\.(?:jpg|jpeg|png|webp)$/i, '/m_banner.jpg');
  normalized = normalized.replace(/_poster\.(jpg|jpeg|png|webp)$/i, '_banner.jpg');
  return `${normalized}${suffix}`;
}

async function fetchEventos(limit = MAX_EVENTOS_CAROUSEL): Promise<HomeEventoCard[]> {
  const hoyISO = fechaPR(0);

  const [{ data: municipiosTodos }, { data, error }] = await Promise.all([
    supabase.from('Municipios').select('id, nombre'),
    supabase
      .from('eventos')
      .select(
        'id, nombre, descripcion, costo, gratis, boletos_por_localidad, imagen, enlaceboletos, eventos_municipios ( id, municipio_id, lugar, direccion, enlaceboletos, eventoFechas ( fecha, horainicio, mismahora ) )'
      )
      .eq('activo', true),
  ]);

  if (error || !Array.isArray(data)) return [];

  const municipioNombreById = new Map<number, string>();
  (municipiosTodos || []).forEach((municipio) => {
    const record = municipio as Record<string, unknown>;
    const id = toSafeNumber(record.id, -1);
    if (id > 0) municipioNombreById.set(id, normalizeString(record.nombre));
  });

  const normalized = data
    .map((row) => {
      const record = row as Record<string, unknown>;
      const sedes = (Array.isArray(record.eventos_municipios) ? record.eventos_municipios : []) as Record<string, unknown>[];
      const eventoFechas: HomeEventoFechaItem[] = sedes
        .flatMap((sedeRecord) => {
          const municipioIdRaw = toSafeNumber(sedeRecord.municipio_id, 0);
          const municipioId = municipioIdRaw > 0 ? municipioIdRaw : null;
          const municipioNombre = municipioId ? municipioNombreById.get(municipioId) || '' : '';
          const lugar = normalizeString(sedeRecord.lugar);
          const direccion = normalizeString(sedeRecord.direccion);
          const enlaceboletos = normalizeString(sedeRecord.enlaceboletos) || null;
          const fechaList = sedeRecord.eventoFechas;
          if (!Array.isArray(fechaList)) return [];

          return fechaList
            .map((item) => {
              const fechaRecord = item as Record<string, unknown>;
              return {
                fecha: normalizeString(fechaRecord.fecha),
                horainicio: normalizeString(fechaRecord.horainicio),
                mismahora: Boolean(fechaRecord.mismahora),
                municipioId,
                municipioNombre,
                lugar,
                direccion,
                enlaceboletos,
              } satisfies HomeEventoFechaItem;
            })
            .filter((item) => Boolean(item.fecha));
        })
        .sort((a, b) => a.fecha.localeCompare(b.fecha));

      const municipioIds = Array.from(
        new Set(sedes.map((sede) => toSafeNumber(sede.municipio_id, 0)).filter((id) => id > 0))
      );
      const municipioNombre =
        municipioIds.length > 1 ? 'Más localidades' : municipioNombreById.get(municipioIds[0]) || '';

      const dateValues = eventoFechas.map((item) => item.fecha);
      const ultimaFecha = getLatestISODate(dateValues);
      const proximaFecha = getNearestUpcomingISODate(dateValues, hoyISO);
      const firstFecha = eventoFechas[0];
      const imagen = normalizeString(record.imagen);

      return {
        item: {
          id: toSafeNumber(record.id),
          nombre: normalizeString(record.nombre) || 'Evento',
          descripcion: normalizeString(record.descripcion),
          imageUrl: toStorageUrl(imagen, PLACEHOLDER_IMAGE),
          horizontalImageUrl: toHorizontalEventImage(imagen) || EVENTO_PLACEHOLDER,
          lugar: firstFecha?.lugar || 'Puerto Rico',
          direccion: firstFecha?.direccion || '',
          costo: normalizeString(record.costo),
          gratis: Boolean(record.gratis),
          boletosPorLocalidad: Boolean(record.boletos_por_localidad),
          enlaceBoletosGlobal: normalizeString(record.enlaceboletos) || null,
          eventoFechas,
          proximaFecha,
          municipioNombre,
        } satisfies HomeEventoCard,
        dateValues,
        ultimaFecha,
        proximaFecha,
      };
    })
    // Solo eventos con una fecha próxima (los que no tienen fecha, como "streaming", no salen aquí)
    .filter((entry) => Boolean(entry.proximaFecha) && Boolean(entry.ultimaFecha) && String(entry.ultimaFecha) >= hoyISO)
    .sort((a, b) => {
      const byDate = compareByNearestUpcomingDate(a.dateValues, b.dateValues, hoyISO);
      if (byDate !== 0) return byDate;
      return b.item.id - a.item.id;
    });

  return normalized.slice(0, limit).map((entry) => entry.item);
}

// ---------- Áreas (public/js/areasIndex.js): todas menos "Islas Municipio", en orden al azar ----------
async function fetchAreas(): Promise<HomeAreaCard[]> {
  const queryAttempts = [
    'idArea, slug, imagen, nombre_es, nombre_en, nombre_fr, nombre_pt, nombre_de, nombre_it, nombre_zh, nombre_ko, nombre_ja',
    'idArea, slug, imagen, nombre_es, nombre',
    'idArea, nombre_es, nombre',
  ];

  let data: Record<string, unknown>[] | null = null;
  for (const columns of queryAttempts) {
    const result = await supabase.from('Area').select(columns);
    if (!result.error) {
      data = (result.data || []) as unknown as Record<string, unknown>[];
      break;
    }
  }
  if (!data) return [];

  const filtered = data.filter((record) => {
    const bySlug = normalizeString(record.slug).toLowerCase() === 'islas-municipio';
    const byNombre = normalizeString(record.nombre_es || record.nombre).toLowerCase() === 'islas municipio';
    return !bySlug && !byNombre;
  });

  // Mezclar orden de áreas aleatoriamente
  const shuffled = [...filtered].sort(() => Math.random() - 0.5);

  return shuffled.map((record) => {
    const labels = buildLocalizedLabels(record);
    const fallbackLabel = labels.es || normalizeString(record.nombre) || '';

    return {
      idArea: toSafeNumber(record.idArea),
      slug: normalizeString(record.slug),
      labels,
      fallbackLabel,
      imageUrl: normalizeString(record.imagen) || PLACEHOLDER_AREA,
    } satisfies HomeAreaCard;
  });
}

export async function fetchHomeIndexData(): Promise<HomeIndexData> {
  const [topBanners, categories, comidaCards, jangueoCards, eventos, areas] = await Promise.all([
    fetchGlobalBanners().catch(() => []),
    fetchCategories().catch(() => []),
    fetchCarruselComercios(CATEGORIA_RESTAURANTES_ID).catch(() => []),
    fetchCarruselComercios(CATEGORIA_JANGUEO_ID).catch(() => []),
    fetchEventos().catch(() => []),
    fetchAreas().catch(() => []),
  ]);

  return {
    topBanners,
    categories,
    comidaCards,
    jangueoCards,
    eventos,
    areas,
  };
}
