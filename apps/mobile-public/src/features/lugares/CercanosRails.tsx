// Carruseles "cerca de" (tarjetas de cardComercioSlide / cardLugarSlide / cardPlayaSlide de la web).
import { formatearTelefonoDisplay, formatearTelefonoHref } from '@findixi/shared';
import { FontAwesome, FontAwesome6 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SvgCssUri } from 'react-native-svg/css';

import { openExternalUrl } from '../../lib/external-link';
import { fonts } from '../../theme/tokens';
import { Etiqueta } from './Etiqueta';
import { CATEGORIA_CORTA, CATEGORIA_ICONO, etiquetaPrecioSlide, formatTiempoMinutos, normalizarTexto, PLACEHOLDER_LUGAR } from './helpers';
import type { CercanoComida, CercanoLugar, CercanoPlaya } from './nearby';

type TituloProps = { titulo: string; nombre?: string; subtitulo?: string };

function Titulo({ titulo, nombre, subtitulo }: TituloProps) {
  return (
    <View style={styles.tituloWrap}>
      <Text style={styles.titulo}>
        {titulo}
        {nombre ? <Text style={styles.tituloNombre}>{` ${nombre}`}</Text> : null}
      </Text>
      {subtitulo ? <Text style={styles.subtitulo}>{subtitulo}</Text> : null}
    </View>
  );
}

export function CercanosComidaRail({ items, ...titulo }: TituloProps & { items: CercanoComida[] }) {
  const router = useRouter();
  if (!items.length) return null;
  return (
    <View style={styles.section}>
      <Titulo {...titulo} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.list}>
        {items.map((card) => (
          <View key={`comida-${card.id}`} style={[styles.shadow, styles.foodWidth]}>
            <Pressable style={[styles.card, styles.foodWidth]} onPress={() => router.push({ pathname: '/comercio/[id]', params: { id: String(card.id) } })}>
              <View style={styles.foodHeader}>
                <Image source={{ uri: card.portadaUrl }} style={styles.fill} resizeMode="cover" />
                <View style={styles.foodLogoWrap}>
                  <Image source={{ uri: card.logoUrl }} style={styles.fill} resizeMode="cover" />
                </View>
              </View>
              <View style={styles.foodInfo}>
                <Text style={styles.foodName} numberOfLines={2}>
                  {card.nombre}
                </Text>
                {card.categoriaLabel ? (
                  <Text style={styles.foodCategory} numberOfLines={1}>
                    {card.categoriaLabel}
                  </Text>
                ) : null}
                {card.telefono ? (
                  <Pressable
                    style={styles.phonePill}
                    onPress={() => {
                      const href = formatearTelefonoHref(card.telefono);
                      if (href) void openExternalUrl(href);
                    }}
                  >
                    <FontAwesome name="phone" size={10} color="#ffffff" />
                    <Text style={styles.phoneText} numberOfLines={1}>
                      {formatearTelefonoDisplay(card.telefono)}
                    </Text>
                  </Pressable>
                ) : null}
                <View style={styles.metaLine}>
                  <FontAwesome name="map-pin" size={11} color="#3ea6c4" />
                  <Text style={[styles.metaText, { color: '#3ea6c4' }]}>{card.municipio}</Text>
                </View>
                <View style={styles.metaLine}>
                  <FontAwesome name="car" size={11} color="#ef4444" />
                  <Text style={styles.metaText}>{formatTiempoMinutos(card.minutos)}</Text>
                </View>
              </View>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

export function LugaresCercanosRail({ items, ...titulo }: TituloProps & { items: CercanoLugar[] }) {
  const router = useRouter();
  if (!items.length) return null;
  return (
    <View style={styles.section}>
      <Titulo {...titulo} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.list, { gap: 12 }]}>
        {items.map((card) => {
          const clave = normalizarTexto(card.categoriaPrincipal);
          const cat = CATEGORIA_CORTA[clave] ? { corto: CATEGORIA_CORTA[clave], icono: CATEGORIA_ICONO[clave] } : null;
          const precio = etiquetaPrecioSlide(card);
          return (
            <View key={`lugar-${card.id}`} style={[styles.shadow, styles.placeWidth]}>
              <Pressable style={[styles.card, styles.placeWidth]} onPress={() => router.push({ pathname: '/lugar/[id]', params: { id: String(card.id) } })}>
                <View style={styles.placePhoto}>
                  <Image source={{ uri: card.imagenUrl || PLACEHOLDER_LUGAR }} style={styles.fill} resizeMode="cover" />
                  {!card.tieneImagen ? (
                    <View style={styles.noImage}>
                      <Text style={styles.noImageText}>Lo sentimos</Text>
                      <Text style={styles.noImageText}>Imagen no disponible</Text>
                    </View>
                  ) : null}
                  <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']} style={styles.placeShade} pointerEvents="none" />
                  <View style={styles.placeTextWrap} pointerEvents="none">
                    <Text style={styles.placeName} numberOfLines={1}>
                      {card.nombre}
                    </Text>
                    <View style={styles.placeMetaRow}>
                      <FontAwesome name="map-pin" size={13} color="rgba(255,255,255,0.9)" />
                      <Text style={styles.placeMeta} numberOfLines={1}>
                        {card.municipio}
                        {card.minutos ? ' · ' : ''}
                      </Text>
                      {card.minutos ? (
                        <>
                          <FontAwesome6 name="car" size={12} color="rgba(255,255,255,0.9)" solid />
                          <Text style={styles.placeMeta}>{` ${formatTiempoMinutos(card.minutos)}`}</Text>
                        </>
                      ) : null}
                    </View>
                  </View>
                </View>
                <View style={styles.placeChips}>
                  {cat ? <Etiqueta texto={cat.corto} icono={cat.icono} shrink={false} /> : null}
                  <Etiqueta texto={precio.texto} icono="tag" estilo={precio.estilo} shrink={false} />
                </View>
              </Pressable>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function PlayasCercanasRail({ items, ...titulo }: TituloProps & { items: CercanoPlaya[] }) {
  const router = useRouter();
  if (!items.length) return null;
  return (
    <View style={styles.section}>
      <Titulo {...titulo} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.list}>
        {items.map((card) => (
          <View key={`playa-${card.id}`} style={[styles.shadow, styles.foodWidth]}>
            <Pressable style={[styles.card, styles.foodWidth]} onPress={() => router.push({ pathname: '/playa/[id]', params: { id: String(card.id) } })}>
              <Image source={{ uri: card.imagenUrl }} style={styles.beachImage} resizeMode="cover" />
              <View style={styles.beachInfo}>
                <Text style={styles.beachName} numberOfLines={2}>
                  {card.nombre}
                </Text>
                {card.clima?.estado ? (
                  <View style={styles.metaLine}>
                    {card.clima.iconoUrl ? (
                      card.clima.iconoUrl.toLowerCase().includes('.svg') ? (
                        <SvgCssUri uri={card.clima.iconoUrl} width={16} height={16} />
                      ) : (
                        <Image source={{ uri: card.clima.iconoUrl }} style={{ width: 16, height: 16 }} />
                      )
                    ) : null}
                    <Text style={styles.beachWeather} numberOfLines={1}>
                      {card.clima.estado}
                    </Text>
                  </View>
                ) : null}
                <View style={[styles.metaLine, { marginTop: 4 }]}>
                  <FontAwesome name="map-pin" size={11} color="#3ea6c4" />
                  <Text style={styles.metaText}>{card.municipio}</Text>
                </View>
                <View style={styles.metaLine}>
                  <FontAwesome name="car" size={11} color="#ef4444" />
                  <Text style={styles.metaText}>{formatTiempoMinutos(card.minutos)}</Text>
                </View>
              </View>
            </Pressable>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 32,
    width: '100%',
  },
  tituloWrap: {
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  titulo: {
    fontFamily: fonts.medium,
    fontSize: 18,
    lineHeight: 26,
    color: '#1f2937',
    textAlign: 'center',
  },
  tituloNombre: {
    fontFamily: fonts.medium,
    color: '#1f2937',
  },
  subtitulo: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 4,
  },
  list: {
    paddingVertical: 6,
    paddingHorizontal: 16,
    gap: 8,
  },
  shadow: {
    borderRadius: 16,
    backgroundColor: '#fff',
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.13,
    shadowRadius: 5,
    elevation: 3,
    marginVertical: 1,
  },
  card: {
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#fff',
  },
  fill: {
    width: '100%',
    height: '100%',
  },
  foodWidth: {
    width: 160,
  },
  foodHeader: {
    width: '100%',
    height: 96,
    backgroundColor: '#e5e7eb',
  },
  foodLogoWrap: {
    position: 'absolute',
    left: '50%',
    bottom: -24,
    marginLeft: -28,
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#fff',
    elevation: 6,
  },
  foodInfo: {
    paddingTop: 32,
    paddingHorizontal: 8,
    paddingBottom: 10,
    alignItems: 'center',
  },
  foodName: {
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 15,
    color: '#111827',
  },
  foodCategory: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: '#6b7280',
  },
  phonePill: {
    marginTop: 4,
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    backgroundColor: '#dc2626',
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  phoneText: {
    color: '#ffffff',
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 2,
  },
  metaText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: '#4b5563',
  },
  placeWidth: {
    width: 320,
  },
  placePhoto: {
    width: '100%',
    height: 176,
    backgroundColor: '#e5e7eb',
  },
  noImage: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 56,
  },
  noImageText: {
    color: '#fff',
    fontFamily: fonts.bold,
    fontSize: 16,
    textShadowColor: 'rgba(0,0,0,0.85)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  placeShade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 96,
  },
  placeTextWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  placeName: {
    color: '#fff',
    fontFamily: fonts.semibold,
    fontSize: 18,
    lineHeight: 22,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  placeMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  placeMeta: {
    color: 'rgba(255,255,255,0.9)',
    fontFamily: fonts.medium,
    fontSize: 14,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    flexShrink: 1,
  },
  placeChips: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    overflow: 'hidden',
  },
  beachImage: {
    width: '100%',
    height: 96,
    backgroundColor: '#e5e7eb',
  },
  beachInfo: {
    paddingTop: 8,
    paddingHorizontal: 8,
    paddingBottom: 10,
    alignItems: 'center',
  },
  beachName: {
    textAlign: 'center',
    fontFamily: fonts.semibold,
    fontSize: 14,
    lineHeight: 16,
    minHeight: 32,
    color: '#111827',
  },
  beachWeather: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: '#4b5563',
  },
});
