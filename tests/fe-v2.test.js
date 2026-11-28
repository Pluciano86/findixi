// Tests for the FE v2 engine ("¿Pa' dónde vamos hoy?") with a fake database and a
// scripted model, so they run offline and cost nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createToolbox, TOOL_DEFINITIONS, regularHoursState } from '../netlify/functions/_shared/fe/tools.js';
import { runTurn } from '../netlify/functions/_shared/fe/engine.js';
import { clearCatalogCache, resolveScope } from '../netlify/functions/_shared/fe/data.js';
import { seal, open, newAnonId } from '../netlify/functions/_shared/fe/session.js';
import { parseSSE } from '../netlify/functions/_shared/fe/openai.js';
import { buildInstructions } from '../netlify/functions/_shared/fe/prompt.js';

function fakeDb(tables) {
  return {
    from(name) {
      const filters = [];
      let limitN = null;
      const q = {
        select() { return q; }, order() { return q; },
        eq(k, v) { filters.push((r) => r[k] === v); return q; },
        in(k, vs) { filters.push((r) => vs.includes(r[k])); return q; },
        gt(k, v) { filters.push((r) => r[k] > v); return q; },
        limit(n) { limitN = n; return q; },
        range(a, b) { const rows = run(); return Promise.resolve({ data: rows.slice(a, b + 1), error: null }); },
        maybeSingle() { return Promise.resolve({ data: run()[0] || null, error: null }); },
        then(resolve, reject) { return Promise.resolve({ data: limitN ? run().slice(0, limitN) : run(), error: null }).then(resolve, reject); },
      };
      const run = () => (tables[name] || []).filter((r) => filters.every((f) => f(r)));
      return q;
    },
  };
}

const tables = {
  Municipios: [
    { id: 1, nombre: 'Guánica', idArea: 2, latitud: 17.97, longitud: -66.91 },
    { id: 2, nombre: 'Ponce', idArea: 2, latitud: 18.01, longitud: -66.61 },
    { id: 3, nombre: 'Rincón', idArea: 4, latitud: 18.34, longitud: -67.25 },
  ],
  Area: [{ idArea: 2, nombre: 'Sur', slug: 'sur' }, { idArea: 4, nombre: 'Oeste', slug: 'oeste' }],
  playas: [
    { id: 10, nombre: 'Playa Santa', municipio: 'Guánica', descripcion: 'Agua llana y tranquila, ideal para familias con niños pequeños.', costa: 'Sur', nadar: true, surfear: false, snorkeling: true, activo: true, latitud: 17.94, longitud: -66.95, imagen: 'https://x/y.jpg' },
    { id: 11, nombre: 'Balneario Playa Santa', municipio: 'Guánica', descripcion: 'duplicado', nadar: true, activo: true, latitud: 17.94, longitud: -66.95 },
    { id: 12, nombre: 'Domes', municipio: 'Rincón', descripcion: 'Olas para surf', nadar: false, surfear: true, activo: true, latitud: 18.36, longitud: -67.27 },
    { id: 13, nombre: 'Cerrada', municipio: 'Ponce', activo: false, latitud: 18, longitud: -66.6 },
  ],
  LugaresTuristicos: [
    { id: 20, nombre: 'Charco El Ataúd', municipio: 'Ponce', descripcion: 'Charco de río con pozas', activo: true, fuente_aprobada: true, verification_status: 'verificado_fuente_aprobada', gratis: true, certeza_admision: 'publicado por municipio', latitud: 18.1, longitud: -66.6 },
    { id: 21, nombre: 'Lugar sin verificar', municipio: 'Ponce', activo: true, fuente_aprobada: false, verification_status: 'pendiente' },
  ],
  Comercios: [
    { id: 30, nombre: 'Pizzería Cerca', municipio: 'Guánica', descripcion: 'Pizza al horno de leña', categoria: 'Restaurante', activo: true, estado_listing: 'publicado', latitud: 17.95, longitud: -66.94 },
    { id: 31, nombre: 'Café Lejos', municipio: 'Rincón', descripcion: 'Café', activo: true, estado_listing: 'publicado', latitud: 18.35, longitud: -67.25 },
  ],
  Horarios: [{ idComercio: 30, diaSemana: 6, apertura: '11:00', cierre: '22:00', cerrado: false }],
  eventos: [{ id: 40, nombre: 'Noche de Comedia', descripcion: 'Stand-up comedia', activo: true, gratis: false, costo: '$25', eventos_municipios: [{ id: 1, municipio_id: 2, lugar: 'Teatro La Perla', eventoFechas: [{ id: 1, fecha: '2099-01-10', horainicio: '20:00' }, { id: 2, fecha: '2099-01-11', horainicio: '20:00' }] }] }],
  comercio_restaurante_experience: [], comercioAmenidades: [], Amenidades: [],
};

test('tool schemas are strict and list every property as required', () => {
  for (const t of TOOL_DEFINITIONS) {
    assert.equal(t.strict, true);
    assert.deepEqual(Object.keys(t.parameters.properties).sort(), [...t.parameters.required].sort());
    assert.equal(t.parameters.additionalProperties, false);
  }
});

test('beach search dedupes, skips inactive, filters by zone and registers cards', async () => {
  clearCatalogCache();
  const box = createToolbox({ db: fakeDb(tables) });
  const out = await box.run('buscar_playas', { municipio: null, zona: 'Sur', actividad: 'nadar', tranquila: true, cerca_de_mi: false, limite: 4 });
  assert.equal(out.zona, 'Sur');
  assert.deepEqual(out.resultados.map((r) => r.nombre), ['Playa Santa']);
  assert.ok(box.known.has('playa:10'));
});

test('beach search uses the verified ficha: busca ranks, advertencias travel with the result', async () => {
  clearCatalogCache();
  const t2 = { ...tables, playas: [
    { id: 50, nombre: 'Jaboncillo', municipio: 'Guánica', descripcion: 'Cala para fotos', nadar: false, activo: true, latitud: 17.95, longitud: -66.90, advertencias: 'No se recomienda nadar.', verificado_en: '2026-11-27' },
    { id: 51, nombre: 'Caña Gorda', municipio: 'Guánica', descripcion: 'Balneario', nadar: true, activo: true, latitud: 17.95, longitud: -66.88, ideal_para: 'Familias, nenes', servicios: 'Área de baño con salvavidas', verificado_en: '2026-11-27' },
    { id: 52, nombre: 'Otra', municipio: 'Guánica', descripcion: 'Playa', nadar: true, activo: true, latitud: 17.94, longitud: -66.95 },
  ] };
  const box = createToolbox({ db: fakeDb(t2) });
  const out = await box.run('buscar_playas', { municipio: 'Guánica', zona: null, actividad: null, busca: 'nenes salvavidas', tranquila: true, cerca_de_mi: false, limite: 3 });
  assert.equal(out.resultados[0].nombre, 'Caña Gorda');
  assert.equal(out.resultados[0].servicios, 'Área de baño con salvavidas');
  assert.equal(out.resultados[0].ficha_verificada, '2026-11-27');
  const jab = out.resultados.find((r) => r.nombre === 'Jaboncillo');
  assert.equal(jab.advertencias, 'No se recomienda nadar.');
  assert.equal(out.resultados.at(-1).nombre, 'Jaboncillo');
});

test('place search only returns editorially approved places', async () => {
  clearCatalogCache();
  const box = createToolbox({ db: fakeDb(tables) });
  const out = await box.run('buscar_lugares', { texto: null, municipio: 'Ponce', zona: null, solo_gratis: false, cerca_de_mi: false, limite: 6 });
  assert.deepEqual(out.resultados.map((r) => r.nombre), ['Charco El Ataúd']);
});

test('merchants near a previous result are found by distance', async () => {
  clearCatalogCache();
  const box = createToolbox({ db: fakeDb(tables) });
  await box.run('buscar_playas', { municipio: 'Guánica', zona: null, actividad: null, tranquila: false, cerca_de_mi: false, limite: 3 });
  const out = await box.run('buscar_comercios', { texto: 'pizza', municipio: null, zona: null, cerca_de: 'playa:10', abierto_ahora: false, limite: 3 });
  assert.deepEqual(out.resultados.map((r) => r.nombre), ['Pizzería Cerca']);
  assert.ok(out.resultados[0].minutos_aprox >= 5);
});

test('events are grouped into one card with extra dates', async () => {
  clearCatalogCache();
  const box = createToolbox({ db: fakeDb(tables) });
  const out = await box.run('buscar_eventos', { texto: 'comedia', municipio: null, zona: 'Sur', desde: null, hasta: null, limite: 3 });
  assert.equal(out.resultados.length, 1);
  assert.equal(out.resultados[0].otras_fechas, 1);
});

test('bad tool input never throws', async () => {
  const box = createToolbox({ db: fakeDb(tables) });
  assert.equal((await box.run('nope', {})).error, 'herramienta_desconocida');
  assert.equal((await box.run('detalle', '{bad json')).error, 'argumentos_invalidos');
  assert.equal((await box.run('detalle', { ref: 'playa:xyz' })).error, 'referencia_invalida');
});

test('engine loops through tools, streams text and returns only validated cards', async () => {
  clearCatalogCache();
  const box = createToolbox({ db: fakeDb(tables) });
  const steps = [
    { calls: [{ type: 'function_call', call_id: 'a', name: 'buscar_playas', arguments: JSON.stringify({ municipio: null, zona: 'Sur', actividad: 'nadar', tranquila: true, cerca_de_mi: false, limite: 3 }) }] },
    { calls: [{ type: 'function_call', call_id: 'b', name: 'mostrar_tarjetas', arguments: JSON.stringify({ refs: ['playa:10', 'playa:999'] }) }] },
    { calls: [], text: 'Playa Santa en Guánica está tranquila hoy.' },
  ];
  let i = 0;
  const provider = { async step({ onText }) { const s = steps[i++]; if (s.text) onText(s.text); return { output: s.calls, calls: s.calls, text: s.text || '' }; } };
  const events = [];
  const result = await runTurn({ provider, instructions: 'x', question: 'playa con nenes', toolbox: box, emit: (e, d) => events.push([e, d]) });
  assert.equal(result.text, 'Playa Santa en Guánica está tranquila hoy.');
  assert.deepEqual(result.cards.map((c) => c.ref), ['playa:10']);
  assert.ok(events.some(([e]) => e === 'text'));
  assert.ok(events.some(([e]) => e === 'cards'));
});

test('engine falls back to cards named in the text when none were picked', async () => {
  clearCatalogCache();
  const box = createToolbox({ db: fakeDb(tables) });
  const steps = [
    { calls: [{ type: 'function_call', call_id: 'a', name: 'buscar_lugares', arguments: JSON.stringify({ texto: 'charco', municipio: 'Ponce', zona: null, solo_gratis: false, cerca_de_mi: false, limite: 3 }) }] },
    { calls: [], text: 'Te recomiendo el Charco El Ataúd, es gratis.' },
  ];
  let i = 0;
  const provider = { async step({ onText }) { const s = steps[i++]; if (s.text) onText(s.text); return { output: s.calls, calls: s.calls, text: s.text || '' }; } };
  const result = await runTurn({ provider, instructions: 'x', question: 'charco gratis', toolbox: box });
  assert.deepEqual(result.cards.map((c) => c.ref), ['lugar:20']);
});

test('session tokens round-trip and reject tampering or expiry', () => {
  const secret = 'x'.repeat(40);
  const uid = newAnonId();
  const token = seal({ history: [{ user: 'hola', guide: 'wepa' }] }, uid, secret, 1000);
  assert.equal(open(token, secret, 2000).uid, uid);
  assert.equal(open(token.slice(0, -2) + 'aa', secret, 2000), null);
  assert.equal(open(token, secret, 1000 + 3 * 3600 * 1000), null);
  assert.equal(open(token, 'y'.repeat(40), 2000), null);
});

test('SSE parser handles split chunks', async () => {
  async function* chunks() { yield 'event: x\ndata: {"type":"a","delta":"Ho'; yield 'la"}\n\ndata: {"type":"b"}\n\n'; }
  const out = [];
  for await (const e of parseSSE(chunks())) out.push(e);
  assert.deepEqual(out, [{ type: 'a', delta: 'Hola' }, { type: 'b' }]);
});

test('regular hours: open, closed and overnight shifts', () => {
  const rows = [{ diaSemana: 5, apertura: '18:00', cierre: '02:00', cerrado: false }, { diaSemana: 6, apertura: '11:00', cierre: '22:00', cerrado: false }];
  assert.equal(regularHoursState(rows, '2026-11-28', '01:00'), true);   // Sat 1am, Friday shift
  assert.equal(regularHoursState(rows, '2026-11-28', '12:00'), true);
  assert.equal(regularHoursState(rows, '2026-11-28', '23:00'), false);
});

test('zone names resolve to their towns', () => {
  const scope = resolveScope({ municipio: null, zona: 'Sur' }, { towns: tables.Municipios, areas: tables.Area });
  assert.equal(scope.label, 'Sur');
  assert.equal(scope.names.size, 2);
});

test('instructions include Puerto Rico date and never require an account', () => {
  const text = buildInstructions({ now: new Date('2026-11-27T19:00:00Z') });
  assert.match(text, /2026-11-27/);
  assert.match(text, /Nunca le pidas a la persona que cree una cuenta/);
});

test('OpenAI provider streams text and collects function calls', async () => {
  const { createOpenAIProvider } = await import('../netlify/functions/_shared/fe/openai.js');
  const events = [
    { type: 'response.output_text.delta', delta: 'Hola ' },
    { type: 'response.output_text.delta', delta: 'pana' },
    { type: 'response.completed', response: { output: [
      { type: 'function_call', call_id: 'c1', name: 'clima', arguments: '{"municipio":"Ponce"}' },
      { type: 'message', content: [{ type: 'output_text', text: 'Hola pana' }] },
    ], usage: { total_tokens: 10 } } },
  ];
  let sent;
  const fetchImpl = async (url, init) => {
    sent = JSON.parse(init.body);
    const body = new ReadableStream({ start(c) { for (const e of events) c.enqueue(new TextEncoder().encode(`data: ${JSON.stringify(e)}\n\n`)); c.close(); } });
    return new Response(body, { status: 200 });
  };
  const provider = createOpenAIProvider({ apiKey: 'k', model: 'gpt-5.4-mini', fetchImpl, reasoningEffort: 'low' });
  let streamed = '';
  const out = await provider.step({ instructions: 'i', input: [], tools: [], onText: (d) => { streamed += d; } });
  assert.equal(streamed, 'Hola pana');
  assert.equal(out.calls[0].name, 'clima');
  assert.equal(sent.store, false);
  assert.deepEqual(sent.reasoning, { effort: 'low' });
});
