// Reportes de la gente en el perfil de un lugar (public/js/reportesLugar.js).
// Aviso si alguien reportó algo en las últimas 24 h + botones "Cerrado / Otro horario / Otro precio".
import { FontAwesome6 } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../theme/tokens';
import { enviarReporteLugar, fetchReportesLugar, yaReportado } from './api';
import { haceCuanto } from './helpers';
import type { ReporteTipo, ReportesLugarData } from './types';

const TIPOS: Array<{ tipo: ReporteTipo; boton: string; corto: string; icono: string; aviso: (n: number) => string }> = [
  {
    tipo: 'cerrado',
    boton: 'Está cerrado',
    corto: 'Cerrado',
    icono: 'door-closed',
    aviso: (n) => `${n === 1 ? '1 persona reportó' : `${n} personas reportaron`} que está cerrado`,
  },
  {
    tipo: 'horario_distinto',
    boton: 'El horario es otro',
    corto: 'Otro horario',
    icono: 'clock',
    aviso: (n) => `${n === 1 ? '1 persona reportó' : `${n} personas reportaron`} que el horario es otro`,
  },
  {
    tipo: 'precio_distinto',
    boton: 'El precio es otro',
    corto: 'Otro precio',
    icono: 'ticket',
    aviso: (n) => `${n === 1 ? '1 persona reportó' : `${n} personas reportaron`} que el precio es otro`,
  },
];

export function useReportesLugar(idLugar: number | null) {
  const [datos, setDatos] = useState<ReportesLugarData>({});
  const refrescar = useCallback(async () => {
    if (!idLugar) return;
    setDatos(await fetchReportesLugar(idLugar));
  }, [idLugar]);
  useEffect(() => {
    void refrescar();
  }, [refrescar]);
  return { datos, refrescar };
}

export function AvisoReportesLugar({ datos }: { datos: ReportesLugarData }) {
  const lista = TIPOS.filter((t) => datos[t.tipo]?.cantidad);
  if (!lista.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {lista.map((t) => {
        const d = datos[t.tipo]!;
        return (
          <View key={t.tipo} style={styles.aviso}>
            <FontAwesome6 name="triangle-exclamation" size={13} color="#92400e" solid style={{ marginTop: 3 }} />
            <View style={{ flex: 1 }}>
              <Text style={styles.avisoTitulo}>{t.aviso(d.cantidad)}</Text>
              <Text style={styles.avisoSub}>{`Último reporte ${haceCuanto(d.ultimo)} · Confirma antes de ir`}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function BotonesReportesLugar({ idLugar, onReportado }: { idLugar: number; onReportado?: () => void }) {
  const [reportados, setReportados] = useState<Partial<Record<ReporteTipo, boolean>>>({});
  const [enviando, setEnviando] = useState<ReporteTipo | null>(null);
  const [mensaje, setMensaje] = useState<{ texto: string; error: boolean } | null>(null);

  useEffect(() => {
    let activo = true;
    void Promise.all(TIPOS.map(async (t) => [t.tipo, await yaReportado(idLugar, t.tipo)] as const)).then((pares) => {
      if (activo) setReportados(Object.fromEntries(pares));
    });
    return () => {
      activo = false;
    };
  }, [idLugar]);

  const reportar = async (tipo: ReporteTipo) => {
    setEnviando(tipo);
    const ok = await enviarReporteLugar(idLugar, tipo);
    setEnviando(null);
    if (ok) {
      setReportados((prev) => ({ ...prev, [tipo]: true }));
      setMensaje({ texto: '¡Gracias! Lo vamos a verificar.', error: false });
      onReportado?.();
    } else {
      setMensaje({ texto: 'No se pudo enviar. Intenta otra vez.', error: true });
    }
  };

  return (
    <View style={styles.botonesWrap}>
      <Text style={styles.botonesTitulo}>¿Fuiste y algo es distinto? Avísanos</Text>
      <View style={styles.fila}>
        {TIPOS.map((t) => {
          const disabled = Boolean(reportados[t.tipo]) || enviando === t.tipo;
          return (
            <Pressable
              key={t.tipo}
              style={[styles.boton, disabled ? { opacity: 0.5 } : null]}
              disabled={disabled}
              onPress={() => void reportar(t.tipo)}
              accessibilityLabel={t.boton}
            >
              <FontAwesome6 name={t.icono} size={12} color="#1e6f86" solid={t.tipo !== 'horario_distinto'} />
              <Text style={styles.botonText} numberOfLines={1}>
                {t.corto}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {mensaje ? <Text style={[styles.mensaje, { color: mensaje.error ? '#dc2626' : '#15803d' }]}>{mensaje.texto}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  aviso: {
    flexDirection: 'row',
    gap: 8,
    borderRadius: 8,
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  avisoTitulo: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: '#92400e',
  },
  avisoSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#b45309',
  },
  botonesWrap: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  botonesTitulo: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: '#4b5563',
    textAlign: 'center',
    marginBottom: 8,
  },
  fila: {
    flexDirection: 'row',
    gap: 6,
  },
  boton: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#d7edf3',
    backgroundColor: '#fff',
    paddingHorizontal: 6,
    paddingVertical: 6,
  },
  botonText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: '#1e6f86',
    flexShrink: 1,
  },
  mensaje: {
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
  },
});
