import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import type { HomeCategoryItem } from '../../features/home/types';
import { useI18n } from '../../i18n/provider';
import { borderRadius, fonts } from '../../theme/tokens';

type HomeCategoriesGridProps = {
  items: HomeCategoryItem[];
};

const INITIAL_VISIBLE_COUNT = 6;

export function HomeCategoriesGrid({ items }: HomeCategoriesGridProps) {
  const router = useRouter();
  const { lang, t } = useI18n();
  const [showAll, setShowAll] = useState(false);

  const visible = useMemo(() => {
    if (showAll) return items;
    return items.slice(0, INITIAL_VISIBLE_COUNT);
  }, [items, showAll]);

  // El web siempre muestra "Ver todas las Categorías..." / "Ver menos..." debajo de la cuadrícula.
  const canToggle = items.length > 0;
  const rows = useMemo(() => {
    const out: (HomeCategoryItem | null)[][] = [];
    for (let i = 0; i < visible.length; i += 3) {
      const row: (HomeCategoryItem | null)[] = visible.slice(i, i + 3);
      while (row.length < 3) row.push(null);
      out.push(row);
    }
    return out;
  }, [visible]);
  const resolveLabel = (item: HomeCategoryItem) => item.labels[lang] || item.labels.es || item.fallbackLabel;

  return (
    <View style={styles.wrapper}>
      <View style={styles.grid}>
        {rows.map((row, rowIndex) => (
          <View key={`row-${rowIndex}`} style={styles.row}>
            {row.map((item, colIndex) =>
              item ? (
          <Pressable
            key={String(item.id)}
            style={styles.item}
            onPress={() => {
              const categoryLabel = resolveLabel(item) || item.fallbackLabel;
              router.push({
                pathname: '/comercios',
                params: { idCategoria: String(item.id), categoria: categoryLabel },
              });
            }}
          >
            <View style={styles.imageCircleWrap}>
              <Image source={{ uri: item.imageUrl }} style={styles.imageCircle} resizeMode="cover" />
            </View>
            <Text style={styles.label}>{resolveLabel(item)}</Text>
          </Pressable>
              ) : (
                <View key={`empty-${rowIndex}-${colIndex}`} style={styles.item} />
              )
            )}
          </View>
        ))}
      </View>

      {canToggle ? (
        <Pressable onPress={() => setShowAll((current) => !current)}>
          <Text style={styles.linkText}>
            {showAll ? t('home.toggleLessCategories') : t('home.toggleAllCategories')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// categoriasSection: px-4 + grid px-4 grid-cols-3 gap-4; foto w-24 h-24 rounded-full mb-1; texto gris-700.
const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: 32,
  },
  grid: {
    gap: 16,
  },
  row: {
    flexDirection: 'row',
    gap: 16,
  },
  item: {
    flex: 1,
    alignItems: 'center',
  },
  imageCircleWrap: {
    width: 96,
    height: 96,
    borderRadius: borderRadius.pill,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#f3f4f6',
    marginBottom: 4,
  },
  imageCircle: {
    width: '100%',
    height: '100%',
  },
  label: {
    fontSize: 16,
    lineHeight: 24,
    textAlign: 'center',
    color: '#374151',
    fontFamily: fonts.regular,
  },
  // text-gray-500 text-sm font-medium mt-2 (dentro de un <p> mt-4)
  linkText: {
    marginTop: 24,
    textAlign: 'center',
    color: '#6b7280',
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
  },
});
