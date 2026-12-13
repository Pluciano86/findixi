// Port of the "¿Tienes un negocio?" banner at the end of public/index.html:
// foto (images/banner-negocios.webp) con degradado azul desde abajo y el texto encima; lleva a registroComercio.html.
import { FontAwesome5 } from '@expo/vector-icons';
import { DEFAULT_APP_BASE_URLS } from '@findixi/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { openExternalUrl } from '../../lib/external-link';
import { fonts } from '../../theme/tokens';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const BANNER_NEGOCIOS = require('./assets/banner-negocios.webp');

// La app no tiene pantalla de registro de comercios: se abre la del web.
const REGISTRO_COMERCIO_URL = `${DEFAULT_APP_BASE_URLS.public}/registroComercio.html`;

export function HomeBusinessCta() {
  return (
    <View style={styles.section}>
      <Image source={BANNER_NEGOCIOS} style={styles.image} resizeMode="cover" />
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(2,48,71,0.92)', 'rgba(2,48,71,0.55)', 'rgba(2,48,71,0)']}
        locations={[0, 0.38, 0.65]}
        start={{ x: 0.5, y: 1 }}
        end={{ x: 0.5, y: 0 }}
        style={StyleSheet.absoluteFill}
      />
      <Pressable
        style={styles.link}
        accessibilityRole="link"
        onPress={() => void openExternalUrl(REGISTRO_COMERCIO_URL, { loggerTag: 'mobile-public/home' })}
      >
        <Text style={styles.title}>¿Tienes un negocio?</Text>
        <View style={styles.subRow}>
          <Text style={styles.sub}>Que te encuentren en Findixi</Text>
          <FontAwesome5 name="arrow-right" size={14} color="#ffffff" />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  // relative h-[260px] overflow-hidden mb-8
  section: {
    height: 260,
    overflow: 'hidden',
    marginBottom: 32,
    position: 'relative',
    backgroundColor: '#023047',
  },
  // absolute inset-0 w-full h-full object-cover (object-position: center 25%)
  image: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    width: '100%',
    height: '100%',
  },
  // absolute inset-0 flex flex-col items-center justify-end text-white text-center px-5 pb-5
  link: {
    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  // text-3xl font-medium leading-tight + text-shadow 0 1px 6px rgba(0,0,0,.35)
  title: {
    color: '#ffffff',
    fontSize: 30,
    lineHeight: 37,
    fontFamily: fonts.medium,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  // mt-2 text-lg font-light inline-flex items-center gap-2
  subRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sub: {
    color: '#ffffff',
    fontSize: 18,
    lineHeight: 28,
    fontFamily: fonts.light,
  },
});
