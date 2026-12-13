// Secciones "cerca de la playa" del perfil (port de cercanosPlaya.js y de las tarjetas
// cardComercioSlide.js, cardLugarSlide.js y cardPlayaSlide.js).
import { FontAwesome6 } from '@expo/vector-icons';
import { formatearTelefonoDisplay } from '@findixi/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../../theme/tokens';
import {
  fetchCercanosComida,
  fetchLugaresCercanos,
  fetchPlayasCercanas,
  PLACEHOLDER_LUGAR,
  PLACEHOLDER_PLAYA,
  type CercanaPlaya,
  type CercanoComercio,
  type CercanoLugar,
  type EtiquetaEstilo,
  type OrigenCercanos,
} from '../cercanos';
import { tiempoAproxSlide, tp } from '../perfilStrings';

const ESTILO: Record<EtiquetaEstilo, { fondo: string; borde: string; texto: string }> = {
  neutro: { fondo: '#f4f9fb', borde: '#d7edf3', texto: '#1e6f86' },
  buena: { fondo: '#ecf8ef', borde: '#22a05266', texto: '#166534' },
  precaucion: { fondo: '#fff6e8', borde: '#f59e0b66', texto: '#92400e' },
  gris: { fondo: '#f5f5f5', borde: '#e5e5e5', texto: '#6b7280' },
};

type Props = { origen: OrigenCercanos };

export function CercanosPlaya({ origen }: Props) {
  const [comida, setComida] = useState<CercanoComercio[]>([]);
  const [lugares, setLugares] = useState<CercanoLugar[]>([]);
  const [playas, setPlayas] = useState<CercanaPlaya[]>([]);

  useEffect(() => {
    let activo = true;
    setComida([]);
    setLugares([]);
    setPlayas([]);
    if (!Number.isFinite(origen.latitud) || !Number.isFinite(origen.longitud)) return;
    // Cada sección sale cuando tiene datos; si falla o no hay nada, no se enseña.
    fetchCercanosComida(origen)
      .then((r) => activo && setComida(r))
      .catch((e) => console.warn('[playa] cercanos comida', e));
    fetchPlayasCercanas(origen)
      .then((r) => activo && setPlayas(r))
      .catch((e) => console.warn('[playa] playas cercanas', e));
    fetchLugaresCercanos(origen)
      .then((r) => activo && setLugares(r))
      .catch((e) => console.warn('[playa] lugares cercanos', e));
    return () => {
      activo = false;
    };
  }, [origen.id, origen.latitud, origen.longitud, origen.municipio, origen.nombre]);

  return (
    <View>
      {comida.length > 0 ? (
        <Seccion titulo={`${tp('perfilPlaya.cercanosComida')} ${origen.nombre}`}>
          {comida.map((c) => (
            <TarjetaComercio key={`c-${c.id}`} comercio={c} />
          ))}
        </Seccion>
      ) : null}
      {lugares.length > 0 ? (
        <Seccion titulo={`${tp('perfilPlaya.cercanosLugares')} ${origen.nombre}`}>
          {lugares.map((l) => (
            <TarjetaLugar key={`l-${l.id}`} lugar={l} />
          ))}
        </Seccion>
      ) : null}
      {playas.length > 0 ? (
        <Seccion titulo={`${tp('perfilPlaya.playas45')} ${origen.nombre}`}>
          {playas.map((p) => (
            <TarjetaPlaya key={`p-${p.id}`} playa={p} />
          ))}
        </Seccion>
      ) : null}
    </View>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <View style={styles.seccion}>
      <Text style={styles.seccionTitulo}>{titulo}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.fila}
      >
        {children}
      </ScrollView>
    </View>
  );
}

function SinImagen() {
  return (
    <View pointerEvents="none" style={styles.sinImagen}>
      <Text style={styles.sinImagenTexto}>{tp('playa.noImageTitle')}</Text>
      <Text style={styles.sinImagenTexto}>{tp('playa.noImageSubtitle')}</Text>
    </View>
  );
}

function TarjetaComercio({ comercio }: { comercio: CercanoComercio }) {
  const router = useRouter();
  const [portada, setPortada] = useState(comercio.portada);
  const tiempo = tiempoAproxSlide(comercio.tiempoTexto);
  const telefono = comercio.telefono ? String(formatearTelefonoDisplay(comercio.telefono) || '') : '';
  const nombre = comercio.nombre;
  // Los "por reclamar" (sin verificar) no abren nada: la tarjeta es solo informativa.
  const abre = !comercio.sinVerificar && comercio.permitePerfil;

  return (
    <Pressable
      disabled={!abre}
      onPress={() => router.push({ pathname: '/comercio/[id]', params: { id: String(comercio.id) } })}
      style={({ pressed }) => [styles.card, styles.cardChica, pressed && abre ? styles.cardPresionada : null]}
    >
      <View style={styles.comercioFoto}>
        <Image
          source={{ uri: portada }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setPortada(PLACEHOLDER_LUGAR)}
        />
        {comercio.sinVerificar ? (
          <View style={styles.sinVerificar}>
            <Text style={styles.sinVerificarTexto}>Sin verificar</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.logo}>
        <Image source={{ uri: comercio.logo }} style={styles.logoImg} resizeMode="contain" />
      </View>
      <View style={styles.comercioInfo}>
        <Text style={[styles.nombreChico, nombre.length > 24 ? { fontSize: 12 } : null]} numberOfLines={2}>
          {nombre}
        </Text>
        <View style={styles.pillFila}>
          {comercio.categoria ? (
            <View style={[styles.etiquetaChica, { backgroundColor: '#f4f9fb', borderColor: '#d7edf3' }]}>
              <Text style={[styles.etiquetaChicaTexto, { color: '#1e6f86' }]} numberOfLines={1}>
                {comercio.categoria}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.lineaIcono}>
          <FontAwesome6 name="map-pin" solid size={11} color="#3ea6c4" />
          <Text style={styles.municipio} numberOfLines={1}>
            {comercio.municipio || '—'}
          </Text>
        </View>
        <View style={[styles.lineaIcono, tiempo ? null : styles.invisible]}>
          <FontAwesome6 name="car" solid size={10} color="#9c9c9c" />
          <Text style={styles.tiempo}>{tiempo}</Text>
        </View>
        {telefono ? (
          <View style={styles.telefono}>
            <FontAwesome6 name="phone" solid size={10} color="#fff" />
            <Text style={styles.telefonoTexto} numberOfLines={1}>
              {telefono}
            </Text>
          </View>
        ) : (
          <View style={{ marginTop: 6, height: 32 }} />
        )}
      </View>
    </Pressable>
  );
}

function TarjetaLugar({ lugar }: { lugar: CercanoLugar }) {
  const router = useRouter();
  const [fallo, setFallo] = useState(false);
  const tieneImagen = lugar.tieneImagen && !fallo;
  const precio = ESTILO[lugar.precio.estilo];

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/lugar/[id]', params: { id: String(lugar.id) } } as never)}
      style={({ pressed }) => [styles.card, styles.cardLugar, pressed ? styles.cardPresionada : null]}
    >
      <View style={styles.lugarFoto}>
        <Image
          source={{ uri: tieneImagen ? lugar.imagen : PLACEHOLDER_LUGAR }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setFallo(true)}
        />
        {!tieneImagen ? <SinImagen /> : null}
        <LinearGradient
          colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']}
          style={styles.lugarSombra}
          pointerEvents="none"
        />
        <View style={styles.lugarTexto}>
          <Text style={styles.lugarNombre} numberOfLines={1}>
            {lugar.nombre}
          </Text>
          <View style={styles.lineaIcono}>
            <FontAwesome6 name="map-pin" solid size={12} color="rgba(255,255,255,0.9)" />
            <Text style={styles.lugarMunicipio} numberOfLines={1}>
              {lugar.municipio}
              {lugar.tiempoTexto ? ' · ' : ''}
            </Text>
            {lugar.tiempoTexto ? (
              <>
                <FontAwesome6 name="car" solid size={12} color="rgba(255,255,255,0.9)" />
                <Text style={styles.lugarMunicipio}> {lugar.tiempoTexto}</Text>
              </>
            ) : null}
          </View>
        </View>
      </View>
      <View style={styles.etiquetas}>
        {lugar.categoria ? (
          <Etiqueta texto={lugar.categoria.corto} icono={lugar.categoria.icono} estilo={ESTILO.neutro} />
        ) : null}
        <Etiqueta texto={lugar.precio.texto} icono="tag" estilo={precio} />
      </View>
    </Pressable>
  );
}

function Etiqueta({
  texto,
  icono,
  estilo,
}: {
  texto: string;
  icono: string;
  estilo: { fondo: string; borde: string; texto: string };
}) {
  return (
    <View style={[styles.etiqueta, { backgroundColor: estilo.fondo, borderColor: estilo.borde }]}>
      <FontAwesome6 name={icono as never} solid size={12} color={estilo.texto} />
      <Text style={[styles.etiquetaTexto, { color: estilo.texto }]} numberOfLines={1}>
        {texto}
      </Text>
    </View>
  );
}

function TarjetaPlaya({ playa }: { playa: CercanaPlaya }) {
  const router = useRouter();
  const [fallo, setFallo] = useState(false);
  const tieneImagen = playa.tieneImagen && !fallo;
  const tiempo = tiempoAproxSlide(playa.tiempoTexto);
  const clima = playa.clima?.estado ? playa.clima : null;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/playa/[id]', params: { id: String(playa.id) } })}
      style={({ pressed }) => [styles.card, styles.cardChica, pressed ? styles.cardPresionada : null]}
    >
      <View style={styles.comercioFoto}>
        <Image
          source={{ uri: tieneImagen ? playa.imagen : PLACEHOLDER_PLAYA }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setFallo(true)}
        />
        {!tieneImagen ? <SinImagen /> : null}
      </View>
      <View style={[styles.comercioInfo, { paddingTop: 8 }]}>
        <Text style={styles.nombreChico} numberOfLines={2}>
          {playa.nombre}
        </Text>
        <View style={styles.pillFila}>
          {clima ? (
            <View style={[styles.etiquetaChica, styles.climaPill]}>
              {clima.iconoUrl ? <Image source={{ uri: clima.iconoUrl }} style={styles.climaIcono} /> : null}
              <Text style={[styles.etiquetaChicaTexto, { color: '#1e6f86' }]} numberOfLines={1}>
                {clima.estado}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={styles.lineaIcono}>
          <FontAwesome6 name="map-pin" solid size={11} color="#3ea6c4" />
          <Text style={styles.municipio} numberOfLines={1}>
            {playa.municipio}
          </Text>
        </View>
        <View style={[styles.lineaIcono, tiempo ? null : styles.invisible]}>
          <FontAwesome6 name="car" solid size={10} color="#9c9c9c" />
          <Text style={styles.tiempo}>{tiempo}</Text>
        </View>
      </View>
    </Pressable>
  );
}

const sombra = {
  shadowColor: '#0f172a',
  shadowOpacity: 0.13,
  shadowRadius: 5,
  shadowOffset: { width: 0, height: 2 },
  elevation: 3,
};

const styles = StyleSheet.create({
  seccion: { marginTop: 32 },
  seccionTitulo: {
    fontFamily: fonts.medium,
    fontSize: 18,
    lineHeight: 26,
    color: '#111827',
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  fila: { paddingHorizontal: 16, paddingVertical: 6, gap: 12 },
  card: { backgroundColor: '#fff', overflow: 'hidden', ...sombra },
  cardChica: { width: 160, borderRadius: 12, marginBottom: 4 },
  cardLugar: { width: 320, borderRadius: 16 },
  cardPresionada: { transform: [{ scale: 0.98 }] },
  comercioFoto: { width: '100%', height: 96, backgroundColor: '#e5e7eb' },
  sinVerificar: {
    position: 'absolute',
    top: 6,
    left: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  sinVerificarTexto: { fontFamily: fonts.semibold, fontSize: 10, color: '#4b5563' },
  logo: {
    position: 'absolute',
    top: 96 - 28,
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    borderColor: '#fff',
    backgroundColor: '#fff',
    overflow: 'hidden',
    zIndex: 2,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: -6 },
  },
  logoImg: { width: '100%', height: '100%', backgroundColor: '#fff' },
  comercioInfo: { paddingTop: 32, paddingHorizontal: 8, paddingBottom: 10, alignItems: 'center' },
  nombreChico: {
    height: 36,
    width: '100%',
    textAlign: 'center',
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 17,
    color: '#111827',
  },
  pillFila: { height: 24, marginTop: 4, width: '100%', alignItems: 'center', justifyContent: 'center' },
  etiquetaChica: {
    maxWidth: '100%',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  etiquetaChicaTexto: { fontFamily: fonts.semibold, fontSize: 11, flexShrink: 1 },
  climaPill: { backgroundColor: '#f4f9fb', borderColor: '#d7edf3' },
  climaIcono: { width: 16, height: 16 },
  lineaIcono: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 20, maxWidth: '100%' },
  municipio: { fontFamily: fonts.medium, fontSize: 12, color: '#3ea6c4', flexShrink: 1 },
  tiempo: { fontFamily: fonts.medium, fontSize: 12, color: '#9c9c9c' },
  invisible: { opacity: 0 },
  telefono: {
    marginTop: 6,
    width: '100%',
    height: 32,
    borderRadius: 999,
    backgroundColor: '#3ea6c4',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  telefonoTexto: { fontFamily: fonts.semibold, fontSize: 12, color: '#fff' },
  lugarFoto: { width: '100%', height: 176, backgroundColor: '#e5e7eb' },
  lugarSombra: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 96 },
  lugarTexto: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 12, paddingBottom: 10 },
  lugarNombre: {
    fontFamily: fonts.semibold,
    fontSize: 18,
    lineHeight: 22,
    color: '#fff',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  lugarMunicipio: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: 'rgba(255,255,255,0.9)',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    flexShrink: 1,
  },
  etiquetas: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden' },
  etiqueta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  etiquetaTexto: { fontFamily: fonts.semibold, fontSize: 13 },
  sinImagen: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  sinImagenTexto: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#fff',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
});
