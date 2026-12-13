// Selector de una lista (hace las veces del <select> de la web).
import { FontAwesome6 } from '@expo/vector-icons';
import { useState } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fonts } from '../../../theme/tokens';

export type Opcion = { value: string; label: string };

type Props = {
  value: string;
  opciones: Opcion[];
  placeholder: string;
  titulo: string;
  onChange: (value: string) => void;
  estiloCaja?: object;
};

export function SelectSheet({ value, opciones, placeholder, titulo, onChange, estiloCaja }: Props) {
  const [abierto, setAbierto] = useState(false);
  const actual = opciones.find((o) => o.value === value);
  return (
    <>
      <Pressable onPress={() => setAbierto(true)} style={[styles.caja, estiloCaja]} accessibilityRole="button">
        <Text style={[styles.cajaTexto, !actual ? { color: '#6b7280' } : null]} numberOfLines={1}>
          {actual?.label || placeholder}
        </Text>
        <FontAwesome6 name="chevron-down" solid size={12} color="#6b7280" />
      </Pressable>
      <Modal visible={abierto} transparent animationType="slide" onRequestClose={() => setAbierto(false)}>
        <Pressable style={styles.fondo} onPress={() => setAbierto(false)} />
        <SafeAreaView edges={['bottom']} style={styles.hoja}>
          <View style={styles.cabeza}>
            <Text style={styles.titulo}>{titulo}</Text>
            <Pressable onPress={() => setAbierto(false)} hitSlop={10} accessibilityLabel="Cerrar">
              <FontAwesome6 name="xmark" solid size={18} color="#374151" />
            </Pressable>
          </View>
          <FlatList
            data={opciones}
            keyExtractor={(o) => o.value || '__vacio'}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  setAbierto(false);
                  onChange(item.value);
                }}
                style={({ pressed }) => [styles.fila, pressed ? { backgroundColor: '#f3f4f6' } : null]}
              >
                <Text style={[styles.filaTexto, item.value === value ? styles.filaActiva : null]}>{item.label}</Text>
                {item.value === value ? <FontAwesome6 name="check" solid size={14} color="#3ea6c4" /> : null}
              </Pressable>
            )}
          />
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  caja: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cajaTexto: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: '#1f2937' },
  fondo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  hoja: {
    maxHeight: '70%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 8,
  },
  cabeza: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  titulo: { fontFamily: fonts.semibold, fontSize: 16, color: '#023047' },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  filaTexto: { fontFamily: fonts.regular, fontSize: 15, color: '#1f2937', flexShrink: 1 },
  filaActiva: { fontFamily: fonts.semibold, color: '#3ea6c4' },
});
