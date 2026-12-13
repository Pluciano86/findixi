// Consultas del perfil y del listado de lugares (mismas tablas y filtros que la web:
// public/js/perfilLugar.js, galeriaLugar.js, horariosLugar.js, reportesLugar.js y lugares.js).
import { DEFAULT_APP_BASE_URLS } from '@findixi/shared';

import { getJsonStorageValue, setJsonStorageValue } from '../../lib/storage';
import { supabase } from '../../lib/supabase';
import { buildLugarImageUrl } from './helpers';
import type { FotoLugar, HorarioLugarRow, LugarDetail, ReporteTipo, ReportesLugarData } from './types';

const LUGAR_SELECT = `
  id,
  nombre,
  municipio,
  direccion,
  descripcion,
  telefono,
  facebook,
  instagram,
  tiktok,
  web,
  imagen,
  latitud,
  longitud,
  abiertoSiempre,
  gratis,
  precioEntrada,
  cerradoTemporalmente,
  categoria_principal,
  subcategoria,
  categorias_secundarias,
  certeza_admision,
  certeza_horario,
  horario_semanal,
  estado_operativo,
  certeza_estado,
  fuente_principal,
  fuentes_adicionales,
  fuente_tipo,
  fuente_aprobada,
  fecha_consulta,
  imagen_fuente,
  imagen_credito,
  tiene_foto_real,
  imagen_estado,
  verification_status,
  notas_editoriales,
  fe_mensaje_admision,
  fe_mensaje_horario,
  fe_mensaje_estado,
  activo
`;

export async function fetchLugarById(id: number): Promise<LugarDetail | null> {
  const { data, error } = await supabase.from('LugaresTuristicos').select(LUGAR_SELECT).eq('id', id).single();
  if (error || !data) {
    if (error) console.warn('[mobile-public] Error cargando lugar:', error.message);
    return null;
  }
  return data as unknown as LugarDetail;
}

export async function fetchCategoriasLugar(idLugar: number): Promise<string[]> {
  const { data, error } = await supabase.from('lugarCategoria').select('categoria:categoriaLugares ( nombre )').eq('idLugar', idLugar);
  if (error || !Array.isArray(data)) return [];
  return data
    .map((item) => {
      const cat = (item as { categoria?: { nombre?: string } | Array<{ nombre?: string }> | null }).categoria;
      const nombre = Array.isArray(cat) ? cat[0]?.nombre : cat?.nombre;
      return String(nombre || '').trim();
    })
    .filter(Boolean);
}

export async function fetchHorariosLugar(idLugar: number): Promise<HorarioLugarRow[]> {
  const { data } = await supabase
    .from('horariosLugares')
    .select('diaSemana, apertura, cierre, cerrado, abiertoSiempre, cerradoTemporalmente')
    .eq('idLugar', idLugar)
    .order('diaSemana', { ascending: true });
  return (Array.isArray(data) ? data : []) as HorarioLugarRow[];
}

/** cargarGaleriaLugar de galeriaLugar.js: foto principal + imagenesLugares (sin repetir). */
export async function fetchGaleriaLugar(
  idLugar: number,
  imagenPrincipal: string | null,
  opciones: { credito?: string; enlace?: string } = {}
): Promise<FotoLugar[]> {
  const { data, error } = await supabase
    .from('imagenesLugares')
    .select('imagen, fuente')
    .eq('idLugar', idLugar)
    .order('id', { ascending: true });
  if (error) {
    console.warn('[mobile-public] Error cargando imágenes del lugar:', error.message);
    return [];
  }
  const fotos: FotoLugar[] = [];
  const vistas = new Set<string>();
  const agregar = (url: string | null, credito = '', enlace = '') => {
    if (!url || vistas.has(url)) return;
    vistas.add(url);
    fotos.push({ url, credito, enlace });
  };
  agregar(buildLugarImageUrl(imagenPrincipal), opciones.credito || '', opciones.enlace || '');
  for (const item of (data || []) as Array<{ imagen?: string; fuente?: string }>) {
    agregar(buildLugarImageUrl(item.imagen), item.fuente === 'Discover Puerto Rico' ? 'Foto: Discover Puerto Rico' : '');
  }
  return fotos;
}

// --- Descripción: traducción automática si parece estar en inglés (igual que la web) ---

function pareceTextoEnIngles(texto = ''): boolean {
  const normalized = String(texto || '').toLowerCase();
  if (!normalized) return false;
  const pistas = [' this ', ' and ', ' with ', ' open ', ' closed ', ' place ', ' located ', ' rating ', ' reviews '];
  const hits = pistas.reduce((acc, token) => acc + (normalized.includes(token) ? 1 : 0), 0);
  return hits >= 2;
}

export async function traducirTextoAlEspanol(texto: string | null | undefined): Promise<string> {
  const content = String(texto || '').trim();
  if (!content) return '';
  if (!pareceTextoEnIngles(content)) return content;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 2500);
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=es&dt=t&q=${encodeURIComponent(content)}`;
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) return content;
    const data = (await response.json()) as unknown;
    const chunks = Array.isArray(data) && Array.isArray(data[0]) ? (data[0] as unknown[]) : [];
    const traducido = chunks.map((chunk) => (Array.isArray(chunk) ? String(chunk[0] || '') : '')).join('');
    return traducido.trim() || content;
  } catch {
    return content;
  } finally {
    clearTimeout(timeoutId);
  }
}

// --- Favoritos (favoritosLugares) ---

export async function fetchIsFavoritoLugar(idLugar: number, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('favoritosLugares')
    .select('id')
    .eq('idusuario', userId)
    .eq('idlugar', idLugar)
    .maybeSingle();
  if (error) return false;
  return Boolean(data);
}

/** Devuelve el estado nuevo, o null si falló. */
export async function toggleFavoritoLugar(idLugar: number, userId: string, esFavorito: boolean): Promise<boolean | null> {
  if (esFavorito) {
    const { error } = await supabase.from('favoritosLugares').delete().eq('idusuario', userId).eq('idlugar', idLugar);
    return error ? null : false;
  }
  const { error } = await supabase.from('favoritosLugares').insert([{ idusuario: userId, idlugar: idLugar }]);
  return error ? null : true;
}

export async function fetchFavoritosLugaresIds(userId: string): Promise<Set<number>> {
  const { data } = await supabase.from('favoritosLugares').select('idlugar').eq('idusuario', userId);
  return new Set(((data || []) as Array<{ idlugar: number }>).map((r) => Number(r.idlugar)));
}

// --- Sugerir un cambio (sugerencias_cambios_lugares) ---

export type SugerenciaLugarInput = {
  lugar: Pick<LugarDetail, 'id' | 'nombre' | 'municipio'>;
  categoria: string;
  valorActual: string;
  valorSugerido: string;
  comentario: string;
  nombreContacto: string;
  emailContacto: string;
  telefonoContacto: string;
};

export async function enviarSugerenciaLugar(input: SugerenciaLugarInput): Promise<boolean> {
  let authUserId: string | null = null;
  try {
    const { data } = await supabase.auth.getUser();
    authUserId = data?.user?.id || null;
  } catch {
    authUserId = null;
  }
  const payload = {
    id_lugar: input.lugar.id,
    nombre_lugar: input.lugar.nombre || null,
    categoria_sugerencia: input.categoria,
    campo: input.categoria,
    valor_actual: input.valorActual || null,
    valor_sugerido: input.valorSugerido || null,
    comentario: input.comentario,
    nombre_contacto: input.nombreContacto || null,
    email_contacto: input.emailContacto || null,
    telefono_contacto: input.telefonoContacto || null,
    fuente: 'perfilLugar',
    user_id: authUserId,
    metadata: {
      perfil_url: `${DEFAULT_APP_BASE_URLS.public}/perfilLugar.html?id=${input.lugar.id}`,
      municipio: input.lugar.municipio || null,
    },
  };
  const { error } = await supabase.from('sugerencias_cambios_lugares').insert([payload]);
  if (error) console.warn('[mobile-public] Error enviando sugerencia de lugar:', error.message);
  return !error;
}

// --- Reportes de la gente (Netlify function lugar-reportes) ---

const REPORTES_URL = `${DEFAULT_APP_BASE_URLS.public}/.netlify/functions/lugar-reportes`;
const ESPERA_REPORTE_MS = 6 * 3600 * 1000;
const claveReporte = (id: number, tipo: ReporteTipo) => `findixi.reporteLugar.${id}.${tipo}`;

export async function fetchReportesLugar(idLugar: number): Promise<ReportesLugarData> {
  try {
    const r = await fetch(`${REPORTES_URL}?id=${encodeURIComponent(String(idLugar))}`);
    if (!r.ok) return {};
    const json = (await r.json()) as { data?: ReportesLugarData };
    return json?.data || {};
  } catch {
    return {};
  }
}

export async function yaReportado(idLugar: number, tipo: ReporteTipo): Promise<boolean> {
  const ts = await getJsonStorageValue<number>(claveReporte(idLugar, tipo), 0);
  return Date.now() - Number(ts || 0) < ESPERA_REPORTE_MS;
}

export async function enviarReporteLugar(idLugar: number, tipo: ReporteTipo): Promise<boolean> {
  try {
    const r = await fetch(REPORTES_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: Number(idLugar), tipo }),
    });
    if (!r.ok) return false;
    await setJsonStorageValue(claveReporte(idLugar, tipo), Date.now());
    return true;
  } catch {
    return false;
  }
}
