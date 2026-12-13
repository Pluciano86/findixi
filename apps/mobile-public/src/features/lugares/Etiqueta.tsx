import { FontAwesome6 } from '@expo/vector-icons';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { fonts } from '../../theme/tokens';
import { ETIQUETA_ESTILO, type EstiloEtiqueta } from './helpers';

type Props = {
  texto: string;
  icono?: string | null;
  estilo?: EstiloEtiqueta;
  style?: ViewStyle;
  shrink?: boolean;
};

/** Etiqueta redonda de las tarjetas de lugares (etiquetaLugar de lugares.js). */
export function Etiqueta({ texto, icono, estilo = 'neutro', style, shrink = true }: Props) {
  const e = ETIQUETA_ESTILO[estilo] || ETIQUETA_ESTILO.neutro;
  return (
    <View style={[styles.chip, { backgroundColor: e.fondo, borderColor: e.borde }, shrink ? styles.shrink : styles.noShrink, style]}>
      {icono ? <FontAwesome6 name={icono} size={12} color={e.texto} solid /> : null}
      <Text style={[styles.text, { color: e.texto }]} numberOfLines={1}>
        {texto}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  shrink: {
    flexShrink: 1,
    minWidth: 0,
  },
  noShrink: {
    flexShrink: 0,
  },
  text: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    lineHeight: 16,
    flexShrink: 1,
  },
});
