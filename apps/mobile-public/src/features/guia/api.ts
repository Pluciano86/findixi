// Cliente del motor FE v2 (/.netlify/functions/fe-chat), igual que public/js/paVamos.js.
// La respuesta llega como Server-Sent Events (text, status, cards, done, error).
// Se usa expo/fetch porque el fetch de React Native no entrega el cuerpo en partes.
import { fetch as expoFetch } from 'expo/fetch';
import * as Location from 'expo-location';

import { requestUserLocation } from '../../lib/location';
import { supabase } from '../../lib/supabase';
import type { GuiaCard } from './types';

export const FE_CHAT_ENDPOINT = 'https://test.findixi.com/.netlify/functions/fe-chat';

export type FeChatPosition = { latitud: number; longitud: number; at: number };

export type FeChatHandlers = {
  onText: (delta: string) => void;
  onStatus: (data: unknown) => void;
  onCards: (cards: GuiaCard[]) => void;
  onDone: (data: { session?: string | null; loggedIn?: boolean }) => void;
  onError: (data: { error?: string }) => void;
};

export type FeChatRequest = {
  question: string;
  lang: string;
  session: string | null;
  userLocation: { latitud: number; longitud: number } | null;
};

export type FeChatResult = { ok: true } | { ok: false; status: number };

function parseEvent(raw: string): [string, unknown] | null {
  const event = raw.match(/^event: (.+)$/m)?.[1];
  const data = raw.match(/^data: (.+)$/m)?.[1];
  if (!event || !data) return null;
  try {
    return [event.trim(), JSON.parse(data)];
  } catch {
    return null;
  }
}

function dispatch(handlers: FeChatHandlers, event: string, data: unknown) {
  if (event === 'text') handlers.onText(typeof data === 'string' ? data : String(data ?? ''));
  else if (event === 'status') handlers.onStatus(data);
  else if (event === 'cards') handlers.onCards(Array.isArray(data) ? (data as GuiaCard[]) : []);
  else if (event === 'done') handlers.onDone((data || {}) as { session?: string | null });
  else if (event === 'error') handlers.onError((data || {}) as { error?: string });
}

function drain(buffer: string, handlers: FeChatHandlers): string {
  let rest = buffer.replace(/\r\n/g, '\n');
  let index = rest.indexOf('\n\n');
  while (index !== -1) {
    const parsed = parseEvent(rest.slice(0, index));
    rest = rest.slice(index + 2);
    if (parsed) dispatch(handlers, parsed[0], parsed[1]);
    index = rest.indexOf('\n\n');
  }
  return rest;
}

/**
 * Envía una pregunta y va llamando a los handlers según llegan los eventos.
 * Lanza si no hay conexión (el que llama muestra "No pude conectar. Revisa tu internet…").
 */
export async function askFeChat(request: FeChatRequest, handlers: FeChatHandlers): Promise<FeChatResult> {
  const {
    data: { session: auth },
  } = await supabase.auth.getSession();

  // El login es opcional: con cuenta solo se añaden las preferencias guardadas.
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth?.access_token) headers.Authorization = `Bearer ${auth.access_token}`;

  const response = await expoFetch(FE_CHAT_ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      question: request.question,
      lang: request.lang,
      session: request.session,
      userLocation: request.userLocation,
    }),
  });

  if (!response.ok) {
    try {
      await response.text();
    } catch {
      /* el cuerpo del error no hace falta */
    }
    return { ok: false, status: response.status };
  }

  const body = response.body;
  const Decoder = (globalThis as { TextDecoder?: typeof TextDecoder }).TextDecoder;
  if (body && typeof body.getReader === 'function' && Decoder) {
    const reader = body.getReader();
    const decoder = new Decoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) buffer = drain(buffer + decoder.decode(value, { stream: true }), handlers);
    }
    buffer = drain(buffer + decoder.decode() + '\n\n', handlers);
    return { ok: true };
  }

  // Sin cuerpo en partes: se procesa todo al final.
  drain((await response.text()) + '\n\n', handlers);
  return { ok: true };
}

// Igual que maybeLocation() en paVamos.js: solo pide la ubicación si la pregunta habla de "cerca"
// o si el permiso ya estaba concedido. Si la persona dice que no, la conversación sigue sin ubicación.
const WANTS_LOCATION =
  /\bcerca\b|aqu[ií]|por aqu[ií]|donde estoy|near me|close by|nearby|près|perto|in der nähe|vicino|附近|近く|근처/i;

let lastPosition: FeChatPosition | null = null;

export async function maybeLocation(text: string): Promise<FeChatPosition | null> {
  const wants = WANTS_LOCATION.test(text);
  let granted = false;
  try {
    granted = (await Location.getForegroundPermissionsAsync()).status === 'granted';
  } catch {
    /* sin soporte */
  }
  if (!wants && !granted) return lastPosition;
  if (lastPosition && Date.now() - lastPosition.at < 5 * 60 * 1000) return lastPosition;
  try {
    const coords = await Promise.race([
      requestUserLocation(),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 10000)),
    ]);
    lastPosition = coords ? { latitud: coords.latitude, longitud: coords.longitude, at: Date.now() } : null;
  } catch {
    lastPosition = null;
  }
  return lastPosition;
}
