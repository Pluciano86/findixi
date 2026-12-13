// Ayudas de mapa: zoom tipo Leaflet sobre react-native-maps, límites y agrupación de pines
// (en la web lo hace Leaflet.markercluster con maxClusterRadius 55).
import type { Region } from 'react-native-maps';

export type Size = { width: number; height: number };
export type LatLng = { latitude: number; longitude: number };

const TILE = 256;

/** Zoom equivalente al de Leaflet para la región visible. */
export function zoomDeRegion(region: Region, size: Size): number {
  const w = size.width || 360;
  if (!(region.longitudeDelta > 0)) return 13;
  return Math.log2((360 * w) / (TILE * region.longitudeDelta));
}

/** Región centrada en un punto con el zoom de Leaflet dado. */
export function regionConZoom(centro: LatLng, zoom: number, size: Size): Region {
  const w = size.width || 360;
  const h = size.height || 640;
  const longitudeDelta = (360 * w) / (TILE * Math.pow(2, zoom));
  const latitudeDelta = longitudeDelta * (h / w) * Math.cos((centro.latitude * Math.PI) / 180);
  return { latitude: centro.latitude, longitude: centro.longitude, latitudeDelta, longitudeDelta };
}

export function contiene(region: Region, lat: number, lon: number): boolean {
  return (
    Math.abs(lat - region.latitude) <= region.latitudeDelta / 2 &&
    Math.abs(lon - region.longitude) <= region.longitudeDelta / 2
  );
}

export function distanciaMetros(a: LatLng, b: LatLng): number {
  const R = 6371e3;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

/** Diagonal de la vista en metros (de la esquina suroeste a la noreste). */
export function diagonalMetros(region: Region): number {
  return distanciaMetros(
    { latitude: region.latitude - region.latitudeDelta / 2, longitude: region.longitude - region.longitudeDelta / 2 },
    { latitude: region.latitude + region.latitudeDelta / 2, longitude: region.longitude + region.longitudeDelta / 2 }
  );
}

export type Grupo<T> =
  | { tipo: 'uno'; item: T }
  | { tipo: 'grupo'; key: string; items: T[]; latitude: number; longitude: number };

function mercatorY(lat: number): number {
  const rad = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + rad / 2));
}

/**
 * Agrupa los pines que en pantalla quedan a menos de `radio` px del primero de cada grupo
 * (mismo efecto que markercluster: el grupo enseña cuántos hay).
 */
export function agrupar<T extends { latitud: number; longitud: number; key: string }>(
  items: T[],
  region: Region,
  size: Size,
  radio = 55,
  sinAgrupar?: string | null
): Grupo<T>[] {
  const escala = (size.width || 360) / region.longitudeDelta; // px por grado
  const puntos = items.map((item) => ({
    item,
    x: item.longitud * escala,
    y: -mercatorY(item.latitud) * escala,
  }));
  const usados = new Set<number>();
  const salida: Grupo<T>[] = [];
  const celda = radio;
  const rejilla = new Map<string, number[]>();
  puntos.forEach((p, i) => {
    const k = `${Math.floor(p.x / celda)}:${Math.floor(p.y / celda)}`;
    const lista = rejilla.get(k);
    if (lista) lista.push(i);
    else rejilla.set(k, [i]);
  });

  puntos.forEach((p, i) => {
    if (usados.has(i)) return;
    usados.add(i);
    if (p.item.key === sinAgrupar) {
      salida.push({ tipo: 'uno', item: p.item });
      return;
    }
    const miembros = [p];
    const cx = Math.floor(p.x / celda);
    const cy = Math.floor(p.y / celda);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const j of rejilla.get(`${cx + dx}:${cy + dy}`) || []) {
          if (usados.has(j)) continue;
          const q = puntos[j];
          if (q.item.key === sinAgrupar) continue;
          if (Math.hypot(q.x - p.x, q.y - p.y) <= radio) {
            usados.add(j);
            miembros.push(q);
          }
        }
      }
    }
    if (miembros.length === 1) {
      salida.push({ tipo: 'uno', item: p.item });
    } else {
      const lat = miembros.reduce((s, m) => s + m.item.latitud, 0) / miembros.length;
      const lon = miembros.reduce((s, m) => s + m.item.longitud, 0) / miembros.length;
      salida.push({
        tipo: 'grupo',
        key: `g:${p.item.key}:${miembros.length}`,
        items: miembros.map((m) => m.item),
        latitude: lat,
        longitude: lon,
      });
    }
  });
  return salida;
}
