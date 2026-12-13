// Caja del home "¿En qué te puedo ayudar hoy?" (#exploraFindixiSection en public/index.html).
// Port de public/js/homeExperience.js + public/css/home-experience.css.
import { FontAwesome6 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native';

import { frequentSearches, type FrequentSearch } from '../../features/guia/searchTags';
import { GUIA_STRINGS } from '../../features/guia/strings';
import { useRotatingPlaceholder } from '../../features/guia/useRotatingPlaceholder';
import { supabase } from '../../lib/supabase';
import { fonts } from '../../theme/tokens';

const TAG_GAP = 6;

export function HomeExperienceBox() {
  const router = useRouter();
  const [value, setValue] = useState('');
  const [nombre, setNombre] = useState('');
  const [tags, setTags] = useState<FrequentSearch[]>([]);
  const [containerWidth, setContainerWidth] = useState(0);
  const [tagWidths, setTagWidths] = useState<Record<number, number>>({});
  const inputRef = useRef<TextInputInstance>(null);
  const revisionRef = useRef(0);

  const rotating = useRotatingPlaceholder(GUIA_STRINGS.preguntale, value);

  const openExperience = useCallback(
    (text: string) => {
      const q = text.trim();
      if (!q) {
        inputRef.current?.focus();
        return;
      }
      router.push({ pathname: '/guia', params: { q: q.slice(0, 1000) } } as never);
    },
    [router]
  );

  const personalize = useCallback(async (userId: string | null | undefined) => {
    const current = ++revisionRef.current;
    setNombre('');
    setTags([]);
    setTagWidths({});
    if (!userId) return;
    try {
      const [profile, memory] = await Promise.all([
        supabase.from('usuarios').select('nombre').eq('id', userId).maybeSingle(),
        supabase.from('fe_user_memory').select('consent,messages').eq('user_id', userId).maybeSingle(),
      ]);
      if (current !== revisionRef.current) return;
      const name = String((profile.data as { nombre?: string | null } | null)?.nombre || '')
        .trim()
        .split(/\s+/)[0];
      if (name) setNombre(name);
      const mem = memory.data as { consent?: boolean | null; messages?: unknown } | null;
      if (memory.error || !mem?.consent) return;
      setTags(frequentSearches(mem.messages));
    } catch {
      /* La búsqueda sigue disponible aunque no cargue la personalización. */
    }
  }, []);

  // Al cambiar de cuenta se borra lo anterior enseguida y se vuelve a cargar.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      revisionRef.current += 1;
      setNombre('');
      setTags([]);
      const scheduled = revisionRef.current;
      setTimeout(() => {
        if (scheduled === revisionRef.current) void personalize(session?.user?.id);
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, [personalize]);

  // Cada vez que el home vuelve a verse (en la web: pageshow).
  useFocusEffect(
    useCallback(() => {
      const current = revisionRef.current;
      supabase.auth
        .getSession()
        .then(({ data }) => {
          if (current === revisionRef.current) void personalize(data.session?.user?.id);
        })
        .catch(() => {});
    }, [personalize])
  );

  // Igual que fitTags(): solo se ven las búsquedas que caben en una línea.
  const visibleCount = (() => {
    if (!containerWidth) return tags.length;
    let used = 0;
    for (let i = 0; i < tags.length; i += 1) {
      const w = tagWidths[i];
      if (w == null) return tags.length;
      const next = used + w + (i ? TAG_GAP : 0);
      if (next > containerWidth) return i;
      used = next;
    }
    return tags.length;
  })();

  const title = nombre ? GUIA_STRINGS.tituloNombre(nombre) : GUIA_STRINGS.titulo;

  return (
    <View style={styles.section}>
      <View style={styles.box}>
        <View style={styles.intro}>
          <LinearGradient
            pointerEvents="none"
            colors={['#16778a', 'rgba(22,119,138,0)']}
            locations={[0, 0.65]}
            start={{ x: 1, y: 0 }}
            end={{ x: 0.2, y: 0.9 }}
            style={StyleSheet.absoluteFill}
          />
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          <View style={styles.form}>
            <TextInput
              ref={inputRef}
              value={value}
              onChangeText={(v) => setValue(v.slice(0, 1000))}
              placeholder={rotating.placeholder}
              placeholderTextColor="#62757c"
              onFocus={rotating.onFocus}
              onBlur={rotating.onBlur}
              maxLength={1000}
              autoComplete="off"
              autoCorrect
              returnKeyType="send"
              onSubmitEditing={() => openExperience(value)}
              accessibilityLabel={GUIA_STRINGS.queEncontrar}
              style={styles.input}
            />
            <Pressable
              onPress={() => openExperience(value)}
              accessibilityRole="button"
              accessibilityLabel={GUIA_STRINGS.preguntar}
              style={styles.submit}
            >
              <FontAwesome6 name="arrow-right" size={16} color="#fff" />
            </Pressable>
          </View>
          {tags.length ? (
            <View>
              <Text style={styles.historyLabel}>{GUIA_STRINGS.recientes}</Text>
              <View
                style={styles.tags}
                accessibilityLabel={GUIA_STRINGS.anteriores}
                onLayout={(e: LayoutChangeEvent) => setContainerWidth(e.nativeEvent.layout.width)}
              >
                {tags.map((item, index) => (
                  <Pressable
                    key={`${item.label}-${index}`}
                    onPress={() => openExperience(item.question)}
                    accessibilityRole="button"
                    accessibilityHint={item.question}
                    onLayout={(e: LayoutChangeEvent) => {
                      const w = e.nativeEvent.layout.width;
                      setTagWidths((prev) => (prev[index] === w ? prev : { ...prev, [index]: w }));
                    }}
                    style={[styles.tag, index >= visibleCount ? styles.tagHidden : null]}
                    disabled={index >= visibleCount}
                  >
                    <Text style={styles.tagText} numberOfLines={1}>
                      {item.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: 16,
    marginTop: 8,
    marginBottom: 16,
  },
  box: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#dce8ec',
    borderRadius: 24,
    backgroundColor: '#f5fafb',
    shadowColor: '#023047',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.05,
    shadowRadius: 12,
    elevation: 2,
  },
  intro: {
    paddingTop: 22,
    paddingHorizontal: 18,
    paddingBottom: 22,
    backgroundColor: '#023047',
  },
  title: {
    fontSize: 29,
    lineHeight: 35,
    fontFamily: fonts.semibold,
    letterSpacing: -0.5,
    color: '#fff',
    marginTop: 16,
  },
  form: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    padding: 6,
    borderRadius: 16,
    marginTop: 18,
    shadowColor: '#001b28',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 4,
  },
  input: {
    flex: 1,
    minWidth: 0,
    padding: 8,
    color: '#123d4e',
    fontSize: 15,
    fontFamily: fonts.regular,
  },
  submit: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#ef8125',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyLabel: {
    marginTop: 16,
    color: '#bdebf2',
    fontSize: 12,
    lineHeight: 16,
    fontFamily: fonts.medium,
  },
  tags: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    overflow: 'hidden',
    gap: TAG_GAP,
    marginTop: 7,
  },
  tag: {
    flexShrink: 0,
    maxWidth: '100%',
    minHeight: 40,
    justifyContent: 'center',
    paddingVertical: 6,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.05)',
  },
  tagHidden: {
    opacity: 0,
  },
  tagText: {
    fontSize: 12,
    lineHeight: 16,
    color: '#e3f5f8',
    fontFamily: fonts.regular,
  },
});
