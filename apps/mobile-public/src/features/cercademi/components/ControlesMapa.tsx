// Controles sobre el mapa (sección .mapa-controles de public/cercaDeMi.html): aviso de
// ubicación, buscador, botón de filtros, botones de categoría y panel de filtros.
import { FontAwesome6 } from '@expo/vector-icons';
import Slider from '@react-native-community/slider';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';

import { fonts } from '../../../theme/tokens';
import { tCerca } from '../i18n';
import type { CercaCategoriaOption, MunicipioFallback, PlaceType } from '../types';
import { SelectSheet } from './SelectSheet';

export type ChipClave = 'todos' | 'comida' | 'jangueo' | 'coffee' | 'playas';

export const CHIPS: Record<ChipClave, { tipo: PlaceType; categoria: string; texto: string; icono: string }> = {
  todos: { tipo: 'all', categoria: '', texto: 'Todos', icono: 'border-all' },
  comida: { tipo: 'commerce', categoria: '1', texto: 'Comida', icono: 'utensils' },
  jangueo: { tipo: 'commerce', categoria: '11', texto: 'Jangueo', icono: 'martini-glass' },
  coffee: { tipo: 'commerce', categoria: '4', texto: 'Coffee shops', icono: 'mug-hot' },
  playas: { tipo: 'beach', categoria: '', texto: 'Playas', icono: 'umbrella-beach' },
};

export function chipActual(placeType: PlaceType, categoria: string): ChipClave | null {
  const clave = (Object.keys(CHIPS) as ChipClave[]).find(
    (k) => CHIPS[k].tipo === placeType && CHIPS[k].categoria === categoria
  );
  return clave || (placeType === 'beach' ? 'playas' : null);
}

export type GeoAviso = { texto: string; tono: 'info' | 'error' | 'success' } | null;

type Props = {
  placeType: PlaceType;
  categoria: string;
  categorias: CercaCategoriaOption[];
  busqueda: string;
  onBusqueda: (v: string) => void;
  onChip: (clave: ChipClave) => void;
  filtrosAbiertos: boolean;
  onToggleFiltros: () => void;
  onCategoria: (v: string) => void;
  abierto: boolean;
  onAbierto: (v: boolean) => void;
  favoritos: boolean;
  onFavoritos: (v: boolean) => void;
  radioKm: number;
  onRadioCambiando: (v: number) => void;
  onRadio: (v: number) => void;
  geoVisible: boolean;
  geoAviso: GeoAviso;
  municipios: MunicipioFallback[];
  municipio: string;
  onMunicipio: (v: string) => void;
  onAplicarMunicipio: () => void;
  onReintentarGeo: () => void;
  onLayout?: (e: LayoutChangeEvent) => void;
};

export function ControlesMapa(props: Props) {
  const { height } = useWindowDimensions();
  const actual = chipActual(props.placeType, props.categoria);
  const [busqueda, setBusqueda] = useState(props.busqueda);
  useEffect(() => setBusqueda(props.busqueda), [props.busqueda]);

  // Como en la web, se espera un momento después de escribir antes de filtrar.
  useEffect(() => {
    if (busqueda === props.busqueda) return;
    const t = setTimeout(() => props.onBusqueda(busqueda), 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busqueda]);

  const tonoColor =
    props.geoAviso?.tono === 'error' ? '#b91c1c' : props.geoAviso?.tono === 'success' ? '#15803d' : '#78350f';

  return (
    <View style={styles.contenedor} onLayout={props.onLayout} pointerEvents="box-none">
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(255,255,255,0.96)', 'rgba(255,255,255,0.96)', 'rgba(255,255,255,0)']}
        locations={[0, 0.55, 1]}
        style={StyleSheet.absoluteFill}
      />

      {props.geoVisible ? (
        <View style={styles.geo}>
          <Text style={styles.geoTitulo}>{tCerca('cerca.geoFallbackTitle')}</Text>
          <Text style={styles.geoCuerpo}>{tCerca('cerca.geoFallbackBody')}</Text>
          <Text style={styles.geoEtiqueta}>{tCerca('cerca.geoFallbackMunicipioLabel')}</Text>
          <SelectSheet
            value={props.municipio}
            opciones={props.municipios.map((m) => ({ value: m.nombre, label: m.nombre }))}
            placeholder={tCerca('cerca.geoFallbackMunicipioPlaceholder')}
            titulo={tCerca('cerca.geoFallbackMunicipioLabel')}
            onChange={props.onMunicipio}
            estiloCaja={{ borderColor: '#fde68a' }}
          />
          {props.geoAviso ? <Text style={[styles.geoAviso, { color: tonoColor }]}>{props.geoAviso.texto}</Text> : null}
          <View style={styles.geoBotones}>
            <Pressable onPress={props.onAplicarMunicipio} style={[styles.geoBoton, styles.geoBotonPrincipal]}>
              <Text style={[styles.geoBotonTexto, { color: '#fff' }]}>{tCerca('cerca.geoFallbackApplyMunicipio')}</Text>
            </Pressable>
            <Pressable onPress={props.onReintentarGeo} style={[styles.geoBoton, styles.geoBotonSecundario]}>
              <Text style={[styles.geoBotonTexto, { color: '#78350f' }]}>{tCerca('cerca.geoFallbackRetry')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <View style={styles.filaBuscar}>
        <View style={styles.buscador}>
          <FontAwesome6 name="magnifying-glass" solid size={14} color="#9ca3af" />
          <TextInput
            value={busqueda}
            onChangeText={setBusqueda}
            placeholder={tCerca('cerca.placeholder')}
            placeholderTextColor="#9ca3af"
            style={styles.input}
            returnKeyType="search"
            autoCorrect={false}
          />
        </View>
        {props.placeType !== 'beach' ? (
          <Pressable
            onPress={props.onToggleFiltros}
            style={[styles.botonFiltros, props.filtrosAbiertos ? { backgroundColor: '#e5e7eb' } : null]}
            accessibilityLabel={tCerca('cerca.filtros')}
            accessibilityState={{ expanded: props.filtrosAbiertos }}
          >
            <FontAwesome6 name="sliders" solid size={16} color="#1f2937" />
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {(Object.keys(CHIPS) as ChipClave[]).map((clave) => {
          const chip = CHIPS[clave];
          const activo = actual === clave;
          return (
            <Pressable
              key={clave}
              onPress={() => props.onChip(clave)}
              style={[styles.chip, activo ? styles.chipActivo : null]}
              accessibilityState={{ selected: activo }}
            >
              <FontAwesome6 name={chip.icono as never} solid size={12} color={activo ? '#fff' : '#023047'} />
              <Text style={[styles.chipTexto, activo ? { color: '#fff' } : null]}>{chip.texto}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {props.filtrosAbiertos && props.placeType !== 'beach' ? (
        <View style={[styles.panel, { maxHeight: height * 0.45 }]}>
          <ScrollView contentContainerStyle={{ gap: 16 }} keyboardShouldPersistTaps="handled">
            <View style={{ gap: 6 }}>
              <Text style={styles.etiqueta}>{tCerca('cerca.categoria')}</Text>
              <SelectSheet
                value={props.categoria}
                opciones={[
                  { value: '', label: tCerca('cerca.categoriasTodas') },
                  ...props.categorias.map((c) => ({ value: String(c.id), label: c.label })),
                ]}
                placeholder={tCerca('cerca.categoriasTodas')}
                titulo={tCerca('cerca.categoria')}
                onChange={props.onCategoria}
              />
            </View>
            <View style={styles.toggles}>
              <View style={styles.toggle}>
                <Switch
                  value={props.abierto}
                  onValueChange={props.onAbierto}
                  trackColor={{ false: '#d1d5db', true: '#22c55e' }}
                  thumbColor="#fff"
                />
                <Text style={styles.toggleTexto}>{tCerca('cerca.abierto')}</Text>
              </View>
              <View style={styles.toggle}>
                <Switch
                  value={props.favoritos}
                  onValueChange={props.onFavoritos}
                  trackColor={{ false: '#d1d5db', true: '#9333ea' }}
                  thumbColor="#fff"
                />
                <Text style={styles.toggleTexto}>{tCerca('cerca.favoritos')}</Text>
              </View>
            </View>
            <View style={{ alignItems: 'center', gap: 8 }}>
              <Text style={styles.ayuda}>{tCerca('cerca.ajusteRadio')}</Text>
              <View style={styles.radio}>
                <Text style={styles.etiqueta}>{tCerca('cerca.radio')}</Text>
                <Slider
                  style={{ flex: 1, height: 32 }}
                  minimumValue={1}
                  maximumValue={100}
                  step={1}
                  value={props.radioKm}
                  minimumTrackTintColor="#3ea6c4"
                  thumbTintColor="#3ea6c4"
                  onValueChange={props.onRadioCambiando}
                  onSlidingComplete={props.onRadio}
                />
                <Text style={styles.radioValor}>{`${props.radioKm} km`}</Text>
              </View>
            </View>
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const sombra = {
  shadowColor: '#023047',
  shadowOpacity: 0.14,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 2 },
  elevation: 3,
};

const styles = StyleSheet.create({
  contenedor: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 700, paddingTop: 10, paddingHorizontal: 12, paddingBottom: 6 },
  geo: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#fde68a',
    backgroundColor: '#fffbeb',
    padding: 12,
    marginBottom: 8,
  },
  geoTitulo: { fontFamily: fonts.semibold, fontSize: 14, color: '#78350f' },
  geoCuerpo: { fontFamily: fonts.regular, fontSize: 12, color: 'rgba(120,53,15,0.9)', marginTop: 4 },
  geoEtiqueta: { fontFamily: fonts.medium, fontSize: 12, color: '#78350f', marginTop: 12, marginBottom: 4 },
  geoAviso: { fontFamily: fonts.regular, fontSize: 12, marginTop: 8 },
  geoBotones: { marginTop: 12, gap: 8 },
  geoBoton: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, alignItems: 'center' },
  geoBotonPrincipal: { backgroundColor: '#3ea6c4' },
  geoBotonSecundario: { borderWidth: 1, borderColor: '#fcd34d', backgroundColor: '#fff' },
  geoBotonTexto: { fontFamily: fonts.medium, fontSize: 14 },
  filaBuscar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  buscador: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: '#fff',
    ...sombra,
  },
  input: { flex: 1, fontFamily: fonts.regular, fontSize: 14, color: '#1f2937', paddingVertical: 8 },
  botonFiltros: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    ...sombra,
  },
  chips: { gap: 8, paddingTop: 8, paddingBottom: 4, paddingHorizontal: 2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: '#fff',
    shadowColor: '#023047',
    shadowOpacity: 0.17,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
    marginVertical: 2,
  },
  chipActivo: { backgroundColor: '#023047' },
  chipTexto: { fontFamily: fonts.medium, fontSize: 14, color: '#023047' },
  panel: {
    marginTop: 8,
    padding: 16,
    backgroundColor: '#fff',
    borderRadius: 18,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  etiqueta: { fontFamily: fonts.medium, fontSize: 14, color: '#1f2937' },
  toggles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 24 },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggleTexto: { fontFamily: fonts.medium, fontSize: 14, color: '#1f2937' },
  ayuda: { fontFamily: fonts.regular, fontSize: 12, color: '#6b7280', textAlign: 'center' },
  radio: { flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%' },
  radioValor: { fontFamily: fonts.regular, fontSize: 14, color: '#1f2937', minWidth: 48 },
});
