import { GUIA_STRINGS } from './strings';
import type { GuiaCard } from './types';

// Un plan trae renglones con hora ("9:00 am – …"). Después de un plan no se repite "Planifica mi día".
export const esPlan = (texto: string): boolean =>
  (String(texto || '').match(/^\s*\d{1,2}(:\d{2})?\s*(am|pm|a\.\s?m\.|p\.\s?m\.)?\s*[–-]/gim) || []).length >= 2;

/** Sugerencias después de cada respuesta (followUps() en paVamos.js). La última va resaltada. */
export function followUpIdeas(lastCards: GuiaCard[] | undefined, pregunta = '', respuesta = ''): string[] {
  const { idea } = GUIA_STRINGS;
  const ideas = esPlan(respuesta)
    ? [idea.cambiaParada, idea.masBarato, idea.planManana]
    : lastCards?.some((c) => c.tipo === 'playa')
      ? [idea.almorzar, idea.masCerca, idea.armaDia]
      : [idea.otra, idea.queMas, idea.armaDia];
  // Nunca sugerir lo mismo que la persona acaba de pedir.
  const norm = (x: string) => String(x || '').toLowerCase().trim();
  return ideas.filter((i) => norm(i) !== norm(pregunta));
}
