// Port of public/js/header.js: barra naranja con flecha ← (solo si hay a dónde volver),
// logo blanco al centro (toca → Inicio) y botón de idioma 🌐 + bandera con su menú.
import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useI18n } from '../../i18n/provider';
import { fonts, primaryOrange } from '../../theme/tokens';
import { HomeGrowthBanner } from './HomeGrowthBanner';

const LOGO_URL = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/logoBlanco.png';

type HeaderWebStyleProps = {
  /**
   * Muestra debajo del header la franja "Findixi está creciendo" (betaBanner.js).
   * En el web sale en: Inicio, listados de comercios/lugares/playas, perfiles y Mi cuenta.
   */
  showGrowthBanner?: boolean;
};

export function HeaderWebStyle({ showGrowthBanner = false }: HeaderWebStyleProps = {}) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { currentLanguage, languages, setLang, t } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuTop, setMenuTop] = useState(insets.top + 64);
  // Web: la flecha se ve cuando window.history.length > 1.
  const showBack = router.canGoBack();

  return (
    <>
      <View style={[styles.header, { paddingTop: insets.top + 16 }]}>
        <View style={styles.sideSlot}>
          <Pressable
            style={[styles.backBtn, !showBack && styles.invisible]}
            onPress={() => router.back()}
            disabled={!showBack}
            accessibilityRole="button"
            accessibilityLabel="Atrás"
            accessibilityElementsHidden={!showBack}
            hitSlop={10}
          >
            <Text style={styles.backIcon}>←</Text>
          </Pressable>
        </View>

        <View style={[styles.centerLogoWrap, { top: insets.top + 16 }]} pointerEvents="box-none">
          <Pressable onPress={() => router.navigate('/')} accessibilityRole="link" accessibilityLabel="Findixi">
            <Image source={{ uri: LOGO_URL }} style={styles.logoImage} resizeMode="contain" />
          </Pressable>
        </View>

        <View
          style={styles.langSlot}
          onLayout={(e) => {
            const { y, height } = e.nativeEvent.layout;
            setMenuTop(Math.round(y + height + 6));
          }}
        >
          <Pressable
            style={styles.langBtn}
            onPress={() => setMenuOpen((current) => !current)}
            accessibilityRole="button"
            accessibilityLabel={t('header.changeLanguage')}
          >
            <Text style={styles.langGlobe}>🌐</Text>
            <Text style={styles.langFlag}>{currentLanguage.flag}</Text>
          </Pressable>
        </View>
      </View>

      {showGrowthBanner ? <HomeGrowthBanner /> : null}

      <Modal
        transparent
        statusBarTranslucent
        visible={menuOpen}
        animationType="none"
        onRequestClose={() => setMenuOpen(false)}>
        <Pressable style={styles.menuBackdrop} onPress={() => setMenuOpen(false)}>
          <View style={[styles.langMenu, { top: menuTop, right: 16 }]}>
            {languages.map((item) => (
              <Pressable
                key={item.code}
                style={({ pressed }) => [styles.langMenuItem, pressed && styles.langMenuItemPressed]}
                onPress={() => {
                  void setLang(item.code);
                  setMenuOpen(false);
                }}
              >
                <Text style={styles.langMenuFlag}>{item.flag}</Text>
                <Text style={styles.langMenuLabel}>{item.native}</Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  // bg-[#EC7F25] text-white flex items-center justify-between p-4 shadow-md gap-2 relative
  header: {
    backgroundColor: primaryOrange,
    alignItems: 'center',
    justifyContent: 'space-between',
    flexDirection: 'row',
    position: 'relative',
    paddingHorizontal: 16,
    paddingBottom: 16,
    gap: 8,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 4,
  },
  sideSlot: {
    zIndex: 3,
  },
  // <button id="btnBack" class="text-xl invisible w-6">&#8592;</button>
  backBtn: {
    width: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  invisible: {
    opacity: 0,
  },
  backIcon: {
    color: '#ffffff',
    fontSize: 20,
    lineHeight: 28,
  },
  // absolute left-1/2 -translate-x-1/2 (centrado sobre todo el header)
  centerLogoWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 16,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  // h-8 inline-block
  logoImage: {
    width: 140,
    height: 32,
  },
  langSlot: {
    zIndex: 3,
  },
  // flex items-center gap-1 text-sm bg-white/60 text-[#231F20] border border-black/10 rounded px-2 py-1.5
  langBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.60)',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.10)',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  // text-lg
  langGlobe: {
    fontSize: 18,
    lineHeight: 28,
  },
  // text-xl leading-none
  langFlag: {
    fontSize: 20,
    lineHeight: 24,
  },
  menuBackdrop: {
    flex: 1,
  },
  // bg-white text-[#231F20] border border-black/10 rounded shadow-lg min-w-[120px]
  langMenu: {
    position: 'absolute',
    minWidth: 120,
    backgroundColor: '#ffffff',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.10)',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 15,
    elevation: 8,
  },
  // flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-black/10 w-full
  langMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  langMenuItemPressed: {
    backgroundColor: 'rgba(0,0,0,0.10)',
  },
  langMenuFlag: {
    fontSize: 14,
    lineHeight: 20,
  },
  langMenuLabel: {
    color: '#231F20',
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
  },
});
