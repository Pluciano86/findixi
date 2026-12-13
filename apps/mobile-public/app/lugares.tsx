// Listado de lugares de interés — port de public/listadoLugares.html + public/js/lugares.js.
// Los banners del web (createGlobalBannerElement) no están en la app.
import { FontAwesome6 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  type LayoutChangeEvent,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { PublicAppChrome } from '../src/components/layout/PublicAppChrome';
import { Etiqueta } from '../src/features/lugares/Etiqueta';
import {
  esLugarGratis,
  etiquetaCategoria,
  etiquetaPrecioListado,
  normalizarTexto,
  notaHorarioListado,
  PLACEHOLDER_LUGAR,
} from '../src/features/lugares/helpers';
import {
  calcularTiemposListado,
  distanciaKm,
  fetchCoordsMunicipio,
  fetchLugaresListado,
  fetchNombreMunicipio,
  fetchUbicacionesListado,
  type UbicacionesListado,
} from '../src/features/lugares/listado';
import type { LugarListadoItem } from '../src/features/lugares/types';
import { detectMunicipioUsuario, requestUserLocation } from '../src/lib/location';
import { fonts } from '../src/theme/tokens';

const AZUL = '#3ea6c4';
const AZUL_OSCURO = '#1e6f86';
const AZUL_FONDO = '#f4f9fb';
const AZUL_BORDE = '#d7edf3';

type Coords = { lat: number; lon: number };

function paramNumero(v: string | string[] | undefined): number | null {
  const n = Number.parseInt(String(Array.isArray(v) ? v[0] : v ?? ''), 10);
  return Number.isFinite(n) ? n : null;
}

// ---------- Pastilla (crearPastilla/estiloPastilla) ----------
function Pastilla({
  texto,
  icono,
  activo,
  onPress,
  on = AZUL,
  compacta = false,
  derecha,
  onLayout,
}: {
  texto: string;
  icono?: string | null;
  activo: boolean;
  onPress?: () => void;
  on?: string;
  compacta?: boolean;
  derecha?: string;
  onLayout?: (e: LayoutChangeEvent) => void;
}) {
  const color = activo ? '#fff' : AZUL_OSCURO;
  return (
    <Pressable
      onPress={onPress}
      onLayout={onLayout}
      style={[
        styles.pastilla,
        compacta ? styles.pastillaCompacta : null,
        { backgroundColor: activo ? on : '#fff', borderColor: activo ? on : AZUL_BORDE },
      ]}
    >
      {icono ? <FontAwesome6 name={icono} size={13} color={color} solid={icono !== 'clock'} /> : null}
      <Text style={[styles.pastillaText, compacta ? styles.pastillaTextCompacta : null, { color }]} numberOfLines={1}>
        {texto}
      </Text>
      {derecha ? <FontAwesome6 name={derecha} size={11} color={color} solid /> : null}
    </Pressable>
  );
}

// ---------- Tarjeta (crearCardLugar) ----------
function TarjetaLugar({ lugar, onPress }: { lugar: LugarListadoItem; onPress: () => void }) {
  const [fallo, setFallo] = useState(false);
  const portada = String(lugar.portada || '').trim() || PLACEHOLDER_LUGAR;
  const usaPlaceholder = fallo || portada === PLACEHOLDER_LUGAR || /imgagenLugarNoDisponible/i.test(portada);
  const categorias = Array.from(new Set(lugar.categorias.filter(Boolean)));
  const cat = categorias.length ? etiquetaCategoria(categorias[0]) : null;
  const precio = etiquetaPrecioListado(lugar);
  const nota = notaHorarioListado(lugar);

  return (
    <Pressable style={styles.card} onPress={onPress}>
      <View style={styles.cardFoto}>
        <Image
          source={{ uri: usaPlaceholder ? PLACEHOLDER_LUGAR : portada }}
          style={styles.fill}
          resizeMode="cover"
          onError={() => setFallo(true)}
          accessibilityLabel={lugar.nombre}
        />
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.45)']} style={styles.cardSombra} pointerEvents="none" />
        {usaPlaceholder ? (
          <View style={styles.noImage} pointerEvents="none">
            <Text style={styles.noImageText}>Lo sentimos</Text>
            <Text style={styles.noImageText}>Imagen no disponible</Text>
          </View>
        ) : null}
        {lugar.favorito ? (
          <View style={styles.cardFav}>
            <FontAwesome6 name="heart" size={13} color="#dc2626" solid />
          </View>
        ) : null}
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.cardNombre} numberOfLines={2}>
          {lugar.nombre}
        </Text>
        <View style={styles.cardMuni}>
          {lugar.municipio ? (
            <>
              <FontAwesome6 name="map-pin" size={12} color={AZUL} solid />
              <Text style={styles.cardMuniText} numberOfLines={1}>
                {lugar.municipio}
              </Text>
            </>
          ) : null}
        </View>
        <View style={styles.cardFila}>
          {cat ? <Etiqueta texto={cat.texto} icono={cat.icono} /> : null}
          {categorias.length > 1 ? <Etiqueta texto={`+${categorias.length - 1}`} shrink={false} /> : null}
        </View>
        <View style={styles.cardFila}>
          <Etiqueta texto={precio.texto} icono="tag" estilo={precio.estilo} />
        </View>
        <View style={styles.cardHorario}>
          <FontAwesome6 name={nota.icono} size={12} color={nota.color} solid={nota.icono !== 'clock'} />
          <Text style={[styles.cardHorarioText, { color: nota.color, fontFamily: nota.fuerte ? fonts.semibold : fonts.medium }]} numberOfLines={1}>
            {nota.texto}
          </Text>
        </View>
        <View style={styles.cardTiempo}>
          {lugar.tiempoTexto ? (
            <>
              <FontAwesome6 name="car" size={13} color="#9c9c9c" solid />
              <Text style={styles.cardTiempoText}>{lugar.tiempoTexto}</Text>
            </>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

export default function ListadoLugaresScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ idArea?: string; idMunicipio?: string }>();
  const areaParam = paramNumero(params.idArea);
  const municipioParam = paramNumero(params.idMunicipio);

  const [ubicaciones, setUbicaciones] = useState<UbicacionesListado>({ areas: [], municipios: [] });
  const [ubicacion, setUbicacion] = useState<string>(''); // '' | 'a:3' | nombre del pueblo
  const [lugares, setLugares] = useState<LugarListadoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [categoriaSel, setCategoriaSel] = useState('');
  const [filtroAbierto, setFiltroAbierto] = useState(false);
  const [filtroGratis, setFiltroGratis] = useState(false);
  const [filtroFavoritos, setFiltroFavoritos] = useState(false);
  const [ordenCercania, setOrdenCercania] = useState(false);
  const [usuario, setUsuario] = useState<Coords | null>(null);
  const [selectAbierto, setSelectAbierto] = useState(false);
  const [hojaCategorias, setHojaCategorias] = useState(false);
  const [cercanos, setCercanos] = useState<{ lista: LugarListadoItem[]; listo: boolean }>({ lista: [], listo: false });
  const cargaId = useRef(0);
  const iniciado = useRef(false);

  const municipioActual = ubicacion && !ubicacion.startsWith('a:') ? ubicacion : '';
  const areaActual = ubicacion.startsWith('a:') ? Number.parseInt(ubicacion.slice(2), 10) || null : null;

  const cargar = useCallback(async (valorUbicacion: string, coords: Coords | null) => {
    const id = ++cargaId.current;
    setLoading(true);
    setError('');
    try {
      const muni = valorUbicacion && !valorUbicacion.startsWith('a:') ? valorUbicacion : null;
      const area = valorUbicacion.startsWith('a:') ? Number.parseInt(valorUbicacion.slice(2), 10) || null : null;
      const lista = await fetchLugaresListado({ municipio: muni, idArea: muni ? null : area });
      if (id !== cargaId.current) return;
      setLugares(lista);
      setLoading(false);
      if (coords) {
        setOrdenCercania(true);
        const conTiempos = await calcularTiemposListado(lista, coords);
        if (id === cargaId.current) setLugares(conTiempos);
      }
    } catch {
      if (id === cargaId.current) {
        setError('No pudimos cargar los lugares.');
        setLoading(false);
      }
    }
  }, []);

  // Inicio: ubicación → pueblo detectado (o área / pueblo de la URL) → lugares
  useEffect(() => {
    if (iniciado.current) return;
    iniciado.current = true;
    void (async () => {
      const [ubic, loc] = await Promise.all([
        fetchUbicacionesListado().catch(() => ({ areas: [], municipios: [] }) as UbicacionesListado),
        requestUserLocation().catch(() => null),
      ]);
      setUbicaciones(ubic);
      const coords = loc ? { lat: loc.latitude, lon: loc.longitude } : null;
      setUsuario(coords);

      const resolver = (nombre: string | null) => {
        if (!nombre) return '';
        const n = normalizarTexto(nombre);
        return ubic.municipios.find((m) => normalizarTexto(m) === n) || '';
      };
      let inicial = '';
      if (areaParam) {
        inicial = `a:${areaParam}`;
        if (municipioParam !== null) {
          const m = resolver(await fetchNombreMunicipio(municipioParam).catch(() => ''));
          if (m) inicial = m;
        }
      } else if (loc) {
        inicial = resolver(await detectMunicipioUsuario(loc).catch(() => null));
      }
      setUbicacion(inicial);
      await cargar(inicial, coords);
    })();
  }, [areaParam, cargar, municipioParam]);

  const elegirUbicacion = (valor: string) => {
    setSelectAbierto(false);
    setUbicacion(valor);
    void cargar(valor, usuario);
  };

  const onCercania = async () => {
    if (ordenCercania || usuario) {
      setOrdenCercania((v) => !v);
      return;
    }
    const loc = await requestUserLocation().catch(() => null);
    if (!loc) return;
    const coords = { lat: loc.latitude, lon: loc.longitude };
    setUsuario(coords);
    setOrdenCercania(true);
    const id = cargaId.current;
    const conTiempos = await calcularTiemposListado(lugares, coords);
    if (id === cargaId.current) setLugares(conTiempos);
  };

  // Categorías, las que tienen más lugares primero
  const categorias = useMemo(() => {
    const conteo = new Map<string, number>();
    for (const l of lugares) for (const c of new Set(l.categorias)) conteo.set(c, (conteo.get(c) || 0) + 1);
    return [...conteo.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))
      .map(([nombre, cantidad]) => ({ nombre, cantidad }));
  }, [lugares]);

  useEffect(() => {
    if (categoriaSel && !categorias.some((c) => c.nombre === categoriaSel)) setCategoriaSel('');
  }, [categoriaSel, categorias]);

  const filtrados = useMemo(() => {
    let r = lugares;
    const texto = normalizarTexto(busqueda);
    if (texto) r = r.filter((l) => normalizarTexto(l.nombre).includes(texto) || normalizarTexto(l.municipio).includes(texto));
    if (categoriaSel) r = r.filter((l) => l.categorias.includes(categoriaSel));
    if (municipioActual) r = r.filter((l) => l.municipio === municipioActual);
    if (filtroAbierto) {
      r = r.filter((l) => l.abiertoSiempre || l.estado === 'siempre abierto' || (l.estadoHorarioNivel === 'confirmado' && l.abiertoAhora === true));
    }
    if (filtroFavoritos) r = r.filter((l) => l.favorito);
    if (filtroGratis) r = r.filter((l) => esLugarGratis(l) || /^(gratis|sin costo)/.test(normalizarTexto(l.fe_mensaje_admision)));
    r = [...r];
    if (ordenCercania) {
      // Mientras llegan los tiempos en carro, se ordena por distancia en línea recta
      const clave = (l: LugarListadoItem) => l.minutosCrudos ?? (usuario ? distanciaKm(usuario, l.latitud, l.longitud) * 1.5 : Infinity);
      r.sort((a, b) => clave(a) - clave(b));
    } else {
      const calidad = (l: LugarListadoItem) => (l.descripcion.trim() ? 1 : 0) + (l.portada && l.portada !== PLACEHOLDER_LUGAR ? 1 : 0);
      r.sort((a, b) => calidad(b) - calidad(a) || a.nombre.localeCompare(b.nombre, 'es'));
    }
    return r;
  }, [busqueda, categoriaSel, filtroAbierto, filtroFavoritos, filtroGratis, lugares, municipioActual, ordenCercania, usuario]);

  // Sin resultados: lugares a 25 km del pueblo elegido (o de la persona)
  useEffect(() => {
    if (loading || filtrados.length) {
      setCercanos({ lista: [], listo: false });
      return;
    }
    let activo = true;
    void (async () => {
      let referencia: Coords | null = null;
      if (municipioActual) referencia = (await fetchCoordsMunicipio(municipioActual).catch(() => null)) || usuario;
      else referencia = usuario;
      if (!activo) return;
      if (!referencia) {
        setCercanos({ lista: [], listo: false });
        return;
      }
      const ref = referencia;
      const lista = lugares
        .map((l) => ({ l, km: distanciaKm(ref, l.latitud, l.longitud) }))
        .filter((x) => x.km <= 25)
        .sort((a, b) => a.km - b.km)
        .slice(0, 10)
        .map((x) => x.l);
      setCercanos({ lista, listo: true });
    })();
    return () => {
      activo = false;
    };
  }, [filtrados.length, loading, lugares, municipioActual, usuario]);

  // ---- Fila de categorías: "Todas" + las que quepan + "Ver más" ----
  const [anchoFila, setAnchoFila] = useState(0);
  const [anchos, setAnchos] = useState<Record<string, number>>({});
  const GAP = 8;
  const filaCategorias = useMemo(() => {
    const necesarios = ['__todas', '__vermas', ...categorias.map((c) => c.nombre)];
    if (!anchoFila || necesarios.some((k) => !anchos[k])) return null;
    const verMasAncho = categoriaSel ? Math.max(anchos.__vermas, anchos[`__sel:${categoriaSel}`] || 0) : anchos.__vermas;
    const todasCaben = anchos.__todas + categorias.reduce((s, c) => s + GAP + anchos[c.nombre], 0) <= anchoFila;
    if (todasCaben) return { visibles: categorias.map((c) => c.nombre), verMas: false, escondida: false };
    let usado = anchos.__todas + GAP + verMasAncho;
    const visibles: string[] = [];
    for (const c of categorias) {
      if (usado + GAP + anchos[c.nombre] > anchoFila) break;
      usado += GAP + anchos[c.nombre];
      visibles.push(c.nombre);
    }
    const escondida = Boolean(categoriaSel) && !visibles.includes(categoriaSel);
    return { visibles, verMas: true, escondida };
  }, [anchoFila, anchos, categoriaSel, categorias]);

  const medir = (clave: string) => (e: LayoutChangeEvent) => {
    const w = Math.ceil(e.nativeEvent.layout.width);
    setAnchos((prev) => (prev[clave] === w ? prev : { ...prev, [clave]: w }));
  };

  const etiquetaUbicacion = useMemo(() => {
    if (!ubicacion) return 'Todo Puerto Rico';
    if (ubicacion.startsWith('a:')) return ubicaciones.areas.find((a) => `a:${a.idArea}` === ubicacion)?.nombre || 'Todo Puerto Rico';
    return ubicacion;
  }, [ubicacion, ubicaciones.areas]);

  const abrirLugar = (id: number) => router.push({ pathname: '/lugar/[id]', params: { id: String(id) } });

  const sel = categoriaSel ? etiquetaCategoria(categoriaSel) : null;

  const encabezado = (
    <View>
      <View style={styles.filtrosSection}>
        <Text style={styles.h1}>Lugares de Interés en Puerto Rico</Text>
        <View style={styles.filtrosCard}>
          <View style={styles.searchWrap}>
            <FontAwesome6 name="magnifying-glass" size={14} color="#9ca3af" solid style={styles.searchIcon} />
            <TextInput
              value={busqueda}
              onChangeText={setBusqueda}
              placeholder="Buscar lugar o pueblo"
              placeholderTextColor="#9ca3af"
              style={styles.searchInput}
              returnKeyType="search"
            />
          </View>

          <View style={styles.dosCol}>
            <Pressable style={styles.selectTrigger} onPress={() => setSelectAbierto(true)} accessibilityLabel="Ubicación">
              <Text style={styles.selectText} numberOfLines={1}>
                {etiquetaUbicacion}
              </Text>
              <FontAwesome6 name="chevron-down" size={11} color="#6b7280" solid />
            </Pressable>
            <Pressable
              style={[styles.btnCercania, { backgroundColor: ordenCercania ? AZUL : '#fff', borderColor: ordenCercania ? AZUL : AZUL_BORDE }]}
              onPress={() => void onCercania()}
            >
              <FontAwesome6 name="location-dot" size={14} color={ordenCercania ? '#fff' : AZUL_OSCURO} solid />
              <Text style={[styles.btnCercaniaText, { color: ordenCercania ? '#fff' : AZUL_OSCURO }]}>Por cercanía</Text>
            </Pressable>
          </View>

          {/* Categorías */}
          <View style={styles.catFila} onLayout={(e) => setAnchoFila(Math.floor(e.nativeEvent.layout.width))}>
            <Pastilla texto="Todas" activo={!categoriaSel} onPress={() => setCategoriaSel('')} />
            {(filaCategorias?.visibles ?? []).map((nombre) => {
              const { texto, icono } = etiquetaCategoria(nombre);
              return (
                <Pastilla
                  key={nombre}
                  texto={texto}
                  icono={icono}
                  activo={categoriaSel === nombre}
                  onPress={() => setCategoriaSel(categoriaSel === nombre ? '' : nombre)}
                />
              );
            })}
            {filaCategorias?.verMas ? (
              filaCategorias.escondida && sel ? (
                <Pastilla texto={sel.texto} icono={sel.icono} activo derecha="chevron-down" onPress={() => setHojaCategorias(true)} />
              ) : (
                <Pastilla texto="Ver más" icono="chevron-down" activo={false} onPress={() => setHojaCategorias(true)} />
              )
            ) : null}
          </View>
          {/* Medidas (invisibles) para saber cuántas caben */}
          <View style={styles.medidor} pointerEvents="none">
            <Pastilla texto="Todas" activo={false} onLayout={medir('__todas')} />
            <Pastilla texto="Ver más" icono="chevron-down" activo={false} onLayout={medir('__vermas')} />
            {sel ? <Pastilla texto={sel.texto} icono={sel.icono} derecha="chevron-down" activo onLayout={medir(`__sel:${categoriaSel}`)} /> : null}
            {categorias.map((c) => {
              const { texto, icono } = etiquetaCategoria(c.nombre);
              return <Pastilla key={c.nombre} texto={texto} icono={icono} activo={false} onLayout={medir(c.nombre)} />;
            })}
          </View>

          {/* Abierto ahora, Gratis, Favoritos */}
          <View style={styles.extras}>
            <View style={styles.extraCol}>
              <Pastilla texto="Abierto ahora" icono="clock" compacta activo={filtroAbierto} on="#22a052" onPress={() => setFiltroAbierto((v) => !v)} />
            </View>
            <View style={styles.extraCol}>
              <Pastilla texto="Gratis" icono="tag" compacta activo={filtroGratis} onPress={() => setFiltroGratis((v) => !v)} />
            </View>
            <View style={styles.extraCol}>
              <Pastilla texto="Favoritos" icono="heart" compacta activo={filtroFavoritos} onPress={() => setFiltroFavoritos((v) => !v)} />
            </View>
          </View>
        </View>
      </View>

      <Text style={styles.aviso}>La información puede cambiar (horarios, precios o acceso). Confirma antes de ir.</Text>

      {loading ? (
        <View style={styles.estado}>
          <ActivityIndicator size="small" color={AZUL} />
          <Text style={styles.estadoText}>Cargando lugares...</Text>
        </View>
      ) : error ? (
        <View style={styles.estado}>
          <Text style={styles.estadoText}>⚠️ {error}</Text>
        </View>
      ) : !filtrados.length ? (
        <View style={styles.vacio}>
          <View style={styles.vacioFila}>
            <Text style={styles.vacioText}>No se encontraron lugares de interés en el municipio seleccionado.</Text>
            {municipioActual ? (
              <Pressable style={styles.chipMunicipio} onPress={() => elegirUbicacion('')}>
                <Text style={styles.chipMunicipioText}>✕ {municipioActual}</Text>
              </Pressable>
            ) : null}
          </View>
          {cercanos.listo ? (
            cercanos.lista.length ? (
              <View style={styles.cercanosHead}>
                <Text style={styles.cercanosTitulo}>
                  Lugares de interés cerca de <Text style={{ color: AZUL }}>{municipioActual}</Text>:
                </Text>
                <Text style={styles.cercanosSub}>Mostrando resultados cercanos...</Text>
              </View>
            ) : (
              <Text style={styles.sinCercanos}>Tampoco se encontraron lugares de interés cercanos a {municipioActual || 'tu ubicación'}.</Text>
            )
          ) : null}
        </View>
      ) : null}
    </View>
  );

  const datos = !loading && !error ? (filtrados.length ? filtrados : cercanos.lista) : [];

  return (
    <PublicAppChrome>
      {({ onScroll, scrollEventThrottle, contentPaddingStyle }) => (
        <>
          <FlatList
            style={styles.screen}
            data={datos}
            keyExtractor={(item) => String(item.id)}
            numColumns={2}
            columnWrapperStyle={styles.columna}
            ListHeaderComponent={encabezado}
            ListFooterComponent={<View style={{ height: 96 }} />}
            contentContainerStyle={contentPaddingStyle}
            onScroll={onScroll}
            scrollEventThrottle={scrollEventThrottle}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <View style={styles.celda}>
                <TarjetaLugar lugar={item} onPress={() => abrirLugar(item.id)} />
              </View>
            )}
            initialNumToRender={8}
            windowSize={7}
          />

          {/* Ubicación: Todo Puerto Rico, Áreas y Municipios */}
          <Modal transparent visible={selectAbierto} animationType="fade" onRequestClose={() => setSelectAbierto(false)}>
            <Pressable style={styles.backdropCentro} onPress={() => setSelectAbierto(false)}>
              <Pressable style={styles.selectSheet} onPress={(e) => e.stopPropagation()}>
                <ScrollView>
                  <OpcionSelect texto="Todo Puerto Rico" activa={!ubicacion} onPress={() => elegirUbicacion('')} />
                  {ubicaciones.areas.length ? <Text style={styles.grupo}>Áreas</Text> : null}
                  {ubicaciones.areas.map((a) => (
                    <OpcionSelect key={`a${a.idArea}`} texto={a.nombre} activa={areaActual === a.idArea} onPress={() => elegirUbicacion(`a:${a.idArea}`)} />
                  ))}
                  <Text style={styles.grupo}>Municipios</Text>
                  {ubicaciones.municipios.map((m) => (
                    <OpcionSelect key={m} texto={m} activa={municipioActual === m} onPress={() => elegirUbicacion(m)} />
                  ))}
                </ScrollView>
              </Pressable>
            </Pressable>
          </Modal>

          {/* Lista completa de categorías (sube desde abajo) */}
          <Modal transparent visible={hojaCategorias} animationType="slide" onRequestClose={() => setHojaCategorias(false)}>
            <Pressable style={styles.backdropAbajo} onPress={() => setHojaCategorias(false)}>
              <Pressable style={styles.hoja} onPress={(e) => e.stopPropagation()}>
                <View style={styles.hojaCabeza}>
                  <Text style={styles.hojaTitulo}>Categorías</Text>
                  <Pressable style={styles.hojaCerrar} onPress={() => setHojaCategorias(false)} accessibilityLabel="Cerrar">
                    <FontAwesome6 name="xmark" size={16} color="#4b5563" solid />
                  </Pressable>
                </View>
                <ScrollView>
                  <FilaCategoria
                    texto="Todas"
                    icono="border-all"
                    cantidad={lugares.length}
                    activa={!categoriaSel}
                    onPress={() => {
                      setHojaCategorias(false);
                      setCategoriaSel('');
                    }}
                  />
                  {categorias.map((c) => (
                    <FilaCategoria
                      key={c.nombre}
                      texto={c.nombre}
                      icono={etiquetaCategoria(c.nombre).icono}
                      cantidad={c.cantidad}
                      activa={categoriaSel === c.nombre}
                      onPress={() => {
                        setHojaCategorias(false);
                        setCategoriaSel(c.nombre);
                      }}
                    />
                  ))}
                </ScrollView>
              </Pressable>
            </Pressable>
          </Modal>
        </>
      )}
    </PublicAppChrome>
  );
}

function OpcionSelect({ texto, activa, onPress }: { texto: string; activa: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.opcion} onPress={onPress}>
      <Text style={styles.opcionText}>{texto}</Text>
      {activa ? <FontAwesome6 name="check" size={14} color={AZUL} solid style={styles.opcionCheck} /> : null}
    </Pressable>
  );
}

function FilaCategoria({ texto, icono, cantidad, activa, onPress }: { texto: string; icono: string; cantidad: number; activa: boolean; onPress: () => void }) {
  return (
    <Pressable style={[styles.filaCat, { backgroundColor: activa ? AZUL_FONDO : 'transparent' }]} onPress={onPress}>
      <View style={styles.filaCatIcono}>
        <FontAwesome6 name={icono} size={15} color={AZUL_OSCURO} solid />
      </View>
      <Text style={[styles.filaCatText, { color: activa ? AZUL_OSCURO : '#374151' }]}>{texto}</Text>
      <Text style={styles.filaCatCantidad}>{cantidad}</Text>
      {activa ? <FontAwesome6 name="check" size={14} color={AZUL} solid /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#ffffff' },
  fill: { width: '100%', height: '100%' },
  filtrosSection: { padding: 16 },
  h1: { fontFamily: fonts.medium, fontSize: 24, lineHeight: 32, color: '#1f2937', textAlign: 'center', marginBottom: 8 },
  filtrosCard: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    backgroundColor: '#fff',
    padding: 12,
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  searchWrap: { position: 'relative', justifyContent: 'center' },
  searchIcon: { position: 'absolute', left: 12, zIndex: 1 },
  searchInput: {
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 999,
    paddingLeft: 36,
    paddingRight: 12,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: '#1f2937',
  },
  dosCol: { flexDirection: 'row', gap: 8 },
  selectTrigger: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  selectText: { flex: 1, fontFamily: fonts.regular, fontSize: 15, color: '#374151' },
  btnCercania: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  btnCercaniaText: { fontFamily: fonts.semibold, fontSize: 15 },
  catFila: { flexDirection: 'row', flexWrap: 'nowrap', gap: 8, overflow: 'hidden', minHeight: 34 },
  medidor: { position: 'absolute', opacity: 0, top: 0, left: 0, flexDirection: 'row', width: 4000 },
  pastilla: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  pastillaCompacta: { width: '100%', flexShrink: 1, justifyContent: 'center', gap: 4, paddingHorizontal: 6 },
  pastillaText: { fontFamily: fonts.medium, fontSize: 14 },
  pastillaTextCompacta: { fontSize: 13, flexShrink: 1 },
  extras: { flexDirection: 'row', gap: 6, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#f3f4f6' },
  extraCol: { flex: 1, minWidth: 0 },
  aviso: { paddingHorizontal: 16, marginTop: -8, fontFamily: fonts.regular, fontSize: 11, lineHeight: 18, color: '#6b7280', textAlign: 'center' },
  estado: { alignItems: 'center', gap: 8, paddingVertical: 32 },
  estadoText: { fontFamily: fonts.medium, fontSize: 15, color: '#4b5563', textAlign: 'center' },
  vacio: { paddingHorizontal: 16, marginTop: 24, alignItems: 'center' },
  vacioFila: { alignItems: 'center', gap: 12 },
  vacioText: { fontFamily: fonts.medium, fontSize: 16, color: '#374151', textAlign: 'center' },
  chipMunicipio: { backgroundColor: '#dbeafe', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  chipMunicipioText: { fontFamily: fonts.medium, fontSize: 14, color: '#1d4ed8' },
  cercanosHead: { marginTop: 32, marginBottom: 8, alignItems: 'center' },
  cercanosTitulo: { fontFamily: fonts.semibold, fontSize: 18, color: '#1f2937', textAlign: 'center', marginBottom: 4 },
  cercanosSub: { fontFamily: fonts.regular, fontStyle: 'italic', fontSize: 14, color: '#4b5563' },
  sinCercanos: { marginTop: 16, fontFamily: fonts.regular, fontStyle: 'italic', fontSize: 15, color: '#4b5563', textAlign: 'center' },
  columna: { paddingHorizontal: 16, gap: 16 },
  celda: { flex: 1, marginTop: 16, maxWidth: '50%' },
  card: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  cardFoto: { width: '100%', height: 144, backgroundColor: '#e5e7eb', position: 'relative', overflow: 'hidden' },
  cardSombra: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 40 },
  noImage: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  noImageText: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 17,
    color: '#fff',
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  cardFav: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  cardBody: { flex: 1, padding: 12, alignItems: 'center', gap: 6 },
  cardNombre: { fontFamily: fonts.semibold, fontSize: 18, lineHeight: 22, minHeight: 44, color: '#111827', textAlign: 'center' },
  cardMuni: { height: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  cardMuniText: { fontFamily: fonts.medium, fontSize: 14, color: AZUL, flexShrink: 1 },
  cardFila: { height: 28, width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, overflow: 'hidden' },
  cardHorario: { height: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, maxWidth: '100%' },
  cardHorarioText: { fontSize: 13, flexShrink: 1 },
  cardTiempo: { marginTop: 'auto', paddingTop: 4, minHeight: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  cardTiempoText: { fontFamily: fonts.regular, fontSize: 14, color: '#9c9c9c' },
  backdropCentro: { flex: 1, backgroundColor: 'rgba(2,6,23,0.35)', justifyContent: 'center', paddingHorizontal: 24 },
  selectSheet: { maxHeight: '70%', borderRadius: 12, borderWidth: 1, borderColor: '#d1d5db', backgroundColor: '#fff' },
  grupo: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: '#6b7280',
    backgroundColor: '#f9fafb',
  },
  opcion: {
    minHeight: 46,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#f1f5f9',
  },
  opcionText: { fontFamily: fonts.medium, fontSize: 15, color: '#111827', textAlign: 'center', paddingHorizontal: 22 },
  opcionCheck: { position: 'absolute', right: 16 },
  backdropAbajo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  hoja: {
    maxHeight: '75%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 16,
    paddingBottom: 24,
  },
  hojaCabeza: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  hojaTitulo: { fontFamily: fonts.semibold, fontSize: 18, color: '#111827' },
  hojaCerrar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#f3f4f6', alignItems: 'center', justifyContent: 'center' },
  filaCat: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12 },
  filaCatIcono: { width: 36, height: 36, borderRadius: 18, backgroundColor: AZUL_FONDO, alignItems: 'center', justifyContent: 'center' },
  filaCatText: { flex: 1, fontFamily: fonts.medium, fontSize: 16 },
  filaCatCantidad: { fontFamily: fonts.regular, fontSize: 14, color: '#9ca3af' },
});
