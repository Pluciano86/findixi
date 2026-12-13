// Port de public/js/experienceSearchTags.js: resume solo temas presentes en el historial con permiso.
const normalize = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const themes: [RegExp, string][] = [
  [/\b(vista al mar|frente al mar|junto al mar)\b/, 'Vista al mar'],
  [/\b(pasta|pastas)\b/, 'Pastas'],
  [/\b(mi pareja|mi esposa|mi esposo)\b/, 'Comer con mi pareja'],
  [/\b(mis hijos|con ninos|con los ninos|con los peques)\b/, 'Comer con niños'],
  [/\b(mascota|pet friendly)\b/, 'Con mi mascota'],
];

export type FrequentSearch = { label: string; question: string; count: number; recent: number };

export function frequentSearches(messages: unknown): FrequentSearch[] {
  const groups = new Map<string, FrequentSearch>();
  if (!Array.isArray(messages)) return [];
  messages.forEach((message: unknown, index: number) => {
    const m = message as { role?: unknown; text?: unknown } | null;
    if (m?.role !== 'user' || typeof m.text !== 'string') return;
    const question = m.text.trim().slice(0, 1000);
    const normalized = normalize(question);
    if (!/\b(busco|buscar|quiero|quisiera|recomienda|recomiendas|donde|comer|cenar|almorzar|pasta|pastas)\b/.test(normalized)) return;
    const matched = themes.filter(([pattern]) => pattern.test(normalized));
    const shortQuestion = question
      .replace(/^(?:estoy buscando|busco|quisiera|quiero|prefiero)\s+(?:un lugar para\s+)?/i, '')
      .replace(/^d[oó]nde puedo\s+/i, '')
      .replace(/^comer cerca (?:del|de la|de)\s+/i, 'Cerca de ');
    const compact = shortQuestion.length > 30 ? shortQuestion.slice(0, 29).trimEnd() + '…' : shortQuestion;
    const labels = matched.length ? [matched[0][1]] : [compact.charAt(0).toUpperCase() + compact.slice(1)];
    for (const label of labels) {
      const key = normalize(label).replace(/[¿?!.]/g, '').trim();
      const old = groups.get(key);
      groups.set(key, { label, question, count: (old?.count || 0) + 1, recent: index });
    }
  });
  return [...groups.values()].sort((a, b) => b.recent - a.recent).slice(0, 4);
}
