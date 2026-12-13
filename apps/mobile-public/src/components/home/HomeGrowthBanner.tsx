// Port of public/js/betaBanner.js: franja "Findixi está creciendo" debajo del header.
// Sale en las primeras 3 visitas y se puede cerrar con la ✕; cerrada, no vuelve en ese teléfono.
// Una "visita" = una sesión (en la app: cada vez que se abre), no cada pantalla.
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { LanguageCode } from '../../i18n/languages';
import { useI18n } from '../../i18n/provider';
import { fonts } from '../../theme/tokens';

const GROWTH_BANNER_ENABLED = true;

const GROWTH_MESSAGES: Record<LanguageCode, { title: string; body: string }> = {
  es: {
    title: 'Findixi está creciendo',
    body: 'Cada día sumamos más negocios, lugares y experiencias cerca de ti.',
  },
  en: {
    title: 'Findixi is growing',
    body: 'Every day we add more businesses, places, and experiences near you.',
  },
  zh: {
    title: 'Findixi 正在成长',
    body: '我们每天都在增加您附近的商家、地点和体验。',
  },
  fr: {
    title: 'Findixi grandit',
    body: 'Chaque jour, nous ajoutons davantage de commerces, de lieux et d’expériences près de chez vous.',
  },
  pt: {
    title: 'Findixi está crescendo',
    body: 'Todos os dias adicionamos mais negócios, lugares e experiências perto de você.',
  },
  de: {
    title: 'Findixi wächst',
    body: 'Jeden Tag kommen weitere Geschäfte, Orte und Erlebnisse in deiner Nähe hinzu.',
  },
  it: {
    title: 'Findixi sta crescendo',
    body: 'Ogni giorno aggiungiamo nuove attività, luoghi ed esperienze vicino a te.',
  },
  ko: {
    title: 'Findixi가 성장하고 있어요',
    body: '매일 가까운 곳의 비즈니스, 장소와 경험을 더하고 있습니다.',
  },
  ja: {
    title: 'Findixiは成長中です',
    body: '毎日、あなたの近くのお店、場所、体験を追加しています。',
  },
};

const LLAVE_CERRADO = 'fx_creciendo_cerrado';
const LLAVE_VISITAS = 'fx_creciendo_visitas';
const MAX_VISITAS = 3;

// sessionStorage del web: solo se cuenta una visita por cada vez que se abre la app.
let visitaContada = false;
let cerradoEnEstaSesion = false;
let decisionPromesa: Promise<boolean> | null = null;

async function debeMostrarse(): Promise<boolean> {
  try {
    if ((await AsyncStorage.getItem(LLAVE_CERRADO)) === '1') return false;
    if (!visitaContada) {
      visitaContada = true;
      const n = Number((await AsyncStorage.getItem(LLAVE_VISITAS)) || 0) + 1;
      await AsyncStorage.setItem(LLAVE_VISITAS, String(n));
    }
    return Number((await AsyncStorage.getItem(LLAVE_VISITAS)) || 0) <= MAX_VISITAS;
  } catch {
    return true;
  }
}

function decision(): Promise<boolean> {
  if (!decisionPromesa) decisionPromesa = debeMostrarse();
  return decisionPromesa;
}

export function HomeGrowthBanner() {
  const { lang } = useI18n();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!GROWTH_BANNER_ENABLED || cerradoEnEstaSesion) return;
    let active = true;
    void decision().then((show) => {
      if (active && !cerradoEnEstaSesion) setVisible(show);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!visible) return null;

  const text = GROWTH_MESSAGES[lang] || GROWTH_MESSAGES.es;

  const cerrar = () => {
    cerradoEnEstaSesion = true;
    setVisible(false);
    void AsyncStorage.setItem(LLAVE_CERRADO, '1').catch(() => {
      /* sin almacenamiento */
    });
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.banner}>
        <Text style={styles.title}>{text.title}</Text>
        <Text style={styles.body}>{text.body}</Text>
        <Pressable
          style={styles.cerrar}
          onPress={cerrar}
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          hitSlop={4}
        >
          <Text style={styles.cerrarText}>×</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // #findixi-beta-banner-wrapper
  wrapper: {
    width: '100%',
    backgroundColor: '#1a1a2e',
  },
  // #findixi-beta-banner
  banner: {
    width: '100%',
    maxWidth: 480,
    minHeight: 54,
    alignSelf: 'center',
    paddingTop: 7,
    paddingBottom: 8,
    paddingHorizontal: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    position: 'relative',
  },
  // .growth-title
  title: {
    margin: 0,
    color: '#7dd3fc',
    fontSize: 15,
    lineHeight: 17,
    fontFamily: fonts.semibold,
    textAlign: 'center',
  },
  // .growth-body
  body: {
    margin: 0,
    color: '#e2e8f0',
    fontSize: 12,
    lineHeight: 15,
    fontFamily: fonts.light,
    textAlign: 'center',
  },
  // .growth-cerrar
  cerrar: {
    position: 'absolute',
    right: 6,
    top: '50%',
    marginTop: -18,
    width: 36,
    height: 36,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  cerrarText: {
    color: '#cbd5e1',
    fontSize: 22,
    lineHeight: 24,
  },
});
