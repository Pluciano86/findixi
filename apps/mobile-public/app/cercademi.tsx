// "Cerca de mí" (port de public/cercaDeMi.html + public/js/cercaDeMi.js).
// Mapa a pantalla completa con controles arriba, hoja de abajo con los más cercanos,
// vista de lista, hoja del lugar tocado y aviso para elegir municipio si no hay ubicación.
import { FontAwesome6 } from '@expo/vector-icons';
import { calcularDistanciaHaversineKm } from '@findixi/shared';
import * as Location from 'expo-location';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Animated, Dimensions, Easing, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import MapView, { type Region } from 'react-native-maps';

import { PublicAppChrome } from '../src/components/layout/PublicAppChrome';
import {
  fetchCercaCategorias,
  fetchComerciosCercanos,
  fetchFavoritosUsuarioIds,
  fetchImagenUsuario,
  fetchMunicipiosFallback,
  fetchPlayasMapa,
  FALLBACK_USER_IMG,
  obtenerIdUsuarioActual,
} from '../src/features/cercademi/api';
import { CHIPS, ControlesMapa, type ChipClave, type GeoAviso } from '../src/features/cercademi/components/ControlesMapa';
import { HojaLugares, ListaLugares, type LugarConKm } from '../src/features/cercademi/components/Lugares';
import { LugarSeleccionado } from '../src/features/cercademi/components/LugarSeleccionado';
import { MapaAndroid, type PinWeb } from '../src/features/cercademi/components/MapaAndroid';
import { colorComercio, PinComercio, PinGrupo, PinPlaya, PinUsuario } from '../src/features/cercademi/components/Pines';
import {
  agrupar,
  contiene,
  diagonalMetros,
  distanciaMetros,
  regionConZoom,
  zoomDeRegion,
  type LatLng,
  type Size,
} from '../src/features/cercademi/geo';
import { tCerca } from '../src/features/cercademi/i18n';
import type {
  CercaCategoriaOption,
  CercaComercio,
  CercaLugar,
  CercaPlaya,
  MunicipioFallback,
  PlaceType,
} from '../src/features/cercademi/types';
import { useI18n } from '../src/i18n/provider';

const LOADER_IMG = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/loader.png';
const VISTA_INICIAL: LatLng = { latitude: 18.2208, longitude: -66.5901 };

type VistaGuardada = {
  center: LatLng;
  zoom: number;
  placeType: PlaceType;
  search: string;
  radioKm: number;
  category: string;
  open: boolean;
  favorites: boolean;
};

// En la web se guarda en sessionStorage al salir de la página; aquí, mientras la app está abierta.
let vistaGuardada: VistaGuardada | null = null;

const normalizar = (v: unknown) =>
  String(v ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

function textoErrorGeo(codigo: 1 | 2 | 3 | null): string {
  if (codigo === 1) return tCerca('cerca.geoFallbackPermissionDenied');
  if (codigo === 3) return tCerca('cerca.geoFallbackTimeout');
  if (codigo === 2) return tCerca('cerca.geoFallbackPositionUnavailable');
  return tCerca('cerca.geoFallbackUnknownError');
}

function abrirConRespaldo(nativo: string, web: string) {
  Linking.openURL(nativo).catch(() => {
    void Linking.openURL(web).catch(() => undefined);
  });
}

function elegirNavegacion(lat: number, lon: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
  const destino = `${lat},${lon}`;
  const googleNativo =
    Platform.OS === 'ios'
      ? `comgooglemaps://?daddr=${destino}&directionsmode=driving`
      : `google.navigation:q=${destino}&mode=d`;
  const googleWeb = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destino)}&travelmode=driving`;
  const wazeNativo = `waze://?ll=${lat},${lon}&navigate=yes`;
  const wazeWeb = `https://waze.com/ul?ll=${lat},${lon}&navigate=yes`;
  Alert.alert(tCerca('cerca.rutaTitulo'), tCerca('cerca.rutaBody'), [
    { text: tCerca('cerca.cancelar'), style: 'cancel' },
    { text: tCerca('cerca.rutaGoogle'), onPress: () => abrirConRespaldo(googleNativo, googleWeb) },
    { text: tCerca('cerca.rutaWaze'), onPress: () => abrirConRespaldo(wazeNativo, wazeWeb) },
  ]);
}

function Cargando() {
  const giro = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.loop(Animated.timing(giro, { toValue: 1, duration: 1000, easing: Easing.linear, useNativeDriver: true }));
    anim.start();
    return () => anim.stop();
  }, [giro]);
  const rotate = giro.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return (
    <View pointerEvents="none" style={styles.loader}>
      <Animated.Image source={{ uri: LOADER_IMG }} style={[styles.loaderImg, { transform: [{ rotate }] }]} />
    </View>
  );
}

export default function CercaDeMiScreen() {
  const router = useRouter();
  const { lang } = useI18n();
  const [guardada] = useState(() => vistaGuardada);

  // En iPhone es el MapView (Apple Maps); en Android, el mapa de la web en un WebView. Los dos tienen estos dos métodos.
  const mapRef = useRef<Pick<MapView, 'animateToRegion' | 'fitToCoordinates'> | null>(null);
  const sizeRef = useRef<Size>({ width: Dimensions.get('window').width, height: Dimensions.get('window').height * 0.7 });
  const [regionInicial] = useState<Region>(() =>
    guardada
      ? regionConZoom(guardada.center, guardada.zoom, sizeRef.current)
      : regionConZoom(VISTA_INICIAL, 15, sizeRef.current)
  );
  const [region, setRegion] = useState<Region>(regionInicial);
  const regionRef = useRef<Region>(regionInicial);
  const [size, setSize] = useState<Size>(sizeRef.current);

  // Filtros
  const [placeType, setPlaceType] = useState<PlaceType>(guardada?.placeType ?? 'all');
  const [categoria, setCategoria] = useState(guardada?.category ?? '');
  const [busqueda, setBusqueda] = useState(guardada?.search ?? '');
  const [abierto, setAbierto] = useState(guardada?.open ?? false);
  const [favoritos, setFavoritos] = useState(guardada?.favorites ?? false);
  const [radioKm, setRadioKm] = useState(guardada?.radioKm ?? 8);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [categorias, setCategorias] = useState<CercaCategoriaOption[]>([]);
  const catRef = useRef(categoria);
  const abiertoRef = useRef(abierto);
  const radioRef = useRef(radioKm);

  // Datos
  const [comercios, setComercios] = useState<CercaComercio[]>([]);
  const [playas, setPlayas] = useState<CercaPlaya[]>([]);
  const [playasError, setPlayasError] = useState(false);
  const [errorCarga, setErrorCarga] = useState(false);
  const [listo, setListo] = useState(false);
  const [favIds, setFavIds] = useState<Set<number>>(new Set());
  const [lugares, setLugares] = useState<CercaLugar[]>([]);

  // Persona
  const [usuario, setUsuario] = useState<LatLng | null>(null);
  const origenRef = useRef<LatLng | null>(guardada ? guardada.center : null);
  const [rumbo, setRumbo] = useState<number | null>(null);
  const [avatar, setAvatar] = useState(FALLBACK_USER_IMG);

  // Pantalla
  const [estado, setEstado] = useState('Buscando tu ubicación…');
  const [seleccionado, setSeleccionado] = useState<CercaLugar | null>(null);
  const [enLista, setEnLista] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [controlesAlto, setControlesAlto] = useState(130);

  // Aviso de ubicación
  const [geoVisible, setGeoVisible] = useState(false);
  const [geoAviso, setGeoAviso] = useState<GeoAviso>(null);
  const [municipios, setMunicipios] = useState<MunicipioFallback[]>([]);
  const [municipio, setMunicipio] = useState('');

  const searchCenterRef = useRef<LatLng | null>(guardada ? guardada.center : null);
  const loadedViewportRef = useRef<{ center: LatLng; zoom: number } | null>(null);
  const nearbyReqRef = useRef(0);
  const manualRef = useRef(Boolean(guardada));
  const siguiendoRef = useRef(!guardada);
  const firstFixRef = useRef(Boolean(guardada));
  const comerciosCargadosRef = useRef(Boolean(guardada));
  const ajusteHechoRef = useRef(new Set<string>());
  const viewportTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const watchRef = useRef<Location.LocationSubscription | null>(null);
  const geoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const municipiosListosRef = useRef(false);
  const montadoRef = useRef(true);

  const zoomActual = useCallback(() => zoomDeRegion(regionRef.current, sizeRef.current), []);
  const moverA = useCallback((centro: LatLng, zoom: number) => {
    mapRef.current?.animateToRegion(regionConZoom(centro, zoom, sizeRef.current), 350);
  }, []);

  const cerrarLugar = useCallback(() => setSeleccionado(null), []);

  // ---------- Carga de comercios (loadNearby) ----------
  const loadNearby = useCallback(
    async ({ background = false }: { background?: boolean } = {}) => {
      const origen = origenRef.current;
      if (!origen) return;
      if (!background) cerrarLugar();
      const req = ++nearbyReqRef.current;
      const zoomPedido = zoomActual();
      const centro = searchCenterRef.current || origen;
      if (viewportTimerRef.current) clearTimeout(viewportTimerRef.current);
      if (!background) {
        setEstado('Buscando comercios…');
        setCargando(true);
      }
      let km = Math.max(1, Number(radioRef.current) || 8);
      const cat = (catRef.current || '').trim();
      const buscar = (k: number) =>
        fetchComerciosCercanos({
          latitud: centro.latitude,
          longitud: centro.longitude,
          radioKm: k,
          categoria: cat ? Number(cat) || null : null,
          abiertoAhora: abiertoRef.current ? true : null,
        });
      try {
        let lista = await buscar(km);
        // Si no hay nada, se amplía el radio solo (hasta 80 km) para enseñar lo más cercano.
        while (!lista.length && km < 80 && req === nearbyReqRef.current) {
          km = Math.min(80, km * 2);
          lista = await buscar(km);
        }
        const ids = await fetchFavoritosUsuarioIds();
        if (req !== nearbyReqRef.current || !montadoRef.current) return;
        setFavIds(ids);
        loadedViewportRef.current = { center: centro, zoom: zoomPedido };
        setErrorCarga(false);
        setComercios(lista.map((c) => ({ ...c, favorito: ids.has(c.id) })));
        setListo(true);
      } catch (err) {
        if (req !== nearbyReqRef.current || !montadoRef.current) return;
        console.error('[cercademi] Error al cargar comercios cercanos:', err);
        setComercios([]);
        setErrorCarga(true);
        setListo(true);
      } finally {
        if (req === nearbyReqRef.current && montadoRef.current) setCargando(false);
      }
    },
    [cerrarLugar, zoomActual]
  );

  // ---------- Filtros + qué se ve (aplicarFiltros / renderPlaces) ----------
  const mostrarLoMasCercano = useCallback(
    (r: Region): boolean => {
      const clave = `${placeType}:${categoria || ''}`;
      if (ajusteHechoRef.current.has(clave)) return false;
      const candidatos = [...(placeType === 'commerce' ? [] : playas), ...(placeType === 'beach' ? [] : comercios)]
        .map((p) => ({ p, km: calcularDistanciaHaversineKm(r.latitude, r.longitude, p.latitud, p.longitud) as number }))
        .filter((x) => Number.isFinite(x.km))
        .sort((a, b) => a.km - b.km)
        .slice(0, 3);
      if (!candidatos.length) return false;
      ajusteHechoRef.current.add(clave);
      manualRef.current = true;
      siguiendoRef.current = false;
      mapRef.current?.fitToCoordinates(
        [
          { latitude: r.latitude, longitude: r.longitude },
          ...candidatos.map((x) => ({ latitude: x.p.latitud, longitude: x.p.longitud })),
        ],
        { edgePadding: { top: 50 + controlesAlto, right: 50, bottom: 50 + 200, left: 50 }, animated: true }
      );
      setEstado(placeType === 'beach' ? 'Te enseñamos las playas más cercanas' : 'Te enseñamos lo más cercano');
      return true;
    },
    [categoria, comercios, controlesAlto, placeType, playas]
  );

  useEffect(() => {
    if (!listo) return;
    const term = normalizar(busqueda);
    if (errorCarga) {
      setLugares(placeType === 'commerce' ? [] : lugaresPlayasVisibles());
      setEstado('No pudimos cargar los comercios. Mueve el mapa para volver a intentar.');
      return;
    }
    let res = comercios.filter((c) => contiene(region, c.latitud, c.longitud));
    if (term) res = res.filter((c) => normalizar(c.nombre).includes(term) || normalizar(c.descripcion).includes(term));
    if (abierto) res = res.filter((c) => c.abierto === true);
    if (favoritos && favIds.size > 0) res = res.filter((c) => favIds.has(c.id));

    const visiblesPlayas = placeType === 'commerce' ? [] : lugaresPlayasVisibles();
    const visiblesComercios = placeType === 'beach' ? [] : res;
    const todos: CercaLugar[] = [...visiblesComercios, ...visiblesPlayas];
    const hayFiltros = Boolean(term) || (placeType !== 'beach' && Boolean(categoria || abierto || favoritos));
    // (Solo cuando ya se sabe dónde está la persona o el municipio elegido.)
    if (!todos.length && !hayFiltros && origenRef.current && mostrarLoMasCercano(region)) return;

    setLugares(todos);
    const partes: string[] = [];
    if (placeType !== 'beach') partes.push(`${visiblesComercios.length} comercios`);
    if (placeType !== 'commerce') partes.push(playasError ? 'Playas no disponibles' : `${visiblesPlayas.length} playas`);
    setEstado(
      visiblesComercios.length || visiblesPlayas.length || playasError
        ? `${partes.join(' · ')} en esta zona`
        : hayFiltros
          ? 'No encontramos coincidencias con estos filtros'
          : 'No hay lugares en esta zona todavía. Aleja el mapa para ver más.'
    );

    function lugaresPlayasVisibles() {
      return playas.filter(
        (p) => contiene(region, p.latitud, p.longitud) && (!term || normalizar(`${p.nombre} ${p.municipio}`).includes(term))
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, errorCarga, region, comercios, playas, playasError, busqueda, abierto, favoritos, favIds, placeType, categoria]);

  // Si el lugar tocado ya no está entre los que se ven, se cierra su hoja (como renderMarkers).
  useEffect(() => {
    if (seleccionado && !lugares.some((l) => l.key === seleccionado.key)) setSeleccionado(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lugares]);

  // Distancia desde la persona (o el centro del mapa si no hay ubicación)
  const conKm = useMemo<LugarConKm[]>(() => {
    const o = origenRef.current ?? { latitude: region.latitude, longitude: region.longitude };
    return lugares
      .map((p) => {
        const km = calcularDistanciaHaversineKm(o.latitude, o.longitude, p.latitud, p.longitud) as number;
        return { p, km: Number.isFinite(km) ? km : null };
      })
      .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lugares, usuario, region.latitude, region.longitude]);

  const grupos = useMemo(
    () => agrupar(lugares, region, size, 55, seleccionado?.key ?? null),
    [lugares, region, size, seleccionado?.key]
  );

  // Pines para el mapa de Android (mismo agrupado que en iPhone)
  const pinsWeb = useMemo<PinWeb[]>(
    () =>
      grupos.map((g) =>
        g.tipo === 'grupo'
          ? { key: g.key, tipo: 'grupo', lat: g.latitude, lon: g.longitude, cantidad: g.items.length }
          : g.item.isBeach
            ? { key: g.item.key, tipo: 'playa', lat: g.item.latitud, lon: g.item.longitud, seleccionado: seleccionado?.key === g.item.key }
            : {
                key: g.item.key,
                tipo: 'comercio',
                lat: g.item.latitud,
                lon: g.item.longitud,
                logo: g.item.logo,
                color: colorComercio(g.item),
                seleccionado: seleccionado?.key === g.item.key,
              }
      ),
    [grupos, seleccionado?.key]
  );

  const tituloHoja = useMemo(() => {
    if (!listo) return 'Buscando lugares…';
    const n = lugares.length;
    const que = placeType === 'beach' ? (n === 1 ? 'playa' : 'playas') : n === 1 ? 'lugar' : 'lugares';
    return n ? `${n} ${que} en esta zona` : 'Nada en esta zona todavía';
  }, [listo, lugares.length, placeType]);

  // ---------- Búsqueda al mover el mapa (scheduleViewportSearch) ----------
  const programarBusquedaVista = useCallback(() => {
    if (viewportTimerRef.current) clearTimeout(viewportTimerRef.current);
    if (!manualRef.current) return;
    viewportTimerRef.current = setTimeout(() => {
      const r = regionRef.current;
      const centro = { latitude: r.latitude, longitude: r.longitude };
      const umbral = Math.max(300, Math.min(1200, diagonalMetros(r) * 0.2));
      const lv = loadedViewportRef.current;
      if (lv && distanciaMetros(centro, lv.center) < umbral && zoomActual() >= lv.zoom) return;
      searchCenterRef.current = centro;
      void loadNearby({ background: true });
    }, 750);
  }, [loadNearby, zoomActual]);

  // ---------- Aviso de ubicación (geoFallback) ----------
  const cargarMunicipios = useCallback(async () => {
    if (municipiosListosRef.current) return;
    try {
      const lista = await fetchMunicipiosFallback();
      if (!montadoRef.current) return;
      setMunicipios(lista);
      municipiosListosRef.current = true;
    } catch (err) {
      console.error('[cercademi] municipios', err);
      setGeoAviso({ texto: tCerca('cerca.geoFallbackMunicipiosError'), tono: 'error' });
    }
  }, []);

  const mostrarGeoFallback = useCallback(
    (codigo: 1 | 2 | 3 | null) => {
      setGeoVisible(true);
      setGeoAviso({ texto: textoErrorGeo(codigo), tono: 'error' });
      void cargarMunicipios();
    },
    [cargarMunicipios]
  );

  const pararUbicacion = useCallback(() => {
    watchRef.current?.remove();
    watchRef.current = null;
    if (geoTimerRef.current) clearTimeout(geoTimerRef.current);
  }, []);

  // ---------- Ubicación de la persona (locateUser) ----------
  const localizar = useCallback(async () => {
    if (watchRef.current) {
      manualRef.current = false;
      siguiendoRef.current = true;
      if (origenRef.current) moverA(origenRef.current, Math.max(15, zoomActual() || 13));
      return;
    }
    setCargando(true);
    void fetchImagenUsuario().then((src) => montadoRef.current && setAvatar(src));
    if (!firstFixRef.current) {
      siguiendoRef.current = true;
      manualRef.current = false;
    }

    try {
      let permiso = await Location.getForegroundPermissionsAsync();
      if (permiso.status !== 'granted') permiso = await Location.requestForegroundPermissionsAsync();
      if (!montadoRef.current) return;
      if (permiso.status !== 'granted') {
        setCargando(false);
        mostrarGeoFallback(1);
        return;
      }
      let tuvoPosicion = false;
      if (geoTimerRef.current) clearTimeout(geoTimerRef.current);
      geoTimerRef.current = setTimeout(() => {
        if (tuvoPosicion || !montadoRef.current) return;
        setCargando(false);
        mostrarGeoFallback(3);
      }, 10000);

      watchRef.current = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 2000, distanceInterval: 3 },
        (pos) => {
          if (!montadoRef.current) return;
          const lat = pos.coords.latitude;
          const lon = pos.coords.longitude;
          if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
          tuvoPosicion = true;
          if (geoTimerRef.current) clearTimeout(geoTimerRef.current);
          setGeoVisible(false);
          setGeoAviso(null);
          const aqui = { latitude: lat, longitude: lon };
          origenRef.current = aqui;
          setUsuario(aqui);
          const heading = pos.coords.heading;
          if (typeof heading === 'number' && Number.isFinite(heading) && heading >= 0 && (pos.coords.speed ?? 0) > 0) {
            setRumbo(heading);
          }
          if (!firstFixRef.current) {
            // Primera ubicación: vista amplia (zoom 13) para ver varias cuadras
            firstFixRef.current = true;
            moverA(aqui, 13);
          } else if (siguiendoRef.current && !manualRef.current) {
            moverA(aqui, zoomActual());
          }
          if (!comerciosCargadosRef.current) {
            comerciosCargadosRef.current = true;
            void loadNearby();
          } else {
            setCargando(false);
          }
        }
      );
    } catch (err) {
      console.warn('[cercademi] ubicación', err);
      if (!montadoRef.current) return;
      setCargando(false);
      let servicios = true;
      try {
        servicios = await Location.hasServicesEnabledAsync();
      } catch {
        servicios = true;
      }
      mostrarGeoFallback(servicios ? null : 2);
    }
  }, [loadNearby, mostrarGeoFallback, moverA, zoomActual]);

  const aplicarMunicipio = useCallback(async () => {
    const nombre = municipio.trim();
    if (!nombre) {
      setGeoAviso({ texto: tCerca('cerca.geoFallbackSelectMunicipioRequired'), tono: 'error' });
      return;
    }
    const m = municipios.find((x) => x.nombre.trim().toLowerCase() === nombre.toLowerCase());
    if (!m || !Number.isFinite(m.latitud) || !Number.isFinite(m.longitud)) {
      setGeoAviso({ texto: tCerca('cerca.geoFallbackMunicipioNoCoords'), tono: 'error' });
      return;
    }
    pararUbicacion();
    siguiendoRef.current = false;
    manualRef.current = true;
    firstFixRef.current = false;
    comerciosCargadosRef.current = false;
    setUsuario(null);
    const centro = { latitude: m.latitud, longitude: m.longitud };
    origenRef.current = centro;
    searchCenterRef.current = centro;
    moverA(centro, 12);
    await loadNearby();
    if (montadoRef.current) setGeoAviso({ texto: tCerca('cerca.geoFallbackLoadedMunicipio', { municipio: m.nombre }), tono: 'success' });
  }, [loadNearby, moverA, municipio, municipios, pararUbicacion]);

  const reintentarGeo = useCallback(() => {
    pararUbicacion();
    setGeoAviso({ texto: tCerca('cerca.geoFallbackRetrying'), tono: 'info' });
    void localizar();
  }, [localizar, pararUbicacion]);

  // ---------- Inicio ----------
  useEffect(() => {
    montadoRef.current = true;
    fetchPlayasMapa()
      .then((lista) => montadoRef.current && setPlayas(lista))
      .catch((err) => {
        console.warn('[cercademi] No se pudieron cargar las playas', err);
        if (montadoRef.current) setPlayasError(true);
      })
      .finally(() => montadoRef.current && setListo(true));
    void cargarMunicipios();
    if (guardada) void loadNearby();
    void localizar();
    return () => {
      montadoRef.current = false;
      pararUbicacion();
      if (viewportTimerRef.current) clearTimeout(viewportTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let activo = true;
    fetchCercaCategorias(lang)
      .then((lista) => activo && setCategorias(lista))
      .catch((err) => console.error('[cercademi] categorías', err));
    return () => {
      activo = false;
    };
  }, [lang]);

  // Se guarda la vista al salir (saveMapView)
  const vistaRef = useRef<VistaGuardada | null>(null);
  vistaRef.current = {
    center: { latitude: region.latitude, longitude: region.longitude },
    zoom: zoomDeRegion(region, size),
    placeType,
    search: busqueda,
    radioKm,
    category: categoria,
    open: abierto,
    favorites: favoritos,
  };
  useEffect(
    () => () => {
      if (vistaRef.current) vistaGuardada = vistaRef.current;
    },
    []
  );

  // ---------- Acciones ----------
  const seleccionar = useCallback((p: CercaLugar) => {
    siguiendoRef.current = false;
    manualRef.current = true;
    setSeleccionado(p);
  }, []);

  const onTarjetaHoja = useCallback(
    (p: CercaLugar) => {
      seleccionar(p);
      if (!contiene(regionRef.current, p.latitud, p.longitud) || zoomActual() < 15) {
        moverA({ latitude: p.latitud, longitude: p.longitud }, Math.max(zoomActual(), 15));
      }
    },
    [moverA, seleccionar, zoomActual]
  );

  const elegirChip = useCallback(
    (clave: ChipClave) => {
      const chip = CHIPS[clave];
      cerrarLugar();
      setPlaceType(chip.tipo);
      if (chip.tipo === 'beach') setFiltrosAbiertos(false);
      const cambia = (catRef.current || '') !== chip.categoria;
      catRef.current = chip.categoria;
      setCategoria(chip.categoria);
      if (cambia) void loadNearby();
    },
    [cerrarLugar, loadNearby]
  );

  const onCategoria = useCallback(
    (v: string) => {
      catRef.current = v;
      setCategoria(v);
      void loadNearby();
    },
    [loadNearby]
  );

  const onAbierto = useCallback(
    (v: boolean) => {
      abiertoRef.current = v;
      setAbierto(v);
      void loadNearby();
    },
    [loadNearby]
  );

  const onRadio = useCallback(
    (v: number) => {
      const km = Math.round(v);
      radioRef.current = km;
      setRadioKm(km);
      void loadNearby();
    },
    [loadNearby]
  );

  const onFavoritos = useCallback(
    async (v: boolean) => {
      if (!v) {
        setFavoritos(false);
        return;
      }
      const userId = await obtenerIdUsuarioActual();
      if (!userId) {
        setFavoritos(false);
        Alert.alert('', tCerca('auth.favoriteCommerce'), [
          { text: tCerca('auth.cerrar'), style: 'cancel' },
          { text: tCerca('auth.login'), onPress: () => router.push('/login?redirect=/cercademi' as never) },
        ]);
        return;
      }
      const ids = await fetchFavoritosUsuarioIds();
      if (!ids.size) {
        setFavoritos(false);
        Alert.alert(tCerca('popup.favs.titulo'), tCerca('popup.favs.msg'), [{ text: tCerca('common.aceptar') }]);
        return;
      }
      setFavIds(ids);
      setFavoritos(true);
    },
    [router]
  );

  const centrar = useCallback(() => {
    searchCenterRef.current = null;
    if (viewportTimerRef.current) clearTimeout(viewportTimerRef.current);
    manualRef.current = false;
    siguiendoRef.current = true;
    if (origenRef.current) {
      moverA(origenRef.current, Math.max(15, zoomActual() || 13));
      void loadNearby();
    } else {
      void localizar();
    }
  }, [loadNearby, localizar, moverA, zoomActual]);

  const toggleLista = useCallback(() => {
    setEnLista((v) => !v);
    cerrarLugar();
  }, [cerrarLugar]);

  const verPerfil = useCallback(
    (p: CercaLugar) => {
      if (p.isBeach) router.push({ pathname: '/playa/[id]', params: { id: String(p.id) } });
      else router.push({ pathname: '/comercio/[id]', params: { id: String(p.id) } });
    },
    [router]
  );

  const abrirGrupo = useCallback(
    (items: CercaLugar[]) => {
      manualRef.current = true;
      siguiendoRef.current = false;
      const lats = items.map((i) => i.latitud);
      const lons = items.map((i) => i.longitud);
      const mismoPunto = Math.max(...lats) - Math.min(...lats) < 1e-5 && Math.max(...lons) - Math.min(...lons) < 1e-5;
      if (mismoPunto) {
        moverA({ latitude: lats[0], longitude: lons[0] }, zoomActual() + 2);
        return;
      }
      mapRef.current?.fitToCoordinates(
        items.map((i) => ({ latitude: i.latitud, longitude: i.longitud })),
        { edgePadding: { top: 60 + controlesAlto, right: 60, bottom: 260, left: 60 }, animated: true }
      );
    },
    [controlesAlto, moverA, zoomActual]
  );

  return (
    <PublicAppChrome>
      {({ contentPaddingStyle }) => (
        <View style={[styles.pantalla, contentPaddingStyle]}>
          <View
            style={styles.area}
            onLayout={(e) => {
              const { width, height } = e.nativeEvent.layout;
              if (width > 0 && height > 0) {
                sizeRef.current = { width, height };
                setSize({ width, height });
              }
            }}
          >
            {Platform.OS === 'android' ? (
              <MapaAndroid
                ref={mapRef as never}
                style={StyleSheet.absoluteFill}
                initialRegion={regionInicial}
                pins={pinsWeb}
                usuario={usuario}
                onPinPress={(key) => {
                  const g = grupos.find((x) => (x.tipo === 'grupo' ? x.key : x.item.key) === key);
                  if (!g) return;
                  if (g.tipo === 'grupo') abrirGrupo(g.items);
                  else seleccionar(g.item);
                }}
                onPanDrag={() => {
                  manualRef.current = true;
                  siguiendoRef.current = false;
                  if (viewportTimerRef.current) clearTimeout(viewportTimerRef.current);
                }}
                onRegionChangeComplete={(r, detalles) => {
                  if (detalles?.isGesture) {
                    manualRef.current = true;
                    siguiendoRef.current = false;
                  }
                  regionRef.current = r;
                  setRegion(r);
                  programarBusquedaVista();
                }}
              />
            ) : (
              <MapView
                ref={mapRef as never}
                style={StyleSheet.absoluteFill}
                initialRegion={regionInicial}
                showsCompass={false}
                showsMyLocationButton={false}
                toolbarEnabled={false}
                moveOnMarkerPress={false}
                onPanDrag={() => {
                  manualRef.current = true;
                  siguiendoRef.current = false;
                  if (viewportTimerRef.current) clearTimeout(viewportTimerRef.current);
                }}
                onRegionChangeComplete={(r, detalles) => {
                  if (detalles?.isGesture) {
                    manualRef.current = true;
                    siguiendoRef.current = false;
                  }
                  regionRef.current = r;
                  setRegion(r);
                  programarBusquedaVista();
                }}
              >
                {grupos.map((g) => {
                  if (g.tipo === 'grupo') {
                    return (
                      <PinGrupo
                        key={g.key}
                        cantidad={g.items.length}
                        latitude={g.latitude}
                        longitude={g.longitude}
                        onPress={() => abrirGrupo(g.items)}
                      />
                    );
                  }
                  const p = g.item;
                  const sel = seleccionado?.key === p.key;
                  return p.isBeach ? (
                    <PinPlaya key={p.key} playa={p} seleccionado={sel} onPress={() => seleccionar(p)} />
                  ) : (
                    <PinComercio key={p.key} comercio={p} seleccionado={sel} onPress={() => seleccionar(p)} />
                  );
                })}
                {usuario ? (
                  <PinUsuario latitude={usuario.latitude} longitude={usuario.longitude} imagen={avatar} rumbo={rumbo} />
                ) : null}
              </MapView>
            )}

            <Pressable onPress={centrar} style={styles.centrar} accessibilityLabel="Centrar mapa en mi ubicación">
              <FontAwesome6 name="location-arrow" solid size={19} color="#fff" />
            </Pressable>

            {enLista ? (
              <ListaLugares
                lugares={conKm}
                vacio={estado}
                arriba={Math.max(150, controlesAlto + 8)}
                onLugar={(p) => {
                  setEnLista(false);
                  seleccionar(p);
                }}
              />
            ) : null}

            {seleccionado ? (
              <LugarSeleccionado
                lugar={seleccionado}
                usuario={usuario}
                onCerrar={cerrarLugar}
                onVerPerfil={() => verPerfil(seleccionado)}
                onComoLlegar={() => elegirNavegacion(seleccionado.latitud, seleccionado.longitud)}
              />
            ) : (
              <HojaLugares
                titulo={tituloHoja}
                estado={estado}
                enLista={enLista}
                lugares={conKm.slice(0, 10)}
                onToggleLista={toggleLista}
                onTarjeta={onTarjetaHoja}
              />
            )}

            <ControlesMapa
              placeType={placeType}
              categoria={categoria}
              categorias={categorias}
              busqueda={busqueda}
              onBusqueda={setBusqueda}
              onChip={elegirChip}
              filtrosAbiertos={filtrosAbiertos}
              onToggleFiltros={() => setFiltrosAbiertos((v) => !v)}
              onCategoria={onCategoria}
              abierto={abierto}
              onAbierto={onAbierto}
              favoritos={favoritos}
              onFavoritos={(v) => void onFavoritos(v)}
              radioKm={radioKm}
              onRadioCambiando={(v) => setRadioKm(Math.round(v))}
              onRadio={onRadio}
              geoVisible={geoVisible}
              geoAviso={geoAviso}
              municipios={municipios}
              municipio={municipio}
              onMunicipio={setMunicipio}
              onAplicarMunicipio={() => void aplicarMunicipio()}
              onReintentarGeo={reintentarGeo}
              onLayout={(e) => {
                // Solo la parte de arriba (buscador y botones), sin el panel de filtros abierto.
                if (!filtrosAbiertos) setControlesAlto(e.nativeEvent.layout.height);
              }}
            />

            {cargando ? <Cargando /> : null}
          </View>
        </View>
      )}
    </PublicAppChrome>
  );
}

const styles = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: '#fff' },
  area: { flex: 1, position: 'relative', overflow: 'hidden' },
  centrar: {
    position: 'absolute',
    right: 14,
    bottom: 222,
    zIndex: 500,
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#023047',
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#023047',
    shadowOpacity: 0.25,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  loader: { ...StyleSheet.absoluteFill, zIndex: 800, alignItems: 'center', justifyContent: 'center' },
  loaderImg: { width: 64, height: 64 },
});
