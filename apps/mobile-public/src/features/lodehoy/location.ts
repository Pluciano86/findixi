// Ubicación sin molestar (como ubicacionSinPreguntar() de carruselComercios.js):
// solo si la persona ya dio permiso; si no, null (no se pregunta).
import * as Location from 'expo-location';

export type Ref = { lat: number; lon: number };

let promesa: Promise<Ref | null> | null = null;

export function ubicacionSinPreguntar(): Promise<Ref | null> {
  if (promesa) return promesa;
  promesa = (async () => {
    try {
      const permiso = await Location.getForegroundPermissionsAsync();
      if (permiso.status !== 'granted') return null;
      const reciente = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 }).catch(() => null);
      if (reciente) return { lat: reciente.coords.latitude, lon: reciente.coords.longitude };
      const pos = (await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((ok) => setTimeout(() => ok(null), 6000)),
      ])) as Location.LocationObject | null;
      return pos ? { lat: pos.coords.latitude, lon: pos.coords.longitude } : null;
    } catch {
      return null;
    }
  })();
  return promesa;
}
