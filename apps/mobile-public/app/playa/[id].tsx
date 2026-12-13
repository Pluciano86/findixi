// Perfil de playa (port de public/perfilPlaya.html + js/perfilPlaya.js).
// Orden igual a la web: foto(s) de portada, tarjeta con nombre / municipio / cómo ir,
// "Así está la playa ahora" (estadoPlaya), ficha (fichaPlaya) y lo que hay cerca de la playa.
import { calcularDistanciaHaversineKm, calcularTiempoEnVehiculo } from '@findixi/shared';
import { FontAwesome6 } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PublicAppChrome } from '../../src/components/layout/PublicAppChrome';
import { fetchIsFavoritePlaya, toggleFavoritePlaya } from '../../src/features/playas/api';
import { CercanosPlaya } from '../../src/features/playas/components/CercanosPlaya';
import { EstadoPlayaCard } from '../../src/features/playas/components/EstadoPlayaCard';
import {
  FichaPlayaCard,
  type FichaCampos,
  type FichaPlayaData,
} from '../../src/features/playas/components/FichaPlayaCard';
import { PortadaPlaya, type FotoPortada } from '../../src/features/playas/components/PortadaPlaya';
import { getPlayaI18n } from '../../src/features/playas/fichaI18n';
import { formatTiempo, tp, traducirCostaEs } from '../../src/features/playas/perfilStrings';
import { useI18n } from '../../src/i18n/provider';
import { requestUserLocation } from '../../src/lib/location';
import { getDrivingDistance } from '../../src/lib/osrm';
import { supabase } from '../../src/lib/supabase';
import { fonts } from '../../src/theme/tokens';

const IMG_GOOGLE_MAPS =
  'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/google%20map.jpg';
const IMG_WAZE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/waze.jpg';
const FUENTE_ENLAZABLE = /^https:\/\/(commons\.wikimedia\.org|www\.flickr\.com)\//;

type PlayaRow = FichaPlayaData & {
  id: number;
  nombre?: string | null;
  municipio?: string | null;
  costa?: string | null;
  direccion?: string | null;
  latitud?: number | string | null;
  longitud?: number | string | null;
  imagen?: string | null;
  imagen_credito?: string | null;
  imagen_fuente?: string | null;
  nadar?: boolean | null;
  surfear?: boolean | null;
  snorkeling?: boolean | null;
  actividades?: unknown;
};

function parseId(value: string | string[] | undefined): number {
  return Number(Array.isArray(value) ? value[0] : value);
}

function numero(v: unknown): number | null {
  if (v == null || (typeof v === 'string' && v.trim() === '')) return null;
  const n = Number(v);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

function fotoPrincipal(playa: PlayaRow): FotoPortada | null {
  const portada = String(playa.imagen || '').trim();
  if (!portada) return null;
  const esCommons = FUENTE_ENLAZABLE.test(playa.imagen_fuente || '');
  return {
    url: portada,
    credito: String(playa.imagen_credito || '').trim(),
    enlace: esCommons ? String(playa.imagen_fuente) : '',
  };
}

// Portada + fotos de imagenesPlayas (Discover), como montarFotosPlaya de la web.
async function cargarFotos(playa: PlayaRow): Promise<FotoPortada[]> {
  const principal = fotoPrincipal(playa);
  if (!principal) return [];
  const fotos: FotoPortada[] = [principal];
  try {
    const { data: filas, error } = await supabase
      .from('imagenesPlayas')
      .select('imagen, fuente')
      .eq('idPlaya', playa.id)
      .not('fuente', 'is', null)
      .order('id', { ascending: true });
    if (error) throw error;
    for (const f of (filas || []) as Array<{ imagen?: string | null; fuente?: string | null }>) {
      if (!f?.imagen || f.imagen === principal.url) continue;
      fotos.push({ url: f.imagen, credito: f.fuente === 'Discover Puerto Rico' ? 'Foto: Discover Puerto Rico' : '' });
    }
  } catch (e) {
    console.warn('[playa] fotos de la playa', e);
  }
  return fotos;
}

export default function PerfilPlayaScreen() {
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = parseId(params.id);
  const router = useRouter();
  const { lang } = useI18n();

  const [playa, setPlaya] = useState<PlayaRow | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(false);
  const [fotos, setFotos] = useState<FotoPortada[]>([]);
  const [textos, setTextos] = useState<FichaCampos | null>(null);
  const [tiempo, setTiempo] = useState<string | null>(null);
  const [favorita, setFavorita] = useState(false);
  const [favoritaOcupado, setFavoritaOcupado] = useState(false);

  // === Playa ===
  useEffect(() => {
    let activo = true;
    setCargando(true);
    setError(false);
    setPlaya(null);
    setFotos([]);
    setTiempo(null);
    setFavorita(false);

    (async () => {
      if (!Number.isFinite(id) || id <= 0) throw new Error('ID de playa inválido');
      const { data, error: err } = await supabase.from('playas').select('*').eq('id', id).single();
      if (err) throw err;
      if (!data) throw new Error('No se encontró la playa');
      if (!activo) return;
      const fila = data as PlayaRow;
      setPlaya(fila);
      setCargando(false);

      // Fotos (carrusel), favorito y tiempo en carro: no se espera por ellos.
      void cargarFotos(fila).then((f) => {
        if (activo) setFotos(f);
      });

      void supabase.auth.getUser().then(async ({ data: auth }) => {
        const userId = auth.user?.id;
        if (!userId || !activo) return;
        const fav = await fetchIsFavoritePlaya(fila.id, userId).catch(() => false);
        if (activo) setFavorita(fav);
      });

      // Sin ubicación de la persona, la línea del tiempo no sale (como en la web).
      void (async () => {
        const lat = numero(fila.latitud);
        const lon = numero(fila.longitud);
        if (lat == null || lon == null) return;
        const usuario = await requestUserLocation();
        if (!usuario || !activo) return;
        const ruta = await getDrivingDistance({ lat: usuario.latitude, lng: usuario.longitude }, { lat, lng: lon });
        let minutos: number | null = ruta?.duracion != null ? Math.round(ruta.duracion / 60) : null;
        if (minutos == null) {
          const km = calcularDistanciaHaversineKm(usuario.latitude, usuario.longitude, lat, lon);
          if (Number.isFinite(km)) minutos = calcularTiempoEnVehiculo(km).minutos;
        }
        if (!activo) return;
        setTiempo(minutos != null && Number.isFinite(minutos) ? formatTiempo(minutos * 60) : tp('area.noDisponible'));
      })();
    })().catch((e) => {
      console.error('[playa] Error cargando la playa:', e);
      if (activo) {
        setError(true);
        setCargando(false);
      }
    });

    return () => {
      activo = false;
    };
  }, [id]);

  // === Traducción de la ficha (solo si el idioma no es español) ===
  useEffect(() => {
    if (!playa) return;
    let activo = true;
    setTextos(null);
    void getPlayaI18n(playa.id, lang).then((t) => {
      if (activo) setTextos(t);
    });
    return () => {
      activo = false;
    };
  }, [playa, lang]);

  const lat = numero(playa?.latitud);
  const lon = numero(playa?.longitud);

  const municipioTexto = useMemo(() => {
    if (!playa) return '';
    const municipio = playa.municipio || '';
    const costa = playa.costa ? tp('playas.costaPrefix', { valor: traducirCostaEs(playa.costa) }) : '';
    return municipio && costa ? `${municipio} – ${costa}` : municipio || costa;
  }, [playa]);

  const origenCercanos = useMemo(
    () =>
      playa && lat != null && lon != null
        ? { id: playa.id, nombre: playa.nombre || '', municipio: playa.municipio || '', latitud: lat, longitud: lon }
        : null,
    [playa, lat, lon]
  );

  const fotosPortada = useMemo<FotoPortada[]>(() => {
    if (fotos.length) return fotos;
    const principal = playa ? fotoPrincipal(playa) : null;
    return principal ? [principal] : [];
  }, [fotos, playa]);

  const onFavorito = useCallback(async () => {
    if (!playa || favoritaOcupado) return;
    setFavoritaOcupado(true);
    try {
      const { data } = await supabase.auth.getUser();
      const userId = data.user?.id;
      if (!userId) {
        router.push(`/login?redirect=/playa/${playa.id}` as never);
        return;
      }
      const antes = favorita;
      const ahora = await toggleFavoritePlaya(playa.id, userId, antes);
      setFavorita(ahora);
      if (!antes && !ahora) Alert.alert('No se pudo añadir esta playa a tus favoritos.');
    } catch (e) {
      console.warn('[playa] favorito', e);
    } finally {
      setFavoritaOcupado(false);
    }
  }, [favorita, favoritaOcupado, playa, router]);

  const abrir = useCallback((url: string) => {
    void Linking.openURL(url).catch(() => undefined);
  }, []);

  if (cargando || error || !playa) {
    return (
      <PublicAppChrome>
        {({ contentPaddingStyle }) => (
          <View style={[styles.estado, contentPaddingStyle]}>
            {cargando ? <ActivityIndicator size="small" color="#3ea6c4" /> : null}
            <Text style={styles.estadoTexto}>
              {cargando ? tp('perfilPlaya.cargandoInfo') : 'No se encontró la playa'}
            </Text>
          </View>
        )}
      </PublicAppChrome>
    );
  }

  const direccion = String(playa.direccion || '').trim();

  return (
    <PublicAppChrome>
      {({ onScroll, scrollEventThrottle, contentPaddingStyle }) => (
        <ScrollView
          style={styles.pantalla}
          onScroll={onScroll}
          scrollEventThrottle={scrollEventThrottle}
          contentContainerStyle={[styles.contenido, contentPaddingStyle]}
        >
          <PortadaPlaya fotos={fotosPortada} titulo={playa.nombre || ''} />

          {/* Encabezado de la playa: nombre, ubicación y cómo ir */}
          <View style={styles.encabezadoWrap}>
            <View style={styles.encabezado}>
              <Pressable
                onPress={onFavorito}
                accessibilityRole="button"
                accessibilityLabel={favorita ? tp('perfilPlaya.enFavoritos') : tp('perfilPlaya.btnFavorito')}
                style={styles.favorito}
                hitSlop={6}
              >
                <FontAwesome6 name="heart" solid={favorita} size={20} color={favorita ? '#ef4444' : '#555555'} />
              </Pressable>
              <View style={styles.nombreWrap}>
                <Text style={styles.nombre}>{playa.nombre || tp('area.playaSinNombre')}</Text>
                {municipioTexto ? <Text style={styles.municipio}>{municipioTexto}</Text> : null}
              </View>

              {direccion ? (
                <View style={styles.direccion}>
                  <FontAwesome6 name="map-pin" solid size={15} color="#3ea6c4" />
                  <Text style={styles.direccionTexto}>{direccion}</Text>
                </View>
              ) : null}

              {tiempo ? (
                <View style={styles.tiempo}>
                  <FontAwesome6 name="car" solid size={15} color="#9c9c9c" />
                  <Text style={styles.tiempoTexto}>{tiempo}</Text>
                </View>
              ) : null}

              {lat != null && lon != null ? (
                <View style={styles.navegacion}>
                  <Pressable
                    onPress={() => abrir(`https://www.google.com/maps?q=${lat},${lon}`)}
                    accessibilityLabel="Google Maps"
                    style={styles.navBoton}
                  >
                    <Image source={{ uri: IMG_GOOGLE_MAPS }} style={styles.navImg} resizeMode="contain" />
                  </Pressable>
                  <Pressable
                    onPress={() => abrir(`https://waze.com/ul?ll=${lat},${lon}&navigate=yes`)}
                    accessibilityLabel="Waze"
                    style={styles.navBoton}
                  >
                    <Image source={{ uri: IMG_WAZE }} style={styles.navImg} resizeMode="contain" />
                  </Pressable>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.tarjetas}>
            <EstadoPlayaCard playa={playa} />
            <FichaPlayaCard playa={playa} textos={textos} />
          </View>

          {origenCercanos ? <CercanosPlaya origen={origenCercanos} /> : null}
          <View style={{ height: 24 }} />
        </ScrollView>
      )}
    </PublicAppChrome>
  );
}

const sombraBoton = {
  shadowColor: '#000',
  shadowOpacity: 0.3,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 6 },
  elevation: 4,
};

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: '#fff' },
  contenido: { backgroundColor: '#fff' },
  estado: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#fff' },
  estadoTexto: { fontFamily: fonts.regular, fontSize: 14, color: '#4b5563' },
  encabezadoWrap: { paddingHorizontal: 16, marginTop: -32, zIndex: 10, elevation: 6 },
  encabezado: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 15,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
  favorito: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    ...sombraBoton,
  },
  nombreWrap: { paddingHorizontal: 40, alignItems: 'center' },
  nombre: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 28, color: '#111827', textAlign: 'center' },
  municipio: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: '#4b5563', marginTop: 4, textAlign: 'center' },
  direccion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 8 },
  direccionTexto: { fontFamily: fonts.medium, fontSize: 16, lineHeight: 22, color: '#3ea6c4', textAlign: 'center', flexShrink: 1 },
  tiempo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tiempoTexto: { fontFamily: fonts.medium, fontSize: 16, color: '#9c9c9c' },
  navegacion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, paddingTop: 4 },
  navBoton: { borderRadius: 20, backgroundColor: '#fff', ...sombraBoton },
  navImg: { height: 40, width: 120, borderRadius: 20 },
  tarjetas: { padding: 16, gap: 16 },
});
