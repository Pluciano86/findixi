// Ficha de la playa (port de public/js/fichaPlaya.js): descripción, cómo llegar, lo esencial,
// consejo local, "Ojo", fuentes y fecha de verificación.
import { FontAwesome6 } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../../theme/tokens';
import { tp } from '../perfilStrings';

const ACENTO = '#3ea6c4';

export type FichaCampos = {
  descripcion?: string | null;
  acceso?: string | null;
  ideal_para?: string | null;
  tipo_agua?: string | null;
  costo?: string | null;
  mejor_momento?: string | null;
  servicios?: string | null;
  consejo_local?: string | null;
  advertencias?: string | null;
};

export type FichaPlayaData = FichaCampos & {
  fuentes?: string | null;
  verificado_en?: string | null;
};

const limpio = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

const MESES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

function formatearFecha(fechaISO: string | null | undefined): string {
  const m = String(fechaISO || '').slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const mes = MESES[Number(m[2]) - 1];
  if (!mes) return '';
  return `${Number(m[3])} de ${mes} de ${m[1]}`;
}

type DatoFicha = { icono: string; regular?: boolean; etiqueta: string; valor: string; ancho?: boolean };

function Dato({ d }: { d: DatoFicha }) {
  return (
    <View style={[styles.dato, d.ancho ? styles.datoAncho : styles.datoMitad]}>
      <FontAwesome6 name={d.icono} solid={!d.regular} size={18} color={ACENTO} style={styles.icono} />
      <View style={styles.flexShrink}>
        <Text style={styles.datoEtiqueta}>{d.etiqueta}</Text>
        <Text style={styles.datoValor}>{d.valor}</Text>
      </View>
    </View>
  );
}

function Aviso({
  icono,
  color,
  fondo,
  borde,
  titulo,
  texto,
}: {
  icono: string;
  color: string;
  fondo: string;
  borde: string;
  titulo: string;
  texto: string;
}) {
  return (
    <View style={[styles.aviso, { backgroundColor: fondo, borderLeftColor: borde }]}>
      <FontAwesome6 name={icono} solid size={18} color={color} style={styles.icono} />
      <View style={styles.flexShrink}>
        <Text style={[styles.avisoTitulo, { color }]}>{titulo}</Text>
        <Text style={styles.avisoTexto}>{texto}</Text>
      </View>
    </View>
  );
}

type Props = {
  playa: FichaPlayaData;
  /** Textos traducidos (si el idioma no es español); si falta alguno se usa el español. */
  textos?: FichaCampos | null;
};

export function FichaPlayaCard({ playa, textos }: Props) {
  const texto = (campo: keyof FichaCampos) => limpio(textos?.[campo] ?? playa[campo]) || limpio(playa[campo]);

  const datos: DatoFicha[] = [
    { icono: 'umbrella-beach', etiqueta: tp('perfilPlaya.descripcion'), valor: texto('descripcion'), ancho: true },
    { icono: 'route', etiqueta: tp('perfilPlaya.acceso'), valor: texto('acceso'), ancho: true },
    { icono: 'heart', etiqueta: tp('perfilPlaya.fichaIdealPara'), valor: texto('ideal_para') },
    { icono: 'water', etiqueta: tp('perfilPlaya.fichaTipoAgua'), valor: texto('tipo_agua') },
    { icono: 'ticket', etiqueta: tp('perfilPlaya.fichaCosto'), valor: texto('costo') },
    { icono: 'clock', regular: true, etiqueta: tp('perfilPlaya.fichaMejorMomento'), valor: texto('mejor_momento') },
    { icono: 'restroom', etiqueta: tp('perfilPlaya.fichaServicios'), valor: texto('servicios'), ancho: true },
  ].filter((d) => d.valor);

  const consejo = texto('consejo_local');
  // La línea automática "[DRNA calidad de agua] ..." se enseña sin los corchetes
  const ojo = texto('advertencias').replace(/\[[^\]]*DRNA[^\]]*\]\s*/g, 'DRNA: ');
  const fuentes = limpio(playa.fuentes);
  const fecha = formatearFecha(playa.verificado_en);

  if (!datos.length && !consejo && !ojo && !fuentes && !fecha) return null;

  // Si quedan en número impar (sin contar los de ancho completo), el último ocupa las dos columnas
  const normales = datos.filter((d) => !d.ancho);
  if (normales.length % 2 === 1) normales[normales.length - 1].ancho = true;

  return (
    <View style={styles.card}>
      {datos.length ? (
        <View style={styles.grid}>
          {datos.map((d) => (
            <Dato key={d.etiqueta} d={d} />
          ))}
        </View>
      ) : null}

      {consejo ? (
        <Aviso
          icono="lightbulb"
          color="#1d7f9c"
          fondo="#e9f7fb"
          borde={ACENTO}
          titulo={tp('perfilPlaya.fichaConsejo')}
          texto={consejo}
        />
      ) : null}

      {ojo ? (
        <Aviso
          icono="triangle-exclamation"
          color="#b45309"
          fondo="#fff6e8"
          borde="#f59e0b"
          titulo={tp('perfilPlaya.fichaOjo')}
          texto={ojo}
        />
      ) : null}

      {fecha || fuentes ? (
        <View style={styles.pie}>
          {fecha ? <Text style={styles.pieFecha}>{tp('perfilPlaya.fichaVerificadoEl', { fecha })}</Text> : null}
          {fuentes ? <Text style={styles.pieTexto}>{`${tp('perfilPlaya.fichaFuentes')}: ${fuentes}`}</Text> : null}
        </View>
      ) : null}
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
  flexShrink: { flexShrink: 1, minWidth: 0 },
  icono: { marginTop: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  dato: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 12,
    backgroundColor: '#f4f9fb',
    borderWidth: 1,
    borderColor: '#d7edf3',
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  datoAncho: { width: '100%' },
  datoMitad: { width: '48.6%' },
  datoEtiqueta: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: ACENTO,
  },
  datoValor: { marginTop: 2, fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: '#1f2937' },
  aviso: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    borderRadius: 12,
    borderLeftWidth: 4,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  avisoTitulo: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 17 },
  avisoTexto: { marginTop: 4, fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: '#1f2937' },
  pie: { paddingTop: 4 },
  pieFecha: { fontFamily: fonts.medium, fontSize: 11, lineHeight: 14, color: '#4b5563' },
  pieTexto: { marginTop: 2, fontFamily: fonts.regular, fontSize: 11, lineHeight: 14, color: '#6b7280' },
});
