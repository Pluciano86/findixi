// Cercanos del perfil de playa (port de public/js/cercanosPlaya.js → cercanosComida.js,
// lugaresCercanos.js y playasCercanas.js). El origen es la playa (no la persona).
import { calcularDistanciaHaversineKm, calcularTiempoEnVehiculo, resolverPlanComercio } from '@findixi/shared';

import { getDrivingDistance } from '../../lib/osrm';
import { supabase } from '../../lib/supabase';
import { fetchBeachWeather } from './api';
import { formatTiempo } from './perfilStrings';
import type { PlayaWeather } from './types';

const SUPABASE_PUBLIC = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public';
const PORTADA_NO_DISPONIBLE = `${SUPABASE_PUBLIC}/imagenesapp/enpr/lugarnodisponible.jpg`;
const LOGO_NO_ACTIVO = `${SUPABASE_PUBLIC}/findixi/logoNoActivo.png`;
export const PLACEHOLDER_LUGAR = `${SUPABASE_PUBLIC}/findixi/imgagenLugarNoDisponible.jpg`;
export const PLACEHOLDER_PLAYA = `${SUPABASE_PUBLIC}/findixi/imgPlayaNoDisponible.jpg`;

export type OrigenCercanos = {
  id: number;
  nombre: string;
  municipio: string;
  latitud: number;
  longitud: number;
};

export type CercanoComercio = {
  id: number;
  nombre: string;
  municipio: string;
  telefono: string;
  portada: string;
  logo: string;
  categoria: string;
  minutos: number;
  tiempoTexto: string;
  sinVerificar: boolean;
  permitePerfil: boolean;
};

export type EtiquetaEstilo = 'neutro' | 'buena' | 'precaucion' | 'gris';

export type CercanoLugar = {
  id: number;
  nombre: string;
  municipio: string;
  imagen: string;
  tieneImagen: boolean;
  minutos: number;
  tiempoTexto: string;
  categoria: { corto: string; icono: string } | null;
  precio: { texto: string; estilo: EtiquetaEstilo };
};

export type CercanaPlaya = {
  id: number;
  nombre: string;
  municipio: string;
  imagen: string;
  tieneImagen: boolean;
  minutos: number;
  tiempoTexto: string;
  clima: PlayaWeather | null;
};

type Tiempo = { minutos: number | null; texto: string };

const norm = (v: unknown = '') =>
  String(v || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

const nombreClave = (v = '') => norm(v).replace(/[^a-z0-9]/g, '');

// Hace las llamadas de a poquito para no abrir cientos de conexiones a la vez.
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

// Tiempo en carro: OSRM y, si no contesta, la distancia en línea recta.
async function tiempoEnCarro(origen: OrigenCercanos, lat: number, lon: number, unMinimo: boolean): Promise<Tiempo> {
  const r = await getDrivingDistance({ lat: origen.latitud, lng: origen.longitud }, { lat, lng: lon });
  let minutos: number | null = null;
  let texto: string | null = null;
  let distanciaKm = typeof r?.distancia === 'number' ? r.distancia / 1000 : null;
  if (r?.duracion != null) {
    minutos = Math.round(r.duracion / 60);
    texto = formatTiempo(r.duracion);
  }
  if (texto == null) {
    const d = distanciaKm ?? calcularDistanciaHaversineKm(origen.latitud, origen.longitud, lat, lon);
    if (Number.isFinite(d) && d > 0) {
      distanciaKm = d;
      const f = calcularTiempoEnVehiculo(d);
      minutos = f.minutos;
      texto = formatTiempo(f.minutos * 60);
    } else {
      texto = 'N/D';
    }
  }
  if (unMinimo && minutos === 0) {
    minutos = 1;
    texto = formatTiempo(60);
  }
  return { minutos, texto: texto ?? 'N/D' };
}

function urlGaleria(imagen: string | null | undefined): string {
  const raw = String(imagen || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${SUPABASE_PUBLIC}/galeriacomercios/${raw.replace(/^\/+/, '')}`;
}

// ---------- Lugares para comer a menos de 10 minutos ----------
export async function fetchCercanosComida(origen: OrigenCercanos): Promise<CercanoComercio[]> {
  const { lat, lon } = { lat: origen.latitud, lon: origen.longitud };

  const { data: categorias, error: errorCat } = await supabase
    .from('Categorias')
    .select('id, nombre')
    .in('nombre', ['Restaurantes', 'Coffee Shops', 'Food Trucks', 'Panaderías']);
  if (errorCat) throw errorCat;
  const categoriasValidas = new Set((categorias || []).map((c) => Number((c as { id: number }).id)));

  // Comercios en ~11 km: activos y también "por reclamar"; nunca los archivados.
  const { data: comercios, error } = await supabase
    .from('Comercios')
    .select(
      'id, nombre, municipio, telefono, latitud, longitud, activo, estado_listing, logo, portada, idMunicipio, plan_id, plan_nivel, plan_nombre, permite_perfil, aparece_en_cercanos, permite_menu, permite_especiales, permite_ordenes, estado_propiedad, estado_verificacion, propietario_verificado, ComercioCategorias ( idCategoria )'
    )
    .gte('latitud', lat - 0.1)
    .lte('latitud', lat + 0.1)
    .gte('longitud', lon - 0.105)
    .lte('longitud', lon + 0.105)
    .or('estado_listing.is.null,estado_listing.neq.archivado')
    .limit(1000);
  if (error) throw error;

  type Row = Record<string, any>;
  // Orden: 1) activos con plan que sale en "cerca de", 2) otros activos, 3) por reclamar (sin verificar)
  const rango = (c: Row) => (c.activo === true ? (resolverPlanComercio(c).aparece_en_cercanos ? 0 : 1) : 2);

  const candidatos = ((comercios || []) as Row[])
    .filter((c) => (c.ComercioCategorias || []).some((cc: Row) => categoriasValidas.has(Number(cc.idCategoria))))
    .filter((c) => typeof c.latitud === 'number' && typeof c.longitud === 'number' && !isNaN(c.latitud) && !isNaN(c.longitud))
    .map((c) => ({ c, rango: rango(c), km: calcularDistanciaHaversineKm(lat, lon, c.latitud, c.longitud) }))
    .sort((a, b) => a.rango - b.rango || a.km - b.km)
    .filter((x) => x.km <= 12)
    .slice(0, 40);

  if (!candidatos.length) return [];
  const ids = candidatos.map((x) => Number(x.c.id));

  const [conTiempos, catsRes, imgsRes] = await Promise.all([
    mapLimit(candidatos, 8, async (x) => ({ ...x, tiempo: await tiempoEnCarro(origen, x.c.latitud, x.c.longitud, true) })),
    supabase.from('ComercioCategorias').select('idComercio, Categorias (nombre)').in('idComercio', ids),
    supabase
      .from('imagenesComercios')
      .select('imagen, idComercio, portada, logo')
      .or('portada.eq.true,logo.eq.true')
      .in('idComercio', ids),
  ]);
  if (imgsRes.error) throw imgsRes.error;

  const nombresCat = new Map<number, string[]>();
  for (const row of (catsRes.data || []) as Row[]) {
    const id = Number(row.idComercio);
    const cat = Array.isArray(row.Categorias) ? row.Categorias[0] : row.Categorias;
    const nombre = cat?.nombre;
    if (!nombre) continue;
    nombresCat.set(id, [...(nombresCat.get(id) || []), String(nombre)]);
  }
  const imagenes = (imgsRes.data || []) as Row[];

  return conTiempos
    .filter((x) => x.tiempo.minutos !== null && (x.tiempo.minutos as number) <= 10)
    .sort((a, b) => a.rango - b.rango || (a.tiempo.minutos as number) - (b.tiempo.minutos as number))
    // Si un sitio tiene varios locales cerca, solo sale el más cercano.
    .filter((x, i, arr) => arr.findIndex((o) => nombreClave(o.c.nombre) === nombreClave(x.c.nombre)) === i)
    .slice(0, 12)
    .map(({ c, tiempo }) => {
      const id = Number(c.id);
      const imgPortada = imagenes.find((img) => Number(img.idComercio) === id && img.portada);
      const imgLogo = imagenes.find((img) => Number(img.idComercio) === id && img.logo);
      const sinVerificar = c.activo !== true;
      return {
        id,
        nombre: String(c.nombre ?? '').trim(),
        municipio: String(c.municipio ?? ''),
        telefono: String(c.telefono ?? ''),
        portada: imgPortada ? urlGaleria(imgPortada.imagen) : urlGaleria(c.portada) || PORTADA_NO_DISPONIBLE,
        logo: imgLogo ? urlGaleria(imgLogo.imagen) : urlGaleria(c.logo) || LOGO_NO_ACTIVO,
        categoria: (nombresCat.get(id) || [])[0] || '',
        minutos: tiempo.minutos as number,
        tiempoTexto: tiempo.texto,
        sinVerificar,
        permitePerfil: resolverPlanComercio(c).permite_perfil !== false,
      } satisfies CercanoComercio;
    });
}

// ---------- Lugares de interés (a 20 minutos o menos) ----------
const CATEGORIA_LUGAR: Record<string, { corto: string; icono: string }> = {
  'naturaleza y aventura': { corto: 'Naturaleza', icono: 'leaf' },
  'parques, plazas y paseos': { corto: 'Parques y plazas', icono: 'tree' },
  'museos y cultura': { corto: 'Museos', icono: 'landmark' },
  'monumentos y arte publico': { corto: 'Monumentos', icono: 'monument' },
  'historia y patrimonio': { corto: 'Historia', icono: 'chess-rook' },
  'sitios religiosos historicos': { corto: 'Religioso', icono: 'church' },
  'recreacion y deportes': { corto: 'Recreación', icono: 'person-running' },
  'rutas y experiencias': { corto: 'Rutas', icono: 'route' },
};

function etiquetaPrecio(lugar: Record<string, any>): { texto: string; estilo: EtiquetaEstilo } {
  const msg = String(lugar?.fe_mensaje_admision || '').trim();
  const n = norm(msg);
  const sinConfirmar = n.includes('no confirmado') || n.includes('sin confirmar');
  if ((!msg && lugar?.gratis === true) || ((n.startsWith('gratis') || n.startsWith('sin costo')) && !sinConfirmar)) {
    return { texto: 'Gratis', estilo: 'buena' };
  }
  if (n.startsWith('gratis') || n.startsWith('sin costo')) return { texto: 'Gratis · sin confirmar', estilo: 'precaucion' };
  if (!msg || n.startsWith('precio no confirmado')) return { texto: 'Precio no confirmado', estilo: 'gris' };
  let corto = msg.split('·')[0].replace(/\s*\(.*$/, '').trim();
  if (/^(precio )?segun/.test(norm(corto))) corto = 'Precio varía';
  else if (corto.length > 20) corto = 'Ver precio';
  return { texto: corto, estilo: sinConfirmar ? 'precaucion' : 'neutro' };
}

function resolverImagenLugar(rawPath: unknown): string | null {
  const raw = String(rawPath || '').trim();
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  const sanitized = raw.replace(/^public\//i, '').replace(/^\/+/, '').replace(/^galerialugares\//i, '');
  if (!sanitized) return null;
  return supabase.storage.from('galerialugares').getPublicUrl(sanitized).data.publicUrl || null;
}

function esLugarTipoMall(lugar: Record<string, any>): boolean {
  const nombre = norm(lugar?.nombre || '');
  const categoria = norm(lugar?.categoria || '');
  return (
    /\bmall\b/.test(nombre) ||
    nombre.includes('shopping mall') ||
    categoria.includes('shopping_mall') ||
    categoria.includes('shopping mall')
  );
}

export async function fetchLugaresCercanos(origen: OrigenCercanos): Promise<CercanoLugar[]> {
  const { data: lugares, error } = await supabase.from('LugaresTuristicos').select('*').eq('activo', true);
  if (error) throw error;
  if (!lugares?.length) return [];

  const { data: imagenes, error: errorImg } = await supabase
    .from('imagenesLugares')
    .select('imagen, idLugar')
    .eq('portada', true);
  if (errorImg) throw errorImg;

  type Row = Record<string, any>;
  const conImagen = (lugares as Row[])
    .filter((l) => typeof l.latitud === 'number' && typeof l.longitud === 'number' && !isNaN(l.latitud) && !isNaN(l.longitud))
    .filter((l) => !esLugarTipoMall(l))
    // A 20 minutos en carro nunca hay más de ~30 km en línea recta: no se pide ruta a los lejanos.
    .filter((l) => calcularDistanciaHaversineKm(origen.latitud, origen.longitud, l.latitud, l.longitud) <= 30)
    .map((l) => {
      const portada = (imagenes as Row[] | null)?.find((img) => Number(img.idLugar) === Number(l.id));
      const imagen = resolverImagenLugar(l.imagen) || resolverImagenLugar(portada?.imagen) || PLACEHOLDER_LUGAR;
      return { l, imagen };
    });

  const conTiempos = await mapLimit(conImagen, 8, async (x) => ({
    ...x,
    tiempo: await tiempoEnCarro(origen, x.l.latitud, x.l.longitud, true),
  }));

  const seen = new Set<string>();
  return conTiempos
    .filter((x) => x.tiempo.minutos !== null && (x.tiempo.minutos as number) <= 20)
    .filter((x) => {
      const key = `${norm(x.l.nombre)}__${norm(x.l.municipio)}__${Number(x.l.latitud).toFixed(5)}__${Number(x.l.longitud).toFixed(5)}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => (a.tiempo.minutos as number) - (b.tiempo.minutos as number))
    .slice(0, 12)
    .map(({ l, imagen, tiempo }) => {
      const tieneImagen = !/imgagenLugarNoDisponible/i.test(imagen);
      return {
        id: Number(l.id),
        nombre: String(l.nombre ?? ''),
        municipio: String(l.municipio ?? ''),
        imagen,
        tieneImagen,
        minutos: tiempo.minutos as number,
        tiempoTexto: tiempo.texto,
        categoria: CATEGORIA_LUGAR[norm(l.categoria_principal || (l.categorias || [])[0] || '')] || null,
        precio: etiquetaPrecio(l),
      } satisfies CercanoLugar;
    });
}

// ---------- Playas a menos de 45 minutos ----------
export async function fetchPlayasCercanas(origen: OrigenCercanos): Promise<CercanaPlaya[]> {
  const { data: municipioData } = await supabase
    .from('Municipios')
    .select('costa')
    .eq('nombre', origen.municipio)
    .maybeSingle();
  if (!(municipioData as { costa?: boolean } | null)?.costa) return [];

  const { data: playas, error } = await supabase
    .from('playas')
    .select('*')
    .not('latitud', 'is', null)
    .not('longitud', 'is', null)
    .or('activo.is.null,activo.eq.true');
  if (error || !playas?.length) return [];

  type Row = Record<string, any>;
  const candidatas = (playas as Row[])
    .filter((p) => Number(p.id) !== Number(origen.id))
    .filter((p) => {
      const km = calcularDistanciaHaversineKm(origen.latitud, origen.longitud, Number(p.latitud), Number(p.longitud));
      // A 45 minutos en carro nunca hay más de ~80 km en línea recta: no se pide ruta a las lejanas.
      return Number.isFinite(km) && km <= 80;
    });

  const conTiempo = await mapLimit(candidatas, 8, async (p) => ({
    p,
    tiempo: await tiempoEnCarro(origen, Number(p.latitud), Number(p.longitud), false),
  }));

  const filtradas = conTiempo
    .filter((x) => x.tiempo.minutos !== null && (x.tiempo.minutos as number) <= 45)
    .sort((a, b) => (a.tiempo.minutos as number) - (b.tiempo.minutos as number))
    .slice(0, 10);

  return Promise.all(
    filtradas.map(async ({ p, tiempo }) => {
      const img = String(p.imagen || '').trim();
      const tieneImagen = Boolean(img) && !/imgPlayaNoDisponible/i.test(img);
      const clima = await fetchBeachWeather(Number(p.latitud), Number(p.longitud), 'es').catch(() => null);
      return {
        id: Number(p.id),
        nombre: String(p.nombre ?? ''),
        municipio: String(p.municipio ?? ''),
        imagen: tieneImagen ? img : PLACEHOLDER_PLAYA,
        tieneImagen,
        minutos: tiempo.minutos as number,
        tiempoTexto: tiempo.texto,
        clima,
      } satisfies CercanaPlaya;
    })
  );
}
