// "Abierto ahora": comercios abiertos en este momento, con chips de categoría (lodehoyHoy.js).
import { calcularDistanciaHaversineKm, formato12Horas } from '@findixi/shared';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../../theme/tokens';
import type { ComercioAbierto } from '../api';
import type { Ref } from '../location';
import { tHoy } from '../strings';
import { CarruselConFilas } from './CarruselConFilas';

const BASE = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/galeriacomercios/';
const fotoUrl = (p: string) => (/^https?:\/\//.test(p) ? p : BASE + p.replace(/^\/+/, ''));
const nombreDe = (c: ComercioAbierto) => [c.nombre, c.nombreSucursal].filter(Boolean).join(' · ');
const h12 = (h: string) => String(formato12Horas(h));

type Props = {
  enLugar: ComercioAbierto[];
  categorias: Map<number, any>;
  refUsuario: Ref | null;
  version: string;
};

function Grande({ c }: { c: ComercioAbierto }) {
  const router = useRouter();
  const [fallo, setFallo] = useState(false);
  return (
    <Pressable
      style={styles.grande}
      onPress={() => router.push({ pathname: '/comercio/[id]', params: { id: String(c.id) } } as never)}
    >
      {c.portada && !fallo ? (
        <Image source={{ uri: fotoUrl(c.portada) }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setFallo(true)} />
      ) : null}
      <LinearGradient
        colors={['rgba(2,48,71,0)', 'rgba(2,48,71,0)', 'rgba(2,48,71,0.9)']}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.estado}>
        <View style={styles.punto} />
        <Text style={styles.estadoTxt}>
          {c.cierre ? tHoy('hoy.abiertoCierra', { hora: h12(c.cierre) }) : tHoy('hoy.abiertoAhora')}
        </Text>
      </View>
      <View style={styles.pie}>
        <View style={styles.pieTxt}>
          <Text style={styles.grandeNombre} numberOfLines={1}>
            {nombreDe(c)}
          </Text>
          <Text style={styles.grandeMuni}>{c.municipio || ''}</Text>
        </View>
        <View style={styles.verPerfil}>
          <Text style={styles.verPerfilTxt}>{tHoy('pv.verPerfil')}</Text>
        </View>
      </View>
    </Pressable>
  );
}

function Fila({ c }: { c: ComercioAbierto }) {
  const router = useRouter();
  return (
    <Pressable
      style={styles.fila}
      onPress={() => router.push({ pathname: '/comercio/[id]', params: { id: String(c.id) } } as never)}
    >
      <View style={styles.filaIzq}>
        <Text style={styles.filaNombre} numberOfLines={1}>
          {nombreDe(c)}
        </Text>
        <Text style={styles.filaMuni}>{c.municipio || ''}</Text>
      </View>
      <Text style={styles.filaHasta}>
        {c.cierre ? tHoy('hoy.hasta', { hora: h12(c.cierre) }) : tHoy('hoy.abiertoAhora')}
      </Text>
    </Pressable>
  );
}

export function AbiertoContenido({ enLugar, categorias, refUsuario, version }: Props) {
  const [categoria, setCategoria] = useState<number | null>(null);

  const conteo = useMemo(() => {
    const m = new Map<number, number>();
    enLugar.forEach((c) => c.cats.forEach((id) => m.set(id, (m.get(id) || 0) + 1)));
    return m;
  }, [enLugar]);
  const catIds = useMemo(() => [...conteo.keys()].sort((a, b) => (conteo.get(b) || 0) - (conteo.get(a) || 0)), [conteo]);
  const activa = categoria != null && conteo.has(categoria) ? categoria : null;
  const nombreCat = (id: number) => {
    const c = categorias.get(id);
    return c?.nombre_es || c?.nombre || '';
  };

  const ordenada = useMemo(() => {
    const km = (c: ComercioAbierto) =>
      refUsuario && c.latitud != null && Number.isFinite(c.latitud) && c.longitud != null
        ? calcularDistanciaHaversineKm(refUsuario.lat, refUsuario.lon, c.latitud, c.longitud)
        : null;
    const lista = enLugar
      .filter((c) => activa == null || c.cats.includes(activa))
      .map((c) => ({ c, km: km(c), azar: Math.random() }))
      .sort(
        (a, b) =>
          (refUsuario ? (a.km ?? 1e9) - (b.km ?? 1e9) : 0) ||
          (b.c.portada ? 1 : 0) - (a.c.portada ? 1 : 0) ||
          a.azar - b.azar
      )
      .map((x) => x.c);
    // Las de foto van como tarjeta grande; las demás solo en filas
    return [...lista.filter((c) => c.portada), ...lista.filter((c) => !c.portada)];
  }, [enLugar, activa, refUsuario]);
  const conFoto = ordenada.filter((c) => c.portada).length;

  return (
    <View style={styles.contenido}>
      {catIds.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsWrap}>
          {[null, ...catIds].map((id) => {
            const on = activa === id;
            return (
              <Pressable
                key={id == null ? 'todas' : id}
                onPress={() => setCategoria(id)}
                style={[styles.chip, on ? styles.chipOn : null]}
              >
                <Text style={[styles.chipTxt, on ? styles.chipTxtOn : null]}>
                  {id == null ? tHoy('hoy.todas') : nombreCat(id)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}
      <CarruselConFilas
        key={`${version}-${activa ?? 'todas'}`}
        items={ordenada}
        keyOf={(c) => c.id}
        maxGrandes={Math.max(1, Math.min(8, conFoto))}
        grande={(c) => <Grande c={c} />}
        fila={(c) => <Fila c={c} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: { marginTop: 12 },
  chipsWrap: { marginBottom: 12 },
  chips: { gap: 8, paddingBottom: 4 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    backgroundColor: '#ffffff',
    borderColor: '#dde6ec',
  },
  chipOn: { backgroundColor: '#023047', borderColor: '#023047' },
  chipTxt: { fontSize: 14, fontFamily: fonts.medium, color: '#023047' },
  chipTxtOn: { color: '#ffffff' },
  grande: {
    height: 230,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#023047',
  },
  estado: {
    position: 'absolute',
    left: 12,
    top: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ffffff',
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  punto: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#16a34a' },
  estadoTxt: { color: '#0b6b46', fontSize: 13, fontFamily: fonts.semibold },
  pie: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 14,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 10,
  },
  pieTxt: { flex: 1, minWidth: 0 },
  grandeNombre: { color: '#ffffff', fontSize: 22, lineHeight: 27, fontFamily: fonts.semibold },
  grandeMuni: { color: '#d7e6ee', fontSize: 14, fontFamily: fonts.regular },
  verPerfil: { backgroundColor: '#fb8500', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 10 },
  verPerfilTxt: { color: '#ffffff', fontSize: 14, fontFamily: fonts.semibold },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#e3eaef',
  },
  filaIzq: { flex: 1, minWidth: 0 },
  filaNombre: { fontSize: 16, fontFamily: fonts.semibold, color: '#0f2a3a' },
  filaMuni: { fontSize: 13, color: '#52677a', fontFamily: fonts.regular },
  filaHasta: { fontSize: 13, color: '#0b6b46', fontFamily: fonts.semibold },
});
