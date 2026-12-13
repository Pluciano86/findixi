// "Así está la playa ahora" (port de la parte visual de public/js/estadoPlaya.js).
import { FontAwesome6 } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../../theme/tokens';
import {
  COLORES,
  HORAS_REPORTES,
  TIPOS_REPORTE,
  aguaNoApta,
  cielo,
  enviarReporte,
  evaluarActividades,
  formatoDiaHora,
  formatoHora,
  frasesResumen,
  haceCuanto,
  marcarAviso,
  obtenerEstadoPlaya,
  obtenerReportes,
  yaAviso,
  type Actividad,
  type DatosEstado,
  type EstadoActividad,
  type PlayaEstadoInput,
  type TipoReporte,
  type VeredictoActividad,
} from '../estado';
import { tp } from '../perfilStrings';

const ACENTO = '#3ea6c4';

const ACT_ICONO: Record<Actividad, { fa?: string; emoji?: string }> = {
  nadar: { fa: 'person-swimming' },
  surfear: { fa: 'water' },
  snorkel: { fa: 'mask' },
  kayak: { emoji: '🛶' },
  paddle: { emoji: '🏄‍♂️' },
};

const EST_ESTILO: Record<EstadoActividad, { color: (typeof COLORES)['verde']; icono: string }> = {
  buena: { color: COLORES.verde, icono: 'circle-check' },
  precaucion: { color: COLORES.ambar, icono: 'circle-exclamation' },
  no: { color: COLORES.rojo, icono: 'circle-xmark' },
};

type Props = {
  playa: PlayaEstadoInput;
};

function PuntoEnVivo() {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.4, duration: 1000, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 1000, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={[styles.puntoVivo, { opacity }]} />;
}

function Dato({ icono, etiqueta, valor }: { icono: string; etiqueta: string; valor: string }) {
  return (
    <View style={styles.dato}>
      <FontAwesome6 name={icono} solid size={16} color={ACENTO} />
      <Text style={styles.datoEtiqueta}>{etiqueta}</Text>
      <Text style={styles.datoValor}>{valor}</Text>
    </View>
  );
}

function FilaActividad({ v }: { v: VeredictoActividad }) {
  const est = EST_ESTILO[v.estado];
  const ico = ACT_ICONO[v.act];
  return (
    <View style={[styles.filaAct, { backgroundColor: est.color.fondo, borderColor: `${est.color.borde}55` }]}>
      <View style={styles.filaActIcono}>
        {ico.emoji ? (
          <Text style={styles.filaActEmoji}>{ico.emoji}</Text>
        ) : (
          <FontAwesome6 name={ico.fa} solid size={20} color={est.color.borde} />
        )}
      </View>
      <View style={styles.flex1}>
        <Text style={[styles.filaActTitulo, { color: est.color.texto }]}>
          {`${tp(`estadoPlaya.act.${v.act}`)} · ${tp(`estadoPlaya.est.${v.estado}`)}`}
        </Text>
        <Text style={styles.filaActMotivo}>{tp(`estadoPlaya.${v.motivo}`)}</Text>
      </View>
      <FontAwesome6 name={est.icono} solid size={18} color={est.color.borde} />
    </View>
  );
}

function CajaAviso({
  color,
  icono,
  titulo,
  detalle,
}: {
  color: (typeof COLORES)['rojo'];
  icono: string;
  titulo: string;
  detalle: string;
}) {
  return (
    <View style={[styles.cajaAviso, { backgroundColor: color.fondo, borderLeftColor: color.borde }]}>
      <FontAwesome6 name={icono} solid size={18} color={color.borde} style={styles.cajaAvisoIcono} />
      <View style={styles.flex1}>
        <Text style={[styles.cajaAvisoTitulo, { color: color.texto }]}>{titulo}</Text>
        <Text style={styles.cajaAvisoDetalle}>{detalle}</Text>
      </View>
    </View>
  );
}

function BotonReporte({
  playaId,
  tipo,
  emoji,
  boton,
  onEnviado,
}: {
  playaId: number;
  tipo: TipoReporte;
  emoji: string;
  boton: string;
  onEnviado: () => void;
}) {
  const [hecho, setHecho] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let activo = true;
    void yaAviso(playaId, tipo).then((v) => {
      if (activo) setHecho(v);
    });
    return () => {
      activo = false;
    };
  }, [playaId, tipo]);

  const onPress = useCallback(async () => {
    if (hecho || enviando) return;
    setEnviando(true);
    setError(false);
    try {
      await enviarReporte(playaId, tipo);
      await marcarAviso(playaId, tipo);
      setHecho(true);
      onEnviado();
    } catch {
      setError(true);
    } finally {
      setEnviando(false);
    }
  }, [enviando, hecho, onEnviado, playaId, tipo]);

  return (
    <Pressable
      onPress={() => void onPress()}
      disabled={hecho || enviando}
      accessibilityHint={error ? tp('estadoPlaya.reportes.error') : undefined}
      style={[
        styles.botonReporte,
        hecho ? styles.botonReporteHecho : null,
        error ? { borderColor: COLORES.rojo.borde } : null,
      ]}
    >
      <Text style={styles.botonReporteEmoji}>{hecho ? '✓' : emoji}</Text>
      <Text style={[styles.botonReporteTexto, hecho ? styles.botonReporteTextoHecho : null]}>
        {tp(hecho ? 'estadoPlaya.reportes.gracias' : `estadoPlaya.reportes.${boton}`)}
      </Text>
    </Pressable>
  );
}

export function EstadoPlayaCard({ playa }: Props) {
  const [cargando, setCargando] = useState(true);
  const [datos, setDatos] = useState<DatosEstado | null>(null);

  useEffect(() => {
    let activo = true;
    setCargando(true);
    void obtenerEstadoPlaya(playa)
      .then((d) => {
        if (activo) setDatos(d);
      })
      .catch(() => {
        if (activo) setDatos(null);
      })
      .finally(() => {
        if (activo) setCargando(false);
      });
    return () => {
      activo = false;
    };
    // Solo cuando cambia la playa
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playa.id]);

  const recargarReportes = useCallback(async () => {
    const nuevos = await obtenerReportes([playa.id]);
    setDatos((prev) => (prev ? { ...prev, reportes: nuevos[String(playa.id)] || prev.reportes } : prev));
  }, [playa.id]);

  if (cargando) {
    return (
      <View style={styles.card}>
        <View style={styles.cargandoFila}>
          <ActivityIndicator size="small" color={ACENTO} />
          <Text style={styles.cargandoTexto}>{tp('estadoPlaya.cargando')}</Text>
        </View>
      </View>
    );
  }

  if (!datos) return null;
  const { mar, tiempo, avisos } = datos;
  if (!mar && !tiempo && !avisos.length) return null;

  const hora = formatoHora(tiempo?.hora || mar?.hora);
  const acts = evaluarActividades(playa, datos);
  const frases = frasesResumen(playa, datos);
  const reportes = datos.reportes || {};
  const hayReportes = TIPOS_REPORTE.filter((r) => (reportes[r.tipo]?.cantidad ?? 0) > 0);

  // Datos rápidos (cuadrícula de 3)
  const grid: Array<{ icono: string; etiqueta: string; valor: string }> = [];
  if (mar) {
    const olas = `${Math.max(1, Math.round(mar.pies))} ${tp('estadoPlaya.pies')}`;
    grid.push({
      icono: 'water',
      etiqueta: tp('estadoPlaya.olas'),
      valor: mar.periodo ? `${olas} · ${Math.round(mar.periodo)}s` : olas,
    });
    if (mar.aguaF) grid.push({ icono: 'temperature-half', etiqueta: tp('estadoPlaya.agua'), valor: `${Math.round(mar.aguaF)}°F` });
  }
  if (tiempo) {
    if (Number.isFinite(tiempo.viento)) {
      const r =
        Number.isFinite(tiempo.rafagas) && tiempo.rafagas - tiempo.viento >= 8 ? `–${Math.round(tiempo.rafagas)}` : '';
      grid.push({ icono: 'wind', etiqueta: tp('estadoPlaya.viento'), valor: `${Math.round(tiempo.viento)}${r} mph` });
    }
    if (Number.isFinite(tiempo.probLluviaHoy)) {
      grid.push({ icono: 'umbrella', etiqueta: tp('estadoPlaya.lluvia'), valor: `${Math.round(tiempo.probLluviaHoy)}%` });
    }
    if (tiempo.deDia && Number.isFinite(tiempo.uvMax)) {
      grid.push({ icono: 'sun', etiqueta: tp('estadoPlaya.uv'), valor: String(Math.round(tiempo.uvMax)) });
    }
    const sol = tiempo.deDia ? tiempo.puestaSol : tiempo.salidaSolManana;
    if (sol) {
      grid.push({
        icono: tiempo.deDia ? 'cloud-sun' : 'sun',
        etiqueta: tp(tiempo.deDia ? 'estadoPlaya.puestaSol' : 'estadoPlaya.salidaSol'),
        valor: formatoHora(sol),
      });
    }
  }

  const fuentes: string[] = [];
  if (datos.avisosOk) fuentes.push(tp('estadoPlaya.fuenteNws'));
  if (mar || tiempo) fuentes.push('Open-Meteo');

  const ci = tiempo && Number.isFinite(tiempo.temp) ? cielo(tiempo.code, tiempo.deDia) : null;
  const extra: string[] = [];
  if (tiempo && Number.isFinite(tiempo.temp)) {
    if (Number.isFinite(tiempo.sensacion) && Math.round(tiempo.sensacion) - Math.round(tiempo.temp) >= 3) {
      extra.push(tp('estadoPlaya.sensacion', { temp: Math.round(tiempo.sensacion) }));
    }
    if (Number.isFinite(tiempo.min) && Number.isFinite(tiempo.max)) {
      extra.push(tp('estadoPlaya.minMax', { min: Math.round(tiempo.min), max: Math.round(tiempo.max) }));
    }
  }

  return (
    <View style={styles.card}>
      {/* Encabezado */}
      <View style={styles.cabecera}>
        <Text style={styles.titulo}>{tp('estadoPlaya.titulo')}</Text>
        <View style={styles.enVivo}>
          <PuntoEnVivo />
          <Text style={styles.enVivoTexto}>
            {hora ? `${tp('estadoPlaya.enVivo')} · ${hora}` : tp('estadoPlaya.enVivo')}
          </Text>
        </View>
      </View>

      {/* Tiempo ahora */}
      {tiempo && ci ? (
        <View style={styles.tiempoFila}>
          <FontAwesome6 name={ci.icono} solid size={48} color={tiempo.deDia ? '#f5b301' : '#64748b'} />
          <View style={styles.flexShrink}>
            <Text style={styles.temp}>{`${Math.round(tiempo.temp)}°F`}</Text>
            <Text style={styles.cielo}>{tp(`estadoPlaya.cielo.${ci.clave}`)}</Text>
            {extra.length ? <Text style={styles.extra}>{extra.join(' · ')}</Text> : null}
          </View>
        </View>
      ) : null}

      {/* Calidad del agua (DRNA) */}
      {aguaNoApta(playa) ? (
        <CajaAviso
          color={COLORES.rojo}
          icono="droplet-slash"
          titulo={tp('estadoPlaya.aguaNoApta.titulo')}
          detalle={tp('estadoPlaya.aguaNoApta.detalle')}
        />
      ) : null}

      {/* Avisos oficiales */}
      {avisos.map((a) => {
        const hasta = a.hasta ? formatoDiaHora(a.hasta) : '';
        return (
          <CajaAviso
            key={a.clave}
            color={a.nivel >= 2 ? COLORES.rojo : COLORES.ambar}
            icono="triangle-exclamation"
            titulo={tp(`estadoPlaya.aviso.${a.clave}`)}
            detalle={hasta ? tp('estadoPlaya.avisoFuenteHasta', { hasta }) : tp('estadoPlaya.avisoFuente')}
          />
        );
      })}

      {/* ¿Para qué está buena ahora? */}
      <Text style={[styles.subtitulo, styles.subtituloPt]}>{tp('estadoPlaya.paraQue')}</Text>
      <View style={styles.gap8}>
        {acts.map((v) => (
          <FilaActividad key={v.act} v={v} />
        ))}
      </View>

      {/* Lo que reporta la gente + botones para avisar */}
      <View style={styles.gap8}>
        {hayReportes.length ? (
          <Text style={styles.subtitulo}>{tp('estadoPlaya.reportes.titulo', { horas: HORAS_REPORTES })}</Text>
        ) : null}
        {hayReportes.map((r) => {
          const info = reportes[r.tipo]!;
          const detalle = tp(info.cantidad === 1 ? 'estadoPlaya.reportes.uno' : 'estadoPlaya.reportes.varios', {
            n: info.cantidad,
            hace: haceCuanto(info.ultimo),
          });
          return (
            <View
              key={r.tipo}
              style={[styles.reporteFila, { backgroundColor: COLORES.ambar.fondo, borderLeftColor: COLORES.ambar.borde }]}
            >
              <Text style={styles.reporteEmoji}>{r.emoji}</Text>
              <View style={styles.flexShrink}>
                <Text style={[styles.cajaAvisoTitulo, { color: COLORES.ambar.texto }]}>
                  {tp(`estadoPlaya.reportes.${r.clave}`)}
                </Text>
                <Text style={styles.cajaAvisoDetalle}>{detalle}</Text>
              </View>
            </View>
          );
        })}
        <View style={styles.avisar}>
          <Text style={styles.avisarPregunta}>{tp('estadoPlaya.reportes.pregunta')}</Text>
          <View style={styles.botonesReporte}>
            {TIPOS_REPORTE.map((r) => (
              <BotonReporte
                key={r.tipo}
                playaId={playa.id}
                tipo={r.tipo}
                emoji={r.emoji}
                boton={r.boton}
                onEnviado={() => void recargarReportes()}
              />
            ))}
          </View>
          <Text style={styles.avisarNota}>{tp('estadoPlaya.reportes.nota')}</Text>
        </View>
      </View>

      {/* Resumen en palabras */}
      {frases.length ? <Text style={styles.frases}>{frases.join(' ')}</Text> : null}

      {/* Datos rápidos */}
      {grid.length ? (
        <View style={styles.grid}>
          {grid.map((d) => (
            <Dato key={d.etiqueta} icono={d.icono} etiqueta={d.etiqueta} valor={d.valor} />
          ))}
        </View>
      ) : null}

      {/* Pie: fuentes y aclaración */}
      <View style={styles.pie}>
        <Text style={styles.pieTexto}>{`${tp('estadoPlaya.fuentes')}: ${fuentes.join(', ')}`}</Text>
        <Text style={styles.pieTexto}>{tp('estadoPlaya.aclaracion')}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 2,
  },
  flex1: { flex: 1, minWidth: 0 },
  flexShrink: { flexShrink: 1, minWidth: 0 },
  gap8: { gap: 8 },
  cargandoFila: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  cargandoTexto: { fontFamily: fonts.regular, fontSize: 14, color: '#6b7280' },
  cabecera: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titulo: { flexShrink: 1, fontFamily: fonts.semibold, fontSize: 18, lineHeight: 22, color: '#1f2937' },
  enVivo: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  puntoVivo: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22a052' },
  enVivoTexto: { fontFamily: fonts.semibold, fontSize: 11, color: '#22a052' },
  tiempoFila: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  temp: { fontFamily: fonts.light, fontSize: 36, lineHeight: 40, color: '#111827' },
  cielo: { fontFamily: fonts.semibold, fontSize: 14, color: '#374151', marginTop: 4 },
  extra: { fontFamily: fonts.regular, fontSize: 12, color: '#6b7280' },
  cajaAviso: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 12,
    borderLeftWidth: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  cajaAvisoIcono: { marginTop: 2 },
  cajaAvisoTitulo: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 17 },
  cajaAvisoDetalle: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: '#374151', marginTop: 2 },
  subtitulo: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: '#6b7280',
  },
  subtituloPt: { paddingTop: 4 },
  filaAct: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  filaActIcono: { width: 24, alignItems: 'center' },
  filaActEmoji: { fontSize: 20, lineHeight: 24 },
  filaActTitulo: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 17 },
  filaActMotivo: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16, color: '#374151' },
  reporteFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    borderLeftWidth: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  reporteEmoji: { fontSize: 20 },
  avisar: {
    borderRadius: 12,
    backgroundColor: '#f4f9fb',
    borderWidth: 1,
    borderColor: '#d7edf3',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  avisarPregunta: { fontFamily: fonts.medium, fontSize: 14, color: '#374151' },
  botonesReporte: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  botonReporte: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#d7edf3',
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  botonReporteHecho: { backgroundColor: '#ecf8ef', borderColor: '#22a05266' },
  botonReporteEmoji: { fontSize: 14 },
  botonReporteTexto: { fontFamily: fonts.semibold, fontSize: 14, color: '#1e6f86' },
  botonReporteTextoHecho: { color: '#166534' },
  avisarNota: { fontFamily: fonts.regular, fontSize: 11, color: '#6b7280' },
  frases: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: '#1f2937' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  dato: {
    width: '31.5%',
    flexGrow: 0,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: '#f4f9fb',
    borderWidth: 1,
    borderColor: '#d7edf3',
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  datoEtiqueta: {
    marginTop: 4,
    fontFamily: fonts.semibold,
    fontSize: 10,
    lineHeight: 12,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: ACENTO,
    textAlign: 'center',
  },
  datoValor: { fontFamily: fonts.medium, fontSize: 14, lineHeight: 18, color: '#1f2937', textAlign: 'center' },
  pie: { borderTopWidth: 1, borderTopColor: '#f3f4f6', paddingTop: 8, gap: 4 },
  pieTexto: { fontFamily: fonts.regular, fontSize: 11, lineHeight: 14, color: '#6b7280' },
});
