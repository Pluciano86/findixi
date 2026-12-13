// Port of public/js/bannerCarousel.js (slot "banner-top" del home, #bannerHomeTop):
// arranca en un banner al azar y cambia cada 8 s; imagen o video (muted, loop, autoplay);
// toca → perfil del comercio o enlace externo. Si no hay banners, no sale nada.
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Image, Linking, Pressable, StyleSheet, View } from 'react-native';

import type { HomeBannerItem } from '../../features/home/types';

type HomeCarouselProps = {
  items: HomeBannerItem[];
  /** Intervalo de rotación (web: intervalMs 8000). */
  intervalMs?: number;
  /**
   * 'home' = #bannerHomeTop del Inicio (my-4 px-4 dentro de un div mb-5).
   * 'default' = slot banner-top / banner-bottom de los listados (my-4 px-4).
   */
  variant?: 'home' | 'default';
};

const AUTO_ROTATE_MS = 8000;

function BannerVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });

  return <VideoView player={player} style={styles.media} contentFit="cover" nativeControls={false} />;
}

function resolveExternalUrl(url: string): string {
  const clean = url.trim();
  if (/^https?:\/\//i.test(clean)) return clean;
  return `https://${clean}`;
}

export function HomeCarousel({ items, intervalMs = AUTO_ROTATE_MS, variant = 'default' }: HomeCarouselProps) {
  const router = useRouter();
  // 🚀 Iniciar en un índice random
  const initialIndex = useMemo(() => {
    if (items.length <= 1) return 0;
    return Math.floor(Math.random() * items.length);
  }, [items.length]);

  const [currentIndex, setCurrentIndex] = useState(initialIndex);

  useEffect(() => {
    setCurrentIndex(initialIndex);
  }, [initialIndex]);

  useEffect(() => {
    if (items.length <= 1) return;
    const timerId = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % items.length);
    }, intervalMs);

    return () => clearInterval(timerId);
  }, [items.length, intervalMs]);

  if (!items.length) return null;

  const currentBanner = items[currentIndex] ?? items[0];
  const clickable = currentBanner.idComercio != null || Boolean(currentBanner.externalUrl);
  const isVideo = currentBanner.mediaType === 'video' && Boolean(currentBanner.videoUrl);

  return (
    <View style={[styles.wrap, variant === 'home' ? styles.wrapHome : null]}>
      <Pressable
        style={styles.frame}
        disabled={!clickable}
        accessibilityRole={clickable ? 'link' : undefined}
        accessibilityLabel={currentBanner.title || 'Banner'}
        onPress={() => {
          if (currentBanner.idComercio != null) {
            router.push({ pathname: '/comercio/[id]', params: { id: String(currentBanner.idComercio) } });
            return;
          }
          if (currentBanner.externalUrl) {
            void Linking.openURL(resolveExternalUrl(currentBanner.externalUrl));
          }
        }}
      >
        {isVideo ? (
          <BannerVideo key={`v-${currentBanner.id}`} uri={currentBanner.videoUrl as string} />
        ) : (
          <Image source={{ uri: currentBanner.imageUrl }} style={styles.media} resizeMode="cover" />
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // wrapper banner-top (w-full my-4 px-4)
  wrap: {
    paddingHorizontal: 16,
    marginVertical: 16,
  },
  // #bannerHomeTop (mb-5) > wrapper banner-top (my-4 px-4)
  wrapHome: {
    marginBottom: 36,
  },
  // relative aspect-[8/3] overflow-hidden rounded-lg bg-black/5
  frame: {
    width: '100%',
    aspectRatio: 8 / 3,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  media: {
    width: '100%',
    height: '100%',
  },
});
