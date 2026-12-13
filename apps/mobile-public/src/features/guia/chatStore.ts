// La conversación se guarda mientras la app está abierta (en la web vive en sessionStorage de la pestaña),
// así sobrevive a salir de la pantalla, abrir un perfil o iniciar sesión.
import type { GuiaStoredMessage } from './types';

type ChatState = { session: string | null; messages: GuiaStoredMessage[] };

let state: ChatState = { session: null, messages: [] };

export function loadChat(): ChatState {
  return { session: state.session, messages: [...state.messages] };
}

export function persistChat(session: string | null, messages: GuiaStoredMessage[]): void {
  state = { session, messages: messages.slice(-30) };
}

export function clearChat(): void {
  state = { session: null, messages: [] };
}
