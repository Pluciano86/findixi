// "De los comercios": publicaciones de hoy de los comercios (port de public/js/lodehoy.js).
// Solo aparece cuando hay publicaciones y se queda aunque un filtro deje la lista vacía.
import { FontAwesome6 } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Linking, Modal, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { SvgUri } from 'react-native-svg';

import { requestUserLocation } from '../../../lib/location';
import { supabase } from '../../../lib/supabase';
import { fonts } from '../../../theme/tokens';
import { formatHoraPR } from '../prTime';
import {
  buildStoragePublicUrl,
  cargarPublicaciones,
  getComercioLogoUrl,
  getPostUrl,
  getProfileUrl,
  LIKE_OFF_ICON_URL,
  LIKE_ON_ICON_URL,
  loadFavoritosDelUsuario,
  loadLikesDelUsuario,
  SHARE_ICON_URL,
  toggleFavorito,
  toggleLike,
  toNumber,
  type Publicacion,
  type PublicacionesData,
} from '../publicaciones';
import { tHoy } from '../strings';
import { ClipVideo, mediaStyles, useImageSize, useMediaFrame } from './FeedMedia';
import { SelectSheet, type SelectOption } from './SelectSheet';

const AUDIO_PREF_KEY = 'lodehoy_audio_enabled';

export type ScrollStore = {
  get: () => { y: number; h: number };
  subscribe: (cb: () => void) => () => void;
};

type Orden = '' | 'recientes' | 'antiguos' | 'cercania';
type FilterState = { scopeType: 'area' | 'municipio'; scopeValue: string; categoriaId: string; orden: Orden };

type Props = {
  /** idMunicipio / idArea iniciales (como ?idMunicipio= / ?idArea= en la web). */
  initialMunicipioId?: number | null;
  initialAreaId?: number | null;
  /** ?post= : publicación a resaltar. */
  highlightPostId?: number | null;
  /** Posición de la sección dentro del contenido del ScrollView. */
  offsetY: number;
  scrollStore: ScrollStore;
  /** La persona ya tocó o movió la pantalla (desbloquea el audio, como en la web). */
  unlocked: boolean;
  onScrollTo: (y: number) => void;
};

const distanciaKm = (a: { lat: number; lon: number } | null, lat2: number, lon2: number) => {
  if (!a || !Number.isFinite(lat2) || !Number.isFinite(lon2)) return Number.POSITIVE_INFINITY;
  const rad = Math.PI / 180;
  const dLat = (lat2 - a.lat) * rad;
  const dLon = (lon2 - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
};

function pedirLogin(router: ReturnType<typeof useRouter>, mensaje: string) {
  Alert.alert(tHoy('auth.titulo'), mensaje, [
    { text: tHoy('auth.cancelar'), style: 'cancel' },
    { text: tHoy('auth.ir'), onPress: () => router.push('/login?redirect=/lodehoy' as never) },
  ]);
}

/* ---------- Tarjeta de una publicación ---------- */
type PostCardProps = {
  post: Publicacion;
  data: PublicacionesData;
  favorito: boolean;
  meGusta: boolean;
  active: boolean;
  audioEnabled: boolean;
  resaltada: boolean;
  onFavorito: () => void;
  onMeGusta: () => void;
  onShare: () => void;
  onOpenMedia: () => void;
  onToggleAudio: () => void;
};

function PostCard({
  post,
  data,
  favorito,
  meGusta,
  active,
  audioEnabled,
  resaltada,
  onFavorito,
  onMeGusta,
  onShare,
  onOpenMedia,
  onToggleAudio,
}: PostCardProps) {
  const router = useRouter();
  const comercioId = toNumber(post.idcomercio) || 0;
  const comercio = data.comercioById.get(comercioId);
  const nombre = comercio?.nombre || tHoy('pub.comercio');
  const municipio = comercio?.municipio || 'Puerto Rico';
  const titulo = String(post.titulo || '').trim();
  const texto = String(post.texto || '').trim();
  const mediaUrl = buildStoragePublicUrl(post.media_path);
  const esVideo = post.media_tipo === 'video';
  const sinAudio = post.media_has_audio === false;
  const [width, setWidth] = useState(0);
  const [videoSize, setVideoSize] = useState<{ w: number; h: number } | null>(null);
  const imageSize = useImageSize(mediaUrl, !esVideo);
  const size = esVideo ? videoSize : imageSize;
  const frame = useMediaFrame(width, size);

  return (
    <View style={[styles.card, resaltada ? styles.cardResaltada : null]}>
      <View style={styles.cardHeader}>
        <Pressable
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel="Favorito del comercio"
          accessibilityState={{ selected: favorito }}
          onPress={onFavorito}
        >
          <FontAwesome6 name="heart" iconStyle={favorito ? 'solid' : 'regular'} size={24} color={favorito ? '#ef4444' : '#1f2937'} />
        </Pressable>
        <Pressable
          style={styles.perfil}
          accessibilityLabel={`Ver perfil de ${nombre}`}
          onPress={() => router.push({ pathname: '/comercio/[id]', params: { id: String(comercioId) } } as never)}
        >
          <Image source={{ uri: getComercioLogoUrl(comercio?.logo) }} style={styles.logo} />
          <View style={styles.perfilTxt}>
            <Text style={styles.comercioNombre} numberOfLines={1}>
              {nombre}
            </Text>
            <Text style={styles.comercioMuni} numberOfLines={1}>
              {municipio}
            </Text>
          </View>
        </Pressable>
        <View style={styles.acciones}>
          <Pressable
            style={[styles.iconBtn, meGusta ? styles.meGustaOn : null]}
            accessibilityRole="button"
            accessibilityLabel="Me gusta del comercio"
            accessibilityState={{ selected: meGusta }}
            onPress={onMeGusta}
          >
            <SvgUri uri={meGusta ? LIKE_ON_ICON_URL : LIKE_OFF_ICON_URL} width={32} height={32} />
          </Pressable>
          <Pressable style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Compartir publicación" onPress={onShare}>
            <SvgUri uri={SHARE_ICON_URL} width={32} height={32} />
          </Pressable>
        </View>
      </View>

      <Pressable
        onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}
        onPress={onOpenMedia}
        style={[mediaStyles.frame, { height: frame.height }]}
      >
        {mediaUrl ? (
          esVideo ? (
            <ClipVideo
              uri={mediaUrl}
              active={active}
              muted={sinAudio || !audioEnabled}
              clipStart={post.clip_start_sec}
              clipEnd={post.clip_end_sec}
              contentFit={frame.portrait ? 'cover' : 'contain'}
              onSize={setVideoSize}
            />
          ) : (
            <Image
              source={{ uri: mediaUrl }}
              style={StyleSheet.absoluteFill}
              resizeMode={frame.portrait ? 'cover' : 'contain'}
              accessibilityLabel={`Publicación de ${nombre}`}
            />
          )
        ) : null}
        {esVideo ? (
          <View style={styles.audioWrap}>
            {sinAudio ? (
              <Text style={styles.sinAudio}>{tHoy('pub.sinAudio')}</Text>
            ) : (
              <Pressable
                style={[styles.audioBtn, audioEnabled ? styles.audioBtnOn : null]}
                accessibilityRole="button"
                accessibilityLabel={audioEnabled ? 'Silenciar videos' : 'Activar audio de videos'}
                onPress={onToggleAudio}
              >
                <FontAwesome6
                  name={audioEnabled ? 'volume-high' : 'volume-xmark'}
                  size={12}
                  color={audioEnabled ? '#047857' : '#374151'}
                />
              </Pressable>
            )}
          </View>
        ) : null}
      </Pressable>

      <View style={styles.cardBody}>
        {titulo ? (
          <Text style={styles.titulo} numberOfLines={2}>
            {titulo}
          </Text>
        ) : null}
        {texto ? (
          <Text style={styles.texto} numberOfLines={3}>
            {texto}
          </Text>
        ) : null}
        <Text style={styles.publicado}>{tHoy('pub.publicado', { hora: formatHoraPR(post.created_at) || '—' })}</Text>
      </View>
    </View>
  );
}

/* ---------- Visor a pantalla completa ---------- */
function MediaViewer({
  post,
  audioEnabled,
  onClose,
}: {
  post: Publicacion | null;
  audioEnabled: boolean;
  onClose: () => void;
}) {
  const url = post ? buildStoragePublicUrl(post.media_path) : '';
  return (
    <Modal visible={Boolean(post)} animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.viewer}>
        <View style={styles.viewerContent}>
          {post && url ? (
            post.media_tipo === 'video' ? (
              <ClipVideo
                uri={url}
                active
                muted={post.media_has_audio === false || !audioEnabled}
                clipStart={post.clip_start_sec}
                clipEnd={post.clip_end_sec}
                contentFit="contain"
                nativeControls
              />
            ) : (
              <Image source={{ uri: url }} style={StyleSheet.absoluteFill} resizeMode="contain" />
            )
          ) : null}
        </View>
        <Pressable style={styles.viewerClose} accessibilityLabel="Cerrar visor" onPress={onClose}>
          <FontAwesome6 name="xmark" size={20} color="#ffffff" />
        </Pressable>
      </View>
    </Modal>
  );
}

/* ---------- Compartir ---------- */
function ShareSheet({ post, data, onClose }: { post: Publicacion | null; data: PublicacionesData; onClose: () => void }) {
  const payload = useMemo(() => {
    if (!post) return null;
    const comercioId = toNumber(post.idcomercio) || 0;
    const comercioNombre = String(data.comercioById.get(comercioId)?.nombre || tHoy('pub.comercio'));
    const titulo = String(post.titulo || '').trim();
    const resumen = String(post.texto || titulo || '').trim();
    const resumenCorto = resumen.length > 120 ? `${resumen.slice(0, 117)}...` : resumen;
    const postUrl = getPostUrl(post.id);
    const profileUrl = getProfileUrl(comercioId);
    const text = resumenCorto ? `${comercioNombre}: ${resumenCorto}` : tHoy('pub.enLoDeHoy', { nombre: comercioNombre });
    return { postUrl, fullText: `${text}\n${postUrl}\n${tHoy('pub.perfil', { url: profileUrl })}` };
  }, [post, data]);

  const compartir = async (canal: 'whatsapp' | 'facebook' | 'sms' | 'copy') => {
    if (!payload) return;
    onClose();
    try {
      if (canal === 'whatsapp') {
        await Linking.openURL(`https://wa.me/?text=${encodeURIComponent(payload.fullText)}`);
      } else if (canal === 'facebook') {
        await Linking.openURL(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(payload.postUrl)}`);
      } else if (canal === 'sms') {
        const sep = Platform.OS === 'ios' ? '&' : '?';
        await Linking.openURL(`sms:${sep}body=${encodeURIComponent(payload.fullText)}`);
      } else {
        // La app no tiene portapapeles: se abre el menú de compartir del teléfono con el enlace (tiene "Copiar").
        await Share.share({ message: payload.postUrl, url: payload.postUrl });
      }
    } catch {
      /* el teléfono no pudo abrir la app */
    }
  };

  return (
    <Modal visible={Boolean(post)} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.shareBackdrop} onPress={onClose}>
        <Pressable style={styles.shareSheet} onPress={() => undefined}>
          <View style={styles.shareHead}>
            <Text style={styles.shareTitulo}>{tHoy('pub.compartir')}</Text>
            <Pressable accessibilityLabel="Cerrar compartir" onPress={onClose} hitSlop={8}>
              <FontAwesome6 name="xmark" size={18} color="#6b7280" />
            </Pressable>
          </View>
          <View style={styles.shareGrid}>
            <Pressable style={[styles.shareBtn, { backgroundColor: '#16a34a' }]} onPress={() => void compartir('whatsapp')}>
              <Text style={styles.shareBtnTxt}>{tHoy('pub.whatsapp')}</Text>
            </Pressable>
            <Pressable style={[styles.shareBtn, { backgroundColor: '#2563eb' }]} onPress={() => void compartir('facebook')}>
              <Text style={styles.shareBtnTxt}>{tHoy('pub.facebook')}</Text>
            </Pressable>
            <Pressable style={[styles.shareBtn, { backgroundColor: '#334155' }]} onPress={() => void compartir('sms')}>
              <Text style={styles.shareBtnTxt}>{tHoy('pub.sms')}</Text>
            </Pressable>
            <Pressable style={[styles.shareBtn, { backgroundColor: '#e5e7eb' }]} onPress={() => void compartir('copy')}>
              <Text style={[styles.shareBtnTxt, { color: '#111827' }]}>{tHoy('pub.copiar')}</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/* ---------- Sección ---------- */
export function PublicacionesSection({
  initialMunicipioId,
  initialAreaId,
  highlightPostId,
  offsetY,
  scrollStore,
  unlocked,
  onScrollTo,
}: Props) {
  const router = useRouter();
  const [data, setData] = useState<PublicacionesData | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [favoritos, setFavoritos] = useState<Set<number>>(new Set());
  const [meGustas, setMeGustas] = useState<Set<number>>(new Set());
  const [likesCount, setLikesCount] = useState<Map<number, number>>(new Map());
  const [filtros, setFiltros] = useState<FilterState>(() => {
    if (initialMunicipioId && initialMunicipioId > 0) {
      return { scopeType: 'municipio', scopeValue: String(initialMunicipioId), categoriaId: '', orden: '' };
    }
    if (initialAreaId && initialAreaId > 0) {
      return { scopeType: 'area', scopeValue: String(initialAreaId), categoriaId: '', orden: '' };
    }
    return { scopeType: 'area', scopeValue: '', categoriaId: '', orden: '' };
  });
  const [ubicacionInteracted, setUbicacionInteracted] = useState(Boolean(
    (initialMunicipioId && initialMunicipioId > 0) || (initialAreaId && initialAreaId > 0)
  ));
  const [categoriaSelect, setCategoriaSelect] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [visor, setVisor] = useState<Publicacion | null>(null);
  const [compartir, setCompartir] = useState<Publicacion | null>(null);
  const [activos, setActivos] = useState<Set<number>>(new Set());
  const [resaltada, setResaltada] = useState<number | null>(null);
  const [seMostro, setSeMostro] = useState(false);
  const listY = useRef(0);
  const rects = useRef(new Map<number, { y: number; h: number }>());
  const resaltadoHecho = useRef(false);

  // Preferencia de audio guardada
  useEffect(() => {
    AsyncStorage.getItem(AUDIO_PREF_KEY)
      .then((raw) => {
        if (raw === '0') setAudioEnabled(false);
      })
      .catch(() => undefined);
  }, []);
  // Al primer toque o movimiento, la web activa el audio (registerAutoplayUnlockHandlers)
  useEffect(() => {
    if (!unlocked) return;
    setAudioEnabled(true);
    AsyncStorage.setItem(AUDIO_PREF_KEY, '1').catch(() => undefined);
  }, [unlocked]);

  const cargarUsuario = useCallback(async (comercioIds: number[]) => {
    const { data: u } = await supabase.auth.getUser();
    const id = u?.user?.id || null;
    setUserId(id);
    if (!id) {
      setFavoritos(new Set());
      setMeGustas(new Set());
      return null;
    }
    const [favs, likes] = await Promise.all([loadFavoritosDelUsuario(id), loadLikesDelUsuario(id, comercioIds)]);
    setFavoritos(favs);
    setMeGustas(likes);
    return id;
  }, []);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const d = await cargarPublicaciones();
      if (!vivo) return;
      setData(d);
      setLikesCount(new Map(d.likesCountByComercio));
      const ids = [...new Set(d.publicaciones.map((p) => toNumber(p.idcomercio)).filter((x): x is number => Boolean(x)))];
      await cargarUsuario(ids).catch(() => null);
    })();
    return () => {
      vivo = false;
    };
  }, [cargarUsuario]);

  const comercioIds = useMemo(
    () => [...new Set((data?.publicaciones || []).map((p) => toNumber(p.idcomercio)).filter((x): x is number => Boolean(x)))],
    [data]
  );

  const lista = useMemo(() => {
    if (!data) return [];
    const scopeValue = toNumber(filtros.scopeValue);
    const categoriaId = toNumber(filtros.categoriaId);
    const likes = (p: Publicacion) => Number(likesCount.get(toNumber(p.idcomercio) || 0) || 0);
    return data.publicaciones
      .filter((p) => {
        if (!scopeValue) return true;
        const c = data.comercioById.get(toNumber(p.idcomercio) || 0);
        return filtros.scopeType === 'municipio' ? c?.idMunicipio === scopeValue : c?.idArea === scopeValue;
      })
      .filter((p) => !categoriaId || (data.categoriasByComercio.get(toNumber(p.idcomercio) || 0) || []).includes(categoriaId))
      .sort((a, b) => {
        const la = likes(a);
        const lb = likes(b);
        if (la !== lb) return lb - la;
        if (filtros.orden === 'cercania') {
          const ca = data.comercioById.get(toNumber(a.idcomercio) || 0);
          const cb = data.comercioById.get(toNumber(b.idcomercio) || 0);
          const da = distanciaKm(coords, Number(ca?.latitud), Number(ca?.longitud));
          const db = distanciaKm(coords, Number(cb?.latitud), Number(cb?.longitud));
          if (da !== db) return da - db;
        }
        const ta = new Date(a.created_at).getTime();
        const tb = new Date(b.created_at).getTime();
        return filtros.orden === 'antiguos' ? ta - tb : tb - ta;
      });
  }, [data, filtros, likesCount, coords]);

  useEffect(() => {
    if (lista.length && !seMostro) setSeMostro(true);
  }, [lista.length, seMostro]);

  // Videos que se reproducen: los que se ven al menos a la mitad
  const recalcularActivos = useCallback(() => {
    const { y, h } = scrollStore.get();
    const next = new Set<number>();
    if (!visor) {
      rects.current.forEach((r, id) => {
        const top = offsetY + listY.current + r.y;
        const visible = Math.max(0, Math.min(top + r.h, y + h) - Math.max(top, y));
        if (r.h > 0 && visible / r.h >= 0.5) next.add(id);
      });
    }
    setActivos((prev) => {
      if (prev.size === next.size && [...next].every((id) => prev.has(id))) return prev;
      return next;
    });
  }, [scrollStore, offsetY, visor]);

  useEffect(() => scrollStore.subscribe(recalcularActivos), [scrollStore, recalcularActivos]);
  useEffect(() => {
    recalcularActivos();
  }, [recalcularActivos, lista]);

  // ?post= : lleva a la publicación y la resalta 2.5 s
  const intentarResaltar = useCallback(
    (id: number) => {
      if (resaltadoHecho.current || !highlightPostId || id !== highlightPostId) return;
      const r = rects.current.get(id);
      if (!r) return;
      resaltadoHecho.current = true;
      const { h } = scrollStore.get();
      onScrollTo(Math.max(0, offsetY + listY.current + r.y - (h - r.h) / 2));
      setResaltada(id);
      setTimeout(() => setResaltada(null), 2500);
    },
    [highlightPostId, offsetY, onScrollTo, scrollStore]
  );

  const conSesion = useCallback(
    async (mensaje: string): Promise<string | null> => {
      if (userId) return userId;
      const id = await cargarUsuario(comercioIds).catch(() => null);
      if (id) return id;
      pedirLogin(router, mensaje);
      return null;
    },
    [userId, cargarUsuario, comercioIds, router]
  );

  const onFavorito = useCallback(
    async (comercioId: number) => {
      const id = await conSesion(tHoy('auth.favorito'));
      if (!id) return;
      const r = await toggleFavorito(id, comercioId, favoritos.has(comercioId));
      if (r == null) return;
      setFavoritos((prev) => {
        const s = new Set(prev);
        if (r) s.add(comercioId);
        else s.delete(comercioId);
        return s;
      });
    },
    [conSesion, favoritos]
  );

  const onMeGusta = useCallback(
    async (comercioId: number) => {
      const id = await conSesion(tHoy('auth.meGusta'));
      if (!id) return;
      const antes = meGustas.has(comercioId);
      const r = await toggleLike(id, comercioId, antes);
      if (r == null) return;
      setMeGustas((prev) => {
        const s = new Set(prev);
        if (r) s.add(comercioId);
        else s.delete(comercioId);
        return s;
      });
      if (r !== antes) {
        setLikesCount((prev) => {
          const m = new Map(prev);
          const n = Number(m.get(comercioId) || 0);
          m.set(comercioId, r ? n + 1 : Math.max(0, n - 1));
          return m;
        });
      }
    },
    [conSesion, meGustas]
  );

  const toggleAudio = useCallback(() => {
    setAudioEnabled((prev) => {
      const next = !prev;
      AsyncStorage.setItem(AUDIO_PREF_KEY, next ? '1' : '0').catch(() => undefined);
      return next;
    });
  }, []);

  if (!data || !seMostro) return null;

  /* ----- Filtros ----- */
  const isMunicipio = filtros.scopeType === 'municipio';
  const scopeOpt = (tipo: string, valor = '') => `scope:${tipo}:${valor}`;
  const ubicacionOptions: SelectOption[] = [
    { value: 'placeholder:localidad', label: tHoy('pub.localidad') },
    { value: 'mode:area', label: tHoy('pub.porArea') },
    { value: 'mode:municipio', label: tHoy('pub.porMunicipio') },
    { value: scopeOpt(filtros.scopeType), label: isMunicipio ? tHoy('pub.municipioTodos') : tHoy('pub.areaTodas') },
    ...(isMunicipio
      ? data.municipiosCatalog.filter((m) => m.id).map((m) => ({ value: scopeOpt('municipio', String(m.id)), label: m.nombre || `Municipio ${m.id}` }))
      : data.areasCatalog.filter((a) => a.idArea).map((a) => ({ value: scopeOpt('area', String(a.idArea)), label: a.nombre || `Área ${a.idArea}` }))),
  ];
  const actualScope = scopeOpt(filtros.scopeType, filtros.scopeValue);
  const ubicacionValue = !ubicacionInteracted
    ? 'placeholder:localidad'
    : ubicacionOptions.some((o) => o.value === actualScope)
      ? actualScope
      : scopeOpt(filtros.scopeType);

  const usadas = new Set<number>();
  data.publicaciones.forEach((p) => (data.categoriasByComercio.get(toNumber(p.idcomercio) || 0) || []).forEach((id) => usadas.add(id)));
  const categoriaOptions: SelectOption[] = [
    { value: '', label: tHoy('pub.categorias') },
    { value: '__all__', label: tHoy('pub.todasCategorias') },
    ...[...usadas]
      .map((id) => ({ id, nombre: data.categoriaNombreById.get(id) || `Categoría ${id}` }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
      .map((c) => ({ value: String(c.id), label: c.nombre })),
  ];
  const ordenOptions: SelectOption[] = [
    { value: '', label: tHoy('pub.ordenaPor') },
    { value: 'recientes', label: tHoy('pub.recientes') },
    { value: 'antiguos', label: tHoy('pub.antiguos') },
    { value: 'cercania', label: tHoy('pub.cercania') },
  ];

  const onUbicacion = (value: string) => {
    if (value === 'placeholder:localidad') {
      setUbicacionInteracted(false);
      setFiltros((f) => ({ ...f, scopeValue: '' }));
      return;
    }
    if (value.startsWith('mode:')) {
      setUbicacionInteracted(true);
      setFiltros((f) => ({ ...f, scopeType: value === 'mode:municipio' ? 'municipio' : 'area', scopeValue: '' }));
      return;
    }
    const [, tipo, ...resto] = value.split(':');
    setUbicacionInteracted(true);
    setFiltros((f) => ({ ...f, scopeType: tipo === 'municipio' ? 'municipio' : 'area', scopeValue: resto.join(':') }));
  };

  const onCategoria = (value: string) => {
    setCategoriaSelect(value);
    setFiltros((f) => ({ ...f, categoriaId: value === '__all__' ? '' : value }));
  };

  const onOrden = async (value: string) => {
    const orden = (['recientes', 'antiguos', 'cercania'].includes(value) ? value : '') as Orden;
    if (orden === 'cercania' && !coords) {
      const loc = await requestUserLocation().catch(() => null);
      if (!loc) {
        setFiltros((f) => ({ ...f, orden: 'recientes' }));
        return;
      }
      setCoords({ lat: loc.latitude, lon: loc.longitude });
    }
    setFiltros((f) => ({ ...f, orden }));
  };

  const vacioTexto = data.publicaciones.length > 0 && lista.length === 0 ? tHoy('pub.vacioFiltro') : tHoy('pub.vacio');

  return (
    <View style={styles.section}>
      <Text style={styles.h2}>{tHoy('hoy.publicaciones')}</Text>
      <View style={styles.filtrosBox}>
        <View style={styles.filtrosGrid}>
          <SelectSheet
            value={ubicacionValue}
            options={ubicacionOptions}
            onChange={onUbicacion}
            style={styles.select}
            textStyle={styles.selectTxt}
            chevronColor="#374151"
            chevronSize={9}
          />
          <SelectSheet
            value={categoriaSelect}
            options={categoriaOptions}
            onChange={onCategoria}
            style={styles.select}
            textStyle={styles.selectTxt}
            chevronColor="#374151"
            chevronSize={9}
          />
          <SelectSheet
            value={filtros.orden}
            options={ordenOptions}
            onChange={(v) => void onOrden(v)}
            style={styles.select}
            textStyle={styles.selectTxt}
            chevronColor="#374151"
            chevronSize={9}
          />
        </View>
      </View>
      {!lista.length ? <Text style={styles.vacio}>{vacioTexto}</Text> : null}
      <View style={styles.lista} onLayout={(e) => (listY.current = e.nativeEvent.layout.y)}>
        {lista.map((post) => {
          const comercioId = toNumber(post.idcomercio) || 0;
          return (
            <View
              key={post.id}
              onLayout={(e) => {
                const { y, height } = e.nativeEvent.layout;
                if (post.media_tipo === 'video' || post.id === highlightPostId) rects.current.set(post.id, { y, h: height });
                if (post.media_tipo === 'video') recalcularActivos();
                intentarResaltar(post.id);
              }}
            >
              <PostCard
                post={post}
                data={data}
                favorito={favoritos.has(comercioId)}
                meGusta={meGustas.has(comercioId)}
                active={activos.has(post.id) && !visor}
                audioEnabled={audioEnabled && unlocked}
                resaltada={resaltada === post.id}
                onFavorito={() => void onFavorito(comercioId)}
                onMeGusta={() => void onMeGusta(comercioId)}
                onShare={() => setCompartir(post)}
                onOpenMedia={() => setVisor(post)}
                onToggleAudio={toggleAudio}
              />
            </View>
          );
        })}
      </View>
      <MediaViewer post={visor} audioEnabled={audioEnabled} onClose={() => setVisor(null)} />
      <ShareSheet post={compartir} data={data} onClose={() => setCompartir(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { paddingHorizontal: 16, paddingTop: 20, gap: 12 },
  h2: { fontSize: 22, fontFamily: fonts.semibold, color: '#023047' },
  filtrosBox: { borderRadius: 16, borderWidth: 1, borderColor: '#e5e7eb', backgroundColor: '#ffffff', padding: 8 },
  filtrosGrid: { flexDirection: 'row', gap: 8 },
  select: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    backgroundColor: '#f9fafb',
    paddingHorizontal: 8,
  },
  selectTxt: { fontSize: 12, color: '#374151', fontFamily: fonts.regular },
  vacio: { fontSize: 14, color: '#6b7280', textAlign: 'center', fontFamily: fonts.regular },
  lista: { gap: 16 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  cardResaltada: { borderWidth: 2, borderColor: '#EC7F25' },
  cardHeader: { paddingHorizontal: 12, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  meGustaOn: { backgroundColor: '#fff1f2', borderWidth: 1, borderColor: '#fecdd3' },
  perfil: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: '#e5e7eb' },
  perfilTxt: { flex: 1, minWidth: 0 },
  comercioNombre: { fontSize: 14, fontFamily: fonts.semibold, color: '#111827' },
  comercioMuni: { fontSize: 12, color: '#6b7280', fontFamily: fonts.regular },
  acciones: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  audioWrap: { position: 'absolute', right: 8, bottom: 8, zIndex: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
  sinAudio: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.95)',
    fontSize: 10,
    fontFamily: fonts.semibold,
    color: '#374151',
    overflow: 'hidden',
  },
  audioBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderWidth: 1,
    borderColor: '#f3f4f6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioBtnOn: { borderColor: '#a7f3d0' },
  cardBody: { paddingHorizontal: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#f3f4f6', gap: 8 },
  titulo: { fontSize: 18, lineHeight: 22.5, fontFamily: fonts.semibold, color: '#111827', textAlign: 'center' },
  texto: { fontSize: 16, lineHeight: 22, fontFamily: fonts.regular, color: '#374151', textAlign: 'center' },
  publicado: { fontSize: 13, lineHeight: 16, fontFamily: fonts.regular, color: '#6b7280', textAlign: 'center' },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' },
  viewerContent: { flex: 1, margin: 12 },
  viewerClose: {
    position: 'absolute',
    top: 48,
    right: 16,
    zIndex: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end', alignItems: 'center', padding: 16 },
  shareSheet: {
    width: '100%',
    maxWidth: 448,
    backgroundColor: '#ffffff',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.25,
    shadowRadius: 25,
    elevation: 12,
  },
  shareHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  shareTitulo: { fontSize: 16, fontFamily: fonts.semibold, color: '#111827' },
  shareGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shareBtn: { width: '48.5%', flexGrow: 1, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, alignItems: 'center' },
  shareBtnTxt: { color: '#ffffff', fontSize: 14, fontFamily: fonts.medium },
});
