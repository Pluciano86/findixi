// Llave pública para que el celular se suscriba a los avisos de Mi agenda.
// Las llaves (VAPID) se crean solas la primera vez y se guardan en Supabase (config_privada),
// así nadie tiene que copiarlas a mano. La privada nunca sale del servidor.
import { createClient } from '@supabase/supabase-js';
import { llavesVapid } from './_shared/vapid.mts';

const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';

export default async function handler() {
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return Response.json({ error: 'sin configuración' }, { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { publicKey } = await llavesVapid(db);
    return Response.json({ publicKey }, { headers: { 'cache-control': 'public, max-age=3600' } });
  } catch (e: any) {
    console.error('[push-config]', e?.message);
    return Response.json({ error: 'no disponible' }, { status: 500 });
  }
}
