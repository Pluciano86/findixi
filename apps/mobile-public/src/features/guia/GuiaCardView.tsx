// Tarjeta de resultado del guía: port de card() en public/js/paVamos.js + .pv-card en public/css/pa-vamos.css.
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { fonts } from '../../theme/tokens';
import { GUIA_STRINGS } from './strings';
import type { GuiaCard } from './types';

const PLAYA_PLACEHOLDER = 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/imgPlayaNoDisponible.jpg';
const SEA: Record<string, true> = { tranquilo: true, moderado: true, picado: true, aviso: true };

function safeHttps(u: unknown): string | null {
  if (typeof u !== 'string' || !u.trim() || u === 'null') return null;
  return /^https:\/\//i.test(u.trim()) ? u.trim() : null;
}

/** Igual que fotoPlaya(): la foto real, o '' si no hay o ya es la imagen por defecto. */
function fotoPlaya(src: unknown): string {
  if (typeof src !== 'string') return '';
  const limpio = src.trim();
  if (!limpio || /imgPlayaNoDisponible/i.test(limpio)) return '';
  return limpio;
}

type ProfileRoute = { pathname: string; params: { id: string } };

/** El perfil de Findixi de la tarjeta (en la web: c.perfil → perfilPlaya/perfilLugar/perfilEvento/perfilComercio). */
export function profileRouteFor(card: GuiaCard): ProfileRoute | null {
  const perfil = typeof card.perfil === 'string' ? card.perfil.trim() : '';
  if (!perfil || !perfil.startsWith('/') || perfil.startsWith('//')) return null;
  const idFromPerfil = perfil.match(/[?&]id=([^&#]+)/)?.[1];
  const id = card.id != null && String(card.id).trim() ? String(card.id) : idFromPerfil ? decodeURIComponent(idFromPerfil) : '';
  if (!id) return null;
  let tipo = card.tipo;
  if (!tipo || !['playa', 'lugar', 'evento', 'comercio'].includes(tipo)) {
    if (/perfilPlaya/i.test(perfil)) tipo = 'playa';
    else if (/perfilLugar/i.test(perfil)) tipo = 'lugar';
    else if (/perfilEvento/i.test(perfil)) tipo = 'evento';
    else tipo = 'comercio';
  }
  const pathname =
    tipo === 'playa' ? '/playa/[id]' : tipo === 'lugar' ? '/lugar/[id]' : tipo === 'evento' ? '/evento/[id]' : '/comercio/[id]';
  return { pathname, params: { id } };
}

function eventBadge(card: GuiaCard): string | null {
  if (!card.fecha) return null;
  let fecha = card.fecha;
  try {
    const d = new Date(`${card.fecha}T12:00:00`);
    if (!Number.isNaN(d.getTime())) {
      fecha = d.toLocaleDateString('es-PR', { weekday: 'short', day: 'numeric', month: 'short' });
    }
  } catch {
    /* fecha tal cual */
  }
  return fecha + (card.horainicio ? ` · ${String(card.horainicio).slice(0, 5)}` : '');
}

const openUrl = (url: string) => {
  Linking.openURL(url).catch(() => {});
};

export function GuiaCardView({ card }: { card: GuiaCard }) {
  const router = useRouter();
  const [coverFailed, setCoverFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const cover = safeHttps(card.portada);
  const isPlaya = card.tipo === 'playa';
  const fotoReal = isPlaya ? fotoPlaya(cover || '') : '';
  const playaSinFoto = isPlaya && (!fotoReal || coverFailed);
  const coverUri = isPlaya ? (playaSinFoto ? PLAYA_PLACEHOLDER : fotoReal) : cover && !coverFailed ? cover : null;

  let badge: { text: string; estado?: string } | null = null;
  const estado = card.mar?.estado || '';
  if (isPlaya && estado && SEA[estado]) {
    badge = {
      text:
        (GUIA_STRINGS.mar[estado] || estado) +
        (card.mar?.olas_pies != null ? ` · ${GUIA_STRINGS.pies(card.mar.olas_pies)}` : ''),
      estado,
    };
  } else if (card.tipo === 'evento' && card.fecha) {
    const text = eventBadge(card);
    if (text) badge = { text };
  } else if (card.gratis === true) {
    badge = { text: GUIA_STRINGS.gratis };
  }

  const lat = Number(card.latitud);
  const lon = Number(card.longitud);
  const hasCoords = card.latitud != null && card.longitud != null && Number.isFinite(lat) && Number.isFinite(lon);
  const profile = profileRouteFor(card);
  const boleteria = card.tipo === 'evento' ? safeHttps(card.boleteria) : null;

  const openProfile = () => {
    if (profile) router.push(profile as never);
  };

  const subtitle = [card.municipio, card.minutos_aprox ? `${card.minutos_aprox} min` : null].filter(Boolean).join(' · ');
  const logoUri = card.tipo === 'comercio' ? safeHttps(card.logo) : null;

  const content = (
    <>
      {coverUri ? (
        <Image
          source={{ uri: coverUri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setCoverFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : null}
      {playaSinFoto ? (
        <View pointerEvents="none" style={styles.noImageOverlay}>
          <Text style={styles.noImageTitle}>{GUIA_STRINGS.playaNoImageTitle}</Text>
          <Text style={styles.noImageSubtitle}>{GUIA_STRINGS.playaNoImageSubtitle}</Text>
        </View>
      ) : null}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']}
        locations={[0, 0.35, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.badgeSlot}>
        {badge ? (
          <View style={[styles.badge, badge.estado ? seaBadgeStyle[badge.estado] : null]}>
            <Text style={[styles.badgeText, badge.estado ? styles.badgeTextLight : null]}>{badge.text}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.foot}>
        <View style={styles.idRow}>
          {card.tipo === 'comercio' ? (
            logoUri && !logoFailed ? (
              <Image source={{ uri: logoUri }} style={styles.logo} onError={() => setLogoFailed(true)} />
            ) : (
              <View style={styles.logo} />
            )
          ) : null}
          <View style={styles.names}>
            <Text style={styles.name}>
              {String(card.nombre || '') + (card.nombreSucursal ? ` · ${card.nombreSucursal}` : '')}
            </Text>
            {subtitle ? <Text style={styles.sub}>{subtitle}</Text> : null}
          </View>
        </View>
        <View style={styles.actions}>
          {hasCoords ? (
            <Pressable
              accessibilityRole="link"
              style={[styles.action, styles.go]}
              onPress={() => openUrl(`https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`)}
            >
              <Text style={[styles.actionText, styles.goText]}>{GUIA_STRINGS.comoLlegar}</Text>
            </Pressable>
          ) : null}
          {boleteria ? (
            <Pressable accessibilityRole="link" style={[styles.action, styles.see]} onPress={() => openUrl(boleteria)}>
              <Text style={styles.actionText}>{GUIA_STRINGS.boletos}</Text>
            </Pressable>
          ) : profile ? (
            <Pressable accessibilityRole="link" style={[styles.action, styles.see]} onPress={openProfile}>
              <Text style={styles.actionText}>{GUIA_STRINGS.ver}</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    </>
  );

  // Toda la tarjeta abre el perfil en Findixi; los botones de adentro siguen haciendo lo suyo.
  if (profile) {
    return (
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={card.nombre || GUIA_STRINGS.verPerfil}
        onPress={openProfile}
        style={({ pressed }) => [styles.card, pressed ? styles.cardPressed : null]}
      >
        {content}
      </Pressable>
    );
  }
  return <View style={styles.card}>{content}</View>;
}

const seaBadgeStyle = StyleSheet.create({
  tranquilo: { backgroundColor: '#1f7a46' },
  moderado: { backgroundColor: '#8a5a00' },
  picado: { backgroundColor: '#b3261e' },
  aviso: { backgroundColor: '#b3261e' },
}) as Record<string, object>;

const styles = StyleSheet.create({
  card: {
    width: 250,
    height: 270,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#2f7f97',
    padding: 12,
    justifyContent: 'space-between',
  },
  cardPressed: { transform: [{ scale: 0.98 }] },
  noImageOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: '45%',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 4,
    zIndex: 2,
  },
  noImageTitle: {
    color: '#fff',
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 17,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  noImageSubtitle: {
    color: '#fff',
    fontFamily: fonts.semibold,
    fontSize: 12,
    lineHeight: 15,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  badgeSlot: { alignItems: 'flex-start' },
  badge: {
    borderRadius: 999,
    paddingVertical: 5,
    paddingHorizontal: 11,
    backgroundColor: '#fff',
  },
  badgeText: { fontSize: 12, fontFamily: fonts.medium, color: '#1d2b3a' },
  badgeTextLight: { color: '#fff' },
  foot: { gap: 8 },
  idRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#fff',
    borderWidth: 3,
    borderColor: '#fff',
  },
  names: { flex: 1, minWidth: 0 },
  name: { color: '#fff', fontSize: 19, lineHeight: 21, fontFamily: fonts.semibold },
  sub: { color: 'rgba(255,255,255,0.95)', fontSize: 14, lineHeight: 20, fontFamily: fonts.regular },
  actions: { flexDirection: 'row', gap: 8 },
  action: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    padding: 8,
    minHeight: 36,
  },
  actionText: { color: '#fff', fontSize: 14, fontFamily: fonts.regular },
  go: { backgroundColor: '#D63B35' },
  goText: { fontFamily: fonts.medium },
  see: { backgroundColor: 'rgba(255,255,255,0.22)' },
});
