// Escribe la descripción pública de los eventos de ticketeras (PRticket, Ticketera, Pietix)
// con palabras propias de Findixi, a partir del texto original que se guarda en privado
// (tabla eventos_texto_fuente). El texto de la ticketera nunca se publica tal cual.
//
// Corre una vez por hora (minuto 25). Si no hay eventos nuevos o cambiados, solo hace una consulta.
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_FE_MODEL, modelRequestOptions } from './_shared/experience-model.js';

import { esSitioPrincipal, saltado } from './_shared/sitio-principal.js';
const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';
const PRESUPUESTO_MS = 22000;
const EN_PARALELO = 5;
const POR_CORRIDA = 60;

const INSTRUCCIONES = [
  'Eres el editor de Findixi, una guía de Puerto Rico. Escribe la descripción de un evento en español de Puerto Rico, natural y con buena vibra, para alguien que decide si va.',
  'Reglas:',
  '- 2 o 3 oraciones, máximo 320 caracteres.',
  '- Escribe con tus propias palabras. No copies frases del texto original (nada de más de 4 palabras seguidas iguales).',
  '- Di qué es y quién se presenta: tipo de show o actividad, artistas o invitados, tema, para quién es (familia, adultos, niños) y lo que lo hace especial.',
  '- Usa solo datos que estén en el texto. No inventes nada.',
  '- No pongas fecha, hora, precios, enlaces, emojis, hashtags ni mayúsculas gritonas. Esos datos ya salen en otra parte de la página.',
  '- Si el texto no tiene casi información, escribe una sola oración sencilla con lo que se sabe (nombre y tipo de evento).',
].join('\n');

function textoDeRespuesta(datos: any) {
  if (typeof datos?.output_text === 'string') return datos.output_text;
  return (datos?.output || [])
    .flatMap((o: any) => o?.content || [])
    .filter((c: any) => c?.type === 'output_text')
    .map((c: any) => c.text)
    .join('');
}

const limpiarHtml = (t = '') =>
  String(t)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();

async function resumir(apiKey: string, model: string, ev: any) {
  const r = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model,
      store: false,
      ...modelRequestOptions(model),
      instructions: INSTRUCCIONES,
      input: JSON.stringify({
        nombre_del_evento: limpiarHtml(ev.nombre).slice(0, 200),
        lugar: limpiarHtml(ev.lugar).slice(0, 200),
        texto_original: limpiarHtml(ev.descripcion).slice(0, 4000),
      }),
      text: {
        format: {
          type: 'json_schema',
          name: 'resumen_evento',
          strict: true,
          schema: {
            type: 'object',
            additionalProperties: false,
            required: ['resumen'],
            properties: { resumen: { type: 'string' } },
          },
        },
      },
    }),
  });
  if (!r.ok) throw new Error(`openai_${r.status} ${(await r.text().catch(() => '')).slice(0, 200)}`);
  const datos = JSON.parse(textoDeRespuesta(await r.json()) || '{}');
  const resumen = String(datos?.resumen || '').replace(/\s+/g, ' ').trim();
  if (resumen.length < 15) throw new Error('resumen_vacio');
  return resumen.slice(0, 400);
}

export default async function handler(_req?: Request, context?: any) {
  if (!esSitioPrincipal(context)) return saltado();
  const inicio = Date.now();
  const apiKey = env('OPENAI_KEY') || env('OPENAI_API_KEY');
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!apiKey || !url || !key) {
    console.error('[eventos-resumir] faltan variables');
    return new Response('config', { status: 500 });
  }
  const db = createClient(url, key, { auth: { persistSession: false } });
  const model = env('FE_OPENAI_MODEL') || DEFAULT_FE_MODEL;

  const { data: pendientes, error } = await db.rpc('eventos_por_resumir', { p_limite: POR_CORRIDA });
  if (error) {
    console.error('[eventos-resumir] rpc', error.message);
    return new Response('error', { status: 500 });
  }
  const cola = [...(pendientes || [])];
  const resumen = { pendientes: cola.length, hechos: 0, errores: 0, sin_tiempo: 0 };

  await Promise.all(Array.from({ length: EN_PARALELO }, async () => {
    while (cola.length) {
      if (Date.now() - inicio > PRESUPUESTO_MS) { resumen.sin_tiempo = cola.length; cola.length = 0; break; }
      const ev = cola.shift();
      const ahora = new Date().toISOString();
      try {
        const texto = await resumir(apiKey, model, ev);
        const { error: e1 } = await db.from('eventos').update({ descripcion: texto }).eq('id', ev.evento_id);
        if (e1) throw new Error(e1.message);
        await db.from('eventos_texto_fuente')
          .update({ resumen_hash: ev.hash, resumido_en: ahora, resumen_error: null })
          .eq('evento_id', ev.evento_id);
        resumen.hechos++;
      } catch (e: any) {
        resumen.errores++;
        console.error('[eventos-resumir]', ev?.evento_id, e?.message);
        await db.from('eventos_texto_fuente')
          .update({ resumido_en: ahora, resumen_error: String(e?.message || 'error').slice(0, 300) })
          .eq('evento_id', ev.evento_id);
      }
    }
  }));

  console.log('[eventos-resumir]', JSON.stringify(resumen));
  return new Response(JSON.stringify(resumen), { headers: { 'Content-Type': 'application/json' } });
}

export const config = { schedule: '25 * * * *' };
