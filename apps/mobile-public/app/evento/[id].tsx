// Perfil de evento — port de public/perfilEvento.html + public/js/perfilEvento.js (+ eventoFavorito.js).
import { FontAwesome5, FontAwesome6 } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { PublicAppChrome } from '../../src/components/layout/PublicAppChrome';
import {
  alternarEventoGuardado,
  BOLETERIA_BRAND,
  construirTextoGps,
  costoParaVista,
  DIAS_LARGOS,
  estaEventoGuardado,
  type EventoPerfil,
  type EventoPerfilFecha,
  etiquetaDia,
  fechaCorta,
  fechaLocal,
  fetchEventoPerfil,
  getPrimarySourceKey,
  horaCorta,
  limpiarDireccionMostrada,
  limpiarLugarMostrado,
  lineaLugar,
  MESES_LARGOS,
  normalizeText,
  partirDescripcion,
  resolverCoordenadasEvento,
  tiempoAproxEvento,
  toHorizontalEventImage,
  urlCalendario,
  withVersion,
} from '../../src/features/eventos/perfil';
import { getEventoI18n } from '../../src/features/home/eventoI18n';
import { CercanosComidaRail } from '../../src/features/lugares/CercanosRails';
import { GOOGLE_MAPS_ICON, WAZE_ICON } from '../../src/features/lugares/helpers';
import { type CercanoComida, fetchCercanosComida, minutosEnCarro } from '../../src/features/lugares/nearby';
import { useI18n } from '../../src/i18n/provider';
import { openExternalUrl } from '../../src/lib/external-link';
import { requestUserLocation } from '../../src/lib/location';
import { supabase } from '../../src/lib/supabase';
import { fonts } from '../../src/theme/tokens';

const AZUL = '#3ea6c4';
const AZUL_OSCURO = '#1e6f86';
const AZUL_FONDO = '#f4f9fb';
const AZUL_BORDE = '#d7edf3';

function parseId(value: string | string[] | undefined): number {
  if (Array.isArray(value)) return Number(value[0] ?? 0);
  return Number(value ?? 0);
}

/** Igual que app/eventos.tsx: "fa-solid fa-music" → { name: 'music', solid } */
function parseCategoryIcon(value: string): { name: string; brand: boolean } | null {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const tokens = raw.split(/\s+/).filter(Boolean);
  const brand = tokens.includes('fa-brands') || tokens.includes('fab');
  const iconToken = tokens.find(
    (t) => t.startsWith('fa-') && !['fa-solid', 'fa-regular', 'fa-light', 'fa-thin', 'fa-brands'].includes(t)
  );
  if (iconToken) return { name: iconToken.replace(/^fa-/, ''), brand };
  if (/^[a-z0-9-]+$/i.test(raw)) return { name: raw, brand };
  return null;
}

const fechaKey = (item: EventoPerfilFecha | null, idx = 0) =>
  item ? `${item.id || 0}|${item.fecha}|${item.horainicio}|${item.municipio_id || ''}|${idx}` : '';

function EtiquetaDia({ fecha }: { fecha: string }) {
  const e = etiquetaDia(fecha);
  if (!e) return null;
  return (
    <View style={[styles.diaPill, { backgroundColor: e === 'hoy' ? '#16a34a' : AZUL }]}>
      <Text style={styles.diaPillText}>{e === 'hoy' ? 'HOY' : 'MAÑANA'}</Text>
    </View>
  );
}

type Gps = { mapsUrl: string; wazeUrl: string; coords: { lat: number; lon: number } | null };

export default function EventoProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const id = parseId(params.id);
  const { lang } = useI18n();

  const scrollRef = useRef<ScrollViewInstance>(null);
  const fechasY = useRef(0);

  const [evento, setEvento] = useState<EventoPerfil | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedKey, setSelectedKey] = useState('');
  const [gps, setGps] = useState<Gps | null>(null);
  const [tiempo, setTiempo] = useState('');
  const [ratio, setRatio] = useState(7 / 4);
  const [zoom, setZoom] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [favBusy, setFavBusy] = useState(false);
  const [expandida, setExpandida] = useState(false);
  const [desborda, setDesborda] = useState(false);
  const [comida, setComida] = useState<CercanoComida[]>([]);

  const cargar = useCallback(async () => {
    if (!Number.isFinite(id) || id <= 0) {
      setError('Evento no encontrado');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      let data = await fetchEventoPerfil(id);
      const langNorm = String(lang || 'es').toLowerCase().split('-')[0];
      if (langNorm !== 'es') {
        try {
          const trad = await getEventoI18n(
            {
              id: data.id,
              nombre: data.nombre,
              descripcion: data.descripcion,
              imageUrl: data.imagen,
              lugar: '',
              direccion: '',
              costo: data.costo,
              gratis: data.gratis,
              boletosPorLocalidad: false,
              enlaceBoletosGlobal: null,
              eventoFechas: [],
            },
            langNorm
          );
          data = { ...data, nombre: trad.nombre || data.nombre, descripcion: trad.descripcion || data.descripcion, costo: trad.costo || data.costo };
        } catch {
          // sin traducción
        }
      }
      setEvento(data);
      const hoyISO = new Date().toISOString().slice(0, 10);
      const idx = data.fechas.findIndex((f) => f.fecha >= hoyISO);
      const i = idx >= 0 ? idx : data.fechas.length ? 0 : -1;
      setSelectedKey(i >= 0 ? fechaKey(data.fechas[i], i) : '');
    } catch (err) {
      setError(err instanceof Error && err.message === 'Evento no encontrado' ? 'Evento no encontrado' : 'No pudimos cargar este evento');
    } finally {
      setLoading(false);
    }
  }, [id, lang]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const fechas = useMemo(() => evento?.fechas ?? [], [evento]);
  const proxima = useMemo(() => {
    const hoyISO = new Date().toISOString().slice(0, 10);
    return fechas.find((f) => f.fecha >= hoyISO) || fechas[0] || null;
  }, [fechas]);
  const seleccion = useMemo(() => {
    const i = fechas.findIndex((f, idx) => fechaKey(f, idx) === selectedKey);
    return i >= 0 ? fechas[i] : proxima;
  }, [fechas, proxima, selectedKey]);

  const sourceKey = evento ? getPrimarySourceKey(evento) : '';
  const imagenUrl = evento ? withVersion(toHorizontalEventImage(evento.imagen), evento.id) : '';

  // Marco de la imagen: 7/4; Instagram y eventos sin boletería toman la forma del flyer (0.8–1.9).
  useEffect(() => {
    if (!imagenUrl) return;
    if (['ticketera', 'prticket', 'prtickets', 'pietix'].includes(sourceKey)) {
      setRatio(7 / 4);
      return;
    }
    let activo = true;
    Image.getSize(
      imagenUrl,
      (w, h) => {
        if (activo && w && h) setRatio(Math.min(1.9, Math.max(0.8, w / h)));
      },
      () => undefined
    );
    return () => {
      activo = false;
    };
  }, [imagenUrl, sourceKey]);

  // Dónde: coordenadas del lugar de la fecha seleccionada → mapas y tiempo en carro
  useEffect(() => {
    if (!evento || !seleccion) {
      setGps(null);
      setTiempo('');
      return;
    }
    let activo = true;
    const f = seleccion;
    const lugarTexto = limpiarLugarMostrado(f.lugar, f.municipioNombre, f.direccion) || 'No disponible';
    const direccionTexto = limpiarDireccionMostrada(f.direccion, f.municipioNombre, lugarTexto);
    setTiempo('');
    void (async () => {
      const coords = await resolverCoordenadasEvento(f.municipio_id, lugarTexto, direccionTexto || f.direccion);
      if (!activo) return;
      if (coords) {
        setGps({
          coords,
          mapsUrl: `https://www.google.com/maps?q=${coords.lat},${coords.lon}`,
          wazeUrl: `https://waze.com/ul?ll=${coords.lat},${coords.lon}&navigate=yes`,
        });
        // Sin ubicación de la persona no se muestra la línea del tiempo
        const ubicacion = await requestUserLocation().catch(() => null);
        if (!activo || !ubicacion) return;
        const minutos = await minutosEnCarro({ lat: ubicacion.latitude, lon: ubicacion.longitude }, coords.lat, coords.lon);
        if (activo && minutos && minutos > 0) setTiempo(tiempoAproxEvento(minutos));
      } else {
        const queryText = construirTextoGps(lugarTexto, f.municipioNombre, direccionTexto || f.direccion);
        const encoded = encodeURIComponent(queryText || `${evento.nombre || 'Evento'} Puerto Rico`);
        setGps({
          coords: null,
          mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encoded}`,
          wazeUrl: `https://waze.com/ul?q=${encoded}&navigate=yes`,
        });
      }
    })();
    return () => {
      activo = false;
    };
  }, [evento, seleccion]);

  // Para comer cerca (desde la próxima fecha)
  useEffect(() => {
    if (!evento || !proxima) return;
    let activo = true;
    void (async () => {
      const coords = await resolverCoordenadasEvento(
        proxima.municipio_id,
        limpiarLugarMostrado(proxima.lugar, proxima.municipioNombre, proxima.direccion),
        proxima.direccion
      );
      if (!coords || !activo) return;
      const r = await fetchCercanosComida({ id: -1, nombre: evento.nombre, municipio: '', latitud: coords.lat, longitud: coords.lon }).catch(() => []);
      if (activo) setComida(r);
    })();
    return () => {
      activo = false;
    };
  }, [evento, proxima]);

  // Favorito ("Mi agenda")
  useEffect(() => {
    if (!evento) return;
    let activo = true;
    void supabase.auth.getUser().then(async ({ data }) => {
      const userId = data.user?.id;
      if (!userId) return;
      const g = await estaEventoGuardado(evento.id, userId).catch(() => false);
      if (activo) setGuardado(g);
    });
    return () => {
      activo = false;
    };
  }, [evento]);

  const onFavorito = useCallback(async () => {
    if (!evento || favBusy) return;
    setFavBusy(true);
    try {
      const { data } = await supabase.auth.getUser();
      const userId = data.user?.id;
      if (!userId) {
        router.push(`/login?redirect=/evento/${evento.id}`);
        return;
      }
      const r = await alternarEventoGuardado(evento.id, userId, guardado, evento.fechas);
      if (r === null) {
        Alert.alert('Mi agenda', 'No se pudo guardar el evento. Intenta otra vez.');
        return;
      }
      setGuardado(r);
    } finally {
      setFavBusy(false);
    }
  }, [evento, favBusy, guardado, router]);

  const descripcion = useMemo(() => (evento ? partirDescripcion(evento.descripcion) : null), [evento]);

  if (loading && !evento) {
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

  if (error || !evento) {
    return (
      <PublicAppChrome>
        {({ contentPaddingStyle }) => (
          <View style={[styles.stateWrap, contentPaddingStyle]}>
            <Text style={styles.titulo}>{error || 'No pudimos cargar este evento'}</Text>
            <Text style={styles.stateSub}>
              {error === 'Evento no encontrado' ? 'No se recibió un identificador válido del evento.' : 'Intenta nuevamente en unos segundos.'}
            </Text>
            {error !== 'Evento no encontrado' ? (
              <Pressable style={styles.retry} onPress={() => void cargar()}>
                <Text style={styles.retryText}>Reintentar</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </PublicAppChrome>
    );
  }

  // ---- Precio (bloque BOLETOS) ----
  const precioBoletos = costoParaVista(evento);
  const esGratis = evento.gratis || /gratis/i.test(precioBoletos);
  const montoMatch = precioBoletos.match(/\$?\s*([\d,]+)(?:\.(\d{1,2}))?/);
  let precioLabel = 'Precio';
  let precioGrande: ReactNode;
  let precioNota = '';
  if (esGratis) {
    precioLabel = 'Entrada';
    precioGrande = <Text style={[styles.tileGrande, { color: '#15803d', fontSize: 38 }]}>Gratis</Text>;
  } else if (precioBoletos && montoMatch) {
    precioLabel = /desde/i.test(precioBoletos) ? 'Desde' : 'Precio';
    const centavos = montoMatch[2] ? montoMatch[2].padEnd(2, '0') : '';
    precioGrande = (
      <View style={styles.montoRow}>
        <Text style={styles.tileGrande}>${montoMatch[1]}</Text>
        {centavos && centavos !== '00' ? <Text style={styles.centavos}>.{centavos}</Text> : null}
      </View>
    );
    precioNota = 'por boleto';
  } else if (precioBoletos) {
    precioGrande = <Text style={styles.precioTexto}>{precioBoletos}</Text>;
  } else {
    precioGrande = <Text style={[styles.precioTexto, { color: '#9ca3af' }]}>No confirmado</Text>;
  }

  // ---- Boleterías ----
  const boleterias = evento.boleterias.filter((b) => b.url_evento);
  if (!boleterias.length && evento.enlaceboletos) {
    boleterias.push({ source: sourceKey || 'boleteria', source_display: 'Boletería', logo_key: sourceKey || 'boleteria', url_evento: evento.enlaceboletos });
  }
  const deCompra = boleterias.filter((b) => normalizeText(b.logo_key || b.source) !== 'instagram');

  // ---- Fecha seleccionada ----
  const f = seleccion;
  const fDate = f ? fechaLocal(f.fecha) : null;
  const hora = f ? horaCorta(f.horainicio) : '';
  const lugarLinea = f ? lineaLugar(f) || 'No disponible' : '';

  const parsedIcon = parseCategoryIcon(evento.categoriaIcono);

  const onCalendario = () => {
    const sel = seleccion || proxima;
    if (!sel) return;
    const url = urlCalendario({
      nombre: evento.nombre,
      fecha: sel.fecha,
      hora: String(sel.horainicio || '').slice(0, 5),
      lugar: [limpiarLugarMostrado(sel.lugar, sel.municipioNombre, sel.direccion), sel.municipioNombre, 'Puerto Rico'].filter(Boolean).join(', '),
      url: deCompra[0]?.url_evento || boleterias[0]?.url_evento || '',
    });
    if (url) void openExternalUrl(url);
  };

  return (
    <PublicAppChrome>
      {({ onScroll, scrollEventThrottle, contentPaddingStyle }) => (
        <ScrollView ref={scrollRef} style={styles.screen} contentContainerStyle={contentPaddingStyle} onScroll={onScroll} scrollEventThrottle={scrollEventThrottle}>
          {/* Imagen */}
          <View style={[styles.imgFrame, { aspectRatio: ratio }]}>
            {imagenUrl ? (
              <>
                <Image source={{ uri: imagenUrl }} style={[StyleSheet.absoluteFill, styles.imgBg]} resizeMode="cover" blurRadius={16} />
                <Pressable style={StyleSheet.absoluteFill} onPress={() => setZoom(true)} accessibilityLabel={evento.nombre || 'Evento'}>
                  <Image source={{ uri: imagenUrl }} style={styles.fill} resizeMode="contain" />
                </Pressable>
              </>
            ) : null}
            <Pressable
              style={styles.favBtn}
              onPress={() => void onFavorito()}
              accessibilityLabel={guardado ? 'Quitar de mi agenda' : 'Guardar en mi agenda'}
            >
              <FontAwesome6 name="heart" size={20} color="#e11d48" solid={guardado} />
            </Pressable>
          </View>

          {/* Título y categoría */}
          <View style={styles.tituloWrap}>
            <Text style={styles.titulo}>{evento.nombre || 'Evento'}</Text>
            {evento.categoriaNombre ? (
              <View style={styles.categoriaChip}>
                {parsedIcon ? (
                  <FontAwesome5 name={parsedIcon.name as never} size={13} color={AZUL_OSCURO} solid={!parsedIcon.brand} brand={parsedIcon.brand} />
                ) : null}
                <Text style={styles.categoriaText}>{evento.categoriaNombre}</Text>
              </View>
            ) : null}
          </View>

          {/* Fecha / Boletos */}
          <View style={styles.section}>
            <View style={styles.tiles}>
              <Pressable
                style={styles.tile}
                onPress={() => fechas.length > 1 && scrollRef.current?.scrollTo({ y: Math.max(0, fechasY.current - 80), animated: true })}
              >
                <View style={styles.tileHead}>
                  <FontAwesome6 name="calendar" size={12} color={AZUL} />
                  <Text style={styles.tileHeadText}>FECHA</Text>
                </View>
                {f ? (
                  <View style={styles.tileEtiqueta}>
                    <EtiquetaDia fecha={f.fecha} />
                  </View>
                ) : null}
                <Text style={styles.tileSub}>{fDate ? DIAS_LARGOS[fDate.getDay()].toUpperCase() : ''}</Text>
                <View style={styles.tileCentro}>
                  <Text style={styles.tileGrande}>{fDate ? String(fDate.getDate()) : ''}</Text>
                  <Text style={styles.tileNota}>{fDate ? MESES_LARGOS[fDate.getMonth()] : 'Sin fecha'}</Text>
                </View>
                {hora ? (
                  <View style={styles.tilePill}>
                    <FontAwesome6 name="clock" size={13} color={AZUL_OSCURO} />
                    <Text style={styles.tilePillText}>{hora}</Text>
                  </View>
                ) : null}
                {fechas.length > 1 ? (
                  <View style={styles.masFechas}>
                    <Text style={styles.masFechasText}>{fechas.length - 1 === 1 ? '+1 fecha' : `+${fechas.length - 1} fechas`}</Text>
                    <FontAwesome6 name="chevron-down" size={9} color={AZUL} solid />
                  </View>
                ) : null}
              </Pressable>

              <View style={styles.tile}>
                <View style={styles.tileHead}>
                  <FontAwesome6 name="ticket" size={12} color={AZUL} solid />
                  <Text style={styles.tileHeadText}>BOLETOS</Text>
                </View>
                <Text style={styles.tileSub}>{precioLabel.toUpperCase()}</Text>
                <View style={styles.tileCentro}>
                  {precioGrande}
                  {precioNota ? <Text style={styles.tileNota}>{precioNota}</Text> : null}
                </View>
                {boleterias.length ? (
                  <View style={styles.tilePill}>
                    {boleterias.map((b, i) => {
                      const key = normalizeText(b.logo_key || b.source);
                      const brand = BOLETERIA_BRAND[key];
                      const label = b.source_display || brand?.label || b.source || 'Boletería';
                      const cuentaIg = key === 'instagram' ? b.source_display.replace(/^@/, '').replace(/[^A-Za-z0-9._]/g, '') : '';
                      const href = cuentaIg ? `https://www.instagram.com/${cuentaIg}/` : b.url_evento;
                      return (
                        <View key={`${key}-${i}`} style={styles.boleteriaItem}>
                          {i > 0 ? <Text style={styles.punto}>·</Text> : null}
                          <Pressable onPress={() => void openExternalUrl(href)} accessibilityLabel={label} style={styles.boleteriaItem}>
                            {key === 'instagram' ? (
                              <>
                                <FontAwesome6 name="instagram" size={15} color="#c13584" brand />
                                <Text style={styles.igText}>{label}</Text>
                              </>
                            ) : brand?.logo ? (
                              <Image source={{ uri: brand.logo }} style={styles.boleteriaLogo} resizeMode="contain" />
                            ) : (
                              <Text style={styles.boleteriaText}>{label}</Text>
                            )}
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </View>
            </View>

            {deCompra.length ? (
              <Pressable style={styles.btnComprar} onPress={() => void openExternalUrl(deCompra[0].url_evento)}>
                <FontAwesome6 name="ticket" size={16} color="#fff" solid />
                <Text style={styles.btnComprarText}>{esGratis ? 'Reservar entrada' : 'Comprar boletos'}</Text>
              </Pressable>
            ) : null}

            {f ? (
              <Pressable style={styles.btnCalendario} onPress={onCalendario}>
                <FontAwesome6 name="calendar-plus" size={15} color={AZUL_OSCURO} />
                <Text style={styles.btnCalendarioText}>Añadir a mi calendario</Text>
              </Pressable>
            ) : null}
          </View>

          {/* Dónde */}
          {f ? (
            <View style={styles.section}>
              <Text style={styles.h2}>Dónde</Text>
              <View style={styles.card}>
                <View style={styles.lugarRow}>
                  <FontAwesome6 name="location-dot" size={16} color={AZUL} solid />
                  <Text style={styles.lugarText}>{lugarLinea}</Text>
                </View>
                {tiempo ? (
                  <View style={styles.tiempoRow}>
                    <FontAwesome6 name="car" size={15} color="#9c9c9c" solid />
                    <Text style={styles.tiempoText}>{tiempo}</Text>
                  </View>
                ) : null}
                <View style={styles.mapsRow}>
                  <Pressable disabled={!gps} onPress={() => gps && void openExternalUrl(gps.mapsUrl)} style={styles.mapBtn} accessibilityLabel="Google Maps">
                    <Image source={{ uri: GOOGLE_MAPS_ICON }} style={styles.mapImg} resizeMode="contain" />
                  </Pressable>
                  <Pressable disabled={!gps} onPress={() => gps && void openExternalUrl(gps.wazeUrl)} style={styles.mapBtn} accessibilityLabel="Waze">
                    <Image source={{ uri: WAZE_ICON }} style={styles.mapImg} resizeMode="contain" />
                  </Pressable>
                </View>
              </View>
            </View>
          ) : null}

          {/* Sobre el evento */}
          {descripcion ? (
            <View style={styles.section}>
              <View style={[styles.card, styles.cardDesc]}>
                <Text style={[styles.h2, { marginBottom: 12 }]}>Sobre el evento</Text>
                <View style={styles.destacadaWrap}>
                  <Text style={styles.destacada}>{descripcion.primera}</Text>
                </View>
                {descripcion.resto ? (
                  <View>
                    <Text style={styles.descResto} numberOfLines={expandida ? undefined : 3}>
                      {descripcion.resto}
                    </Text>
                    {/* Copia invisible para saber si el texto pasa de 3 líneas */}
                    <Text
                      style={[styles.descResto, styles.medidor]}
                      onTextLayout={(e) => setDesborda(e.nativeEvent.lines.length > 3)}
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                    >
                      {descripcion.resto}
                    </Text>
                    {desborda ? (
                      <Pressable style={styles.leerMas} onPress={() => setExpandida((v) => !v)}>
                        <Text style={styles.leerMasText}>{expandida ? 'Leer menos' : 'Leer más'}</Text>
                        <FontAwesome6 name={expandida ? 'chevron-up' : 'chevron-down'} size={11} color={AZUL} solid />
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Fechas (solo si hay más de una) */}
          {fechas.length > 1 ? (
            <View
              style={styles.section}
              onLayout={(e) => {
                fechasY.current = e.nativeEvent.layout.y;
              }}
            >
              <View style={styles.card}>
                <Text style={styles.h2}>Fechas</Text>
                <View style={styles.fechasLista}>
                  {fechas.map((item, idx) => {
                    const key = fechaKey(item, idx);
                    const activa = key === selectedKey;
                    const linea = lineaLugar(item);
                    return (
                      <Pressable
                        key={key}
                        style={[styles.fechaItem, activa ? styles.fechaItemActiva : null]}
                        onPress={() => {
                          setSelectedKey(key);
                          scrollRef.current?.scrollTo({ y: 0, animated: true });
                        }}
                      >
                        <View style={styles.fechaFila}>
                          <View style={styles.fechaIzq}>
                            <EtiquetaDia fecha={item.fecha} />
                            <Text style={styles.fechaText}>{fechaCorta(item.fecha) || 'Sin fecha'}</Text>
                          </View>
                          <Text style={styles.fechaHora}>{horaCorta(item.horainicio)}</Text>
                        </View>
                        {linea ? (
                          <View style={styles.fechaLugarRow}>
                            <FontAwesome6 name="map-pin" size={11} color={AZUL} solid />
                            <Text style={styles.fechaLugar} numberOfLines={1}>
                              {linea}
                            </Text>
                          </View>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          ) : null}

          {/* Para comer cerca */}
          <CercanosComidaRail titulo="Para comer cerca" subtitulo="Restaurantes a pocos minutos del lugar" items={comida} />

          <View style={{ height: 32 }} />

          {/* Imagen en grande */}
          <Modal visible={zoom} transparent animationType="fade" onRequestClose={() => setZoom(false)}>
            <Pressable style={styles.visor} onPress={() => setZoom(false)}>
              <Image source={{ uri: imagenUrl }} style={styles.visorImg} resizeMode="contain" />
              <View style={styles.visorCerrar}>
                <FontAwesome6 name="xmark" size={20} color="#fff" solid />
              </View>
            </Pressable>
          </Modal>
        </ScrollView>
      )}
    </PublicAppChrome>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#ffffff' },
  fill: { width: '100%', height: '100%' },
  stateWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8, minHeight: 320 },
  stateSub: { fontFamily: fonts.regular, fontSize: 15, color: '#4b5563', textAlign: 'center' },
  retry: { marginTop: 8, backgroundColor: AZUL, borderRadius: 999, paddingHorizontal: 18, paddingVertical: 8 },
  retryText: { fontFamily: fonts.semibold, color: '#fff', fontSize: 15 },
  imgFrame: { width: '100%', backgroundColor: '#e5e7eb', overflow: 'hidden', position: 'relative' },
  imgBg: { transform: [{ scale: 1.12 }] },
  favBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
    zIndex: 20,
  },
  tituloWrap: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 4, alignItems: 'center' },
  titulo: { fontFamily: fonts.bold, fontSize: 26, lineHeight: 31, color: '#232f43', textAlign: 'center' },
  categoriaChip: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AZUL_BORDE,
    backgroundColor: AZUL_FONDO,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  categoriaText: { fontFamily: fonts.semibold, fontSize: 14, color: AZUL_OSCURO },
  section: { paddingHorizontal: 16, marginTop: 20 },
  tiles: { flexDirection: 'row', gap: 12 },
  tile: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AZUL_BORDE,
    backgroundColor: AZUL_FONDO,
    paddingHorizontal: 12,
    paddingVertical: 12,
    alignItems: 'center',
    position: 'relative',
  },
  tileHead: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: 8,
    marginBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: AZUL_BORDE,
  },
  tileHeadText: { fontFamily: fonts.bold, fontSize: 12, letterSpacing: 1.2, color: '#6b7280' },
  tileEtiqueta: { position: 'absolute', top: 44, right: 8 },
  tileSub: { height: 20, fontFamily: fonts.bold, fontSize: 13, letterSpacing: 0.6, color: AZUL, textAlignVertical: 'center' },
  tileCentro: { height: 70, alignItems: 'center', justifyContent: 'center' },
  tileGrande: { fontFamily: fonts.bold, fontSize: 44, lineHeight: 48, color: '#111827' },
  montoRow: { flexDirection: 'row', alignItems: 'flex-start' },
  centavos: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 28, color: '#111827' },
  precioTexto: { fontFamily: fonts.bold, fontSize: 20, lineHeight: 24, color: '#111827', textAlign: 'center' },
  tileNota: { fontFamily: fonts.semibold, fontSize: 15, color: '#4b5563' },
  tilePill: {
    marginTop: 4,
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AZUL_BORDE,
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  tilePillText: { fontFamily: fonts.bold, fontSize: 15, color: AZUL_OSCURO },
  masFechas: { marginTop: 6, flexDirection: 'row', alignItems: 'center', gap: 4 },
  masFechasText: { fontFamily: fonts.semibold, fontSize: 12, color: AZUL },
  diaPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  diaPillText: { fontFamily: fonts.bold, fontSize: 10, color: '#fff' },
  boleteriaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  boleteriaLogo: { height: 16, width: 64 },
  boleteriaText: { fontFamily: fonts.semibold, fontSize: 13, color: '#4b5563' },
  igText: { fontFamily: fonts.semibold, fontSize: 13, color: '#c13584' },
  punto: { color: '#d1d5db', fontSize: 13, marginRight: 2 },
  btnComprar: {
    marginTop: 12,
    height: 48,
    borderRadius: 999,
    backgroundColor: AZUL,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  btnComprarText: { fontFamily: fonts.bold, fontSize: 17, color: '#fff' },
  btnCalendario: {
    marginTop: 12,
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AZUL_BORDE,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  btnCalendarioText: { fontFamily: fonts.semibold, fontSize: 15, color: AZUL_OSCURO },
  h2: { fontFamily: fonts.semibold, fontSize: 20, color: '#424242', textAlign: 'center', marginBottom: 12 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#f3f4f6',
    paddingHorizontal: 16,
    paddingVertical: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  cardDesc: { paddingHorizontal: 20, paddingVertical: 20 },
  lugarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  lugarText: { fontFamily: fonts.semibold, fontSize: 17, lineHeight: 21, color: AZUL, textAlign: 'center', flexShrink: 1 },
  tiempoRow: { marginTop: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  tiempoText: { fontFamily: fonts.medium, fontSize: 16, color: '#9c9c9c' },
  mapsRow: { marginTop: 12, flexDirection: 'row', justifyContent: 'center', gap: 16 },
  mapBtn: {
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
    backgroundColor: '#fff',
  },
  mapImg: { width: 40, height: 40, borderRadius: 20 },
  destacadaWrap: { borderLeftWidth: 4, borderLeftColor: AZUL, paddingLeft: 12 },
  destacada: { fontFamily: 'serif', fontStyle: 'italic', fontSize: 19, lineHeight: 24, color: AZUL_OSCURO },
  descResto: { marginTop: 12, fontFamily: fonts.regular, fontSize: 15, lineHeight: 24, color: '#4b5563' },
  medidor: { position: 'absolute', opacity: 0, left: 0, right: 0, top: 0 },
  leerMas: { marginTop: 8, flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
  leerMasText: { fontFamily: fonts.semibold, fontSize: 15, color: AZUL },
  fechasLista: { gap: 8 },
  fechaItem: { borderRadius: 12, borderWidth: 1, borderColor: '#f3f4f6', backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 10 },
  fechaItemActiva: { borderColor: AZUL, backgroundColor: AZUL_FONDO },
  fechaFila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  fechaIzq: { flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 },
  fechaText: { fontFamily: fonts.semibold, fontSize: 16, color: '#111827' },
  fechaHora: { fontFamily: fonts.semibold, fontSize: 15, color: '#374151' },
  fechaLugarRow: { marginTop: 2, flexDirection: 'row', alignItems: 'center', gap: 4 },
  fechaLugar: { fontFamily: fonts.regular, fontSize: 13, color: AZUL, flexShrink: 1 },
  visor: { flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', alignItems: 'center', justifyContent: 'center', padding: 12 },
  visorImg: { width: '100%', height: '90%' },
  visorCerrar: { position: 'absolute', top: 48, right: 20, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
