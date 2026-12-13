import { StyleSheet, Text } from 'react-native';

import { useI18n } from '../../i18n/provider';
import { fonts } from '../../theme/tokens';

type HomeLoadingBlockProps = {
  text?: string;
};

// <p class="text-[14px] font-normal text-gray-500 mb-2"> (estado "Cargando..." de cada sección del index)
export function HomeLoadingBlock({ text }: HomeLoadingBlockProps) {
  const { t } = useI18n();
  const label = text || t('home.loadingContent');

  return <Text style={styles.text}>{label}</Text>;
}

const styles = StyleSheet.create({
  text: {
    textAlign: 'center',
    color: '#6b7280',
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    marginBottom: 8,
    paddingHorizontal: 16,
  },
});
