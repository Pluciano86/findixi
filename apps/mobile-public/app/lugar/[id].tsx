// Perfil de lugar de interés — port de public/perfilLugar.html + public/js/perfilLugar.js
// (galeriaLugar.js, horariosLugar.js, reportesLugar.js, cercanosComida.js, lugaresCercanos.js, playasCercanas.js).
import { FontAwesome, FontAwesome6 } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PublicAppChrome } from '../../src/components/layout/PublicAppChrome';
import {
  fetchCategoriasLugar,
  fetchGaleriaLugar,
  fetchHorariosLugar,
  fetchIsFavoritoLugar,
  fetchLugarById,
  toggleFavoritoLugar,
  traducirTextoAlEspanol,
} from '../../src/features/lugares/api';
import { CercanosComidaRail, LugaresCercanosRail, PlayasCercanasRail } from '../../src/features/lugares/CercanosRails';
import { FotoCarrusel } from '../../src/features/lugares/FotoCarrusel';
import {
  calcularAdmisionLugar,
  calcularFuenteLugar,
  calcularHorarioLugar,
  COLORES_ESTADO,
  dinero,
  formatTiempoMinutos,
  GOOGLE_MAPS_ICON,
  PLACEHOLDER_LUGAR,
  toFiniteNumber,
  WAZE_ICON,
} from '../../src/features/lugares/helpers';
import {
  type CercanoComida,
  type CercanoLugar,
  type CercanoPlaya,
  fetchCercanosComida,
  fetchLugaresCercanos,
  fetchPlayasCercanas,
  minutosEnCarro,
} from '../../src/features/lugares/nearby';
import { AvisoReportesLugar, BotonesReportesLugar, useReportesLugar } from '../../src/features/lugares/ReportesLugar';
import { SugerenciaLugarModal } from '../../src/features/lugares/SugerenciaLugarModal';
import type { FotoLugar, HorarioLugarRow, LugarDetail } from '../../src/features/lugares/types';
import { openExternalUrl } from '../../src/lib/external-link';
import { requestUserLocation } from '../../src/lib/location';
import { supabase } from '../../src/lib/supabase';
import { fonts } from '../../src/theme/tokens';

const AZUL = '#3ea6c4';
const AZUL_FONDO = '#f4f9fb';
const AZUL_BORDE = '#d7edf3';

function parseId(value: string | string[] | undefined): number {
  if (Array.isArray(value)) return Number(value[0] ?? 0);
  return Number(value ?? 0);
}

export default function LugarProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const id = parseId(params.id);

  const [lugar, setLugar] = useState<LugarDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [categoriaLinea, setCategoriaLinea] = useState('');
  const [horarios, setHorarios] = useState<HorarioLugarRow[] | null>(null);
  const [fotos, setFotos] = useState<FotoLugar[] | null>(null);
  const [descripcion, setDescripcion] = useState<string | null>(null);
  const [tiempoTexto, setTiempoTexto] = useState('');
  const [esFavorito, setEsFavorito] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [sugerenciaVisible, setSugerenciaVisible] = useState(false);
  const [cercanosComida, setCercanosComida] = useState<CercanoComida[]>([]);
  const [cercanosLugares, setCercanosLugares] = useState<CercanoLugar[]>([]);
  const [cercanosPlayas, setCercanosPlayas] = useState<CercanoPlaya[]>([]);

  const { datos: reportes, refrescar: refrescarReportes } = useReportesLugar(lugar?.id ?? null);

  const cargar = useCallback(async () => {
    if (!Number.isFinite(id) || id <= 0) {
      setError('No se recibió un ID de lugar.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await fetchLugarById(id);
      if (!data) {
        setError('No se pudo cargar la información de este lugar.');
        setLugar(null);
        return;
      }
      setLugar(data);
      setDescripcion(null);
      setFotos(null);
      setHorarios(null);
      setTiempoTexto('');

      const credito = String(data.imagen_credito || '').trim();
      const fuenteImg = String(data.imagen_fuente || '').trim();
      const [cats, filas, galeria, desc] = await Promise.all([
        fetchCategoriasLugar(data.id),
        fetchHorariosLugar(data.id),
        fetchGaleriaLugar(data.id, data.imagen, {
          credito: credito ? (/^foto:/i.test(credito) ? credito : `Foto: ${credito}`) : '',
          enlace: /^https?:\/\//i.test(fuenteImg) ? fuenteImg : '',
        }),
        traducirTextoAlEspanol(data.descripcion),
      ]);
      const categorias = [...new Set([data.categoria_principal, ...cats].map((c) => String(c || '').trim()).filter(Boolean))];
      // "Categoría – Municipio", como "Guánica – Costa Sur" en playas
      setCategoriaLinea([categorias[0], data.municipio].map((v) => String(v || '').trim()).filter(Boolean).join(' – '));
      setHorarios(filas);
      setFotos(galeria);
      setDescripcion(desc);
    } catch (e) {
      console.error('[mobile-public] Error general cargando el perfil del lugar:', e);
      setError('Tuvimos un inconveniente obteniendo la información del lugar.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const lat = toFiniteNumber(lugar?.latitud);
  const lon = toFiniteNumber(lugar?.longitud);
  const tieneCoordenadas = lat !== null && lon !== null;

  // Tiempo en carro desde la persona
  useEffect(() => {
    if (!lugar) return;
    let activo = true;
    void (async () => {
      const ubicacion = await requestUserLocation().catch(() => null);
      if (!activo) return;
      if (!ubicacion || lat === null || lon === null) {
        setTiempoTexto('Distancia no disponible');
        return;
      }
      const minutos = await minutosEnCarro({ lat: ubicacion.latitude, lon: ubicacion.longitude }, lat, lon);
      if (!activo) return;
      setTiempoTexto(minutos ? formatTiempoMinutos(minutos) : 'Distancia no disponible');
    })();
    return () => {
      activo = false;
    };
  }, [lat, lon, lugar]);

  // Favorito
  useEffect(() => {
    if (!lugar) return;
    let activo = true;
    void supabase.auth.getUser().then(async ({ data }) => {
      const userId = data.user?.id;
      if (!userId) return;
      const fav = await fetchIsFavoritoLugar(lugar.id, userId);
      if (activo) setEsFavorito(fav);
    });
    return () => {
      activo = false;
    };
  }, [lugar]);

  // Cercanos (origen = el lugar)
  useEffect(() => {
    if (!lugar || lat === null || lon === null) return;
    let activo = true;
    const origen = { id: lugar.id, nombre: lugar.nombre || '', municipio: lugar.municipio || '', latitud: lat, longitud: lon };
    void fetchCercanosComida(origen).then((r) => activo && setCercanosComida(r)).catch(() => undefined);
    void fetchPlayasCercanas(origen).then((r) => activo && setCercanosPlayas(r)).catch(() => undefined);
    void fetchLugaresCercanos(origen).then((r) => activo && setCercanosLugares(r)).catch(() => undefined);
    return () => {
      activo = false;
    };
  }, [lat, lon, lugar]);

  const onFavorito = useCallback(async () => {
    if (!lugar || favBusy) return;
    setFavBusy(true);
    try {
      const { data } = await supabase.auth.getUser();
      const userId = data.user?.id;
      if (!userId) {
        router.push(`/login?redirect=/lugar/${lugar.id}`);
        return;
      }
      const next = await toggleFavoritoLugar(lugar.id, userId, esFavorito);
      if (next === null) {
        if (!esFavorito) Alert.alert('Favoritos', 'Hubo un problema al añadir este lugar a favoritos.');
        return;
      }
      setEsFavorito(next);
    } finally {
      setFavBusy(false);
    }
  }, [esFavorito, favBusy, lugar, router]);

  const admision = useMemo(() => (lugar ? calcularAdmisionLugar(lugar) : null), [lugar]);
  const horario = useMemo(() => (lugar && horarios ? calcularHorarioLugar(lugar, horarios) : null), [horarios, lugar]);
  const fuente = useMemo(() => (lugar ? calcularFuenteLugar(lugar) : null), [lugar]);

  if (loading && !lugar) {
    return (
      <PublicAppChrome>
        {({ contentPaddingStyle }) => (
          <View style={[styles.stateWrap, contentPaddingStyle]}>
            <ActivityIndicator size="small" color={AZUL} />
          </View>
        )}
      </PublicAppChrome>
    );
  }

  if (error || !lugar) {
    return (
      <PublicAppChrome>
        {({ contentPaddingStyle }) => (
          <View style={[styles.stateWrap, contentPaddingStyle]}>
            <Text style={styles.stateError}>{error || 'No se pudo cargar la información de este lugar.'}</Text>
            <Pressable style={styles.retry} onPress={() => void cargar()}>
              <Text style={styles.retryText}>Reintentar</Text>
            </Pressable>
          </View>
        )}
      </PublicAppChrome>
    );
  }

  const nombre = lugar.nombre || 'Lugar sin nombre';
  const mapsUrl = tieneCoordenadas ? `https://www.google.com/maps?q=${lat},${lon}` : null;
  const wazeUrl = tieneCoordenadas ? `https://waze.com/ul?ll=${lat},${lon}&navigate=yes` : null;

  // Estado de hoy ("Abierto ahora" / "Cerrado ahora" / …); si el lugar no está activo, "No disponible temporalmente".
  const colorHoy = horario ? COLORES_ESTADO[horario.color] : COLORES_ESTADO.gray;
  const noActivo = !lugar.activo;
  const descripcionTexto = (descripcion || '').trim();

  return (
    <PublicAppChrome>
      {({ onScroll, scrollEventThrottle, contentPaddingStyle }) => (
        <ScrollView style={styles.screen} contentContainerStyle={contentPaddingStyle} onScroll={onScroll} scrollEventThrottle={scrollEventThrottle}>
          {/* Galería */}
          {fotos && fotos.length ? (
            <FotoCarrusel fotos={fotos} titulo={nombre} height={288} abajo={42} />
          ) : (
            <View style={styles.galeriaVacia}>
              {fotos ? <Image source={{ uri: PLACEHOLDER_LUGAR }} style={styles.fill} resizeMode="cover" accessibilityLabel="Imagen no disponible" /> : null}
            </View>
          )}

          {/* Encabezado: nombre, ubicación y cómo ir */}
          <View style={styles.headerOuter}>
            <View style={styles.headerCard}>
              <Pressable style={styles.favBtn} onPress={() => void onFavorito()} accessibilityLabel={esFavorito ? 'En favoritos' : 'Añadir a favoritos'}>
                <FontAwesome name={esFavorito ? 'heart' : 'heart-o'} size={20} color={esFavorito ? '#ef4444' : '#555'} />
              </Pressable>
              <View style={{ paddingHorizontal: 40 }}>
                <Text style={styles.nombre}>{nombre}</Text>
                {categoriaLinea ? <Text style={styles.categoria}>{categoriaLinea}</Text> : null}
              </View>
              <View style={styles.direccionRow}>
                <FontAwesome name="map-pin" size={16} color={AZUL} />
                <Text style={styles.direccion}>{lugar.direccion?.trim() || 'Dirección no disponible'}</Text>
              </View>
              {tiempoTexto ? (
                <View style={styles.tiempoRow}>
                  <FontAwesome name="car" size={15} color="#9c9c9c" />
                  <Text style={styles.tiempo}>{tiempoTexto}</Text>
                </View>
              ) : null}
              <View style={styles.mapsRow}>
                <Pressable disabled={!mapsUrl} onPress={() => void openExternalUrl(mapsUrl)} style={styles.mapBtn} accessibilityLabel="Google Maps">
                  <Image source={{ uri: GOOGLE_MAPS_ICON }} style={styles.mapImg} />
                </Pressable>
                <Pressable disabled={!wazeUrl} onPress={() => void openExternalUrl(wazeUrl)} style={styles.mapBtn} accessibilityLabel="Waze">
                  <Image source={{ uri: WAZE_ICON }} style={styles.mapImg} />
                </Pressable>
              </View>
            </View>
          </View>

          <View style={styles.sectionPad}>
            {/* Para tu visita */}
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Para tu visita</Text>

              <AvisoReportesLugar datos={reportes} />

              <View style={styles.tilesRow}>
                <View style={styles.tile}>
                  <Text style={styles.tileLabel}>HOY</Text>
                  <View style={styles.tileBody}>
                    <FontAwesome6 name="clock" size={24} color={noActivo ? '#ef4444' : colorHoy.icono} />
                    {noActivo ? (
                      <Text style={styles.noDisponible}>No disponible temporalmente</Text>
                    ) : horario ? (
                      <Text style={[styles.tileGrande, { color: colorHoy.texto }]}>{horario.titulo}</Text>
                    ) : (
                      <ActivityIndicator size="small" color="#9ca3af" />
                    )}
                  </View>
                  {horario?.detalle ? <Text style={styles.tileNota}>{horario.detalle}</Text> : null}
                </View>
                <View style={styles.tile}>
                  <Text style={styles.tileLabel}>PRECIO</Text>
                  <View style={styles.tileBody}>
                    <FontAwesome6 name="ticket" size={24} color={AZUL} solid />
                    <Text style={[styles.tileGrande, { color: admision?.color || '#6b7280' }]}>{admision?.grande}</Text>
                  </View>
                  {admision?.nota ? <Text style={styles.tileNota}>{admision.nota}</Text> : null}
                </View>
              </View>

              {horario?.mostrarSemana ? (
                <View style={styles.bloque}>
                  <Text style={styles.bloqueTitulo}>HORARIO DE LA SEMANA</Text>
                  {horario.dias.map((d) => {
                    if (d.esHoy) {
                      const c = COLORES_ESTADO[horario.color];
                      return (
                        <View key={d.dia} style={[styles.hoyRow, { backgroundColor: c.fondo, borderColor: c.borde }]}>
                          <View style={styles.diaRow}>
                            <View style={styles.hoyNombreWrap}>
                              <Text style={[styles.diaHoy, { color: c.fuerte }]}>{d.nombre}</Text>
                              <View style={[styles.hoyPill, { backgroundColor: c.pill }]}>
                                <Text style={styles.hoyPillText}>HOY</Text>
                              </View>
                            </View>
                            <View>
                              {d.lineas.map((l) => (
                                <Text key={l} style={[styles.diaHoy, styles.right, { color: c.fuerte }]}>
                                  {l}
                                </Text>
                              ))}
                            </View>
                          </View>
                          <View style={styles.hoyEstadoRow}>
                            <View style={[styles.punto, { backgroundColor: c.punto }]} />
                            <Text style={[styles.hoyEstado, { color: c.texto }]}>{horario.hoyEstadoTexto}</Text>
                          </View>
                        </View>
                      );
                    }
                    return (
                      <View key={d.dia} style={[styles.diaRow, styles.diaRowNormal]}>
                        <Text style={styles.diaNombre}>{d.nombre}</Text>
                        <View>
                          {d.lineas.map((l) => (
                            <Text key={l} style={[styles.diaNombre, styles.right, d.vacio ? { color: '#9ca3af' } : null]}>
                              {l}
                            </Text>
                          ))}
                        </View>
                      </View>
                    );
                  })}
                  {horario.sinConfirmar ? <Text style={styles.sinConfirmar}>Horario sin confirmar · Confirma antes de ir</Text> : null}
                </View>
              ) : null}

              {admision && admision.precios.length > 1 ? (
                <View style={styles.bloque}>
                  <Text style={styles.bloqueTitulo}>PRECIOS</Text>
                  {admision.precios.map((p, i) => (
                    <View key={`${p.etiqueta}-${i}`} style={[styles.diaRow, styles.diaRowNormal, i === admision.precios.length - 1 ? { borderBottomWidth: 0 } : null]}>
                      <Text style={styles.diaNombre}>{p.etiqueta || 'Entrada'}</Text>
                      <Text style={styles.precioMonto}>{dinero(p.monto)}</Text>
                    </View>
                  ))}
                  {admision.sinConfirmar ? <Text style={styles.sinConfirmar}>Precios sin confirmar · Confirma antes de ir</Text> : null}
                </View>
              ) : null}

              <BotonesReportesLugar idLugar={lugar.id} onReportado={() => void refrescarReportes()} />
            </View>

            {/* Ficha: descripción y de dónde sale la información */}
            <View style={styles.card}>
              <View style={styles.descBox}>
                <FontAwesome6 name="circle-info" size={18} color={AZUL} solid style={{ marginTop: 2 }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.bloqueTituloLeft}>DESCRIPCIÓN</Text>
                  {descripcion === null ? (
                    <ActivityIndicator size="small" color="#9ca3af" style={{ alignSelf: 'flex-start', marginTop: 4 }} />
                  ) : (
                    <Text style={[styles.descText, !descripcionTexto ? { color: '#6b7280' } : null]}>{descripcionTexto || 'Descripción no disponible.'}</Text>
                  )}
                </View>
              </View>

              <View style={styles.ojoBox}>
                <FontAwesome6 name="triangle-exclamation" size={18} color="#b45309" solid style={{ marginTop: 2 }} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.ojoTitulo}>Ojo</Text>
                  <Text style={styles.ojoText}>Horarios, precios y acceso pueden cambiar. Confirma antes de ir.</Text>
                </View>
              </View>

              {fuente ? (
                <View style={{ gap: 2, paddingTop: 4 }}>
                  <Text style={styles.verificacion}>{fuente.verificacion}</Text>
                  <Text style={styles.fuenteText}>
                    {fuente.prefijo}
                    {fuente.fuenteUrl ? (
                      <>
                        {': '}
                        <Text style={styles.link} onPress={() => void openExternalUrl(fuente.fuenteUrl)}>
                          {fuente.fuenteLinkText}
                        </Text>
                      </>
                    ) : null}
                    {fuente.fechaConsulta ? ` · consultada ${fuente.fechaConsulta}` : ''}
                  </Text>
                  {fuente.creditoImagen || fuente.imagenFuenteUrl || fuente.imagenFuenteTexto ? (
                    <Text style={styles.fuenteText}>
                      {fuente.creditoImagen ? `Crédito de imagen: ${fuente.creditoImagen}` : ''}
                      {fuente.imagenFuenteUrl ? (
                        <>
                          {fuente.creditoImagen ? ' · ' : ''}
                          <Text style={styles.link} onPress={() => void openExternalUrl(fuente.imagenFuenteUrl)}>
                            Ver fuente de la imagen
                          </Text>
                        </>
                      ) : null}
                      {fuente.imagenFuenteTexto}
                    </Text>
                  ) : null}
                </View>
              ) : null}

              <Pressable style={styles.sugerirBtn} onPress={() => setSugerenciaVisible(true)}>
                <FontAwesome6 name="pen-to-square" size={14} color="#1e6f86" />
                <Text style={styles.sugerirText}>Sugerir un cambio</Text>
              </Pressable>
            </View>
          </View>

          <CercanosComidaRail titulo="Lugares para Comer a menos de 10 minutos de" nombre={lugar.nombre || ''} items={cercanosComida} />
          <LugaresCercanosRail titulo="Otros lugares de interés cerca de" nombre={lugar.nombre || ''} items={cercanosLugares} />
          <PlayasCercanasRail titulo="Playas a menos de 45 minutos de" nombre={lugar.nombre || ''} items={cercanosPlayas} />

          <View style={{ height: 32 }} />

          <SugerenciaLugarModal visible={sugerenciaVisible} lugar={lugar} onClose={() => setSugerenciaVisible(false)} />
        </ScrollView>
      )}
    </PublicAppChrome>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  stateWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#fff',
  },
  stateError: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: '#dc2626',
    textAlign: 'center',
    marginHorizontal: 16,
  },
  retry: {
    marginTop: 8,
    borderRadius: 999,
    backgroundColor: '#023047',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  retryText: {
    color: '#fff',
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  galeriaVacia: {
    width: '100%',
    height: 288,
    backgroundColor: '#e5e7eb',
  },
  headerOuter: {
    paddingHorizontal: 16,
    marginTop: -32,
    zIndex: 10,
  },
  headerCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    alignItems: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.12,
    shadowRadius: 15,
    elevation: 8,
  },
  favBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 9 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
  },
  nombre: {
    fontFamily: fonts.bold,
    fontSize: 24,
    lineHeight: 28,
    color: '#111827',
    textAlign: 'center',
  },
  categoria: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: '#4b5563',
    textAlign: 'center',
    marginTop: 4,
  },
  direccionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 8,
  },
  direccion: {
    fontFamily: fonts.medium,
    fontSize: 16,
    lineHeight: 21,
    color: AZUL,
    textAlign: 'center',
    flexShrink: 1,
  },
  tiempoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tiempo: {
    fontFamily: fonts.medium,
    fontSize: 16,
    color: '#9c9c9c',
  },
  mapsRow: {
    flexDirection: 'row',
    gap: 12,
    paddingTop: 4,
  },
  mapBtn: {
    borderRadius: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 9 },
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 4,
    backgroundColor: '#fff',
  },
  mapImg: {
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  sectionPad: {
    padding: 16,
    gap: 16,
  },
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
  cardTitle: {
    fontFamily: fonts.semibold,
    fontSize: 18,
    color: '#111827',
  },
  tilesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 16,
    backgroundColor: AZUL_FONDO,
    borderWidth: 1,
    borderColor: AZUL_BORDE,
    paddingHorizontal: 8,
    paddingVertical: 16,
  },
  tileLabel: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    letterSpacing: 0.6,
    color: AZUL,
  },
  tileBody: {
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  tileGrande: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 22,
    textAlign: 'center',
  },
  noDisponible: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: '#dc2626',
    textAlign: 'center',
  },
  tileNota: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 15,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 4,
  },
  bloque: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AZUL_BORDE,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  bloqueTitulo: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    letterSpacing: 0.6,
    color: AZUL,
    textAlign: 'center',
    marginBottom: 8,
  },
  bloqueTituloLeft: {
    fontFamily: fonts.semibold,
    fontSize: 11,
    lineHeight: 13,
    letterSpacing: 0.6,
    color: AZUL,
  },
  diaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  diaRowNormal: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  diaNombre: {
    fontFamily: fonts.regular,
    fontSize: 16,
    color: '#424242',
  },
  right: {
    textAlign: 'right',
  },
  hoyRow: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginVertical: 4,
  },
  hoyNombreWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  diaHoy: {
    fontFamily: fonts.semibold,
    fontSize: 16,
  },
  hoyPill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  hoyPillText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#fff',
    letterSpacing: 0.5,
  },
  hoyEstadoRow: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  punto: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  hoyEstado: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    textAlign: 'center',
    flexShrink: 1,
  },
  sinConfirmar: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 8,
  },
  precioMonto: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: '#1f2937',
  },
  descBox: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: 12,
    backgroundColor: AZUL_FONDO,
    borderWidth: 1,
    borderColor: AZUL_BORDE,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  descText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 19,
    color: '#1f2937',
    marginTop: 2,
  },
  ojoBox: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: 12,
    backgroundColor: '#fff6e8',
    borderLeftWidth: 4,
    borderLeftColor: '#f59e0b',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ojoTitulo: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: '#b45309',
  },
  ojoText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 19,
    color: '#1f2937',
    marginTop: 4,
  },
  verificacion: {
    fontFamily: fonts.medium,
    fontSize: 11,
    lineHeight: 14,
    color: '#4b5563',
  },
  fuenteText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    lineHeight: 14,
    color: '#6b7280',
  },
  link: {
    textDecorationLine: 'underline',
    fontFamily: fonts.medium,
  },
  sugerirBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AZUL_BORDE,
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  sugerirText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: '#1e6f86',
  },
});
