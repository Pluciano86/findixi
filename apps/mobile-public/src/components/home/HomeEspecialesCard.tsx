// Port of public/js/especialesBanner.js (#bannerEspeciales del Inicio):
// el banner de ahora grande (almuerzos hasta las 3:30 PM, después happy hours) con hasta 6 platos,
// y el otro como barra pequeña azul. Si hoy no hay nada, no sale.
import { useEffect, useState } from 'react';
import { FontAwesome5, Feather } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ahoraPR } from '../../features/home/comerciosHome';
import {
  fetchEspecialesBanner,
  precioTexto,
  tipoAhora,
  type EspecialesBannerData,
  type EspecialHoy,
  type EspecialTipo,
} from '../../features/home/especialesHome';
import { fonts } from '../../theme/tokens';

const TXT = {
  almuerzosHoy: 'Almuerzos de hoy',
  happyHoy: 'Happy Hours de hoy',
  hastaLas: (dia: string) => `Hoy ${dia} · hasta las 3:30 PM`,
  desdeLas: 'Desde las 3:30 PM',
  lugares: (n: number) => (n === 1 ? '1 lugar' : `${n} lugares`),
  verTodos: 'Ver todos',
};

const lugares = (lista: EspecialHoy[]) => TXT.lugares(new Set(lista.map((e) => Number(e.idcomercio))).size);
const etiquetaDe = (tipo: EspecialTipo) => (tipo === 'almuerzo' ? TXT.hastaLas(ahoraPR().diaNombre) : TXT.desdeLas);
const tituloDe = (tipo: EspecialTipo) => (tipo === 'almuerzo' ? TXT.almuerzosHoy : TXT.happyHoy);

export function HomeEspecialesCard() {
  const router = useRouter();
  const [datos, setDatos] = useState<EspecialesBannerData | null>(null);

  useEffect(() => {
    let active = true;
    fetchEspecialesBanner()
      .then((next) => {
        if (active) setDatos(next);
      })
      .catch(() => {
        /* sin banner */
      });
    return () => {
      active = false;
    };
  }, []);

  if (!datos) return null;

  let principal: EspecialTipo = tipoAhora();
  let otro: EspecialTipo = principal === 'almuerzo' ? 'happyhour' : 'almuerzo';
  if (!datos[principal].length && datos[otro].length) [principal, otro] = [otro, principal];
  if (!datos[principal].length) return null;

  // Primero los que tienen foto
  const platos = [...datos[principal]].sort((a, b) => Number(!!b.foto) - Number(!!a.foto)).slice(0, 6);
  const abrir = (tipo: EspecialTipo) => router.push({ pathname: '/especiales', params: { tipo } });

  return (
    <View style={styles.section}>
      <Pressable style={styles.card} onPress={() => abrir(principal)} accessibilityRole="link">
        <View style={styles.headRow}>
          <View style={styles.headText}>
            <Text style={styles.etiqueta}>{etiquetaDe(principal)}</Text>
            <Text style={styles.titulo}>{tituloDe(principal)}</Text>
            <Text style={styles.lugares}>{lugares(datos[principal])}</Text>
          </View>
          <View style={styles.verTodos}>
            <Text style={styles.verTodosText}>{TXT.verTodos}</Text>
            <Feather name="chevron-right" size={18} color="#c2570c" />
          </View>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.platos} style={styles.platosScroll}>
          {platos.map((e) => {
            const c = datos.comercios.get(Number(e.idcomercio));
            return (
              <Pressable key={String(e.id)} style={styles.plato} onPress={() => abrir(principal)}>
                {e.foto ? (
                  <Image source={{ uri: e.foto }} style={styles.platoFoto} resizeMode="cover" />
                ) : (
                  <View style={[styles.platoFoto, styles.platoSinFoto]}>
                    <FontAwesome5 name="utensils" size={16} color="#c9a979" />
                  </View>
                )}
                <Text style={styles.platoNombre} numberOfLines={2}>
                  {e.nombre}
                </Text>
                <Text style={styles.platoPrecio}>{precioTexto(e.precio)}</Text>
                <Text style={styles.platoComercio} numberOfLines={1}>
                  {c?.nombre || c?.nombreSucursal || ''}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </Pressable>

      {datos[otro].length ? (
        <Pressable style={styles.barra} onPress={() => abrir(otro)} accessibilityRole="link">
          <View style={styles.barraText}>
            <Text style={styles.barraEtiqueta}>{etiquetaDe(otro)}</Text>
            <Text style={styles.barraTitulo}>
              {tituloDe(otro)} · {lugares(datos[otro])}
            </Text>
          </View>
          <Feather name="chevron-right" size={18} color="#ffffff" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // section my-6 px-4
  section: {
    marginVertical: 24,
    paddingHorizontal: 16,
  },
  // rounded-[20px] bg-white p-4 shadow-[0_2px_10px_rgba(2,48,71,.08)] border border-slate-100
  card: {
    borderRadius: 20,
    backgroundColor: '#ffffff',
    padding: 16,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    shadowColor: '#023047',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 2,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  headText: {
    flexShrink: 1,
    minWidth: 0,
  },
  etiqueta: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fonts.semibold,
    textTransform: 'uppercase',
    letterSpacing: 0.66,
    color: '#fb8500',
  },
  titulo: {
    fontSize: 22,
    lineHeight: 27,
    fontFamily: fonts.semibold,
    color: '#023047',
  },
  lugares: {
    fontSize: 13,
    lineHeight: 19,
    fontFamily: fonts.regular,
    color: '#4b6476',
  },
  verTodos: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    flexShrink: 0,
  },
  verTodosText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
    color: '#c2570c',
  },
  platosScroll: {
    marginTop: 12,
  },
  platos: {
    gap: 10,
  },
  plato: {
    width: 132,
  },
  platoFoto: {
    width: 132,
    height: 96,
    borderRadius: 12,
    backgroundColor: '#f1e3cf',
  },
  platoSinFoto: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  platoNombre: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 16,
    fontFamily: fonts.medium,
    color: '#023047',
  },
  platoPrecio: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.semibold,
    color: '#fb8500',
  },
  platoComercio: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fonts.regular,
    color: '#4b6476',
  },
  // mt-2.5 flex items-center gap-3 rounded-[20px] bg-[#023047] px-4 py-3.5
  barra: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 20,
    backgroundColor: '#023047',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  barraText: {
    flex: 1,
    minWidth: 0,
  },
  barraEtiqueta: {
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fonts.semibold,
    textTransform: 'uppercase',
    letterSpacing: 0.66,
    color: '#ffb703',
  },
  barraTitulo: {
    fontSize: 16,
    lineHeight: 24,
    fontFamily: fonts.semibold,
    color: '#ffffff',
  },
});
