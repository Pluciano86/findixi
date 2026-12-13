// Port of public/js/carruselComercios.js (renderCarruselComercios) + carruselUtil.js (iniciarCarrusel):
// carrusel del inicio para Comida / Jangueo.
// - 1.2 tarjetas por pantalla, 10 px entre ellas, foto 3:2 con nombre, pueblo, Abierto/Cerrado y tiempo en carro;
// - el texto solo se ve en la tarjeta principal;
// - se mueve solo cada 5 s y se detiene del todo cuando la persona lo toca; puntitos debajo;
// - botón "Explorar todo" (en index.html va debajo de cada carrusel).
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FontAwesome5 } from '@expo/vector-icons';
import { calcularTiempoEnVehiculo } from '@findixi/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import {
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import type { HomeComercioCard } from '../../features/home/types';
import { fonts } from '../../theme/tokens';

type HomeComercioRailProps = {
  items: HomeComercioCard[];
  emptyText: string;
  /** @deprecated El web mueve los dos carruseles hacia adelante; se ignora. */
  autoplayDirection?: 'forward' | 'reverse';
  /** Si se pasa, sale el botón "Explorar todo" → listado de esa categoría (1 Comida, 11 Jangueo). */
  exploreCategoryId?: number;
  /** Nombre de la categoría para el listado (opcional). */
  exploreCategoryLabel?: string;
};

const SLIDES_PER_VIEW = 1.2;
const SPACE_BETWEEN = 10;
const AUTO_SCROLL_MS = 5000;
const LOOP_COPIES = 3;
const DEFAULT_WIDTH = 448 - 32;

function lineaTiempo(km: number): string {
  const { texto } = calcularTiempoEnVehiculo(km);
  return String(texto).replace(/^0 min$/, '1 min');
}

export function CarruselPuntos({ total, active }: { total: number; active: number }) {
  if (total <= 1) return null;
  return (
    <View style={styles.dots}>
      {Array.from({ length: total }, (_, i) => {
        const d = Math.abs(i - active);
        if (d > 3) return null;
        const scale = d <= 1 ? 1 : d === 2 ? 0.66 : 0.33;
        return (
          <View
            key={`dot-${i}`}
            style={[styles.dot, { opacity: i === active ? 0.9 : 0.25, transform: [{ scale }] }]}
          />
        );
      })}
    </View>
  );
}

export function HomeComercioRail({ items, emptyText, exploreCategoryId, exploreCategoryLabel }: HomeComercioRailProps) {
  const router = useRouter();
  const listRef = useRef<FlatList<HomeComercioCard>>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const cardWidth = (width - SPACE_BETWEEN * (SLIDES_PER_VIEW - 1)) / SLIDES_PER_VIEW;
  const step = cardWidth + SPACE_BETWEEN;
  const cardHeight = (cardWidth * 2) / 3;

  const segmentSize = items.length;
  const canLoop = segmentSize > 1;
  const loopItems = useMemo(() => {
    if (!canLoop) return items;
    return Array.from({ length: LOOP_COPIES }, () => items).flat();
  }, [items, canLoop]);

  const startIndex = canLoop ? segmentSize : 0;
  const currentIndexRef = useRef(startIndex);
  const [activeIndex, setActiveIndex] = useState(startIndex);
  const touchedRef = useRef(false);
  const [touched, setTouched] = useState(false);

  const recenterIndex = useCallback(
    (index: number) => {
      if (!canLoop) return Math.max(index, 0);
      if (index < segmentSize) return index + segmentSize;
      if (index > segmentSize * 2 - 1) return index - segmentSize;
      return index;
    },
    [canLoop, segmentSize]
  );

  useEffect(() => {
    currentIndexRef.current = startIndex;
    setActiveIndex(startIndex);
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset: startIndex * step, animated: false });
    });
  }, [startIndex, step]);

  useEffect(() => {
    if (!canLoop || touched) return;
    const timerId = setInterval(() => {
      if (touchedRef.current) return;
      // Avanza una tarjeta; al salir de la copia del medio salta sin animación a la misma tarjeta
      // de la copia del medio (loop continuo como Swiper loop: true).
      const next = Math.min(currentIndexRef.current + 1, loopItems.length - 2);
      const recentered = recenterIndex(next);
      currentIndexRef.current = recentered;
      setActiveIndex(recentered);
      if (recentered !== next) {
        listRef.current?.scrollToOffset({ offset: (recentered - 1) * step, animated: false });
      }
      listRef.current?.scrollToOffset({ offset: recentered * step, animated: true });
    }, AUTO_SCROLL_MS);
    return () => clearInterval(timerId);
  }, [canLoop, loopItems.length, recenterIndex, step, touched]);

  function handleMomentumEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const rawOffset = event.nativeEvent.contentOffset.x;
    const clamped = Math.min(Math.max(Math.round(rawOffset / step), 0), Math.max(loopItems.length - 1, 0));
    const recentered = recenterIndex(clamped);
    currentIndexRef.current = recentered;
    setActiveIndex(recentered);
    if (recentered !== clamped) {
      requestAnimationFrame(() => {
        listRef.current?.scrollToOffset({ offset: recentered * step, animated: false });
      });
    }
  }

  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next > 0 && next !== width) setWidth(next);
  };

  const exploreButton =
    exploreCategoryId != null ? (
      <View style={styles.exploreWrap}>
        <Pressable
          style={styles.exploreBtn}
          accessibilityRole="link"
          onPress={() =>
            router.push({
              pathname: '/comercios',
              params: exploreCategoryLabel
                ? { idCategoria: String(exploreCategoryId), categoria: exploreCategoryLabel }
                : { idCategoria: String(exploreCategoryId) },
            })
          }
        >
          <Text style={styles.exploreText}>Explorar todo</Text>
        </Pressable>
      </View>
    ) : null;

  if (!items.length) {
    return (
      <View style={styles.section}>
        <Text style={styles.emptyText}>{emptyText}</Text>
        {exploreButton}
      </View>
    );
  }

  const activeDot = segmentSize ? ((activeIndex % segmentSize) + segmentSize) % segmentSize : 0;

  return (
    <View style={styles.section}>
      <View style={styles.clip} onLayout={onLayout}>
        <FlatList
          ref={listRef}
          horizontal
          data={loopItems}
          keyExtractor={(item, index) => `${item.id}-${index}`}
          showsHorizontalScrollIndicator={false}
          snapToInterval={step}
          decelerationRate="fast"
          disableIntervalMomentum
          ItemSeparatorComponent={() => <View style={{ width: SPACE_BETWEEN }} />}
          onScrollBeginDrag={() => {
            touchedRef.current = true;
            setTouched(true);
          }}
          onMomentumScrollEnd={handleMomentumEnd}
          getItemLayout={(_, index) => ({ index, length: step, offset: step * index })}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={5}
          renderItem={({ item, index }) => {
            const isActive = index === activeIndex;
            const partes: { key: string; node: ReactNode }[] = [];
            if (item.abierto === true) {
              partes.push({
                key: 'abierto',
                node: (
                  <View style={styles.estadoRow}>
                    <View style={styles.abiertoDot} />
                    <Text style={styles.abiertoText}>Abierto</Text>
                  </View>
                ),
              });
            } else if (item.abierto === false) {
              partes.push({ key: 'cerrado', node: <Text style={styles.cerradoText}>Cerrado</Text> });
            }
            if (item.km != null) {
              partes.push({
                key: 'km',
                node: (
                  <View style={styles.estadoRow}>
                    <FontAwesome5 name="car" size={10} color="#e5e7eb" />
                    <Text style={styles.tiempoText}>{lineaTiempo(item.km)}</Text>
                  </View>
                ),
              });
            }
            return (
              <Pressable
                style={[styles.card, { width: cardWidth, height: cardHeight }]}
                onPress={() => router.push({ pathname: '/comercio/[id]', params: { id: String(item.id) } })}
                accessibilityRole="link"
                accessibilityLabel={item.nombre}
              >
                <Image source={{ uri: item.coverUrl }} style={styles.cover} resizeMode="cover" />
                <View style={[styles.info, { opacity: isActive ? 1 : 0 }]} pointerEvents="none">
                  <LinearGradient
                    colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.40)', 'rgba(0,0,0,0.85)']}
                    locations={[0, 0.5, 1]}
                    style={StyleSheet.absoluteFill}
                  />
                  {item.logoUrl ? <Image source={{ uri: item.logoUrl }} style={styles.logo} resizeMode="contain" /> : null}
                  <View style={styles.textWrap}>
                    <Text style={styles.name} numberOfLines={1}>
                      {item.nombre}
                    </Text>
                    <Text style={styles.municipio} numberOfLines={1}>
                      {item.municipio}
                    </Text>
                    {partes.length ? (
                      <View style={styles.estadoLinea}>
                        {partes.map((p, i) => (
                          <View key={p.key} style={styles.estadoRow}>
                            {i > 0 ? <Text style={styles.sep}>·</Text> : null}
                            {p.node}
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            );
          }}
        />
      </View>
      <CarruselPuntos total={segmentSize} active={activeDot} />
      {exploreButton}
    </View>
  );
}

const styles = StyleSheet.create({
  // <section class="px-4">
  section: {
    paddingHorizontal: 16,
  },
  // .swiper (overflow hidden)
  clip: {
    overflow: 'hidden',
  },
  // block relative w-full aspect-[3/2] overflow-hidden rounded-xl bg-gray-100 shadow
  card: {
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#f3f4f6',
  },
  cover: {
    width: '100%',
    height: '100%',
  },
  // absolute bottom-0 left-0 w-full px-2.5 pb-2 pt-8 flex items-end bg-gradient-to-t from-black/85 via-black/40
  info: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 10,
    paddingBottom: 8,
    paddingTop: 32,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  // w-10 h-10 rounded-full border border-white mr-2 p-[3px] object-contain bg-white
  logo: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#ffffff',
    backgroundColor: '#ffffff',
    marginRight: 8,
    padding: 3,
  },
  textWrap: {
    flex: 1,
    minWidth: 0,
  },
  name: {
    color: '#ffffff',
    fontSize: 15,
    lineHeight: 19,
    fontFamily: fonts.semibold,
  },
  municipio: {
    color: '#e5e7eb',
    fontSize: 12,
    lineHeight: 15,
    fontFamily: fonts.regular,
  },
  estadoLinea: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  estadoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  abiertoDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#4ade80',
  },
  abiertoText: {
    color: '#7ee2a0',
    fontSize: 11,
    lineHeight: 13,
    fontFamily: fonts.semibold,
  },
  cerradoText: {
    color: '#d1d5db',
    fontSize: 11,
    lineHeight: 13,
    fontFamily: fonts.regular,
  },
  tiempoText: {
    color: '#e5e7eb',
    fontSize: 11,
    lineHeight: 13,
    fontFamily: fonts.regular,
  },
  sep: {
    color: '#9ca3af',
    fontSize: 11,
    lineHeight: 13,
    marginHorizontal: 4,
    fontFamily: fonts.regular,
  },
  // .carrusel-puntos (margin 10px auto 0; bullets 7px #023047 opacity .25 / activo .9)
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
    height: 10,
    gap: 8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#023047',
  },
  emptyText: {
    color: '#6b7280',
    textAlign: 'center',
    fontSize: 16,
    fontFamily: fonts.regular,
  },
  // flex justify-center mt-3 > bg-[#023047] text-white text-[15px] font-normal py-2 px-6 rounded-lg shadow
  exploreWrap: {
    marginTop: 12,
    alignItems: 'center',
  },
  exploreBtn: {
    backgroundColor: '#023047',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 24,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  exploreText: {
    color: '#ffffff',
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fonts.regular,
  },
});
