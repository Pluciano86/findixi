// Reemplazo de un <select> de la web: muestra la opción escogida y abre una lista para cambiarla.
import { FontAwesome6 } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

import { fonts } from '../../../theme/tokens';

export type SelectOption = { value: string; label: string; group?: string };

type Props = {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  leading?: ReactNode;
  accessibilityLabel?: string;
  chevronColor?: string;
  chevronSize?: number;
};

export function SelectSheet({
  value,
  options,
  onChange,
  style,
  textStyle,
  leading,
  accessibilityLabel,
  chevronColor = '#023047',
  chevronSize = 12,
}: Props) {
  const [open, setOpen] = useState(false);
  const actual = options.find((o) => o.value === value) || options[0];

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => setOpen(true)}
        style={[styles.trigger, style]}
      >
        {leading}
        <Text style={[styles.triggerText, textStyle]} numberOfLines={1}>
          {actual?.label ?? ''}
        </Text>
        <FontAwesome6 name="chevron-down" size={chevronSize} color={chevronColor} />
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet} onPress={() => undefined}>
            <ScrollView contentContainerStyle={styles.list}>
              {options.map((o, i) => {
                const header = o.group && o.group !== options[i - 1]?.group ? o.group : null;
                const on = o.value === value;
                return (
                  <View key={`${o.group || ''}-${o.value}-${i}`}>
                    {header ? <Text style={styles.groupHeader}>{header}</Text> : null}
                    <Pressable
                      onPress={() => {
                        setOpen(false);
                        if (o.value !== value) onChange(o.value);
                      }}
                      style={[styles.option, on ? styles.optionOn : null, o.group ? styles.optionIndented : null]}
                    >
                      <Text style={[styles.optionText, on ? styles.optionTextOn : null]}>{o.label}</Text>
                      {on ? <FontAwesome6 name="check" size={14} color="#023047" /> : null}
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  triggerText: { flex: 1, fontFamily: fonts.regular, color: '#374151' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 },
  sheet: { backgroundColor: '#ffffff', borderRadius: 16, maxHeight: '75%', overflow: 'hidden', alignSelf: 'center', width: '100%', maxWidth: 420 },
  list: { paddingVertical: 8 },
  groupHeader: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: '#52677a',
    textTransform: 'uppercase',
    letterSpacing: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  option: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 11 },
  optionIndented: { paddingLeft: 24 },
  optionOn: { backgroundColor: '#eef3f6' },
  optionText: { fontFamily: fonts.regular, fontSize: 15, color: '#1f2937', flexShrink: 1 },
  optionTextOn: { fontFamily: fonts.semibold, color: '#023047' },
});
