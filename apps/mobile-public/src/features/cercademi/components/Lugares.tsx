// Hoja de abajo (los 10 más cercanos) y vista de lista (renderHoja y renderPlaceList de la web).
import { FontAwesome6 } from '@expo/vector-icons';
import { calcularTiempoEnVehiculo } from '@findixi/shared';
import { useMemo, useRef, useState } from 'react';
import { Image, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../../theme/tokens';
import { PLACEHOLDER_LOGO } from '../api';
import type { CercaLugar } from '../types';

export type LugarConKm = { p: CercaLugar; km: number | null };

export function tipoTexto(p: CercaLugar): string {
  return [p.isBeach ? 'Playa' : p.categoria || '', p.municipio || ''].filter(Boolean).join(' · ');
}

export function tiempoCorto(km: number): string {
  return String(calcularTiempoEnVehiculo(km).texto).replace(/^0 min$/, '1 min');
}

function fotoDe(p: CercaLugar): string {
  if (p.isBeach) return p.imagen || p.logo || PLACEHOLDER_LOGO;
  return p.portada || p.logo || PLACEHOLDER_LOGO;
}

function Linea({ p, km, conKm, estilo }: { p: CercaLugar; km: number | null; conKm: boolean; estilo: object }) {
  const partes: React.ReactNode[] = [];
  if (!p.isBeach && (p.abierto === true || p.abierto === false)) {
    partes.push(
      <Text key="a" style={{ fontFamily: fonts.medium, color: p.abierto ? (conKm ? '#378548' : '#15803d') : '#6b7280' }}>
        {p.abierto ? 'Abierto' : 'Cerrado'}
      </Text>
    );
  }
  if (km != null) {
    if (partes.length) partes.push(' · ');
    partes.push(
      `🚗 ${tiempoCorto(km)}${conKm ? ` · ${km < 10 ? km.toFixed(1) : Math.round(km)} km` : ''}`
    );
  }
  return (
    <Text style={estilo} numberOfLines={1}>
      {partes}
    </Text>
  );
}

function TarjetaHoja({ p, km, onPress }: LugarConKm & { onPress: () => void }) {
  const [src, setSrc] = useState(fotoDe(p));
  return (
    <Pressable onPress={onPress} style={styles.tarjeta}>
      <Image source={{ uri: src }} style={styles.tarjetaImg} resizeMode="cover" onError={() => setSrc(PLACEHOLDER_LOGO)} />
      <View style={styles.tarjetaInfo}>
        <Text style={styles.tarjetaNombre} numberOfLines={1}>
          {p.nombre}
        </Text>
        <Text style={styles.tarjetaTipo} numberOfLines={1}>
          {tipoTexto(p)}
        </Text>
        <Linea p={p} km={km} conKm={false} estilo={styles.tarjetaLinea} />
      </View>
    </Pressable>
  );
}

type HojaProps = {
  titulo: string;
  estado: string;
  enLista: boolean;
  lugares: LugarConKm[];
  onToggleLista: () => void;
  onTarjeta: (p: CercaLugar) => void;
};

export function HojaLugares({ titulo, estado, enLista, lugares, onToggleLista, onTarjeta }: HojaProps) {
  const enListaRef = useRef(enLista);
  enListaRef.current = enLista;
  const toggleRef = useRef(onToggleLista);
  toggleRef.current = onToggleLista;

  // Deslizar hacia arriba abre la lista; hacia abajo vuelve al mapa.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 12 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderRelease: (_e, g) => {
          if ((g.dy < -30 && !enListaRef.current) || (g.dy > 30 && enListaRef.current)) toggleRef.current();
        },
      }),
    []
  );

  return (
    <View style={styles.hoja} {...pan.panHandlers}>
      <Pressable onPress={onToggleLista} style={styles.agarre} accessibilityLabel="Ver lista">
        <View style={styles.agarreBarra} />
      </Pressable>
      <View style={styles.cabeza}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.titulo}>{titulo}</Text>
          <Text style={styles.estado} numberOfLines={1}>
            {estado}
          </Text>
        </View>
        <Pressable onPress={onToggleLista} style={styles.verLista} hitSlop={8}>
          <Text style={styles.verListaTexto}>{enLista ? 'Ver mapa' : 'Ver lista'}</Text>
          <FontAwesome6 name={enLista ? 'chevron-down' : 'chevron-up'} solid size={11} color="#3ea6c4" />
        </Pressable>
      </View>
      {!enLista ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.carrusel}>
          {lugares.map(({ p, km }) => (
            <TarjetaHoja key={p.key} p={p} km={km} onPress={() => onTarjeta(p)} />
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

function FilaLista({ p, km, onPress }: LugarConKm & { onPress: () => void }) {
  const [oculta, setOculta] = useState(false);
  return (
    <Pressable onPress={onPress} style={styles.fila}>
      {!oculta ? (
        <Image source={{ uri: fotoDe(p) }} style={styles.filaImg} resizeMode="cover" onError={() => setOculta(true)} />
      ) : null}
      <View style={styles.filaTexto}>
        <Text style={styles.filaNombre} numberOfLines={1}>
          {p.nombre}
        </Text>
        <Text style={styles.filaTipo} numberOfLines={1}>
          {tipoTexto(p)}
        </Text>
        <Linea p={p} km={km} conKm estilo={styles.filaLinea} />
      </View>
    </Pressable>
  );
}

type ListaProps = {
  lugares: LugarConKm[];
  vacio: string;
  arriba: number;
  onLugar: (p: CercaLugar) => void;
};

export function ListaLugares({ lugares, vacio, arriba, onLugar }: ListaProps) {
  return (
    <ScrollView
      style={styles.lista}
      contentContainerStyle={{ paddingTop: arriba, paddingBottom: 110, paddingHorizontal: 12 }}
    >
      {lugares.length ? (
        lugares.map(({ p, km }) => <FilaLista key={p.key} p={p} km={km} onPress={() => onLugar(p)} />)
      ) : (
        <Text style={styles.vacio}>{vacio}</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  hoja: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 640,
    backgroundColor: '#fff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingBottom: 12,
    shadowColor: '#023047',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
    elevation: 12,
  },
  agarre: { paddingTop: 8, paddingBottom: 2, alignItems: 'center' },
  agarreBarra: { width: 40, height: 5, borderRadius: 99, backgroundColor: '#d1d5db' },
  cabeza: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 2,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  titulo: { fontFamily: fonts.semibold, fontSize: 15, color: '#023047' },
  estado: { fontFamily: fonts.regular, fontSize: 12, color: '#6b7280' },
  verLista: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  verListaTexto: { fontFamily: fonts.medium, fontSize: 13, color: '#3ea6c4' },
  carrusel: { gap: 12, paddingHorizontal: 16, paddingBottom: 4, paddingTop: 2 },
  tarjeta: {
    width: 160,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#f1f5f9',
    shadowColor: '#023047',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    marginBottom: 4,
  },
  tarjetaImg: { width: '100%', height: 84, backgroundColor: '#f1f5f9' },
  tarjetaInfo: { paddingHorizontal: 10, paddingTop: 7, paddingBottom: 9 },
  tarjetaNombre: { fontFamily: fonts.semibold, fontSize: 14, color: '#023047' },
  tarjetaTipo: { fontFamily: fonts.regular, fontSize: 12, color: '#3ea6c4' },
  tarjetaLinea: { fontFamily: fonts.regular, fontSize: 12, color: '#6b7280', marginTop: 2 },
  lista: { ...StyleSheet.absoluteFill, zIndex: 550, backgroundColor: '#f8fafc' },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 10,
    marginBottom: 10,
    backgroundColor: '#fff',
    borderRadius: 14,
  },
  filaImg: { width: 80, height: 64, borderRadius: 10 },
  filaTexto: { flex: 1, minWidth: 0, gap: 2 },
  filaNombre: { fontFamily: fonts.semibold, fontSize: 15, color: '#023047' },
  filaTipo: { fontFamily: fonts.regular, fontSize: 12.5, color: '#3ea6c4' },
  filaLinea: { fontFamily: fonts.regular, fontSize: 12.5, color: '#6b7280' },
  vacio: { fontFamily: fonts.regular, fontSize: 14, color: '#52616b', textAlign: 'center', paddingTop: 12 },
});
