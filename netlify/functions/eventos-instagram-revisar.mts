// Cada 3 horas revisa las cuentas de Instagram que Findixi vigila y deja los
// eventos que encuentre la AI en "Eventos por aprobar" (admin). No publica nada.
import { createClient } from '@supabase/supabase-js';
import { revisarCuentas } from './_shared/eventos-instagram.js';

import { esSitioPrincipal, saltado } from './_shared/sitio-principal.js';
const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';

export default async function handler(_req?: Request, context?: any) {
  if (!esSitioPrincipal(context)) return saltado();
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  const token = env('META_IG_TOKEN'), apiKey = env('OPENAI_KEY') || env('OPENAI_API_KEY');
  if (!url || !key || !token || !apiKey) {
    console.warn('[eventos-instagram] falta configuración', { supabase: !!url && !!key, meta: !!token, ai: !!apiKey });
    return new Response('sin configuración', { status: 200 });
  }
  const db = createClient(url, key, { auth: { persistSession: false } });
  const m: any = await import('sharp');
  const resumen = await revisarCuentas(db, {
    token, apiKey, model: env('EVENTOS_AI_MODEL') || undefined, igUserId: env('META_IG_USER_ID') || undefined,
    sharp: m.default || m, presupuestoMs: 25000, log: (s: string) => console.warn('[eventos-instagram]', s),
  });
  console.log('[eventos-instagram]', JSON.stringify(resumen));
  return new Response(JSON.stringify(resumen), { headers: { 'Content-Type': 'application/json' } });
}

// Cada 3 horas, a los :20 (en UTC; Puerto Rico es UTC-4)
export const config = { schedule: '20 */3 * * *' };
