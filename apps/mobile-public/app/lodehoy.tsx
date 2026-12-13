// Lo de Hoy (port de public/lodehoy.html + js/lodehoy.js + js/lodehoyHoy.js + montarHoy() de js/paDivertirse.js).
// Orden igual que la web: encabezado, accesos (Eventos / Playas / Abierto), lugar, publicaciones de los comercios
// (solo si hay), "Pa' hoy", playas buenas, "¿Qué hacemos hoy?" y "Abierto ahora".
import { FontAwesome6 } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { PublicAppChrome } from '../src/components/layout/PublicAppChrome';
import {
  alternarEventoGuardado,
  cargarAbiertos,
  cargarEventos,
  cargarEventosGuardados,
  cargarGeo,
  cargarPlayas,
  guardarLugar,
  hacerEntra,
  leerLugarGuardado,
  ordenarEventosHoy,
  type AbiertosResultado,
  type EventoHoy,
  type Geo,
  type Lugar,
  type PlayasResultado,
} from '../src/features/lodehoy/api';
import { AbiertoContenido } from '../src/features/lodehoy/components/AbiertoSection';
import { EventosContenido } from '../src/features/lodehoy/components/EventosSection';
import { PlayasContenido } from '../src/features/lodehoy/components/PlayasSection';
import { PublicacionesSection, type ScrollStore } from '../src/features/lodehoy/components/PublicacionesSection';
import { QueHacemosHoySection } from '../src/features/lodehoy/components/QueHacemosHoy';
import { SelectSheet, type SelectOption } from '../src/features/lodehoy/components/SelectSheet';
import { cargarQueHacemosHoy, type QueHacemosHoy } from '../src/features/lodehoy/divertirse';
import { ubicacionSinPreguntar, type Ref } from '../src/features/lodehoy/location';
import { fechaEncabezado, fechaISO, formatearHoraEvento, horaAhoraPR } from '../src/features/lodehoy/prTime';
import { tHoy } from '../src/features/lodehoy/strings';
import { supabase } from '../src/lib/supabase';
import { fonts } from '../src/theme/tokens';

type SeccionId = 'eventos' | 'playas' | 'abierto' | 'publicaciones';

const primerValor = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const aNumero = (v: string | string[] | undefined) => {
  const n = Number(primerValor(v));
  return Number.isFinite(n) && n > 0 ? n : null;
};

function crearScrollStore() {
  let estado = { y: 0, h: 0 };
  const oyentes = new Set<() => void>();
  const store: ScrollStore & { set: (y: number, h: number) => void } = {
    get: () => estado,
    subscribe: (cb) => {
      oyentes.add(cb);
      return () => {
        oyentes.delete(cb);
      };
    },
    set: (y, h) => {
      if (y === estado.y && h === estado.h) return;
      estado = { y, h };
      oyentes.forEach((cb) => cb());
    },
  };
  return store;
}

export default function LoDeHoyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ idMunicipio?: string; idArea?: string; post?: string }>();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollStore = useMemo(crearScrollStore, []);
  const posiciones = useRef<Record<SeccionId, number>>({ eventos: 0, playas: 0, abierto: 0, publicaciones: 0 });
  const [pubY, setPubY] = useState(0);
  const [unlocked, setUnlocked] = useState(false);

  const [geo, setGeo] = useState<Geo>({ municipios: [], areas: [] });
  const [lugar, setLugar] = useState<Lugar | null>(null);
  const [refUsuario, setRefUsuario] = useState<Ref | null>(null);
  const [eventos, setEventos] = useState<EventoHoy[] | null>(null);
  const [playas, setPlayas] = useState<PlayasResultado | null>(null);
  const [abiertos, setAbiertos] = useState<AbiertosResultado | null>(null);
  const [queHacemos, setQueHacemos] = useState<QueHacemosHoy | null>(null);
  const [fallos, setFallos] = useState({ eventos: false, playas: false, abiertos: false });
  const [cargando, setCargando] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [guardados, setGuardados] = useState<Set<number>>(new Set());
  const pedidoPlayas = useRef(0);

  /* ---------- Arranque ---------- */
  useEffect(() => {
    let vivo = true;
    (async () => {
      const g = await cargarGeo().catch(() => ({ municipios: [], areas: [] }) as Geo);
      const guardado = await leerLugarGuardado();
      // El lugar guardado tiene que existir todavía en la lista
      const existe =
        guardado &&
        (guardado.tipo === 'area'
          ? g.areas.some((a) => String(a.id) === String(guardado.id))
          : g.municipios.some((m) => String(m.id) === String(guardado.id)));
      const lugarInicial = existe ? guardado : null;
      if (!vivo) return;
      setGeo(g);
      setLugar(lugarInicial);
      const ref = await ubicacionSinPreguntar().catch(() => null);
      if (!vivo) return;
      setRefUsuario(ref);
      const pedido = ++pedidoPlayas.current;
      const tareas = [
        cargarEventos(formatearHoraEvento).then((r) => vivo && setEventos(r)),
        cargarPlayas(lugarInicial, g).then((r) => vivo && pedido === pedidoPlayas.current && setPlayas(r)),
        cargarAbiertos().then((r) => vivo && setAbiertos(r)),
      ];
      const res = await Promise.allSettled(tareas);
      if (!vivo) return;
      const claves = ['eventos', 'playas', 'abiertos'] as const;
      res.forEach((r, i) => {
        if (r.status === 'rejected') {
          console.warn('Lo de Hoy:', claves[i], r.reason);
          setFallos((f) => ({ ...f, [claves[i]]: true }));
        }
      });
      setCargando(false);
    })();
    cargarQueHacemosHoy()
      .then((r) => vivo && setQueHacemos(r))
      .catch((e) => console.warn("Pa' Divertirse:", e));
    supabase.auth
      .getUser()
      .then(async ({ data }) => {
        const id = data?.user?.id || null;
        if (!vivo || !id) return;
        setUserId(id);
        const s = await cargarEventosGuardados(id).catch(() => new Set<number>());
        if (vivo) setGuardados(s);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);

  /* ---------- Lugar ---------- */
  const lugarOptions = useMemo<SelectOption[]>(
    () => [
      { value: '', label: tHoy('hoy.todaLaIsla') },
      ...geo.areas.map((a) => ({ value: `area:${a.id}`, label: a.nombre, group: tHoy('hoy.areas') })),
      ...geo.municipios.map((m) => ({ value: `municipio:${m.id}`, label: m.nombre, group: tHoy('hoy.municipios') })),
    ],
    [geo]
  );

  const cambiarLugar = useCallback(
    (value: string) => {
      const [tipo, id] = value.split(':');
      const fuente = tipo === 'area' ? geo.areas : geo.municipios;
      const x = (fuente as { id: number | string; nombre: string }[]).find((f) => String(f.id) === id);
      const nuevo: Lugar | null = x ? { tipo: tipo as Lugar['tipo'], id: x.id, nombre: x.nombre } : null;
      setLugar(nuevo);
      void guardarLugar(nuevo);
      // Eventos y abiertos se filtran al momento; las playas se vuelven a evaluar
      const pedido = ++pedidoPlayas.current;
      cargarPlayas(nuevo, geo)
        .then((r) => {
          if (pedido === pedidoPlayas.current) {
            setPlayas(r);
            setFallos((f) => ({ ...f, playas: false }));
          }
        })
        .catch((e) => {
          console.warn('Lo de Hoy: playas', e);
          if (pedido === pedidoPlayas.current) setFallos((f) => ({ ...f, playas: true }));
        });
    },
    [geo]
  );

  const entra = useMemo(() => hacerEntra(lugar, geo), [lugar, geo]);
  const lugarKey = lugar ? `${lugar.tipo}:${lugar.id}` : '';

  const eventosVista = useMemo(() => {
    if (!eventos) return null;
    const lista = eventos.filter((e) => entra(e.municipio));
    const hoyIso = fechaISO(0);
    return {
      hoy: ordenarEventosHoy(
        lista.filter((e) => e.fecha === hoyIso),
        refUsuario,
        geo
      ),
      luego: lista.filter((e) => e.fecha !== hoyIso),
    };
  }, [eventos, entra, refUsuario, geo]);

  const abiertosEnLugar = useMemo(() => (abiertos ? abiertos.comercios.filter((c) => entra(c.municipio)) : []), [abiertos, entra]);

  const chips = useMemo(() => {
    const elegidas = playas?.elegidas || [];
    if (!elegidas.length) return { temp: null as number | null, n: 0 };
    const temps = elegidas.map((b) => b.e.tiempo?.temp).filter((t): t is number => Number.isFinite(t));
    return { temp: temps.length ? Math.round(temps.reduce((s, x) => s + x, 0) / temps.length) : null, n: elegidas.length };
  }, [playas]);

  /* ---------- Mi agenda ---------- */
  const onToggleGuardado = useCallback(
    async (e: EventoHoy) => {
      let id = userId;
      if (!id) {
        const { data } = await supabase.auth.getUser();
        id = data?.user?.id || null;
        if (id) setUserId(id);
      }
      if (!id) {
        Alert.alert(tHoy('auth.titulo'), tHoy('auth.agenda'), [
          { text: tHoy('auth.cancelar'), style: 'cancel' },
          { text: tHoy('auth.ir'), onPress: () => router.push('/login?redirect=/lodehoy' as never) },
        ]);
        return;
      }
      const r = await alternarEventoGuardado(id, e.id, guardados.has(e.id), e.fecha);
      if (r == null) {
        Alert.alert(tHoy('auth.noSeGuardo'));
        return;
      }
      setGuardados((prev) => {
        const s = new Set(prev);
        if (r) s.add(e.id);
        else s.delete(e.id);
        return s;
      });
    },
    [userId, guardados, router]
  );

  /* ---------- Scroll ---------- */
  const irA = (id: SeccionId) => {
    scrollRef.current?.scrollTo({ y: Math.max(0, posiciones.current[id] - 8), animated: true });
  };
  const marcar = (id: SeccionId) => (e: { nativeEvent: { layout: { y: number } } }) => {
    posiciones.current[id] = e.nativeEvent.layout.y;
    if (id === 'publicaciones') setPubY(e.nativeEvent.layout.y);
  };

  const elegidas = playas?.elegidas || [];
  const mostrarEventos = Boolean(eventosVista) && !fallos.eventos;
  const mostrarPlayas = elegidas.length > 0 && !fallos.playas;
  const mostrarAbierto = Boolean(abiertos?.comercios.length) && !fallos.abiertos;

  return (
    <PublicAppChrome>
      {({ onScroll, scrollEventThrottle, contentPaddingStyle }) => (
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[contentPaddingStyle, styles.contenido]}
          scrollEventThrottle={scrollEventThrottle}
          onTouchStart={() => {
            if (!unlocked) setUnlocked(true);
          }}
          onLayout={(e) => scrollStore.set(scrollStore.get().y, e.nativeEvent.layout.height)}
          onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => {
            onScroll(e);
            scrollStore.set(e.nativeEvent.contentOffset.y, e.nativeEvent.layoutMeasurement.height);
            if (!unlocked) setUnlocked(true);
          }}
        >
          {/* Encabezado */}
          <View style={styles.hero}>
            <Text style={styles.fecha}>{fechaEncabezado().toUpperCase()}</Text>
            <Text style={styles.h1}>{tHoy('hoy.titulo')}</Text>
            <Text style={styles.heroSub}>{tHoy('hoy.sub')}</Text>
            {chips.temp != null || chips.n > 0 ? (
              <View style={styles.heroChips}>
                {chips.temp != null ? (
                  <View style={styles.heroChip}>
                    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                      <Circle cx={12} cy={12} r={4} stroke="#ffb703" strokeWidth={2} strokeLinecap="round" />
                      <Path
                        d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"
                        stroke="#ffb703"
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                    </Svg>
                    <Text style={styles.heroChipTxt}>{tHoy('hoy.chipTemp', { temp: chips.temp })}</Text>
                  </View>
                ) : null}
                {chips.n > 0 ? (
                  <View style={styles.heroChip}>
                    <Svg width={15} height={15} viewBox="0 0 24 24" fill="none">
                      <Path
                        d="M2 12c2-2 4-2 6 0s4 2 6 0 4-2 6 0M2 17c2-2 4-2 6 0s4 2 6 0 4-2 6 0"
                        stroke="#8ecae6"
                        strokeWidth={2}
                        strokeLinecap="round"
                      />
                    </Svg>
                    <Text style={styles.heroChipTxt}>{tHoy('hoy.chipPlayas', { n: chips.n })}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* Accesos */}
          <View style={styles.nav}>
            {(
              [
                ['eventos', 'hoy.secEventos'],
                ['playas', 'hoy.secPlayas'],
                ['abierto', 'hoy.secAbierto'],
              ] as const
            ).map(([id, clave]) => (
              <Pressable key={id} style={styles.navBtn} onPress={() => irA(id)}>
                <Text style={styles.navTxt}>{tHoy(clave)}</Text>
              </Pressable>
            ))}
          </View>

          {/* Lugar */}
          <View style={styles.lugarWrap}>
            <SelectSheet
              value={lugarKey}
              options={lugarOptions}
              onChange={cambiarLugar}
              accessibilityLabel={tHoy('hoy.lugar')}
              style={styles.lugar}
              textStyle={styles.lugarTxt}
              leading={<FontAwesome6 name="location-dot" size={15} color="#c2570c" />}
            />
          </View>

          {/* Publicaciones de los comercios (solo si hay) */}
          <View onLayout={marcar('publicaciones')}>
            <PublicacionesSection
              initialMunicipioId={aNumero(params.idMunicipio)}
              initialAreaId={aNumero(params.idArea)}
              highlightPostId={aNumero(params.post)}
              offsetY={pubY}
              scrollStore={scrollStore}
              unlocked={unlocked}
              onScrollTo={(y) => scrollRef.current?.scrollTo({ y, animated: true })}
            />
          </View>

          {cargando ? <Text style={styles.cargando}>{tHoy('hoy.cargando')}</Text> : null}

          {/* Pa' hoy */}
          <View onLayout={marcar('eventos')}>
            {mostrarEventos && eventosVista ? (
              <View style={styles.seccion}>
                <View style={styles.cabeza}>
                  <Text style={styles.h2}>{tHoy('hoy.paHoy')}</Text>
                  <Pressable onPress={() => router.push('/eventos' as never)}>
                    <Text style={styles.link}>{tHoy('hoy.verEventos')}</Text>
                  </Pressable>
                </View>
                <EventosContenido
                  hoy={eventosVista.hoy}
                  luego={eventosVista.luego}
                  lugarNombre={lugar?.nombre || null}
                  version={lugarKey}
                  guardados={guardados}
                  onToggleGuardado={(e) => void onToggleGuardado(e)}
                />
              </View>
            ) : null}
          </View>

          {/* Playas buenas */}
          <View onLayout={marcar('playas')}>
            {mostrarPlayas && playas ? (
              <View style={styles.seccionPlayas}>
                <View style={[styles.cabeza, styles.px]}>
                  <Text style={styles.h2}>{tHoy('hoy.playasTitulo')}</Text>
                  <Pressable onPress={() => router.push('/playas' as never)}>
                    <Text style={styles.link}>{tHoy('hoy.verMas')}</Text>
                  </Pressable>
                </View>
                <PlayasContenido
                  elegidas={elegidas}
                  fueraDelLugar={playas.fueraDelLugar}
                  lugarNombre={lugar?.nombre || ''}
                  hora={horaAhoraPR()}
                />
              </View>
            ) : null}
          </View>

          {/* ¿Qué hacemos hoy? */}
          {queHacemos ? (
            <View style={styles.seccionDivertirse}>
              <QueHacemosHoySection datos={queHacemos} />
            </View>
          ) : null}

          {/* Abierto ahora */}
          <View onLayout={marcar('abierto')}>
            {mostrarAbierto && abiertos ? (
              <View style={styles.seccionAbierto}>
                <View style={styles.cabeza}>
                  <Text style={styles.h2}>{tHoy('hoy.abiertoTitulo')}</Text>
                  <Pressable onPress={() => router.push('/cercademi' as never)}>
                    <Text style={styles.link}>{tHoy('hoy.cercaDeMi')}</Text>
                  </Pressable>
                </View>
                {abiertosEnLugar.length ? (
                  <AbiertoContenido
                    enLugar={abiertosEnLugar}
                    categorias={abiertos.categorias}
                    refUsuario={refUsuario}
                    version={lugarKey}
                  />
                ) : (
                  <Text style={styles.vacio}>{tHoy('hoy.nadaAbiertoEn', { lugar: lugar?.nombre || '' })}</Text>
                )}
              </View>
            ) : null}
          </View>
        </ScrollView>
      )}
    </PublicAppChrome>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#f6f8fa' },
  contenido: { paddingBottom: 24 },
  hero: { backgroundColor: '#023047', paddingHorizontal: 20, paddingTop: 22, paddingBottom: 26 },
  fecha: { fontSize: 13, letterSpacing: 1.5, color: '#8ecae6', fontFamily: fonts.medium },
  h1: { marginTop: 4, fontSize: 40, lineHeight: 44, color: '#ffffff', fontFamily: fonts.bold },
  heroSub: { marginTop: 10, fontSize: 15, lineHeight: 21, color: '#d7e6ee', fontFamily: fonts.light },
  heroChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  heroChipTxt: { fontSize: 13, color: '#ffffff', fontFamily: fonts.regular },
  nav: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
  navBtn: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#dde6ec',
    borderRadius: 999,
    paddingVertical: 9,
  },
  navTxt: { fontSize: 14, color: '#023047', fontFamily: fonts.medium },
  lugarWrap: { paddingHorizontal: 16, paddingTop: 12 },
  lugar: {
    gap: 8,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#dde6ec',
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 14,
    paddingVertical: 10,
  },
  lugarTxt: { fontSize: 15, color: '#023047', fontFamily: fonts.medium },
  cargando: { paddingHorizontal: 16, paddingTop: 24, fontSize: 14, color: '#6b7280', textAlign: 'center', fontFamily: fonts.regular },
  seccion: { paddingHorizontal: 16, paddingTop: 20 },
  seccionPlayas: { paddingTop: 28 },
  seccionDivertirse: { paddingHorizontal: 16, paddingTop: 28 },
  seccionAbierto: { paddingHorizontal: 16, paddingTop: 28 },
  px: { paddingHorizontal: 16 },
  cabeza: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  h2: { fontSize: 22, color: '#023047', fontFamily: fonts.semibold, flexShrink: 1 },
  link: { fontSize: 14, color: '#c2570c', fontFamily: fonts.medium },
  vacio: { marginTop: 12 + 8, fontSize: 14, color: '#52677a', fontFamily: fonts.regular },
});
