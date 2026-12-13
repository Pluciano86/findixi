// Port of section #paDivertirseHome + public/js/paDivertirse.js (montarHome):
// "Pa' Divertirse": pills de tipo, chips de plan y tarjetas de colores (foto o ícono por tipo).
// Los comercios activos abren su perfil; los "por reclamar" no se abren y dicen "Info sin verificar por el negocio".
// Si no hay datos, la sección no sale.
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import {
  arteDe,
  datosDivertirse,
  filtrarDivertirse,
  fotoDe,
  ID_CATEGORIA_DIVERTIRSE,
  PLANES,
  TIPOS,
  type ComercioDivertirse,
} from '../../features/home/paDivertirse';
import { fonts } from '../../theme/tokens';

function Tarjeta({ c, onOpen }: { c: ComercioDivertirse; onOpen: (id: number) => void }) {
  const [tinte, icono] = arteDe(c.sub);
  const foto = c.activo ? fotoDe(c.portada) : null;
  const estado: [string, string] | null =
    c.abierto === true ? ['Abierto hoy', '#15803d'] : c.abierto === false ? ['Cerrado ahora', '#b91c1c'] : null;
  const cerca = c.km != null ? ` · ${c.km < 1 ? 'aquí cerca' : `${Math.round(c.km)} km`}` : '';

  const cuerpo = (
    <>
      <View style={styles.arriba}>
        {foto ? (
          <Image source={{ uri: foto }} style={styles.foto} resizeMode="cover" />
        ) : (
          <View style={[styles.foto, styles.arte, { backgroundColor: tinte }]}>
            <Svg width={64} height={64} viewBox="0 0 24 24" fill="none">
              <Path
                d={icono}
                stroke="rgba(255,255,255,0.9)"
                strokeWidth={1.4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </View>
        )}
        {estado ? (
          <View style={[styles.badge, styles.badgeIzq, { backgroundColor: estado[1] }]}>
            <Text style={styles.badgeEstadoText}>{estado[0]}</Text>
          </View>
        ) : null}
        {c.sub ? (
          <View style={[styles.badge, styles.badgeDer]}>
            <Text style={styles.badgeSubText}>{c.sub}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.cuerpo}>
        <Text style={styles.nombre}>{c.nombre}</Text>
        <Text style={styles.lugar}>
          {c.municipio || ''}
          {cerca}
        </Text>
        {c.activo ? null : <Text style={styles.sinVerificar}>Info sin verificar por el negocio</Text>}
      </View>
    </>
  );

  if (c.activo) {
    return (
      <Pressable style={styles.tarjeta} onPress={() => onOpen(c.id)} accessibilityRole="link" accessibilityLabel={c.nombre}>
        {cuerpo}
      </Pressable>
    );
  }
  return <View style={styles.tarjeta}>{cuerpo}</View>;
}

export function HomePaDivertirse() {
  const router = useRouter();
  const [lista, setLista] = useState<ComercioDivertirse[]>([]);
  const [tipo, setTipo] = useState('Todo');
  const [plan, setPlan] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    datosDivertirse()
      .then((next) => {
        if (active) setLista(next);
      })
      .catch((e) => {
        console.warn("Pa' Divertirse:", e);
      });
    return () => {
      active = false;
    };
  }, []);

  const elegidos = useMemo(() => filtrarDivertirse(lista, tipo, plan), [lista, tipo, plan]);

  if (!lista.length) return null;

  const abrirComercio = (id: number) => router.push({ pathname: '/comercio/[id]', params: { id: String(id) } });

  return (
    <View style={styles.section}>
      <View style={styles.headRow}>
        <View style={styles.headText}>
          <Text style={styles.eyebrow}>Pa&apos; hoy y el fin de semana</Text>
          <Text style={styles.titulo}>Pa&apos; Divertirse</Text>
        </View>
        <Pressable
          onPress={() =>
            router.push({ pathname: '/comercios', params: { idCategoria: String(ID_CATEGORIA_DIVERTIRSE) } })
          }
          accessibilityRole="link"
        >
          <Text style={styles.verTodo}>Ver todo</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tiposScroll} contentContainerStyle={styles.chipsRow}>
        {TIPOS.map(([n]) => {
          const on = n === tipo;
          return (
            <Pressable
              key={n}
              style={[styles.tipo, on ? styles.tipoOn : styles.tipoOff]}
              onPress={() => setTipo(n)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.tipoText, { color: on ? '#ffffff' : '#023047' }]}>{n}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.planesScroll} contentContainerStyle={styles.chipsRow}>
        {PLANES.map(([k, n]) => {
          const on = k === plan;
          return (
            <Pressable
              key={k}
              style={[styles.plan, on ? styles.planOn : styles.planOff]}
              onPress={() => setPlan((actual) => (actual === k ? null : k))}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.planText, { color: on ? '#a64a08' : '#52677a' }]}>{n}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {elegidos.length ? (
        <ScrollView
          // Al cambiar el filtro la lista vuelve al principio (cLista.scrollLeft = 0)
          key={`${tipo}|${plan ?? ''}`}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.listaRow}
          snapToInterval={250 + 12}
          snapToAlignment="start"
          decelerationRate="fast"
        >
          {elegidos.map((c) => (
            <Tarjeta key={String(c.id)} c={c} onOpen={abrirComercio} />
          ))}
        </ScrollView>
      ) : (
        <View style={styles.listaRow}>
          <Text style={styles.vacio}>Todavía no hay sitios con ese plan. Prueba otro.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // <section id="paDivertirseHome" class="mt-2 mb-6">
  section: {
    marginTop: 8,
    marginBottom: 24,
  },
  // px-4 flex items-end justify-between gap-3
  headRow: {
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  headText: {
    flexShrink: 1,
  },
  // text-[12px] tracking-[1.4px] uppercase text-[#c2570c] font-semibold
  eyebrow: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: '#c2570c',
    fontFamily: fonts.semibold,
  },
  // text-[28px] leading-none font-bold text-[#023047] mt-1
  titulo: {
    marginTop: 4,
    fontSize: 28,
    lineHeight: 32,
    color: '#023047',
    fontFamily: fonts.bold,
  },
  // text-[14px] font-medium text-[#1e6f86] pb-1
  verTodo: {
    paddingBottom: 4,
    fontSize: 14,
    lineHeight: 20,
    color: '#1e6f86',
    fontFamily: fonts.medium,
  },
  tiposScroll: {
    marginTop: 12,
  },
  planesScroll: {
    marginTop: 8,
  },
  // flex gap-2 overflow-x-auto px-4 pb-1
  chipsRow: {
    paddingHorizontal: 16,
    paddingBottom: 4,
    gap: 8,
  },
  // h-10 px-[14px] rounded-full text-[14px] font-medium border
  tipo: {
    height: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipoOn: {
    backgroundColor: '#023047',
    borderColor: '#023047',
  },
  tipoOff: {
    backgroundColor: '#ffffff',
    borderColor: '#d7e2e8',
  },
  tipoText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.medium,
  },
  // h-[34px] px-3 rounded-[10px] text-[13px] font-medium border
  plan: {
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planOn: {
    backgroundColor: '#fff1e3',
    borderColor: '#f3b47a',
  },
  planOff: {
    backgroundColor: 'transparent',
    borderColor: '#c3d0d8',
    borderStyle: 'dashed',
  },
  planText: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: fonts.medium,
  },
  // flex gap-3 overflow-x-auto px-4 pt-3 pb-3 snap-x snap-mandatory
  listaRow: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 12,
  },
  // flex-none w-[250px] rounded-[20px] overflow-hidden bg-white shadow-[0_12px_26px_-18px_rgba(2,48,71,0.6)]
  tarjeta: {
    width: 250,
    borderRadius: 20,
    backgroundColor: '#ffffff',
    shadowColor: '#023047',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 3,
  },
  // relative h-[170px]
  arriba: {
    height: 170,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  foto: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  arte: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  // absolute top-3 text-[12px] font-semibold rounded-full px-[10px] py-1
  badge: {
    position: 'absolute',
    top: 12,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  badgeIzq: {
    left: 12,
  },
  badgeDer: {
    right: 12,
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  badgeEstadoText: {
    color: '#ffffff',
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semibold,
  },
  badgeSubText: {
    color: '#023047',
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.semibold,
  },
  // px-[14px] pt-3 pb-[14px] text-left
  cuerpo: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 14,
  },
  // text-[17px] font-semibold leading-tight text-[#0f2a3a]
  nombre: {
    fontSize: 17,
    lineHeight: 21,
    color: '#0f2a3a',
    fontFamily: fonts.semibold,
  },
  // mt-1 text-[13px] text-[#52677a]
  lugar: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    color: '#52677a',
    fontFamily: fonts.regular,
  },
  // mt-1 text-[12px] text-[#8a6d1f]
  sinVerificar: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 16,
    color: '#8a6d1f',
    fontFamily: fonts.regular,
  },
  // w-full text-center text-[14px] text-[#52677a] bg-white rounded-2xl py-5
  vacio: {
    width: '100%',
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
    color: '#52677a',
    fontFamily: fonts.regular,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    overflow: 'hidden',
    paddingVertical: 20,
  },
});
