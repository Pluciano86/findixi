import { StyleSheet, Text } from 'react-native';

import { fonts } from '../../theme/tokens';

type HomeSectionTitleProps = {
  title: string;
};

// <h2 class="text-2xl font-medium mb-4"> centrado, texto gris-800 (index.html)
export function HomeSectionTitle({ title }: HomeSectionTitleProps) {
  return <Text style={styles.title}>{title}</Text>;
}

const styles = StyleSheet.create({
  title: {
    textAlign: 'center',
    fontSize: 24,
    lineHeight: 32,
    fontFamily: fonts.medium,
    color: '#1f2937',
    marginBottom: 16,
    paddingHorizontal: 16,
  },
});
