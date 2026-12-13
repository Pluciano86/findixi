// Port of public/js/especialesHoy.js (especialesDeHoy) + public/js/especialesBanner.js (cargar):
// datos del banner de especiales del Inicio (almuerzos y happy hours de hoy, solo comercios activos).
import { supabase } from '../../lib/supabase';
import { ahoraPR } from './comerciosHome';

const BUCKET = 'galeriacomercios';

export type EspecialTipo = 'almuerzo' | 'happyhour';

export type EspecialHoy = {
  id: number;
  nombre: string;
  precio: number | string | null;
  tipo: string;
  idcomercio: number;
  foto: string;
};

export type ComercioEspecial = { id: number; nombre: string; nombreSucursal: string; municipio: string };

export type EspecialesBannerData = {
  almuerzo: EspecialHoy[];
  happyhour: EspecialHoy[];
  comercios: Map<number, ComercioEspecial>;
};

type Row = Record<string, unknown>;

// Almuerzo de 2:00 AM a 3:30 PM; después, happy hour
export const tipoAhora = (): EspecialTipo => {
  const m = ahoraPR().minutos;
  return m >= 120 && m < 930 ? 'almuerzo' : 'happyhour';
};

export const urlStorage = (ruta: unknown): string => {
  const raw = String(ruta ?? '').trim();
  if (!raw) return '';
  if (/^https?:/i.test(raw)) return raw;
  return supabase.storage.from(BUCKET).getPublicUrl(raw).data.publicUrl;
};

export const precioTexto = (p: unknown): string =>
  p !== null && p !== '' && p !== undefined && Number.isFinite(Number(p)) ? `$${Number(p).toFixed(2)}` : '';

// Especiales que salen HOY (todas las semanas en este día, o con la fecha de hoy)
export async function especialesDeHoy(): Promise<EspecialHoy[]> {
  const { fecha, dia } = ahoraPR();
  const { data, error } = await supabase
    .from('especialesDia')
    .select('id, nombre, descripcion, precio, tipo, diasemana, imagen, permanente, fecha, idcomercio')
    .eq('activo', true)
    .eq('diasemana', dia)
    .or(`permanente.eq.true,fecha.is.null,fecha.eq.${fecha}`)
    .order('id')
    .limit(500);
  if (error) throw error;
  const filas = ((data || []) as Row[]).map((e) => ({ ...e }));
  // Fotos viejas guardadas aparte
  const sinFoto = filas.filter((e) => !e.imagen).map((e) => Number(e.id));
  if (sinFoto.length) {
    const { data: imgs } = await supabase.from('imgEspeciales').select('idEspecial, imagen').in('idEspecial', sinFoto);
    const mapa = new Map(((imgs || []) as Row[]).map((i) => [Number(i.idEspecial), i.imagen]));
    filas.forEach((e) => {
      if (!e.imagen && mapa.has(Number(e.id))) e.imagen = mapa.get(Number(e.id));
    });
  }
  return filas.map((e) => ({
    id: Number(e.id),
    nombre: String(e.nombre ?? ''),
    precio: (e.precio as number | string | null) ?? null,
    tipo: String(e.tipo ?? ''),
    idcomercio: Number(e.idcomercio),
    foto: urlStorage(e.imagen),
  }));
}

export async function fetchEspecialesBanner(): Promise<EspecialesBannerData> {
  const filas = await especialesDeHoy();
  const ids = [...new Set(filas.map((e) => Number(e.idcomercio)))];
  let activos = new Map<number, ComercioEspecial>();
  if (ids.length) {
    const { data } = await supabase.from('Comercios').select('id, nombre, nombreSucursal, municipio, activo').in('id', ids);
    activos = new Map(
      ((data || []) as Row[])
        .filter((c) => c.activo !== false)
        .map((c) => [
          Number(c.id),
          {
            id: Number(c.id),
            nombre: String(c.nombre ?? ''),
            nombreSucursal: String(c.nombreSucursal ?? ''),
            municipio: String(c.municipio ?? ''),
          },
        ])
    );
  }
  const vivos = filas.filter((e) => activos.has(Number(e.idcomercio)));
  const de = (tipo: EspecialTipo) => vivos.filter((e) => e.tipo === tipo);
  return { almuerzo: de('almuerzo'), happyhour: de('happyhour'), comercios: activos };
}
