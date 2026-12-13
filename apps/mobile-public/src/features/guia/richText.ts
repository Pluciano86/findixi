// Igual que richText() de paVamos.js: **negritas** se muestran en negrita y se quitan los demás símbolos de markdown.
export type RichSegment = { text: string; bold: boolean };

export function parseRichText(text: string): RichSegment[] {
  const out: RichSegment[] = [];
  String(text || '')
    .split(/(\*\*[^*]+\*\*)/g)
    .forEach((part) => {
      if (/^\*\*[^*]+\*\*$/.test(part)) out.push({ text: part.slice(2, -2), bold: true });
      else if (part) out.push({ text: part.replace(/(^|\s)[*_#]{1,3}(?=\S)|(?<=\S)[*_]{1,3}(?=\s|$)/g, '$1'), bold: false });
    });
  return out;
}

export function plainText(text: string): string {
  return parseRichText(text)
    .map((s) => s.text)
    .join('');
}
