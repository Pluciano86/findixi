// Tarjeta grande que se desliza; las filas de abajo siguen a la que se ve (carruselConFilas de lodehoyHoy.js).
import { useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

type Props<T> = {
  items: T[];
  keyOf: (item: T) => string | number;
  grande: (item: T, width: number) => ReactNode;
  fila: (item: T) => ReactNode;
  maxGrandes?: number;
};

const GAP = 12;

export function CarruselConFilas<T>({ items, keyOf, grande, fila, maxGrandes = 8 }: Props<T>) {
  const [width, setWidth] = useState(0);
  const [actual, setActual] = useState(0);
  const grandes = items.slice(0, maxGrandes);
  const k = Math.min(actual, Math.max(0, grandes.length - 1));

  return (
    <View onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
      {width > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={width + GAP}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          scrollEventThrottle={32}
          onScroll={(e) => {
            const x = e.nativeEvent.contentOffset.x;
            const next = Math.round(x / Math.max(1, width + GAP));
            if (next !== actual) setActual(next);
          }}
          contentContainerStyle={{ gap: GAP }}
        >
          {grandes.map((it) => (
            <View key={keyOf(it)} style={{ width }}>
              {grande(it, width)}
            </View>
          ))}
        </ScrollView>
      ) : null}
      {grandes.length > 1 ? (
        <View style={styles.puntos}>
          {grandes.map((it, i) => (
            <View key={keyOf(it)} style={[styles.punto, i === k ? styles.puntoOn : null]} />
          ))}
        </View>
      ) : null}
      <View style={styles.filas}>
        {items.slice(k + 1, k + 4).map((it) => (
          <View key={keyOf(it)}>{fila(it)}</View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  puntos: { flexDirection: 'row', justifyContent: 'center', gap: 5, marginTop: 8 },
  punto: { height: 6, width: 6, borderRadius: 999, backgroundColor: '#c5d3dc' },
  puntoOn: { width: 16, backgroundColor: '#023047' },
  filas: { flexDirection: 'column', gap: 10, marginTop: 10 },
});
