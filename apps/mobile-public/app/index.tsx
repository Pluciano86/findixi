import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PublicAppChrome } from '../src/components/layout/PublicAppChrome';
import { HomeAreasGrid } from '../src/components/home/HomeAreasGrid';
import { HomeBusinessCta } from '../src/components/home/HomeBusinessCta';
import { HomeCarousel } from '../src/components/home/HomeCarousel';
import { HomeCategoriesGrid } from '../src/components/home/HomeCategoriesGrid';
import { HomeComercioRail } from '../src/components/home/HomeComercioRail';
import { HomeEspecialesCard } from '../src/components/home/HomeEspecialesCard';
import { HomeEventosRail } from '../src/components/home/HomeEventosRail';
import { HomeExperienceBox } from '../src/components/home/HomeExperienceBox';
import { HomeGrowthBanner } from '../src/components/home/HomeGrowthBanner';
import { HomeHeroPlaya } from '../src/components/home/HomeHeroPlaya';
import { HomeLoadingBlock } from '../src/components/home/HomeLoadingBlock';
import { HomeLoDeHoyTeaser } from '../src/components/home/HomeLoDeHoyTeaser';
import { HomePaDivertirse } from '../src/components/home/HomePaDivertirse';
import { HomeSectionTitle } from '../src/components/home/HomeSectionTitle';
import { fetchHomeIndexData } from '../src/features/home/api';
import { preloadEventoTraducciones } from '../src/features/home/eventoI18n';
import { useI18n } from '../src/i18n/provider';
import type { HomeIndexData } from '../src/features/home/types';
import { fonts, spacing } from '../src/theme/tokens';

const EMPTY_HOME_DATA: HomeIndexData = {
  topBanners: [],
  categories: [],
  comidaCards: [],
  jangueoCards: [],
  eventos: [],
  areas: [],
};

// Mismo orden que public/index.html (la web es la fuente de verdad).
export default function HomeScreen() {
  const { lang, t } = useI18n();
  const [data, setData] = useState<HomeIndexData>(EMPTY_HOME_DATA);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [heroPlaybackUnlocked, setHeroPlaybackUnlocked] = useState(false);

  const loadHomeData = useCallback(async () => {
    setError('');
    try {
      const next = await fetchHomeIndexData();
      setData(next);
    } catch (err) {
      const message = err instanceof Error ? err.message : t('home.loadError');
      setError(message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [t]);

  useEffect(() => {
    void loadHomeData();
  }, [loadHomeData]);

  useEffect(() => {
    if (!data.eventos.length) return;
    void preloadEventoTraducciones(
      data.eventos.map((item) => item.id).filter((id) => Number.isFinite(id) && id > 0),
      lang
    );
  }, [data.eventos, lang]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadHomeData();
  }, [loadHomeData]);

  const unlockHeroPlayback = useCallback(() => {
    setHeroPlaybackUnlocked((current) => (current ? current : true));
  }, []);

  return (
    <PublicAppChrome>
      {({ onScroll, scrollEventThrottle, contentPaddingStyle }) => (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, contentPaddingStyle]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
          onScroll={onScroll}
          scrollEventThrottle={scrollEventThrottle}
          onScrollBeginDrag={unlockHeroPlayback}
          onTouchStart={unlockHeroPlayback}
        >
          <HomeGrowthBanner />
          <HomeExperienceBox />
          <HomeCarousel items={data.topBanners} variant="home" />
          <HomePaDivertirse />

          <HomeSectionTitle title={t('home.categoriesTitle')} />
          {loading ? (
            <HomeLoadingBlock text="Cargando categorías..." />
          ) : (
            <HomeCategoriesGrid items={data.categories} />
          )}

          <HomeLoDeHoyTeaser />
          <HomeEspecialesCard />

          <View style={styles.sectionGap}>
            <HomeSectionTitle title={t('home.comidaTitle')} />
          </View>
          {loading ? (
            <HomeLoadingBlock text="Cargando opciones..." />
          ) : (
            <HomeComercioRail
              items={data.comidaCards}
              emptyText="No hay restaurantes disponibles"
              exploreCategoryId={1}
            />
          )}

          <View style={styles.sectionGapLarge}>
            <HomeSectionTitle title={t('home.jangueoTitle')} />
          </View>
          {loading ? (
            <HomeLoadingBlock text={t('home.loadingJangueo')} />
          ) : (
            <HomeComercioRail
              items={data.jangueoCards}
              emptyText="No hay lugares de jangueo disponibles"
              exploreCategoryId={11}
            />
          )}

          <View style={styles.sectionGapLarge}>
            <HomeSectionTitle title={t('home.eventsTitle')} />
          </View>
          {loading ? <HomeLoadingBlock text={t('home.loadingEvents')} /> : <HomeEventosRail items={data.eventos} />}

          <HomeHeroPlaya canPlay={heroPlaybackUnlocked} />

          <Text style={styles.areaTitle}>{t('home.areaTitle')}</Text>
          {loading ? <HomeLoadingBlock text={t('home.loadingAreas')} /> : <HomeAreasGrid items={data.areas} />}

          <HomeBusinessCta />

          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </ScrollView>
      )}
    </PublicAppChrome>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  scrollContent: {
    paddingBottom: spacing.xl + spacing.md,
  },
  sectionGap: {
    marginTop: 24,
  },
  sectionGapLarge: {
    marginTop: 48,
  },
  areaTitle: {
    marginTop: 24,
    marginBottom: 8,
    paddingHorizontal: spacing.lg,
    textAlign: 'center',
    color: '#1f2937',
    fontSize: 24,
    fontFamily: fonts.medium,
  },
  errorText: {
    color: '#b91c1c',
    textAlign: 'center',
    fontSize: 12,
    fontFamily: fonts.regular,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
});
