// Foto de portada de la playa (perfilPlaya.js + carruselPortada.js):
//  - sin foto: imagen "no disponible" con "Lo sentimos / Imagen no disponible";
//  - una foto: la foto con su crédito (enlace si es de Wikimedia Commons o Flickr);
//  - varias (Discover): carrusel que se pasa con el dedo, contador "1 / 5", puntitos, crédito por foto,
//    pasa solo una vuelta y se detiene al tocarlo; tocar abre el visor a pantalla completa.
import { useEffect, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '../../../theme/tokens';
import { tp } from '../perfilStrings';

export const PLAYA_PLACEHOLDER =
  'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/imgPlayaNoDisponible.jpg';

export type FotoPortada = { url: string; credito?: string; enlace?: string };

const ALTO = 288; // h-72
const ABAJO = 42; // espacio que tapa la tarjeta del nombre (puntitos y crédito van encima)
const CADA_MS = 4500;

type Props = {
  fotos: FotoPortada[]; // vacío = sin foto
  titulo: string;
};

function Credito({ foto, bottom }: { foto: FotoPortada | undefined; bottom: number }) {
  const texto = String(foto?.credito || '').trim();
  if (!texto) return null;
  const enlace = foto?.enlace;
  return (
    <Text
      numberOfLines={1}
      onPress={enlace ? () => void Linking.openURL(enlace) : undefined}
      style={[styles.credito, { bottom }]}
    >
      {texto}
    </Text>
  );
}

function Visor({
  fotos,
  inicio,
  titulo,
  onClose,
}: {
  fotos: FotoPortada[];
  inicio: number;
  titulo: string;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const [i, setI] = useState(inicio);
  const listRef = useRef<FlatList<FotoPortada>>(null);
  const varias = fotos.length > 1;
  const actual = fotos[i];

  const ir = (k: number) => {
    setI(k);
    listRef.current?.scrollToIndex({ index: k, animated: true });
  };

  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <SafeAreaView style={styles.visor} edges={['top', 'bottom']}>
        <View style={styles.visorBarra}>
          <View style={styles.flexShrink}>
            <Text style={styles.visorTitulo} numberOfLines={1}>
              {titulo}
            </Text>
            {varias ? <Text style={styles.visorCuenta}>{`Foto ${i + 1} de ${fotos.length}`}</Text> : null}
          </View>
          <Pressable style={styles.visorCerrar} onPress={onClose} accessibilityLabel="Cerrar">
            <Text style={styles.visorCerrarTexto}>×</Text>
          </Pressable>
        </View>
        <View style={styles.visorCentro}>
          <FlatList
            ref={listRef}
            data={fotos}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={inicio}
            getItemLayout={(_d, index) => ({ length: width, offset: width * index, index })}
            keyExtractor={(f, k) => `${k}-${f.url}`}
            onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => (
              <View style={[styles.visorSlide, { width }]}>
                <Image source={{ uri: item.url }} style={styles.visorImagen} resizeMode="contain" />
              </View>
            )}
          />
        </View>
        <Text
          style={styles.visorCredito}
          onPress={actual?.enlace ? () => void Linking.openURL(actual.enlace!) : undefined}
          numberOfLines={1}
        >
          {String(actual?.credito || '')}
        </Text>
        {varias ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.visorTira}>
            {fotos.map((f, k) => (
              <Pressable key={`${k}-${f.url}`} onPress={() => ir(k)} style={[styles.visorMini, k === i ? styles.visorMiniOn : null]}>
                <Image source={{ uri: f.url }} style={styles.visorMiniImg} resizeMode="cover" />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

export function PortadaPlaya({ fotos, titulo }: Props) {
  const { width } = useWindowDimensions();
  const ancho = Math.min(width, 448); // max-w-md
  const [indice, setIndice] = useState(0);
  const [visor, setVisor] = useState<number | null>(null);
  const [fallo, setFallo] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const tocadoRef = useRef(false);
  const varias = fotos.length > 1;

  useEffect(() => {
    setIndice(0);
    setFallo(false);
    tocadoRef.current = false;
    scrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [fotos]);

  // Pasa solo, una sola vuelta; se detiene en cuanto la persona lo toca.
  useEffect(() => {
    if (!varias) return;
    let pasos = 0;
    const timer = setInterval(() => {
      if (tocadoRef.current) {
        clearInterval(timer);
        return;
      }
      pasos += 1;
      const siguiente = pasos % fotos.length;
      scrollRef.current?.scrollTo({ x: siguiente * ancho, animated: true });
      setIndice(siguiente);
      if (siguiente === 0) clearInterval(timer);
    }, CADA_MS);
    return () => clearInterval(timer);
  }, [ancho, fotos.length, varias]);

  // Sin foto (o la foto no cargó)
  if (!fotos.length || (fallo && !varias)) {
    return (
      <View style={[styles.wrap, styles.wrapSinFoto]}>
        <Image source={{ uri: PLAYA_PLACEHOLDER }} style={styles.imagenSinFoto} resizeMode="cover" />
        <View style={styles.sinFotoOverlay} pointerEvents="none">
          <Text style={styles.sinFotoTexto}>{tp('playa.noImageTitle')}</Text>
          <Text style={styles.sinFotoTexto}>{tp('playa.noImageSubtitle')}</Text>
        </View>
      </View>
    );
  }

  if (!varias) {
    return (
      <View style={styles.wrap}>
        <Image source={{ uri: fotos[0].url }} style={styles.imagen} resizeMode="cover" onError={() => setFallo(true)} />
        {fotos[0].credito ? (
          <Text
            numberOfLines={1}
            onPress={fotos[0].enlace ? () => void Linking.openURL(fotos[0].enlace!) : undefined}
            style={styles.creditoSimple}
          >
            {fotos[0].credito}
          </Text>
        ) : null}
      </View>
    );
  }

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndice(Math.round(e.nativeEvent.contentOffset.x / ancho));
  };

  return (
    <View style={styles.wrap}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => {
          tocadoRef.current = true;
        }}
        onMomentumScrollEnd={onScrollEnd}
      >
        {fotos.map((f, k) => (
          <Pressable
            key={`${k}-${f.url}`}
            onPress={() => {
              tocadoRef.current = true;
              setVisor(k);
            }}
            style={{ width: ancho, height: ALTO }}
          >
            {Math.abs(k - indice) <= 1 || k === 0 ? (
              <Image source={{ uri: f.url }} style={styles.imagen} resizeMode="cover" />
            ) : (
              <View style={styles.imagenVacia} />
            )}
          </Pressable>
        ))}
      </ScrollView>
      <View style={styles.contador} pointerEvents="none">
        <Text style={styles.contadorTexto}>{`${indice + 1} / ${fotos.length}`}</Text>
      </View>
      {fotos.length <= 12 ? (
        <View style={[styles.puntos, { bottom: ABAJO }]} pointerEvents="none">
          {fotos.map((f, k) => (
            <View key={`p-${k}-${f.url}`} style={[styles.punto, k === indice ? styles.puntoOn : null]} />
          ))}
        </View>
      ) : null}
      <Credito foto={fotos[indice]} bottom={ABAJO + 2} />
      {visor != null ? <Visor fotos={fotos} inicio={visor} titulo={titulo} onClose={() => setVisor(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flexShrink: { flexShrink: 1, minWidth: 0 },
  wrap: { width: '100%', height: ALTO, overflow: 'hidden', backgroundColor: '#e5e7eb' },
  wrapSinFoto: { backgroundColor: '#fff' },
  imagen: { width: '100%', height: '100%' },
  imagenVacia: { width: '100%', height: '100%', backgroundColor: '#e5e7eb' },
  // La imagen "no disponible" trae el logo abajo: se sube 2rem para que la tarjeta del nombre no lo tape
  imagenSinFoto: { width: '100%', height: ALTO - 32 },
  sinFotoOverlay: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  sinFotoTexto: {
    color: '#fff',
    fontFamily: fonts.semibold,
    fontSize: 24,
    lineHeight: 30,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  creditoSimple: {
    position: 'absolute',
    right: 6,
    bottom: 40,
    maxWidth: '90%',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.45)',
    color: '#fff',
    fontSize: 10,
    lineHeight: 13,
  },
  credito: {
    position: 'absolute',
    right: 10,
    maxWidth: '62%',
    color: '#fff',
    fontSize: 10,
    lineHeight: 13,
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  contador: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(2,48,71,0.72)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  contadorTexto: { color: '#fff', fontFamily: fonts.semibold, fontSize: 12, lineHeight: 13 },
  puntos: { position: 'absolute', left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 },
  punto: { width: 7, height: 7, borderRadius: 999, backgroundColor: '#fff', opacity: 0.6 },
  puntoOn: { width: 18, opacity: 1 },
  visor: { flex: 1, backgroundColor: '#0b1620' },
  visorBarra: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 12,
  },
  visorTitulo: { color: '#fff', fontFamily: fonts.semibold, fontSize: 16 },
  visorCuenta: { color: '#c7d0d9', fontFamily: fonts.regular, fontSize: 12 },
  visorCerrar: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  visorCerrarTexto: { color: '#fff', fontSize: 26, lineHeight: 28 },
  visorCentro: { flex: 1 },
  visorSlide: { height: '100%', alignItems: 'center', justifyContent: 'center' },
  visorImagen: { width: '100%', height: '100%' },
  visorCredito: {
    marginTop: 8,
    marginHorizontal: 16,
    minHeight: 16,
    color: '#c7d0d9',
    fontSize: 12,
    textAlign: 'right',
  },
  visorTira: { gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 20 },
  visorMini: {
    width: 60,
    height: 60,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.6,
    backgroundColor: '#1f2a35',
  },
  visorMiniOn: { borderColor: '#f58220', opacity: 1 },
  visorMiniImg: { width: '100%', height: '100%' },
});
