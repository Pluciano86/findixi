// "Las playas buenas hoy": tarjetas de playa con el estado en vivo (tarjetaPlaya.js + lodehoyHoy.js).
import { FontAwesome6 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../../theme/tokens';
import type { PlayaElegida, PlayaHoy } from '../api';
import { tHoy, type LoDeHoyKey } from '../strings';
import { actividadesEnVivo, aguaProtegida, cielo, evaluarActividad, type Actividad, type EstadoPlaya } from '../weather';

const PLAYA_PLACEHOLDER = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/imgPlayaNoDisponible.jpg';

const ACT: Record<Actividad, { icono: string; etiqueta: LoDeHoyKey }> = {
  nadar: { icono: 'person-swimming', etiqueta: 'playas.act.nadar' },
  surfear: { icono: 'water', etiqueta: 'playas.act.surf' },
  snorkel: { icono: 'mask', etiqueta: 'playas.act.snorkel' },
  kayak: { icono: 'sailboat', etiqueta: 'playas.act.kayak' },
  paddle: { icono: 'person-snowboarding', etiqueta: 'playas.act.paddle' },
};

const ESTILO = {
  neutro: { fondo: '#f4f9fb', borde: '#d7edf3', texto: '#1e6f86' },
  buena: { fondo: '#ecf8ef', borde: '#22a05266', texto: '#166534' },
  precaucion: { fondo: '#fff6e8', borde: '#f59e0b66', texto: '#92400e' },
  no: { fondo: '#fdecec', borde: '#dc262666', texto: '#991b1b' },
} as const;

const PILL = { tranquilo: '#22a052', oleaje: '#3ea6c4', movido: '#d97706', fuerte: '#dc2626', aviso: '#dc2626' } as const;

const CARD_W = 250;
// Ancho para las actividades (tarjeta menos el padding de 12 a cada lado)
const ANCHO_ACTIVIDADES = CARD_W - 24;

function anchoChip(texto: string) {
  // borde + padding (10 + 10) + icono (13) + espacio (4) + texto (~7.6 px por letra a 13 px)
  return 2 + 20 + 13 + 4 + Math.ceil(texto.length * 7.6);
}

function fotoPlaya(...fuentes: (string | null | undefined)[]): string {
  for (const src of fuentes) {
    if (typeof src !== 'string') continue;
    const limpio = src.trim();
    if (!limpio || /imgPlayaNoDisponible/i.test(limpio)) continue;
    return limpio;
  }
  return '';
}

function Chip({ act, estado }: { act: Actividad; estado: keyof typeof ESTILO }) {
  const e = ESTILO[estado];
  return (
    <View style={[styles.chip, { backgroundColor: e.fondo, borderColor: e.borde }]}>
      <FontAwesome6 name={ACT[act].icono} size={13} color={e.texto} />
      <Text style={[styles.chipTxt, { color: e.texto }]} numberOfLines={1}>
        {tHoy(ACT[act].etiqueta)}
      </Text>
    </View>
  );
}

function Actividades({ playa, datos }: { playa: PlayaHoy; datos: EstadoPlaya }) {
  const { mar, tiempo, avisos = [] } = datos;
  if (!(mar || tiempo || avisos.length)) return <View style={styles.actividades} />;
  const recomendables = actividadesEnVivo(playa)
    .map((act) => evaluarActividad(playa, act, { mar, tiempo, avisos }))
    .filter((v) => v.estado !== 'no')
    .sort((x, y) => (x.estado === 'buena' ? 0 : 1) - (y.estado === 'buena' ? 0 : 1));
  if (!recomendables.length) {
    const noche = Boolean(tiempo && !tiempo.deDia);
    return (
      <View style={styles.actividades}>
        <View style={styles.nota}>
          <FontAwesome6 name={noche ? 'moon' : 'circle-info'} size={13} color="#6b7280" />
          <Text style={styles.notaTxt}>{tHoy(noche ? 'estadoPlaya.tarjeta.deNoche' : 'estadoPlaya.tarjeta.noRecomendada')}</Text>
        </View>
      </View>
    );
  }
  // Una sola línea: las que no caben se resumen en "+N"
  const anchos = recomendables.map((v) => anchoChip(tHoy(ACT[v.act].etiqueta)));
  const total = (n: number) => anchos.slice(0, n).reduce((s, x) => s + x, 0) + Math.max(0, n - 1) * 6;
  let visibles = recomendables.length;
  if (total(visibles) > ANCHO_ACTIVIDADES) {
    while (visibles > 1) {
      visibles -= 1;
      const mas = 2 + 20 + Math.ceil(`+${recomendables.length - visibles}`.length * 7.6);
      if (total(visibles) + 6 + mas <= ANCHO_ACTIVIDADES) break;
    }
  }
  const ocultas = recomendables.length - visibles;
  return (
    <View style={styles.actividades}>
      {recomendables.slice(0, visibles).map((v) => (
        <Chip key={v.act} act={v.act} estado={v.estado} />
      ))}
      {ocultas > 0 ? (
        <View style={[styles.chip, { backgroundColor: ESTILO.neutro.fondo, borderColor: ESTILO.neutro.borde }]}>
          <Text style={[styles.chipTxt, { color: ESTILO.neutro.texto }]}>{`+${ocultas}`}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function TarjetaPlayaHoy({ playa, datos }: { playa: PlayaHoy; datos: EstadoPlaya }) {
  const router = useRouter();
  const foto = fotoPlaya(playa.imagen, playa.portada);
  const [fallo, setFallo] = useState(false);
  const sinFoto = !foto || fallo;
  const { mar, tiempo, avisos = [] } = datos;

  let pill: { clave: string; color: string; icono: string } | null = null;
  const aviso = avisos.find((a) => a.nivel >= 2);
  if (aviso) {
    const clave = aviso.clave === 'corrientes' ? 'corrientes' : aviso.clave === 'oleajeAlto' ? 'oleajeAlto' : 'aviso';
    pill = { clave, color: PILL.aviso, icono: 'triangle-exclamation' };
  } else if (mar) {
    const p = aguaProtegida(playa) ? mar.pies * 0.5 : mar.pies;
    const clave = p > 6 ? 'fuerte' : p >= 3 ? 'movido' : p >= 2 ? 'oleaje' : 'tranquilo';
    pill = { clave, color: PILL[clave], icono: 'water' };
  }
  const ci = tiempo && Number.isFinite(tiempo.temp) ? cielo(tiempo.code, tiempo.deDia) : null;

  return (
    <Pressable
      style={styles.card}
      onPress={() => router.push({ pathname: '/playa/[id]', params: { id: String(playa.id) } } as never)}
    >
      <View style={styles.foto}>
        <Image
          source={{ uri: sinFoto ? PLAYA_PLACEHOLDER : foto }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setFallo(true)}
        />
        {sinFoto ? (
          <View style={styles.sinImagen} pointerEvents="none">
            <Text style={styles.sinImagen1}>{tHoy('playa.noImageTitle')}</Text>
            <Text style={styles.sinImagen2}>{tHoy('playa.noImageSubtitle')}</Text>
          </View>
        ) : null}
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.55)']} style={styles.sombra} pointerEvents="none" />
        {ci && tiempo ? (
          <View style={styles.clima}>
            <FontAwesome6 name={ci.icono} size={16} color="#ffffff" />
            <Text style={styles.climaTxt}>{`${Math.round(tiempo.temp)}°F`}</Text>
          </View>
        ) : null}
        {pill ? (
          <View style={[styles.pill, { backgroundColor: pill.color }]}>
            <FontAwesome6 name={pill.icono} size={12} color="#ffffff" />
            <Text style={styles.pillTxt}>{tHoy(`estadoPlaya.pill.${pill.clave}` as LoDeHoyKey)}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.cuerpo}>
        <Text style={styles.nombre} numberOfLines={2}>
          {playa.nombre || ''}
        </Text>
        {playa.municipio ? (
          <View style={styles.muni}>
            <FontAwesome6 name="map-pin" size={13} color="#3ea6c4" />
            <Text style={styles.muniTxt}>{playa.municipio}</Text>
          </View>
        ) : null}
        <Actividades playa={playa} datos={datos} />
        <View style={styles.transporte} />
      </View>
    </Pressable>
  );
}

type Props = {
  elegidas: PlayaElegida[];
  fueraDelLugar: boolean;
  lugarNombre: string;
  hora: string;
};

export function PlayasContenido({ elegidas, fueraDelLugar, lugarNombre, hora }: Props) {
  return (
    <>
      <Text style={styles.sub}>
        {fueraDelLugar ? tHoy('hoy.playasFuera', { lugar: lugarNombre }) : tHoy('hoy.playasSub', { hora })}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={CARD_W + 12}
        decelerationRate="fast"
        contentContainerStyle={styles.lista}
      >
        {elegidas.map(({ p, e }) => (
          <View key={p.id} style={{ width: CARD_W }}>
            <TarjetaPlayaHoy playa={p} datos={e} />
          </View>
        ))}
      </ScrollView>
      <Text style={styles.nota2}>{tHoy('hoy.playasNota')}</Text>
    </>
  );
}

const styles = StyleSheet.create({
  sub: { paddingHorizontal: 16, marginTop: 4, fontSize: 13, color: '#52677a', fontFamily: fonts.regular },
  lista: { gap: 12, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  nota2: { paddingHorizontal: 16, marginTop: 4, fontSize: 11, color: '#6b7f90', fontFamily: fonts.regular },
  card: {
    flex: 1,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  foto: { width: '100%', height: 144, overflow: 'hidden', backgroundColor: '#e5e7eb' },
  sinImagen: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', zIndex: 1, padding: 4 },
  sinImagen1: {
    color: '#fff',
    fontSize: 14,
    fontFamily: fonts.semibold,
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  sinImagen2: {
    color: '#fff',
    fontSize: 12,
    fontFamily: fonts.semibold,
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  sombra: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 40, zIndex: 2 },
  clima: { position: 'absolute', left: 8, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 4, zIndex: 3 },
  climaTxt: {
    color: '#ffffff',
    fontSize: 16,
    fontFamily: fonts.semibold,
    textShadowColor: 'rgba(0,0,0,0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  pill: {
    position: 'absolute',
    left: 8,
    top: 8,
    zIndex: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  pillTxt: { color: '#ffffff', fontSize: 12, fontFamily: fonts.bold },
  cuerpo: { flex: 1, padding: 12, alignItems: 'center', gap: 6 },
  nombre: { fontSize: 18, lineHeight: 22.5, minHeight: 45, fontFamily: fonts.semibold, color: '#111827', textAlign: 'center' },
  muni: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  muniTxt: { fontSize: 14, color: '#3ea6c4', fontFamily: fonts.medium },
  actividades: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'nowrap',
    justifyContent: 'center',
    gap: 6,
    minHeight: 28,
    overflow: 'hidden',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  chipTxt: { fontSize: 13, lineHeight: 17, fontFamily: fonts.semibold },
  nota: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  notaTxt: { fontSize: 13, color: '#6b7280', fontFamily: fonts.medium },
  transporte: { marginTop: 'auto', paddingTop: 4 },
});
