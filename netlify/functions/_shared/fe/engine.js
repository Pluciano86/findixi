// One conversation turn: the model talks, calls Findixi tools when it needs
// data, and the server decides which validated cards to render.
import { TOOL_DEFINITIONS, createToolbox } from './tools.js';
import { norm } from './data.js';

const MAX_STEPS = 5;

export async function runTurn({ provider, instructions, history = [], question, toolbox, emit = () => {}, signal }) {
  const input = [
    ...history.flatMap((h) => [
      { role: 'user', content: h.user },
      ...(h.guide ? [{ role: 'assistant', content: h.guide }] : []),
    ]),
    { role: 'user', content: question },
  ];
  let text = '';
  let chosen = [];
  const toolLog = [];
  const usage = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const lastStep = step === MAX_STEPS - 1;
    const result = await provider.step({
      instructions, input, signal,
      tools: lastStep ? [] : TOOL_DEFINITIONS,
      onText: (delta) => { text += delta; emit('text', delta); },
    });
    if (result.usage) usage.push(result.usage);
    if (!result.calls.length) break;
    input.push(...result.output);
    const outputs = await Promise.all(result.calls.map(async (call) => {
      const output = await toolbox.run(call.name, call.arguments);
      toolLog.push({ name: call.name, args: safeJson(call.arguments), ok: !output?.error });
      if (call.name === 'mostrar_tarjetas' && Array.isArray(output?.mostradas)) chosen = output.mostradas;
      emit('status', statusLabel(call.name));
      return { type: 'function_call_output', call_id: call.call_id, output: JSON.stringify(output) };
    }));
    input.push(...outputs);
  }

  // If the model named results but forgot to pick cards, show the ones it mentioned.
  if (!chosen.length && text) {
    const said = norm(text);
    chosen = [...toolbox.known.entries()]
      .filter(([, card]) => card?.nombre && norm(card.nombre).length > 3 && said.includes(norm(card.nombre)))
      .map(([ref]) => ref).slice(0, 3);
  }
  const cards = chosen.map((ref) => ({ ref, ...toolbox.known.get(ref) })).filter((c) => c.tipo);
  if (cards.length) emit('cards', cards);
  return { text: text.trim(), cards, toolLog, usage };
}

const safeJson = (value) => { try { return JSON.parse(value); } catch { return value; } };

function statusLabel(name) {
  return {
    buscar_playas: 'Mirando cómo está el mar…',
    buscar_lugares: 'Buscando lugares…',
    buscar_eventos: 'Revisando eventos…',
    buscar_comercios: 'Buscando dónde comer…',
    detalle: 'Revisando detalles…',
    clima: 'Mirando el clima…',
    mostrar_tarjetas: 'Preparando opciones…',
  }[name] || 'Buscando…';
}

export { createToolbox };
