import type { LanguageCode } from '../../i18n/languages';

export type LocalizedLabelMap = Partial<Record<LanguageCode, string>>;

export type HomeBannerItem = {
  id: number;
  title: string;
  subtitle: string;
  imageUrl: string;
  idComercio: number | null;
  externalUrl: string | null;
  /** 'video' cuando el banner trae videourl (el web prefiere el video). */
  mediaType?: 'image' | 'video';
  videoUrl?: string | null;
};

export type HomeCategoryItem = {
  id: number;
  labels: LocalizedLabelMap;
  fallbackLabel: string;
  imageUrl: string;
  colorHex: string | null;
  iconName: string | null;
};

export type HomeComercioCard = {
  id: number;
  nombre: string;
  municipio: string;
  coverUrl: string;
  logoUrl: string | null;
  /** true abierto, false cerrado, null sin horarios. */
  abierto?: boolean | null;
  /** Distancia en km desde la persona (solo si ya dio permiso de ubicación). */
  km?: number | null;
};

export type HomeEventoFechaItem = {
  fecha: string;
  horainicio: string;
  mismahora: boolean;
  municipioId: number | null;
  municipioNombre: string;
  lugar: string;
  direccion: string;
  enlaceboletos: string | null;
};

export type HomeEventoCard = {
  id: number;
  nombre: string;
  descripcion: string;
  imageUrl: string;
  lugar: string;
  direccion: string;
  costo: string;
  gratis: boolean;
  boletosPorLocalidad: boolean;
  enlaceBoletosGlobal: string | null;
  eventoFechas: HomeEventoFechaItem[];
  /** Próxima fecha (YYYY-MM-DD, hora de PR) — línea "Hoy · 8:00 PM · Ponce" del carrusel. */
  proximaFecha?: string | null;
  /** Nombre del municipio del evento, o "Más localidades" si tiene varios. */
  municipioNombre?: string;
  /** Imagen horizontal (toHorizontalEventImage del web) para el carrusel 16:9. */
  horizontalImageUrl?: string;
};

export type HomeAreaCard = {
  idArea: number;
  slug: string;
  labels: LocalizedLabelMap;
  fallbackLabel: string;
  imageUrl: string;
};

export type HomeIndexData = {
  topBanners: HomeBannerItem[];
  categories: HomeCategoryItem[];
  comidaCards: HomeComercioCard[];
  jangueoCards: HomeComercioCard[];
  eventos: HomeEventoCard[];
  areas: HomeAreaCard[];
};
