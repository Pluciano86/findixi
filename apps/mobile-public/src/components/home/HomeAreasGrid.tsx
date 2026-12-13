// Port of public/js/areasIndex.js (#areasGrid): todas las áreas (menos Islas Municipio) en orden al azar,
// cuadrícula de 2 columnas, foto con capa negra 30 %, nombre grande y "Área Metropolitana" debajo de Metro.
import { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { HomeAreaCard } from '../../features/home/types';
import { useI18n } from '../../i18n/provider';
import { fonts } from '../../theme/tokens';

type HomeAreasGridProps = {
  items: HomeAreaCard[];
};

const DEFAULT_RATIO = 500 / 360;
const ratioCache = new Map<string, number>();

function AreaCard({ item, label, subtitle, onPress }: { item: HomeAreaCard; label: string; subtitle: string | null; onPress: () => void }) {
  // El web deja la foto a su tamaño natural (w-full, sin alto fijo): se respeta la proporción de la imagen.
  const [ratio, setRatio] = useState<number>(() => ratioCache.get(item.imageUrl) ?? DEFAULT_RATIO);

  useEffect(() => {
    const cached = ratioCache.get(item.imageUrl);
    if (cached) {
      setRatio(cached);
      return;
    }
    let active = true;
    Image.getSize(
      item.imageUrl,
      (w, h) => {
        if (!active || !w || !h) return;
        ratioCache.set(item.imageUrl, w / h);
        setRatio(w / h);
      },
      () => {}
    );
    return () => {
      active = false;
    };
  }, [item.imageUrl]);

  return (
    <Pressable style={[styles.card, { aspectRatio: ratio }]} onPress={onPress} accessibilityRole="link" accessibilityLabel={label}>
      <Image source={{ uri: item.imageUrl }} style={styles.image} resizeMode="cover" />
      <View style={styles.overlay} />
      <View style={styles.textLayer}>
        <Text style={styles.label}>{label}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    </Pressable>
  );
}

export function HomeAreasGrid({ items }: HomeAreasGridProps) {
  const router = useRouter();
  const { lang, t } = useI18n();
  const resolveLabel = (item: HomeAreaCard) => item.labels[lang] || item.labels.es || item.fallbackLabel;
  const isMetro = (slug: string) => slug.trim().toLowerCase() === 'metro';

  const left = items.filter((_, i) => i % 2 === 0);
  const right = items.filter((_, i) => i % 2 === 1);

  const renderCard = (item: HomeAreaCard) => (
    <AreaCard
      key={String(item.idArea)}
      item={item}
      label={resolveLabel(item)}
      subtitle={isMetro(item.slug) ? t('home.metroSubtitle') : null}
      // Web: listadoArea.html?idArea=… (la app todavía no tiene pantalla de área).
      onPress={() => router.push({ pathname: '/comercios', params: { idArea: String(item.idArea) } })}
    />
  );

  // CSS grid de 2 columnas: cada fila mide lo que la tarjeta más alta; aquí se arma por filas.
  const rows: [HomeAreaCard, HomeAreaCard | undefined][] = left.map((item, i) => [item, right[i]]);

  return (
    <View style={styles.grid}>
      {rows.map(([a, b]) => (
        <View key={`row-${a.idArea}`} style={styles.row}>
          <View style={styles.col}>{renderCard(a)}</View>
          <View style={styles.col}>{b ? renderCard(b) : null}</View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // grid grid-cols-2 gap-4 px-4 pb-4
  grid: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 16,
  },
  row: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'flex-start',
  },
  col: {
    flex: 1,
  },
  // relative rounded-xl overflow-hidden
  card: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#e5e7eb',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  // absolute inset-0 bg-black/30
  overlay: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.30)',
  },
  textLayer: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  // text-white text-3xl font-semibold tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]
  label: {
    color: '#ffffff',
    fontSize: 30,
    lineHeight: 36,
    letterSpacing: 0.75,
    fontFamily: fonts.semibold,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  // mt-1 text-white/95 text-sm font-medium
  subtitle: {
    marginTop: 4,
    color: 'rgba(255,255,255,0.95)',
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
});
