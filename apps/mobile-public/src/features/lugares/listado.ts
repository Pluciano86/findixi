// Datos del listado de lugares — port de public/js/lugares.js (+ distanciaLugar.js).
import { calcularDistanciaHaversineKm, calcularTiempoEnVehiculo } from '@findixi/shared';

import { getDrivingDistance } from '../../lib/osrm';
import { supabase } from '../../lib/supabase';
import { fetchFavoritosLugaresIds } from './api';
import { esLugarTipoMall, formatTiempoMinutos, nivelCertezaHorario, normalizarTexto, PLACEHOLDER_LUGAR, toFiniteNumber } from './helpers';
import type { LugarListadoItem } from './types';

export type UbicacionesListado = {
  areas: Array<{ idArea: number; nombre: string }>;
  municipios: string[];
};

export async function fetchUbicacionesListado(): Promise<UbicacionesListado> {
  const [{ data: areas }, { data: municipios }] = await Promise.all([
    supabase.from('Area').select('idArea, nombre').order('nombre', { ascending: true }),
    supabase.from('Municipios').select('nombre').order('nombre', { ascending: true }),
  ]);
  return {
    areas: ((areas || []) as Array<{ idArea: number; nombre: string }>).map((a) => ({ idArea: Number(a.idArea), nombre: String(a.nombre || '') })),
    municipios: ((municipios || []) as Array<{ nombre: string }>).map((m) => String(m.nombre || '')).filter(Boolean),
  };
}

export async function fetchNombreArea(idArea: number): Promise<string> {
  const { data } = await supabase.from('Area').select('nombre').eq('idArea', idArea).maybeSingle();
  return String((data as { nombre?: string } | null)?.nombre || '');
}

export async function fetchNombreMunicipio(id: number): Promise<string> {
  const { data } = await supabase.from('Municipios').select('nombre').eq('id', id).maybeSingle();
  return String((data as { nombre?: string } | null)?.nombre || '');
}

export async function fetchCoordsMunicipio(nombre: string): Promise<{ lat: number; lon: number } | null> {
  const { data } = await supabase.from('Municipios').select('latitud, longitud').eq('nombre', nombre).maybeSingle();
  const row = data as { latitud?: unknown; longitud?: unknown } | null;
  const lat = toFiniteNumber(row?.latitud);
  const lon = toFiniteNumber(row?.longitud);
  return lat !== null && lon !== null && lat && lon ? { lat, lon } : null;
}

function dedupeKeyLugar(l: Record<string, unknown>): string {
  const nombre = normalizarTexto(l.nombre);
  const municipio = normalizarTexto(l.municipio);
  const lat = Number(l.latitud);
  const lon = Number(l.longitud);
  if (l.latitud != null && l.longitud != null && Number.isFinite(lat) && Number.isFinite(lon)) {
    return `${nombre}__${municipio}__${lat.toFixed(5)}__${lon.toFixed(5)}`;
  }
  return `${nombre}__${municipio}__${normalizarTexto(l.direccion)}`;
}

/** Misma consulta que cargarLugares(): activos, por pueblo o por área, sin malls ni repetidos. */
export async function fetchLugaresListado({
  municipio,
  idArea,
}: {
  municipio: string | null;
  idArea: number | null;
}): Promise<LugarListadoItem[]> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  const favoritos = userId ? await fetchFavoritosLugaresIds(userId).catch(() => new Set<number>()) : new Set<number>();

  const pageSize = 1000;
  const rows: Array<Record<string, unknown>> = [];
  let from = 0;
  for (;;) {
    let query = supabase.from('LugaresTuristicos').select('*').eq('activo', true).order('id', { ascending: true }).range(from, from + pageSize - 1);
    if (municipio) query = query.eq('municipio', municipio);
    else if (idArea) query = query.eq('idArea', idArea);
    const { data: page, error } = await query;
    if (error) throw error;
    rows.push(...((page || []) as Array<Record<string, unknown>>));
    if (!page || page.length < pageSize) break;
    from += pageSize;
  }

  const seen = new Set<string>();
  const base = rows.filter((l) => {
    if (esLugarTipoMall(l)) return false;
    const key = dedupeKeyLugar(l);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  const diaSemana = new Date().getDay();
  const [{ data: categoriasRel }, { data: imagenes }, { data: horarios }] = await Promise.all([
    supabase.from('lugarCategoria').select('idLugar, categoria:categoriaLugares(idCategoria,nombre)'),
    supabase.from('imagenesLugares').select('imagen, idLugar, portada').eq('portada', true),
    supabase
      .from('horariosLugares')
      .select('idLugar, apertura, cierre, cerrado, abiertoSiempre, cerradoTemporalmente')
      .eq('diaSemana', diaSemana),
  ]);

  const catsPorLugar = new Map<number, string[]>();
  for (const rel of (categoriasRel || []) as Array<{ idLugar: number; categoria: { nombre?: string } | Array<{ nombre?: string }> | null }>) {
    const cat = Array.isArray(rel.categoria) ? rel.categoria[0] : rel.categoria;
    const nombre = String(cat?.nombre || '').trim();
    if (!nombre) continue;
    const lista = catsPorLugar.get(Number(rel.idLugar)) || [];
    lista.push(nombre);
    catsPorLugar.set(Number(rel.idLugar), lista);
  }
  const portadas = new Map<number, string>();
  for (const img of (imagenes || []) as Array<{ idLugar: number; imagen: string }>) {
    if (!portadas.has(Number(img.idLugar)) && img.imagen) portadas.set(Number(img.idLugar), img.imagen);
  }
  const horarioPorLugar = new Map<number, Record<string, unknown>>();
  for (const h of (horarios || []) as Array<Record<string, unknown>>) {
    if (!horarioPorLugar.has(Number(h.idLugar))) horarioPorLugar.set(Number(h.idLugar), h);
  }

  const ahora = new Date();
  const horaActual = ahora.getHours() + ahora.getMinutes() / 60;

  return base.map((l) => {
    const id = Number(l.id);
    const categorias = Array.from(
      new Set([l.categoria_principal, ...(catsPorLugar.get(id) || [])].map((c) => String(c || '').trim()).filter(Boolean))
    );
    const imagenDirecta = String(l.imagen || '').trim();
    const portada = imagenDirecta || portadas.get(id) || PLACEHOLDER_LUGAR;

    const horario = horarioPorLugar.get(id);
    let estado = String(l.estado || '');
    let abiertoAhora: boolean | null = null;
    const item = {
      certeza_horario: String(l.certeza_horario || ''),
      fe_mensaje_horario: String(l.fe_mensaje_horario || ''),
    };
    let estadoHorarioNivel: LugarListadoItem['estadoHorarioNivel'] = 'sin_datos';
    if (horario) {
      estadoHorarioNivel = nivelCertezaHorario(item, true);
      if (horario.cerradoTemporalmente) {
        estado = 'cerrado temporal';
        abiertoAhora = false;
      } else if (horario.abiertoSiempre) {
        estado = 'siempre abierto';
        abiertoAhora = true;
      } else if (horario.cerrado) {
        abiertoAhora = false;
      } else if (horario.apertura && horario.cierre) {
        const [hA, mA] = String(horario.apertura).split(':').map(Number);
        const [hC, mC] = String(horario.cierre).split(':').map(Number);
        abiertoAhora = horaActual >= hA + mA / 60 && horaActual < hC + mC / 60;
      }
    }

    return {
      id,
      nombre: String(l.nombre || ''),
      municipio: String(l.municipio || ''),
      descripcion: String(l.descripcion || ''),
      latitud: toFiniteNumber(l.latitud),
      longitud: toFiniteNumber(l.longitud),
      portada,
      categorias,
      categoria_principal: String(l.categoria_principal || ''),
      gratis: l.gratis,
      precioEntrada: l.precioEntrada,
      fe_mensaje_admision: String(l.fe_mensaje_admision || ''),
      fe_mensaje_horario: item.fe_mensaje_horario,
      certeza_horario: item.certeza_horario,
      estado_operativo: String(l.estado_operativo || ''),
      cerradoTemporalmente: l.cerradoTemporalmente === true,
      abiertoSiempre: l.abiertoSiempre === true,
      estado,
      estadoHorarioNivel,
      abiertoAhora,
      favorito: favoritos.has(id),
      minutosCrudos: null,
      tiempoTexto: '',
    } satisfies LugarListadoItem;
  });
}

/** calcularTiemposParaLugares: OSRM y, si falla, estimado por distancia. */
export async function calcularTiemposListado(
  lista: LugarListadoItem[],
  origen: { lat: number; lon: number }
): Promise<LugarListadoItem[]> {
  const validos = lista.filter((l) => l.latitud !== null && l.longitud !== null);
  const resultado = new Map<number, { minutos: number | null; texto: string }>();
  const LOTE = 12;
  for (let i = 0; i < validos.length; i += LOTE) {
    await Promise.all(
      validos.slice(i, i + LOTE).map(async (l) => {
        const lat = l.latitud as number;
        const lon = l.longitud as number;
        const osrm = await getDrivingDistance({ lat: origen.lat, lng: origen.lon }, { lat, lng: lon }).catch(() => null);
        let minutos = osrm?.duracion != null ? Math.round(osrm.duracion / 60) : null;
        if (minutos === null) {
          const km = calcularDistanciaHaversineKm(origen.lat, origen.lon, lat, lon);
          if (Number.isFinite(km)) minutos = calcularTiempoEnVehiculo(km).minutos;
        }
        resultado.set(l.id, { minutos, texto: formatTiempoMinutos(minutos) });
      })
    );
  }
  return lista.map((l) => {
    const r = resultado.get(l.id);
    return r ? { ...l, minutosCrudos: r.minutos, tiempoTexto: r.texto } : l;
  });
}

export function distanciaKm(a: { lat: number; lon: number }, lat: number | null, lon: number | null): number {
  if (lat === null || lon === null || !lat || !lon) return Infinity;
  return calcularDistanciaHaversineKm(a.lat, a.lon, lat, lon);
}
