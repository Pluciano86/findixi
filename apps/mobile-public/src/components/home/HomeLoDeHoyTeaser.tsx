// Sección del inicio "Chequea Lo de Hoy en Findixi" (#lodehoyTeaserSection de public/index.html +
// public/js/lodehoyTeaserIndex.js): publicaciones de hoy de los comercios en tarjetas horizontales
// y el botón "Explorar todo" a Lo de Hoy. No se enseña si no hay publicaciones.
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ClipVideo } from '../../features/lodehoy/components/FeedMedia';
import { formatHoraPR } from '../../features/lodehoy/prTime';
import { buildStoragePublicUrl, cargarTeaserLoDeHoy, toNumber, type TeaserPost } from '../../features/lodehoy/publicaciones';
import { tHoy } from '../../features/lodehoy/strings';
import { fonts } from '../../theme/tokens';

const CARD_W = 152;
const GAP = 12;

type Props = {
  /** Filtros de área/municipio (solo en la página de un área; en el inicio no se usan). */
  idArea?: number | null;
  idMunicipio?: number | null;
  /** Pasa false cuando la sección no está en pantalla para pausar los videos. */
  active?: boolean;
};

function TeaserCard({ post, playing }: { post: TeaserPost; playing: boolean }) {
  const router = useRouter();
  const comercioId = toNumber(post.idcomercio);
  const mediaUrl = buildStoragePublicUrl(post.media_path);
  const titulo = String(post.titulo || post.texto || '').trim();
  const hora = formatHoraPR(post.created_at);
  const nombre = String(post.comercioNombre || tHoy('home.defaultBusinessName')).trim();

  return (
    <Pressable
      style={styles.link}
      onPress={() =>
        comercioId
          ? router.push({ pathname: '/comercio/[id]', params: { id: String(comercioId) } } as never)
          : router.push('/lodehoy' as never)
      }
    >
      <View style={styles.card}>
        <View style={styles.media}>
          {post.media_tipo === 'video' ? (
            <ClipVideo uri={mediaUrl} active={playing} muted loopWhole contentFit="cover" />
          ) : (
            <Image source={{ uri: mediaUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel={titulo} />
          )}
        </View>
        <View style={styles.body}>
          <View style={styles.comercio}>
            <Image source={{ uri: post.comercioLogo }} style={styles.logo} />
            <Text style={styles.comercioNombre} numberOfLines={1}>
              {nombre}
            </Text>
          </View>
          <View style={styles.tituloWrap}>
            <Text style={styles.titulo} numberOfLines={2}>
              {titulo || ' '}
            </Text>
          </View>
          <View style={styles.publicadoWrap}>
            <Text style={styles.publicado}>{`${tHoy('home.publishedLabel')}: ${hora || '--'}`}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

export function HomeLoDeHoyTeaser({ idArea = null, idMunicipio = null, active = true }: Props) {
  const router = useRouter();
  const [posts, setPosts] = useState<TeaserPost[]>([]);
  const [listW, setListW] = useState(0);
  const [scrollX, setScrollX] = useState(0);

  useEffect(() => {
    let vivo = true;
    cargarTeaserLoDeHoy({ idArea, idMunicipio })
      .then((r) => {
        if (vivo) setPosts(r);
      })
      .catch((e) => {
        console.warn('No se pudo cargar teaser de Lo de Hoy:', e?.message || e);
        if (vivo) setPosts([]);
      });
    return () => {
      vivo = false;
    };
  }, [idArea, idMunicipio]);

  if (!posts.length) return null;

  const abrirLoDeHoy = () => {
    if (idMunicipio && idMunicipio > 0) router.push({ pathname: '/lodehoy', params: { idMunicipio: String(idMunicipio) } } as never);
    else if (idArea && idArea > 0) router.push({ pathname: '/lodehoy', params: { idArea: String(idArea) } } as never);
    else router.push('/lodehoy' as never);
  };

  // Un video corre cuando al menos la mitad de su tarjeta se ve en la fila
  const seVe = (i: number) => {
    if (!listW) return i < 2;
    const left = i * (CARD_W + GAP) - scrollX;
    const visible = Math.max(0, Math.min(left + CARD_W, listW) - Math.max(left, 0));
    return visible / CARD_W >= 0.5;
  };

  return (
    <View style={styles.section}>
      <Text style={styles.h2}>{tHoy('home.lodehoyTeaserTitle')}</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={CARD_W + GAP}
        decelerationRate="fast"
        scrollEventThrottle={64}
        onLayout={(e) => setListW(e.nativeEvent.layout.width)}
        onScroll={(e) => setScrollX(e.nativeEvent.contentOffset.x)}
        contentContainerStyle={styles.lista}
      >
        {posts.map((post, i) => (
          <TeaserCard key={post.id} post={post} playing={active && seVe(i)} />
        ))}
      </ScrollView>
      <View style={styles.botonWrap}>
        <Pressable style={styles.boton} onPress={abrirLoDeHoy}>
          <Text style={styles.botonTxt}>{tHoy('home.explorarTodo')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 20, paddingHorizontal: 16 },
  h2: { fontSize: 24, lineHeight: 32, fontFamily: fonts.medium, color: '#111827', textAlign: 'center', marginBottom: 24 },
  lista: { gap: GAP, paddingBottom: 4 },
  link: { width: CARD_W },
  card: {
    height: 282,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  media: { width: '100%', aspectRatio: 4 / 5, backgroundColor: '#f3f4f6', overflow: 'hidden' },
  body: { flex: 1, paddingHorizontal: 8, paddingVertical: 8, minHeight: 86, justifyContent: 'space-between' },
  comercio: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 4 },
  logo: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: '#e5e7eb' },
  comercioNombre: { flexShrink: 1, fontSize: 11, color: '#374151', textAlign: 'center', fontFamily: fonts.regular },
  tituloWrap: { height: 34, alignItems: 'center', justifyContent: 'center' },
  titulo: { width: '100%', fontSize: 12, lineHeight: 15, color: '#111827', textAlign: 'center', fontFamily: fonts.semibold },
  publicadoWrap: { marginTop: 4, alignItems: 'center' },
  publicado: { fontSize: 10, color: '#6b7280', textAlign: 'center', fontFamily: fonts.regular },
  botonWrap: { alignItems: 'center', marginTop: 12 },
  boton: {
    backgroundColor: '#023047',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  botonTxt: { color: '#ffffff', fontSize: 15, fontFamily: fonts.regular },
});
