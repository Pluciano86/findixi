// Pines del mapa (createComercioIcon, beach-marker, nearby-cluster y crearIconoUsuario de la web).
import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Marker } from 'react-native-maps';

import { fonts } from '../../../theme/tokens';
import { FALLBACK_USER_IMG, PLACEHOLDER_LOGO } from '../api';
import type { CercaComercio, CercaPlaya } from '../types';

const CATEGORY_COLORS: Record<number, string> = {
  1: '#2563eb',
  2: '#16a34a',
  3: '#f97316',
  4: '#ec4899',
  5: '#9333ea',
  6: '#facc15',
  7: '#0ea5e9',
};

export function colorComercio(c: CercaComercio): string {
  if (c.colorHex) return c.colorHex;
  if (c.idCategoria != null && CATEGORY_COLORS[c.idCategoria]) return CATEGORY_COLORS[c.idCategoria];
  return '#2563eb';
}

// En Android un pin con imagen se tiene que redibujar hasta que la imagen carga.
function useRedibujar(dependencia: unknown): [boolean, () => void] {
  const [seguir, setSeguir] = useState(true);
  useEffect(() => {
    setSeguir(true);
    const t = setTimeout(() => setSeguir(false), 1500);
    return () => clearTimeout(t);
  }, [dependencia]);
  return [seguir, () => setTimeout(() => setSeguir(false), 120)];
}

function Brillo({ activo, children }: { activo: boolean; children: React.ReactNode }) {
  if (!activo) return <>{children}</>;
  return <View style={styles.brillo}>{children}</View>;
}

export function PinComercio({
  comercio,
  seleccionado,
  onPress,
}: {
  comercio: CercaComercio;
  seleccionado: boolean;
  onPress: () => void;
}) {
  const [src, setSrc] = useState(comercio.logo || PLACEHOLDER_LOGO);
  const [seguir, listo] = useRedibujar(`${src}:${seleccionado}`);
  const color = colorComercio(comercio);
  return (
    <Marker
      coordinate={{ latitude: comercio.latitud, longitude: comercio.longitud }}
      anchor={{ x: 0.5, y: 1 }}
      onPress={onPress}
      tracksViewChanges={seguir}
      zIndex={seleccionado ? 900 : 10}
    >
      <Brillo activo={seleccionado}>
        <View style={styles.comercioPin}>
          <View style={[styles.comercioCirculo, { borderColor: color }]}>
            <Image
              source={{ uri: src }}
              style={styles.comercioLogo}
              resizeMode="cover"
              onLoad={listo}
              onError={() => setSrc(PLACEHOLDER_LOGO)}
            />
          </View>
          <View style={[styles.comercioPalito, { backgroundColor: color }]} />
        </View>
      </Brillo>
    </Marker>
  );
}

export function PinPlaya({ playa, seleccionado, onPress }: { playa: CercaPlaya; seleccionado: boolean; onPress: () => void }) {
  const [seguir] = useRedibujar(seleccionado);
  return (
    <Marker
      coordinate={{ latitude: playa.latitud, longitude: playa.longitud }}
      anchor={{ x: 0.5, y: 1 }}
      onPress={onPress}
      tracksViewChanges={seguir}
      zIndex={seleccionado ? 900 : 5}
    >
      <Brillo activo={seleccionado}>
        <View style={styles.playaPin}>
          <Text style={styles.playaEmoji}>🏖</Text>
        </View>
      </Brillo>
    </Marker>
  );
}

export function PinGrupo({
  cantidad,
  latitude,
  longitude,
  onPress,
}: {
  cantidad: number;
  latitude: number;
  longitude: number;
  onPress: () => void;
}) {
  const [seguir] = useRedibujar(cantidad);
  return (
    <Marker coordinate={{ latitude, longitude }} onPress={onPress} tracksViewChanges={seguir} zIndex={20}>
      <View style={styles.grupo}>
        <Text style={styles.grupoTexto}>{cantidad}</Text>
      </View>
    </Marker>
  );
}

export function PinUsuario({
  latitude,
  longitude,
  imagen,
  rumbo,
}: {
  latitude: number;
  longitude: number;
  imagen: string;
  rumbo: number | null;
}) {
  const [src, setSrc] = useState(imagen || FALLBACK_USER_IMG);
  useEffect(() => setSrc(imagen || FALLBACK_USER_IMG), [imagen]);
  const rumboRedondo = rumbo == null ? null : Math.round(rumbo / 5) * 5;
  const [seguir, listo] = useRedibujar(`${src}:${rumboRedondo}`);
  return (
    <Marker
      coordinate={{ latitude, longitude }}
      anchor={{ x: 0.5, y: 0.5 }}
      tracksViewChanges={seguir}
      zIndex={10000}
    >
      <View style={styles.usuario}>
        {rumboRedondo != null ? (
          <View style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${rumboRedondo}deg` }] }]} pointerEvents="none">
            <View style={styles.usuarioFlecha} />
          </View>
        ) : null}
        <View style={styles.usuarioCirculo}>
          <Image
            source={{ uri: src }}
            style={styles.usuarioImg}
            resizeMode="cover"
            onLoad={listo}
            onError={() => setSrc(FALLBACK_USER_IMG)}
          />
        </View>
      </View>
    </Marker>
  );
}

const styles = StyleSheet.create({
  brillo: {
    padding: 3,
    borderRadius: 30,
    backgroundColor: 'rgba(245,130,32,0.35)',
    shadowColor: '#f58220',
    shadowOpacity: 1,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  comercioPin: { width: 50, height: 60, alignItems: 'center' },
  comercioCirculo: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 2,
    backgroundColor: '#fff',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  comercioLogo: { width: '100%', height: '100%' },
  comercioPalito: { width: 2, height: 10, borderRadius: 1 },
  playaPin: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#18b7bd',
    borderWidth: 3,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playaEmoji: { fontSize: 20, lineHeight: 26 },
  grupo: {
    width: 44,
    height: 44,
    borderRadius: 15,
    borderWidth: 3,
    borderColor: '#f58220',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  grupoTexto: { fontFamily: fonts.semibold, fontSize: 17, color: '#023047' },
  usuario: { width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  usuarioFlecha: {
    position: 'absolute',
    left: 24,
    top: 0,
    width: 0,
    height: 0,
    borderLeftWidth: 6,
    borderRightWidth: 6,
    borderBottomWidth: 12,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#2563eb',
  },
  usuarioCirculo: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#fff',
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  usuarioImg: { width: '100%', height: '100%' },
});
