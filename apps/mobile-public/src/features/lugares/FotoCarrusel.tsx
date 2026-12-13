// Carrusel de la portada + visor a pantalla completa (public/js/carruselPortada.js):
// se pasa con el dedo, contador "1 / 5" arriba, puntitos abajo, crédito de cada foto,
// da una sola vuelta solo y para en cuanto la persona lo toca; tocar abre el visor con tira de fotitos.
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image,
  Modal,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openExternalUrl } from '../../lib/external-link';
import { fonts } from '../../theme/tokens';
import type { FotoLugar } from './types';

type Props = {
  fotos: FotoLugar[];
  titulo: string;
  height: number;
  /** px desde abajo para puntitos y crédito (la tarjeta de info se monta encima) */
  abajo?: number;
};

export function FotoCarrusel({ fotos, titulo, height, abajo = 42 }: Props) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [visor, setVisor] = useState<number | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const tocadoRef = useRef(false);
  const varias = fotos.length > 1;

  // Pasa solo: una vuelta y para (o para para siempre si la persona toca).
  useEffect(() => {
    if (!varias || !width) return;
    let paso = 0;
    const timer = setInterval(() => {
      if (tocadoRef.current) {
        clearInterval(timer);
        return;
      }
      paso += 1;
      const destino = paso % fotos.length;
      scrollRef.current?.scrollTo({ x: destino * width, animated: true });
      if (destino === 0) clearInterval(timer);
    }, 4500);
    return () => clearInterval(timer);
  }, [fotos.length, varias, width]);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!width) return;
      const i = Math.round(e.nativeEvent.contentOffset.x / width);
      if (i !== index) setIndex(Math.max(0, Math.min(fotos.length - 1, i)));
    },
    [fotos.length, index, width]
  );

  const actual = fotos[index];
  const credito = String(actual?.credito || '').trim();

  return (
    <View style={{ height, width: '100%', backgroundColor: '#e5e7eb' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? (
        <ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScroll={onScroll}
          scrollEventThrottle={32}
          onScrollBeginDrag={() => {
            tocadoRef.current = true;
          }}
        >
          {fotos.map((f, i) => (
            <Pressable
              key={`${f.url}-${i}`}
              onPress={() => {
                tocadoRef.current = true;
                setVisor(i);
              }}
              accessibilityLabel={varias ? `Ver foto ${i + 1} de ${fotos.length} en grande` : 'Ver la foto en grande'}
            >
              <Image source={{ uri: f.url }} style={{ width, height }} resizeMode="cover" accessibilityLabel={titulo ? `Imagen de ${titulo}` : 'Imagen del lugar'} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {varias ? (
        <View style={styles.contador} pointerEvents="none">
          <Text style={styles.contadorText}>{`${index + 1} / ${fotos.length}`}</Text>
        </View>
      ) : null}

      {credito ? (
        <Pressable
          style={[styles.credito, { bottom: abajo + 2 }]}
          disabled={!actual?.enlace}
          onPress={() => void openExternalUrl(actual?.enlace)}
        >
          <Text style={styles.creditoText} numberOfLines={1}>
            {credito}
          </Text>
        </Pressable>
      ) : null}

      {varias && fotos.length <= 12 ? (
        <View style={[styles.puntos, { bottom: abajo }]} pointerEvents="none">
          {fotos.map((f, i) => (
            <View key={`p-${i}`} style={[styles.punto, i === index ? styles.puntoOn : null]} />
          ))}
        </View>
      ) : null}

      <FotoVisor fotos={fotos} titulo={titulo} inicio={visor} onClose={() => setVisor(null)} />
    </View>
  );
}

type VisorProps = {
  fotos: FotoLugar[];
  titulo: string;
  inicio: number | null;
  onClose: () => void;
};

export function FotoVisor({ fotos, titulo, inicio, onClose }: VisorProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const varias = fotos.length > 1;
  const visible = inicio !== null;

  useEffect(() => {
    if (inicio === null) return;
    setIndex(inicio);
    const t = setTimeout(() => scrollRef.current?.scrollTo({ x: inicio * width, animated: false }), 0);
    return () => clearTimeout(t);
  }, [inicio, width]);

  const ir = (i: number) => {
    const destino = (i + fotos.length) % fotos.length;
    scrollRef.current?.scrollTo({ x: destino * width, animated: true });
    setIndex(destino);
  };

  const actual = fotos[index];
  const credito = String(actual?.credito || '').trim();

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.visor, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <View style={styles.visorBarra}>
          <View style={styles.visorTitulo}>
            <Text style={styles.visorNombre} numberOfLines={1}>
              {titulo}
            </Text>
            {varias ? <Text style={styles.visorConteo}>{`Foto ${index + 1} de ${fotos.length}`}</Text> : null}
          </View>
          <Pressable style={styles.visorCerrar} onPress={onClose} accessibilityLabel="Cerrar">
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
        </View>

        <View style={styles.visorCentro}>
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={(e) => {
              const i = Math.round(e.nativeEvent.contentOffset.x / width);
              if (i !== index && i >= 0 && i < fotos.length) setIndex(i);
            }}
          >
            {fotos.map((f, i) => (
              <View key={`v-${i}`} style={{ width, height: '100%', alignItems: 'center', justifyContent: 'center' }}>
                <Image source={{ uri: f.url }} style={{ width, height: '100%' }} resizeMode="contain" />
              </View>
            ))}
          </ScrollView>
          {varias ? (
            <>
              <Pressable style={[styles.visorFlecha, { left: 8 }]} onPress={() => ir(index - 1)} accessibilityLabel="Foto anterior">
                <Ionicons name="chevron-back" size={20} color="#fff" />
              </Pressable>
              <Pressable style={[styles.visorFlecha, { right: 8 }]} onPress={() => ir(index + 1)} accessibilityLabel="Foto siguiente">
                <Ionicons name="chevron-forward" size={20} color="#fff" />
              </Pressable>
            </>
          ) : null}
        </View>

        <Pressable disabled={!actual?.enlace} onPress={() => void openExternalUrl(actual?.enlace)}>
          <Text style={[styles.visorCredito, actual?.enlace ? styles.underline : null]}>{credito}</Text>
        </Pressable>

        {varias ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.visorTira}>
            {fotos.map((f, i) => (
              <Pressable key={`m-${i}`} style={[styles.mini, i === index ? styles.miniOn : null]} onPress={() => ir(i)} accessibilityLabel={`Ver foto ${i + 1}`}>
                <Image source={{ uri: f.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
              </Pressable>
            ))}
          </ScrollView>
        ) : (
          <View style={{ height: 20 }} />
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  contador: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(2,48,71,0.72)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  contadorText: {
    color: '#fff',
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 14,
  },
  credito: {
    position: 'absolute',
    right: 10,
    maxWidth: '62%',
  },
  creditoText: {
    color: '#fff',
    fontSize: 10,
    lineHeight: 13,
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  puntos: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  punto: {
    width: 7,
    height: 7,
    borderRadius: 999,
    backgroundColor: '#fff',
    opacity: 0.6,
  },
  puntoOn: {
    width: 18,
    opacity: 1,
  },
  visor: {
    flex: 1,
    backgroundColor: '#0b1620',
  },
  visorBarra: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 16,
    paddingRight: 12,
  },
  visorTitulo: {
    flex: 1,
    minWidth: 0,
  },
  visorNombre: {
    color: '#fff',
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  visorConteo: {
    color: '#c7d0d9',
    fontFamily: fonts.regular,
    fontSize: 12,
  },
  visorCerrar: {
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  visorCentro: {
    flex: 1,
  },
  visorFlecha: {
    position: 'absolute',
    top: '50%',
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  visorCredito: {
    marginTop: 8,
    marginHorizontal: 16,
    fontSize: 12,
    color: '#c7d0d9',
    textAlign: 'right',
    minHeight: 16,
    fontFamily: fonts.regular,
  },
  underline: {
    textDecorationLine: 'underline',
  },
  visorTira: {
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 20,
  },
  mini: {
    width: 60,
    height: 60,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    opacity: 0.6,
    backgroundColor: '#1f2a35',
  },
  miniOn: {
    borderColor: '#f58220',
    opacity: 1,
  },
});
