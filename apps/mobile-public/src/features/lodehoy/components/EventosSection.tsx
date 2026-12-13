// "Pa' hoy": eventos de hoy en carrusel y los próximos días en filas (lodehoyHoy.js).
import { FontAwesome6 } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../../theme/tokens';
import type { EventoHoy } from '../api';
import { diaCorto, diaLargo, fechaISO, numeroDia } from '../prTime';
import { tHoy } from '../strings';
import { CarruselConFilas } from './CarruselConFilas';

// toHorizontalEventImage() de shared/eventoImage.js
export function toHorizontalEventImage(url: string): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return '';
  const q = trimmed.search(/[?#]/);
  const base = q >= 0 ? trimmed.slice(0, q) : trimmed;
  const suffix = q >= 0 ? trimmed.slice(q) : '';
  const normalized = base
    .replace(/\/(?:xs|s|m)_poster\.(?:jpg|jpeg|png|webp)$/i, '/m_banner.jpg')
    .replace(/_poster\.(jpg|jpeg|png|webp)$/i, '_banner.jpg');
  return `${normalized}${suffix}`;
}

function etiquetaDia(fecha: string): string {
  if (fecha === fechaISO(0)) return tHoy('hoy.hoy');
  if (fecha === fechaISO(1)) return tHoy('hoy.manana');
  return diaLargo(fecha);
}

type CommonProps = {
  guardados: Set<number>;
  onToggleGuardado: (e: EventoHoy) => void;
};

function abrirEvento(router: ReturnType<typeof useRouter>, id: number) {
  router.push({ pathname: '/evento/[id]', params: { id: String(id) } } as never);
}

function CajaFecha({ fecha }: { fecha: string }) {
  return (
    <View style={styles.caja}>
      <Text style={styles.cajaDia}>{diaCorto(fecha).toUpperCase()}</Text>
      <Text style={styles.cajaNum}>{String(numeroDia(fecha))}</Text>
    </View>
  );
}

export function FilaEvento({ e }: { e: EventoHoy }) {
  const router = useRouter();
  const [fallo, setFallo] = useState(false);
  const det = [etiquetaDia(e.fecha), e.hora, e.municipio].filter(Boolean).join(' · ');
  return (
    <Pressable style={styles.fila} onPress={() => abrirEvento(router, e.id)}>
      {e.imagen && !fallo ? (
        <Image source={{ uri: e.imagen }} style={styles.filaImg} resizeMode="cover" onError={() => setFallo(true)} />
      ) : (
        <CajaFecha fecha={e.fecha} />
      )}
      <View style={styles.filaTxt}>
        <Text style={styles.filaNombre} numberOfLines={1}>
          {e.nombre}
        </Text>
        <Text style={styles.filaDet} numberOfLines={1}>
          {det.charAt(0).toUpperCase() + det.slice(1)}
        </Text>
      </View>
    </Pressable>
  );
}

function TarjetaEventoGrande({ e, guardados, onToggleGuardado }: { e: EventoHoy } & CommonProps) {
  const router = useRouter();
  const [fallo, setFallo] = useState(false);
  const url = e.imagen ? toHorizontalEventImage(e.imagen) || e.imagen : '';
  const conImagen = Boolean(url) && !fallo;
  const guardado = guardados.has(e.id);
  return (
    <View style={styles.grande}>
      <Pressable onPress={() => abrirEvento(router, e.id)}>
        {conImagen ? (
          <View style={styles.marco}>
            <Image source={{ uri: url }} style={StyleSheet.absoluteFill} resizeMode="cover" blurRadius={16} />
            <Image source={{ uri: url }} style={StyleSheet.absoluteFill} resizeMode="contain" onError={() => setFallo(true)} />
            <View style={styles.badge}>
              <Text style={styles.badgeTxt}>{tHoy('hoy.hoyBadge')}</Text>
              {e.hora ? <Text style={[styles.badgeTxt, styles.badgeHora]}>{e.hora}</Text> : null}
            </View>
          </View>
        ) : (
          <View style={styles.sinMarco} />
        )}
      </Pressable>
      <Pressable
        style={styles.corazon}
        accessibilityRole="button"
        accessibilityLabel={guardado ? 'Quitar de mi agenda' : 'Guardar en mi agenda'}
        onPress={() => onToggleGuardado(e)}
      >
        <FontAwesome6 name="heart" iconStyle={guardado ? 'solid' : 'regular'} size={18} color={guardado ? '#e11d48' : '#023047'} />
      </Pressable>
      <View style={styles.cuerpo}>
        {!conImagen ? (
          <Text style={styles.cuerpoHoy}>{[tHoy('hoy.hoyBadge'), e.hora].filter(Boolean).join(' · ').toUpperCase()}</Text>
        ) : null}
        <Text style={styles.nombre}>{e.nombre}</Text>
        <Text style={styles.donde}>{[e.lugar, e.municipio].filter(Boolean).join(' · ')}</Text>
        <View style={styles.botones}>
          {e.boletos ? (
            <Pressable style={[styles.boton, styles.botonBoletos]} onPress={() => void Linking.openURL(e.boletos as string)}>
              <Text style={styles.botonBoletosTxt}>{tHoy('pv.boletos')}</Text>
            </Pressable>
          ) : null}
          <Pressable style={[styles.boton, styles.botonVer]} onPress={() => abrirEvento(router, e.id)}>
            <Text style={styles.botonVerTxt}>{tHoy('hoy.verEvento')}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

type SectionProps = CommonProps & {
  hoy: EventoHoy[];
  luego: EventoHoy[];
  lugarNombre: string | null;
  version: string;
};

export function EventosContenido({ hoy, luego, lugarNombre, version, guardados, onToggleGuardado }: SectionProps) {
  const proximos = luego.slice(0, hoy.length >= 4 ? 2 : 4);
  const titulo = proximos.every((e) => e.fecha === fechaISO(1)) ? tHoy('hoy.yManana') : tHoy('hoy.proximos');
  return (
    <View style={styles.contenido}>
      {hoy.length ? (
        <CarruselConFilas
          key={version}
          items={hoy}
          keyOf={(e) => e.id}
          grande={(e) => <TarjetaEventoGrande e={e} guardados={guardados} onToggleGuardado={onToggleGuardado} />}
          fila={(e) => <FilaEvento e={e} />}
        />
      ) : (
        <Text style={styles.vacio}>
          {lugarNombre ? tHoy('hoy.sinEventosHoyEn', { lugar: lugarNombre }) : tHoy('hoy.sinEventosHoy')}
        </Text>
      )}
      {proximos.length ? (
        <>
          <Text style={styles.proximosTitulo}>{titulo.toUpperCase()}</Text>
          <View style={styles.proximosLista}>
            {proximos.map((e) => (
              <FilaEvento key={e.id} e={e} />
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  contenido: { marginTop: 12 },
  vacio: { marginTop: 8, fontSize: 14, color: '#52677a', fontFamily: fonts.regular },
  proximosTitulo: {
    marginTop: 20,
    marginBottom: 8,
    fontSize: 13,
    letterSpacing: 1.2,
    color: '#52677a',
    fontFamily: fonts.medium,
  },
  proximosLista: { flexDirection: 'column', gap: 10 },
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
  filaImg: { width: 84, height: 60, borderRadius: 12 },
  filaTxt: { flex: 1, minWidth: 0 },
  filaNombre: { fontSize: 16, lineHeight: 20, fontFamily: fonts.semibold, color: '#0f2a3a' },
  filaDet: { fontSize: 13, color: '#52677a', fontFamily: fonts.regular },
  caja: {
    width: 84,
    height: 60,
    borderRadius: 12,
    backgroundColor: '#ffe8d1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cajaDia: { fontSize: 12, lineHeight: 15, color: '#c2570c', fontFamily: fonts.semibold },
  cajaNum: { fontSize: 20, lineHeight: 24, color: '#c2570c', fontFamily: fonts.semibold },
  grande: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#023047',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 3,
  },
  marco: { width: '100%', aspectRatio: 7 / 4, backgroundColor: '#e5e7eb', overflow: 'hidden' },
  sinMarco: { height: 0 },
  badge: {
    position: 'absolute',
    left: 12,
    top: 12,
    backgroundColor: '#023047',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
  },
  badgeTxt: { color: '#ffffff', fontSize: 13, lineHeight: 16, fontFamily: fonts.semibold, textAlign: 'center' },
  badgeHora: { fontSize: 18, lineHeight: 22 },
  corazon: {
    position: 'absolute',
    right: 12,
    top: 12,
    zIndex: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  cuerpo: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 },
  cuerpoHoy: { fontSize: 13, color: '#c2570c', fontFamily: fonts.semibold, paddingRight: 44 },
  nombre: { fontSize: 20, lineHeight: 25, fontFamily: fonts.semibold, color: '#0f2a3a' },
  donde: { marginTop: 4, fontSize: 14, color: '#52677a', fontFamily: fonts.regular },
  botones: { flexDirection: 'row', gap: 8, marginTop: 12 },
  boton: { flex: 1, alignItems: 'center', borderRadius: 999, paddingVertical: 11 },
  botonBoletos: { backgroundColor: '#fb8500' },
  botonBoletosTxt: { color: '#ffffff', fontSize: 15, fontFamily: fonts.semibold },
  botonVer: { backgroundColor: '#eef3f6' },
  botonVerTxt: { color: '#023047', fontSize: 15, fontFamily: fonts.medium },
});
