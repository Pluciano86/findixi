// Hoja del lugar tocado en el mapa (showCommerce de public/js/cercaDeMi.js).
import { formatearTelefonoDisplay, formatearTelefonoHref } from '@findixi/shared';
import { useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getDrivingDistance } from '../../../lib/osrm';
import { fetchBeachWeatherDetail } from '../../playas/api';
import { formatTiempo } from '../../playas/perfilStrings';
import { fonts } from '../../../theme/tokens';
import { PLACEHOLDER_LOGO, PORTADA_NO_DISPONIBLE } from '../api';
import type { CercaLugar } from '../types';

type Props = {
  lugar: CercaLugar;
  usuario: { latitude: number; longitude: number } | null;
  onCerrar: () => void;
  onVerPerfil: () => void;
  onComoLlegar: () => void;
};

function useTiempoViaje(lugar: CercaLugar, usuario: Props['usuario']): string {
  const [texto, setTexto] = useState(
    usuario ? 'Calculando tiempo de viaje…' : 'Activa tu ubicación para ver el tiempo de viaje'
  );
  const uLat = usuario?.latitude;
  const uLon = usuario?.longitude;
  useEffect(() => {
    let activo = true;
    if (uLat == null || uLon == null) {
      setTexto('Activa tu ubicación para ver el tiempo de viaje');
      return;
    }
    setTexto('Calculando tiempo de viaje…');
    getDrivingDistance({ lat: uLat, lng: uLon }, { lat: lugar.latitud, lng: lugar.longitud })
      .then((r) => {
        if (!activo) return;
        setTexto(
          r && Number.isFinite(r.duracion) && Number.isFinite(r.distancia)
            ? `🚗 ${formatTiempo(r.duracion)} · ${(r.distancia / 1000).toFixed(1)} km · estimado`
            : 'Tiempo de viaje no disponible'
        );
      })
      .catch(() => activo && setTexto('Tiempo de viaje no disponible'));
    return () => {
      activo = false;
    };
    // Solo al abrir otro lugar (como en la web, no se recalcula mientras la persona se mueve).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lugar.key]);
  return texto;
}

export function LugarSeleccionado({ lugar, usuario, onCerrar, onVerPerfil, onComoLlegar }: Props) {
  const viaje = useTiempoViaje(lugar, usuario);
  return (
    <View style={styles.hoja}>
      <ScrollView contentContainerStyle={{ padding: 16 }} bounces={false}>
        {lugar.isBeach ? <Playa lugar={lugar} viaje={viaje} /> : <Comercio lugar={lugar} viaje={viaje} />}
        <View style={styles.acciones}>
          {lugar.isBeach || lugar.permitePerfil ? (
            <Pressable onPress={onVerPerfil} style={[styles.accion, styles.accionPrincipal]}>
              <Text style={[styles.accionTexto, { color: '#fff' }]}>{lugar.isBeach ? 'Ver playa' : 'Ver comercio'}</Text>
            </Pressable>
          ) : null}
          {!lugar.isBeach ? (
            <Pressable onPress={onComoLlegar} style={styles.accion}>
              <Text style={styles.accionTexto}>Cómo llegar</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
      <Pressable onPress={onCerrar} style={styles.cerrar} accessibilityLabel="Cerrar comercio" hitSlop={4}>
        <Text style={styles.cerrarTexto}>×</Text>
      </Pressable>
    </View>
  );
}

function Comercio({ lugar, viaje }: { lugar: Extract<CercaLugar, { isBeach: false }>; viaje: string }) {
  const [portadaOculta, setPortadaOculta] = useState(false);
  const [logo, setLogo] = useState(lugar.logo || PLACEHOLDER_LOGO);
  useEffect(() => {
    setPortadaOculta(false);
    setLogo(lugar.logo || PLACEHOLDER_LOGO);
  }, [lugar.key, lugar.logo]);
  const estado =
    lugar.abierto === true ? 'Abierto ahora' : lugar.abierto === false ? 'Cerrado ahora' : 'Consulta el horario en el perfil';
  const telefono = lugar.telefono ? String(formatearTelefonoDisplay(lugar.telefono) || '') : '';
  return (
    <View style={styles.comercio}>
      <View style={{ flex: 28 }}>
        {!portadaOculta ? (
          <Image
            source={{ uri: lugar.portada || PORTADA_NO_DISPONIBLE }}
            style={styles.portada}
            resizeMode="cover"
            onError={() => setPortadaOculta(true)}
          />
        ) : null}
      </View>
      <View style={{ flex: 20 }}>
        <Image source={{ uri: logo }} style={styles.logo} resizeMode="contain" onError={() => setLogo(PLACEHOLDER_LOGO)} />
      </View>
      <View style={styles.comercioInfo}>
        <Text style={styles.comercioNombre}>{lugar.nombre || 'Comercio'}</Text>
        <Text style={styles.detalle}>{lugar.municipio}</Text>
        <Text style={[styles.estado, { color: lugar.abierto === true ? '#378548' : '#6b7280' }]}>{estado}</Text>
        {telefono ? (
          <Pressable
            onPress={() => void Linking.openURL(String(formatearTelefonoHref(lugar.telefono))).catch(() => undefined)}
            style={styles.telefono}
          >
            <Text style={styles.telefonoTexto}>{`☎ ${telefono}`}</Text>
          </Pressable>
        ) : null}
        <Text style={styles.viaje}>{viaje}</Text>
      </View>
    </View>
  );
}

function Playa({ lugar, viaje }: { lugar: Extract<CercaLugar, { isBeach: true }>; viaje: string }) {
  const [clima, setClima] = useState<{ texto: string; icono: string | null }>({
    texto: 'Consultando clima actual…',
    icono: null,
  });
  const [foto, setFoto] = useState(lugar.logo || PLACEHOLDER_LOGO);
  useEffect(() => {
    let activo = true;
    setFoto(lugar.logo || PLACEHOLDER_LOGO);
    setClima({ texto: 'Consultando clima actual…', icono: null });
    fetchBeachWeatherDetail(lugar.latitud, lugar.longitud, 'es')
      .then((w) => {
        if (!activo) return;
        setClima(
          w ? { texto: `${w.temperatura} · ${w.estado}`, icono: w.iconoUrl || null } : { texto: 'Clima no disponible ahora', icono: null }
        );
      })
      .catch(() => activo && setClima({ texto: 'Clima no disponible ahora', icono: null }));
    return () => {
      activo = false;
    };
  }, [lugar.key, lugar.latitud, lugar.longitud, lugar.logo]);

  return (
    <View style={styles.playa}>
      <Image source={{ uri: foto }} style={styles.playaFoto} resizeMode="cover" onError={() => setFoto(PLACEHOLDER_LOGO)} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.playaNombre}>{lugar.nombre || 'Comercio'}</Text>
        <Text style={styles.detallePlaya}>{lugar.municipio}</Text>
        <Text style={styles.clima}>{clima.texto}</Text>
        {clima.icono ? <Image source={{ uri: clima.icono }} style={styles.climaIcono} resizeMode="contain" /> : null}
        <Text style={[styles.viaje, { fontSize: 13 }]}>{viaje}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hoja: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
    zIndex: 600,
    maxHeight: '65%',
    backgroundColor: '#fff',
    borderRadius: 20,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 6 },
    elevation: 14,
  },
  cerrar: { position: 'absolute', right: 8, top: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  cerrarTexto: { fontSize: 28, lineHeight: 32, color: '#111827' },
  comercio: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  portada: { width: '100%', height: 112, borderRadius: 10 },
  logo: { width: '100%', height: 70 },
  comercioInfo: { flex: 52, minWidth: 0, paddingLeft: 8, borderLeftWidth: 1, borderLeftColor: '#e2e8f0' },
  comercioNombre: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 19, color: '#111827', paddingRight: 16 },
  detalle: { fontFamily: fonts.regular, fontSize: 13, color: '#1f2937' },
  estado: { fontFamily: fonts.regular, fontSize: 12 },
  telefono: {
    alignSelf: 'flex-start',
    backgroundColor: '#ef4444',
    borderRadius: 20,
    paddingHorizontal: 7,
    paddingVertical: 5,
    marginTop: 6,
  },
  telefonoTexto: { fontFamily: fonts.regular, fontSize: 12, color: '#fff' },
  viaje: { fontFamily: fonts.regular, fontSize: 11, color: '#64748b', marginTop: 6 },
  acciones: { flexDirection: 'row', gap: 8, marginTop: 12 },
  accion: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
    backgroundColor: '#edf9fd',
  },
  accionPrincipal: { backgroundColor: '#07536a' },
  accionTexto: { fontFamily: fonts.semibold, fontSize: 15, color: '#07536a' },
  playa: { flexDirection: 'row', gap: 14, paddingRight: 12 },
  playaFoto: { width: '38%', height: 112, borderRadius: 12 },
  playaNombre: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 21, color: '#111827', paddingRight: 14 },
  detallePlaya: { fontFamily: fonts.regular, fontSize: 14, color: '#1f2937' },
  clima: { fontFamily: fonts.regular, fontSize: 14, color: '#168f9c', marginTop: 6 },
  climaIcono: { width: 32, height: 32 },
});
