// Cada hora: avisa a los usuarios de los eventos que guardaron en Mi agenda.
// Cuándo: "manana" = ese día a las 8:00 am, "dia_antes" = el día antes a las 10:00 am,
// "2h" = dos horas antes de que empiece (o 8:00 am si no tiene hora). Por correo (Resend)
// y/o notificación del celular, según lo que el usuario escogió. Cada aviso se manda una sola vez.
import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';
import { llavesVapid } from './_shared/vapid.mts';

import { esSitioPrincipal, saltado } from './_shared/sitio-principal.js';
const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';
const ZONA = 'America/Puerto_Rico';
const SITIO = 'https://test.findixi.com';

// Puerto Rico no cambia de hora: UTC-4 todo el año
const instantePR = (fecha: string, hhmm: string) => new Date(`${fecha}T${hhmm}:00-04:00`);
const fechaPR = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: ZONA });
const masDias = (fecha: string, n: number) => fechaPR(new Date(instantePR(fecha, '12:00').getTime() + n * 864e5));
const hora12 = (h: string) => { const [a, b] = h.split(':').map(Number); return `${a % 12 || 12}:${String(b).padStart(2, '0')} ${a < 12 ? 'am' : 'pm'}`; };
const esc = (s: string) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);

export default async function handler(_req?: Request, context?: any) {
  if (!esSitioPrincipal(context)) return saltado();
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return new Response('sin configuración', { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const ahora = new Date();
  const hoy = fechaPR(ahora);
  const manana = masDias(hoy, 1);

  const { data: favs, error } = await db.from('favoritosEventos')
    .select('idusuario, idevento, fecha, aviso').neq('aviso', 'ninguno').in('fecha', [hoy, manana]).limit(5000);
  if (error) { console.error('[recordatorios]', error.message); return new Response('error', { status: 500 }); }
  if (!favs?.length) return new Response('nada');

  const idsEv = [...new Set(favs.map((f) => f.idevento))];
  const { data: evs } = await db.from('eventos')
    .select('id, nombre, imagen, eventos_municipios(lugar, Municipios(nombre), eventoFechas(fecha, horainicio))').in('id', idsEv);
  const evento = new Map((evs || []).map((e: any) => [e.id, e]));

  const idsUs = [...new Set(favs.map((f) => f.idusuario))];
  const [{ data: prefs }, { data: subs }, { data: enviados }] = await Promise.all([
    db.from('avisos_usuario').select('idusuario, correo, push').in('idusuario', idsUs),
    db.from('push_suscripciones').select('id, idusuario, endpoint, p256dh, auth').in('idusuario', idsUs),
    db.from('recordatorios_enviados').select('idusuario, idevento, fecha, canal').in('idusuario', idsUs).in('fecha', [hoy, manana]),
  ]);
  const pref = new Map((prefs || []).map((p: any) => [p.idusuario, p]));
  const yaEnviado = new Set((enviados || []).map((r: any) => `${r.idusuario}|${r.idevento}|${r.fecha}|${r.canal}`));

  const resendKey = env('RESEND_API_KEY');
  const remitente = env('AVISOS_FROM') || 'Findixi <avisos@findixi.com>';
  let vapidListo = false;
  const prepararPush = async () => {
    if (vapidListo) return true;
    const k = await llavesVapid(db).catch(() => null);
    if (!k) return false;
    webpush.setVapidDetails('mailto:support@findixi.com', k.publicKey, k.privateKey);
    return (vapidListo = true);
  };

  let correos = 0, pushes = 0;
  for (const f of favs) {
    const ev: any = evento.get(f.idevento);
    if (!ev) continue;
    const sedes = (ev.eventos_municipios || []).flatMap((s: any) => (s.eventoFechas || []).filter((x: any) => x.fecha === f.fecha).map((x: any) => ({ ...x, lugar: s.lugar, pueblo: s.Municipios?.nombre })));
    sedes.sort((a: any, b: any) => String(a.horainicio).localeCompare(String(b.horainicio)));
    const sede = sedes[0] || {};
    const hora = sede.horainicio && !String(sede.horainicio).startsWith('00:00') ? String(sede.horainicio).slice(0, 5) : null;
    const inicio = hora ? instantePR(f.fecha, hora) : instantePR(f.fecha, '23:59');
    const cuando = f.aviso === 'dia_antes' ? instantePR(masDias(f.fecha, -1), '10:00')
      : f.aviso === '2h' && hora ? new Date(inicio.getTime() - 2 * 3600e3)
      : instantePR(f.fecha, '08:00');
    if (ahora < cuando || ahora > inicio) continue;

    const dia = f.fecha === hoy ? 'Hoy' : 'Mañana';
    const lugar = [sede.lugar, sede.pueblo].filter(Boolean).join(', ');
    const titulo = `${dia}: ${ev.nombre}`;
    const cuerpo = [hora ? `A las ${hora12(hora)}` : '', lugar ? `en ${lugar}` : ''].filter(Boolean).join(' ') || 'Lo tienes en tu agenda de Findixi';
    const enlace = `${SITIO}/perfilEvento.html?id=${ev.id}`;
    const p: any = pref.get(f.idusuario) || { correo: true, push: false };
    const marcar = (canal: string) => db.from('recordatorios_enviados').insert({ idusuario: f.idusuario, idevento: f.idevento, fecha: f.fecha, canal });

    // Notificación del celular
    if (p.push && !yaEnviado.has(`${f.idusuario}|${f.idevento}|${f.fecha}|push`) && await prepararPush()) {
      const mias = (subs || []).filter((s: any) => s.idusuario === f.idusuario);
      let alguno = false;
      for (const s of mias) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title: titulo, body: cuerpo, url: enlace, image: ev.imagen || undefined, tag: `ev-${ev.id}-${f.fecha}` }), { TTL: 6 * 3600 });
          alguno = true;
        } catch (e: any) {
          if (e?.statusCode === 404 || e?.statusCode === 410) await db.from('push_suscripciones').delete().eq('id', s.id);
          else console.warn('[recordatorios] push', e?.statusCode, e?.body || e?.message);
        }
      }
      if (alguno) { await marcar('push'); pushes++; }
    }

    // Correo
    if (p.correo !== false && resendKey && !yaEnviado.has(`${f.idusuario}|${f.idevento}|${f.fecha}|correo`)) {
      const { data: u } = await db.auth.admin.getUserById(f.idusuario);
      const email = u?.user?.email;
      if (!email) continue;
      const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#0f2a3a">
        ${ev.imagen ? `<img src="${esc(ev.imagen)}" alt="" style="width:100%;border-radius:14px;display:block">` : ''}
        <p style="margin:16px 0 4px;color:#c2570c;font-weight:bold;text-transform:uppercase;font-size:13px">${dia}</p>
        <h1 style="margin:0;font-size:22px">${esc(ev.nombre)}</h1>
        <p style="margin:6px 0 16px;color:#52677a">${esc(cuerpo)}</p>
        <a href="${enlace}" style="display:inline-block;background:#fb8500;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold">Ver el evento</a>
        <p style="margin-top:24px;font-size:12px;color:#94a3b8">Te llegó porque lo guardaste en tu agenda de Findixi. Cambia o apaga los avisos en Mi cuenta → Mi agenda.</p>
      </div>`;
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: remitente, to: [email], subject: `${titulo} 🎉`, html }),
      });
      if (r.ok) { await marcar('correo'); correos++; } else console.warn('[recordatorios] correo', r.status, await r.text().catch(() => ''));
    }
  }
  console.log(`[recordatorios] correos ${correos}, notificaciones ${pushes}`);
  return new Response('ok');
}

export const config = { schedule: '7 * * * *' };
