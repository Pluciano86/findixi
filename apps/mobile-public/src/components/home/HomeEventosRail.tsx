// Port of public/js/eventosCarousel.js (layout "index") + carruselUtil.js (iniciarCarrusel):
// - 2 tarjetas por pantalla, 10 px entre ellas, 16:9 con la imagen difuminada de fondo y el flyer completo encima;
// - debajo de cada tarjeta: "Hoy · 8:00 PM · Ponce" (Hoy en naranja), "Mañana · …" o "sáb 6 dic · …";
// - se mueve solo cada 5 s y se detiene cuando la persona lo toca; puntitos debajo;
// - toca → perfil del evento (/evento/[id]); botón "Ver más eventos" → /eventos.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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

import { fechaCortaES, fechaPR } from '../../features/home/comerciosHome';
import type { HomeEventoCard } from '../../features/home/types';
import { useI18n } from '../../i18n/provider';
import { fonts } from '../../theme/tokens';
import { CarruselPuntos } from './HomeComercioRail';

type HomeEventosRailProps = {
  items: HomeEventoCard[];
  /** @deprecated El web ya no abre un modal: la tarjeta lleva al perfil del evento. Se ignora. */
  onPressEvent?: (item: HomeEventoCard) => void;
};

const SLIDES_PER_VIEW = 2;
const SPACE_BETWEEN = 10;
const AUTO_SCROLL_MS = 5000;
const LOOP_COPIES = 3;
const DEFAULT_WIDTH = 448 - 32;

function lineaFechaEvento(evento: HomeEventoCard): { dia: string; resto: string; esHoy: boolean } | null {
  const iso = evento.proximaFecha;
  if (!iso) return null;
  const hoy = fechaPR(0);
  const manana = fechaPR(1);
  let dia: string;
  if (iso === hoy) dia = 'Hoy';
  else if (iso === manana) dia = 'Mañana';
  else dia = fechaCortaES(iso);

  const entrada = (evento.eventoFechas || []).find((f) => f.fecha === iso);
  let hora = '';
  const m = String(entrada?.horainicio || '').match(/^(\d{1,2}):(\d{2})/);
  if (m) {
    const h = Number(m[1]);
    hora = `${((h + 11) % 12) + 1}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
  }
  const lugar = entrada?.municipioNombre || evento.municipioNombre || '';
  const resto = [hora, lugar].filter(Boolean).join(' · ');
  return { dia, resto, esHoy: iso === hoy };
}

export function HomeEventosRail({ items }: HomeEventosRailProps) {
  const router = useRouter();
  const { t } = useI18n();
  const listRef = useRef<FlatList<HomeEventoCard>>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const cardWidth = (width - SPACE_BETWEEN * (SLIDES_PER_VIEW - 1)) / SLIDES_PER_VIEW;
  const step = cardWidth + SPACE_BETWEEN;
  const cardHeight = (cardWidth * 9) / 16;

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

  if (!items.length) {
    return (
      <View style={styles.section}>
        <Text style={styles.emptyText}>{t('home.emptyEvents')}</Text>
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
          initialNumToRender={6}
          maxToRenderPerBatch={4}
          windowSize={5}
          renderItem={({ item }) => {
            const imageUrl = item.horizontalImageUrl || item.imageUrl;
            const linea = lineaFechaEvento(item);
            return (
              <Pressable
                style={{ width: cardWidth }}
                onPress={() => router.push({ pathname: '/evento/[id]', params: { id: String(item.id) } })}
                accessibilityRole="link"
                accessibilityLabel={item.nombre}
              >
                <View style={[styles.card, { height: cardHeight }]}>
                  <Image
                    source={{ uri: imageUrl }}
                    style={styles.blur}
                    resizeMode="cover"
                    blurRadius={16}
                  />
                  <Image source={{ uri: imageUrl }} style={styles.flyer} resizeMode="contain" />
                </View>
                {linea ? (
                  <Text style={styles.fechaLinea} numberOfLines={1}>
                    <Text style={[styles.fechaDia, linea.esHoy ? styles.fechaHoy : null]}>{linea.dia}</Text>
                    {linea.resto ? ` · ${linea.resto}` : ''}
                  </Text>
                ) : null}
              </Pressable>
            );
          }}
        />
      </View>
      <CarruselPuntos total={segmentSize} active={activeDot} />

      <View style={styles.ctaWrap}>
        <Pressable style={styles.ctaButton} onPress={() => router.push('/eventos')} accessibilityRole="link">
          <Text style={styles.ctaText}>{t('home.moreEvents')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // <section class="px-4">
  section: {
    paddingHorizontal: 16,
  },
  clip: {
    overflow: 'hidden',
  },
  // w-full aspect-[16/9] overflow-hidden rounded-lg bg-gray-200 relative shadow
  card: {
    width: '100%',
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: '#e5e7eb',
  },
  blur: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.15 }],
  },
  flyer: {
    width: '100%',
    height: '100%',
  },
  // mt-1.5 px-0.5 text-[12px] leading-tight text-gray-600 truncate
  fechaLinea: {
    marginTop: 6,
    paddingHorizontal: 2,
    fontSize: 12,
    lineHeight: 15,
    color: '#4b5563',
    fontFamily: fonts.regular,
  },
  fechaDia: {
    fontFamily: fonts.semibold,
  },
  fechaHoy: {
    color: '#e76f00',
  },
  // text-center text-gray-500 my-6
  emptyText: {
    marginVertical: 24,
    color: '#6b7280',
    textAlign: 'center',
    fontSize: 16,
    fontFamily: fonts.regular,
  },
  // flex justify-center mt-6 > bg-[#023047] text-white text-sm font-light py-1.5 px-6 rounded-lg shadow
  ctaWrap: {
    marginTop: 24,
    alignItems: 'center',
  },
  ctaButton: {
    backgroundColor: '#023047',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 24,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  ctaText: {
    color: '#ffffff',
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.light,
  },
});
