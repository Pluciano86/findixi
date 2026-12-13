// "¿En qué te puedo ayudar hoy?" — chat del guía de Findixi.
// Port de public/experience.html + public/js/paVamos.js + public/css/pa-vamos.css (motor FE v2, fe-chat).
import { FontAwesome6 } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardEvent,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';

import { PublicAppChrome } from '../src/components/layout/PublicAppChrome';
import { askFeChat, maybeLocation } from '../src/features/guia/api';
import { clearChat, loadChat, persistChat } from '../src/features/guia/chatStore';
import { followUpIdeas } from '../src/features/guia/followUps';
import { GuiaCardView } from '../src/features/guia/GuiaCardView';
import { parseRichText, plainText } from '../src/features/guia/richText';
import { GUIA_STRINGS, statusText } from '../src/features/guia/strings';
import type { GuiaCard, GuiaRole, GuiaStoredMessage } from '../src/features/guia/types';
import { useRotatingPlaceholder } from '../src/features/guia/useRotatingPlaceholder';
import { useI18n } from '../src/i18n/provider';
import { fonts } from '../src/theme/tokens';

type DisplayItem = {
  key: string;
  role: GuiaRole;
  text: string;
  cards?: GuiaCard[];
  typing?: boolean;
  status?: string;
};

let itemCounter = 0;
const nextKey = () => `m${Date.now()}-${itemCounter++}`;

function RichBubbleText({ text, style }: { text: string; style: object }) {
  return (
    <Text style={style}>
      {parseRichText(text).map((seg, i) =>
        seg.bold ? (
          <Text key={i} style={styles.bold}>
            {seg.text}
          </Text>
        ) : (
          seg.text
        )
      )}
    </Text>
  );
}

function TypingCursor() {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const id = setInterval(() => setVisible((v) => !v), 500);
    return () => clearInterval(id);
  }, []);
  return <Text style={{ opacity: visible ? 1 : 0 }}>{' ▍'}</Text>;
}

export default function GuiaScreen() {
  const router = useRouter();
  const { lang } = useI18n();
  const params = useLocalSearchParams<{ q?: string | string[] }>();

  // Conversación guardada mientras la app está abierta (en la web: sessionStorage de la pestaña).
  const initial = useRef(loadChat()).current;
  const sessionRef = useRef<string | null>(initial.session);
  const messagesRef = useRef<GuiaStoredMessage[]>(initial.messages);
  const [items, setItems] = useState<DisplayItem[]>(() =>
    initial.messages.map((m) => ({ key: nextKey(), role: m.role, text: m.text, cards: m.cards }))
  );
  const [introHidden, setIntroHidden] = useState(initial.messages.length > 0);
  const [chips, setChips] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [input, setInput] = useState('');
  const [hasMessages, setHasMessages] = useState(initial.messages.length > 0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const mountedRef = useRef(true);

  const rotating = useRotatingPlaceholder(GUIA_STRINGS.escribele, input);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e: KeyboardEvent) => setKeyboardHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(hideEvt, () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const scrollDown = useCallback(() => {
    requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
  }, []);

  const updateItem = useCallback((key: string, patch: Partial<DisplayItem>) => {
    if (!mountedRef.current) return;
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }, []);

  const ask = useCallback(
    async (raw: string) => {
      const text = String(raw || '').trim();
      if (!text || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setIntroHidden(true);
      setChips(null);
      setInput('');

      messagesRef.current = [...messagesRef.current, { role: 'user', text }];
      setHasMessages(true);
      const answerKey = nextKey();
      setItems((prev) => [
        ...prev,
        { key: nextKey(), role: 'user', text },
        { key: answerKey, role: 'guide', text: '', typing: true, status: GUIA_STRINGS.pensando },
      ]);
      scrollDown();

      let full = '';
      let answerText = '';
      let cards: GuiaCard[] = [];
      try {
        const loc = await maybeLocation(text);
        const result = await askFeChat(
          {
            question: text,
            lang,
            session: sessionRef.current,
            userLocation: loc ? { latitud: loc.latitud, longitud: loc.longitud } : null,
          },
          {
            onText: (delta) => {
              full += delta;
              answerText = full;
              updateItem(answerKey, { text: full, status: '' });
              scrollDown();
            },
            onStatus: (data) => updateItem(answerKey, { status: statusText(data) }),
            onCards: (data) => {
              cards = data;
            },
            onDone: (data) => {
              sessionRef.current = typeof data?.session === 'string' ? data.session : null;
            },
            onError: (data) => {
              answerText =
                full || (data?.error === 'timeout' ? GUIA_STRINGS.err.timeout : GUIA_STRINGS.err.completar);
              updateItem(answerKey, { text: answerText });
            },
          }
        );
        if (!result.ok) {
          answerText = result.status === 429 ? GUIA_STRINGS.err.r429 : GUIA_STRINGS.err.conectar;
          updateItem(answerKey, { text: answerText });
        } else {
          if (!full && !answerText) {
            answerText = GUIA_STRINGS.err.completar;
            updateItem(answerKey, { text: answerText });
          }
          const shown = plainText(answerText);
          messagesRef.current = [...messagesRef.current, { role: 'guide', text: shown, cards }];
          updateItem(answerKey, { cards });
          if (mountedRef.current) setChips(followUpIdeas(cards, text, shown));
        }
      } catch {
        answerText = GUIA_STRINGS.err.internet;
        updateItem(answerKey, { text: answerText });
      } finally {
        updateItem(answerKey, { typing: false, status: '' });
        busyRef.current = false;
        if (mountedRef.current) setBusy(false);
        persistChat(sessionRef.current, messagesRef.current);
        if (mountedRef.current) setHasMessages(messagesRef.current.length > 0);
        scrollDown();
      }
    },
    [lang, scrollDown, updateItem]
  );

  // Pregunta que viene del home (?q=): se envía una sola vez al abrir.
  const qHandled = useRef(false);
  useEffect(() => {
    if (qHandled.current) return;
    const q = Array.isArray(params.q) ? params.q[0] : params.q;
    if (!q || !q.trim()) return;
    qHandled.current = true;
    try {
      router.setParams({ q: undefined } as never);
    } catch {
      /* no importa si no se puede limpiar */
    }
    void ask(q.slice(0, 1000));
  }, [ask, params.q, router]);

  // La X termina la conversación: borra lo hablado y vuelve al principio.
  // Si no hay conversación, la X cierra la guía y regresa al Inicio.
  const onReset = useCallback(() => {
    if (busyRef.current) return;
    if (!messagesRef.current.length) {
      if (router.canGoBack()) router.back();
      else router.replace('/' as never);
      return;
    }
    sessionRef.current = null;
    messagesRef.current = [];
    clearChat();
    setItems([]);
    setIntroHidden(false);
    setChips(null);
    setInput('');
    setHasMessages(false);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [router]);

  const submit = useCallback(() => {
    void ask(input);
  }, [ask, input]);

  return (
    <PublicAppChrome>
      {({ contentPaddingStyle }) => (
        <View
          style={[
            styles.shell,
            { paddingTop: contentPaddingStyle.paddingTop },
            { paddingBottom: keyboardHeight > 0 ? keyboardHeight : contentPaddingStyle.paddingBottom },
          ]}
        >
          <LinearGradient
            colors={['#2d6377', '#1E3B50', '#1E3B50']}
            locations={[0, 0.7, 1]}
            start={{ x: 0.33, y: 0 }}
            end={{ x: 0.67, y: 1 }}
            style={styles.top}
          >
            <Text style={styles.topTitle} accessibilityRole="header">
              {GUIA_STRINGS.titulo}
            </Text>
            <Pressable
              onPress={onReset}
              accessibilityRole="button"
              accessibilityLabel={GUIA_STRINGS.nueva}
              style={styles.resetButton}
              hitSlop={4}
            >
              <FontAwesome6 name="xmark" size={22} color="#fff" />
            </Pressable>
          </LinearGradient>

          <ScrollView
            ref={scrollRef}
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => {
              if (hasMessages) scrollRef.current?.scrollToEnd({ animated: true });
            }}
          >
            {!introHidden ? (
              <View>
                <View style={styles.introCard}>
                  <Text style={styles.introText}>{GUIA_STRINGS.intro}</Text>
                </View>
                <View style={styles.chips}>
                  {GUIA_STRINGS.chips.map((chip) => (
                    <Pressable key={chip} style={styles.chip} onPress={() => void ask(chip)} accessibilityRole="button">
                      <Text style={styles.chipText}>{chip}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            <View accessibilityLabel={GUIA_STRINGS.conversacion} accessibilityLiveRegion="polite">
              {items.map((item) => (
                <View key={item.key}>
                  <View style={[styles.msg, item.role === 'user' ? styles.msgUser : null]}>
                    <View style={[styles.bubble, item.role === 'user' ? styles.bubbleUser : styles.bubbleGuide]}>
                      {item.role === 'user' ? (
                        <Text style={[styles.bubbleText, styles.bubbleTextUser]}>{item.text}</Text>
                      ) : (
                        <Text style={styles.bubbleText}>
                          <RichBubbleText text={item.text} style={styles.bubbleText} />
                          {item.typing ? <TypingCursor /> : null}
                        </Text>
                      )}
                    </View>
                  </View>
                  {item.status ? <Text style={styles.status}>{item.status}</Text> : null}
                  {item.cards?.length ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.cardsRow}
                      contentContainerStyle={styles.cardsRowContent}
                      snapToInterval={262}
                      decelerationRate="fast"
                    >
                      {item.cards.map((card, i) => (
                        <GuiaCardView key={`${card.ref || card.tipo}-${card.id ?? i}-${i}`} card={card} />
                      ))}
                    </ScrollView>
                  ) : null}
                </View>
              ))}
            </View>

            {chips?.length ? (
              <View style={styles.chips}>
                {chips.map((idea, i) => {
                  const primary = i === chips.length - 1;
                  return (
                    <Pressable
                      key={idea}
                      style={[styles.chip, primary ? styles.chipPrimary : null]}
                      onPress={() => void ask(idea)}
                      accessibilityRole="button"
                    >
                      <Text style={[styles.chipText, primary ? styles.chipTextPrimary : null]}>{idea}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.form}>
            <TextInput
              ref={inputRef}
              value={input}
              onChangeText={(v) => setInput(v.slice(0, 1000))}
              placeholder={rotating.placeholder}
              placeholderTextColor="#757575"
              onFocus={rotating.onFocus}
              onBlur={rotating.onBlur}
              multiline
              maxLength={1000}
              style={styles.input}
              accessibilityLabel={GUIA_STRINGS.escribele}
              returnKeyType="send"
              submitBehavior="submit"
              onSubmitEditing={submit}
            />
            <Pressable
              onPress={submit}
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={GUIA_STRINGS.enviar}
              style={[styles.send, busy ? styles.sendDisabled : null]}
            >
              <FontAwesome6 name="arrow-right" size={20} color="#fff" />
            </Pressable>
          </View>
        </View>
      )}
    </PublicAppChrome>
  );
}

const styles = StyleSheet.create({
  shell: {
    flex: 1,
    backgroundColor: '#f3f5f7',
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  topTitle: {
    flex: 1,
    margin: 0,
    fontSize: 24,
    lineHeight: 30,
    fontFamily: fonts.semibold,
    color: '#fff',
  },
  resetButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: { flex: 1 },
  scrollContent: {
    paddingVertical: 16,
    paddingHorizontal: 14,
  },
  introCard: {
    marginBottom: 12,
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
  introText: {
    fontSize: 16,
    lineHeight: 23,
    color: '#1d2b3a',
    fontFamily: fonts.regular,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 10,
  },
  chip: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#1E3B50',
    borderRadius: 999,
    paddingVertical: 8,
    paddingHorizontal: 14,
    minHeight: 40,
    justifyContent: 'center',
  },
  chipPrimary: {
    backgroundColor: '#E9893A',
    borderColor: '#E9893A',
  },
  chipText: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: fonts.regular,
    color: '#1E3B50',
  },
  chipTextPrimary: {
    color: '#1d2b3a',
    fontFamily: fonts.medium,
  },
  msg: {
    marginVertical: 12,
    flexDirection: 'row',
  },
  msgUser: {
    justifyContent: 'flex-end',
  },
  bubble: {
    paddingVertical: 11,
    paddingHorizontal: 15,
  },
  bubbleUser: {
    backgroundColor: '#1E3B50',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 6,
    borderBottomLeftRadius: 20,
    maxWidth: '82%',
  },
  bubbleGuide: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    borderBottomLeftRadius: 6,
    maxWidth: '92%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 1,
  },
  bubbleText: {
    fontSize: 16,
    lineHeight: 23,
    fontFamily: fonts.regular,
    color: '#1d2b3a',
  },
  bubbleTextUser: {
    color: '#fff',
  },
  bold: {
    fontFamily: fonts.bold,
  },
  status: {
    fontSize: 13,
    color: '#5b6a78',
    marginTop: -8,
    marginLeft: 4,
    marginBottom: 4,
    fontFamily: fonts.regular,
  },
  cardsRow: {
    marginTop: 8,
    marginBottom: 4,
    marginRight: -14,
  },
  cardsRowContent: {
    gap: 12,
    paddingTop: 2,
    paddingRight: 14,
    paddingBottom: 8,
  },
  form: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#e3e7eb',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#d6dce2',
    borderRadius: 18,
    paddingTop: 12,
    paddingBottom: 12,
    paddingHorizontal: 16,
    fontSize: 16,
    fontFamily: fonts.regular,
    color: '#1d2b3a',
    minHeight: 48,
    maxHeight: 120,
    textAlignVertical: 'center',
  },
  send: {
    width: 52,
    height: 52,
    borderRadius: 14,
    backgroundColor: '#E9893A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.5,
  },
});
