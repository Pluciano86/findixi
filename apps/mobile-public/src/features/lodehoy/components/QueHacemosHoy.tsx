// "¿Qué hacemos hoy?" (montarHoy() de paDivertirse.js): clima de ahora y 4 sitios pa' divertirse.
import { useRouter } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { fonts } from '../../../theme/tokens';
import { arteDe, fotoDe, ID_CATEGORIA_DIVERTIRSE, type QueHacemosHoy, type SitioDivertirse } from '../divertirse';

function FilaSitio({ c }: { c: SitioDivertirse }) {
  const router = useRouter();
  const [tinte, icono] = arteDe(c.sub);
  const foto = c.activo ? fotoDe(c) : null;
  const dentro = (
    <>
      {foto ? (
        <Image source={{ uri: foto }} style={styles.img} resizeMode="cover" />
      ) : (
        <View style={[styles.img, styles.arte, { backgroundColor: tinte }]}>
          <Svg width={30} height={30} viewBox="0 0 24 24" fill="none">
            <Path d={icono} stroke="rgba(255,255,255,0.92)" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </View>
      )}
      <View style={styles.txt}>
        <Text style={styles.nombre} numberOfLines={1}>
          {c.nombre}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {[c.sub, c.municipio].filter(Boolean).join(' · ')}
        </Text>
        {c.activo ? (
          c.abierto === true ? (
            <Text style={styles.abierto}>Abierto hoy</Text>
          ) : c.abierto === false ? (
            <Text style={styles.cerrado}>Cerrado ahora</Text>
          ) : null
        ) : (
          <Text style={styles.sinVerificar}>Info sin verificar por el negocio</Text>
        )}
      </View>
    </>
  );
  if (!c.activo) return <View style={styles.fila}>{dentro}</View>;
  return (
    <Pressable
      style={styles.fila}
      onPress={() => router.push({ pathname: '/comercio/[id]', params: { id: String(c.id) } } as never)}
    >
      {dentro}
    </Pressable>
  );
}

export function QueHacemosHoySection({ datos }: { datos: QueHacemosHoy }) {
  const router = useRouter();
  const { estilo } = datos;
  return (
    <View style={styles.caja}>
      <View style={styles.cabeza}>
        <Text style={styles.titulo}>¿Qué hacemos hoy?</Text>
        <Pressable
          onPress={() =>
            router.push({ pathname: '/comercios', params: { idCategoria: String(ID_CATEGORIA_DIVERTIRSE) } } as never)
          }
        >
          <Text style={styles.verMas}>Ver más</Text>
        </Pressable>
      </View>
      <View style={[styles.clima, { backgroundColor: estilo.fondo }]}>
        <Svg width={32} height={32} viewBox="0 0 24 24" fill="none">
          <Path d={datos.icono} stroke={estilo.tinta} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
        <View style={styles.climaTxt}>
          <Text style={[styles.climaTitulo, { color: estilo.tinta }]}>{datos.titulo}</Text>
          <Text style={styles.climaDetalle}>{datos.detalle}</Text>
        </View>
      </View>
      <Text style={[styles.etiqueta, { color: estilo.etiqueta }]}>{datos.etiqueta.toUpperCase()}</Text>
      <View style={styles.filas}>
        {datos.elegidos.map((c) => (
          <FilaSitio key={c.id} c={c} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  caja: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 16,
    gap: 12,
    shadowColor: '#023047',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 3,
  },
  cabeza: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  titulo: { fontSize: 22, fontFamily: fonts.semibold, color: '#023047' },
  verMas: { fontSize: 14, color: '#c2570c', fontFamily: fonts.medium },
  clima: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14 },
  climaTxt: { flex: 1 },
  climaTitulo: { fontSize: 16, fontFamily: fonts.semibold },
  climaDetalle: { fontSize: 13, color: '#3b4f5e', fontFamily: fonts.regular },
  etiqueta: { fontSize: 12, letterSpacing: 1.3, fontFamily: fonts.semibold },
  filas: { gap: 10 },
  fila: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 8,
    borderWidth: 1,
    borderColor: '#e3eaef',
  },
  img: { width: 84, height: 68, borderRadius: 12 },
  arte: { alignItems: 'center', justifyContent: 'center' },
  txt: { flex: 1, minWidth: 0 },
  nombre: { fontSize: 16, lineHeight: 20, fontFamily: fonts.semibold, color: '#0f2a3a' },
  sub: { fontSize: 13, color: '#52677a', fontFamily: fonts.regular },
  abierto: { fontSize: 13, color: '#15803d', fontFamily: fonts.medium },
  cerrado: { fontSize: 13, color: '#b91c1c', fontFamily: fonts.regular },
  sinVerificar: { fontSize: 12, color: '#8a6d1f', fontFamily: fonts.regular },
});
