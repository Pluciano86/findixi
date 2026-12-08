// Llaves VAPID para notificaciones: se crean solas la primera vez y se guardan en config_privada.
import webpush from 'web-push';

export async function llavesVapid(db: any) {
  const leer = async () => {
    const { data } = await db.from('config_privada').select('clave, valor').in('clave', ['vapid_public', 'vapid_private']);
    const m = new Map((data || []).map((r: any) => [r.clave, r.valor]));
    return m.get('vapid_public') && m.get('vapid_private') ? { publicKey: m.get('vapid_public'), privateKey: m.get('vapid_private') } : null;
  };
  const ya = await leer();
  if (ya) return ya;
  const k = webpush.generateVAPIDKeys();
  await db.from('config_privada').upsert([{ clave: 'vapid_public', valor: k.publicKey }, { clave: 'vapid_private', valor: k.privateKey }], { onConflict: 'clave', ignoreDuplicates: true });
  return (await leer()) || k;
}
