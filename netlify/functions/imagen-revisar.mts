// Revisión de logos y fotos de la galería con AI (panel del dueño) y decisiones
// de Moderación (admin). Todo pasa por aquí con service role.
//  - revisar: la AI mira la imagen. Logo bueno → se acomoda en el círculo y se pone solo.
//             Foto buena → entra a la galería. Flyer / mucho texto → no se guarda y da razones.
//  - apelar:  el dueño pide que una persona lo revise.
//  - admin_resolver / admin_quitar: Moderación.
import { createClient } from '@supabase/supabase-js';
import { DEFAULT_FE_MODEL, modelRequestOptions } from './_shared/experience-model.js';

const BUCKET = 'galeriacomercios';
const ROLES_ADMIN = new Set(['admin', 'owner', 'superadmin', 'app_admin', 'app_owner', 'app_superadmin']);
const NOMBRE_OK = /^(logo|imagen)_\d+_[0-9a-f-]{36}\.(png|jpe?g|webp|gif|heic|heif|avif)$/i;
const LADO = 800; // tamaño final del logo (cuadrado)

const env = (k: string) => (globalThis as any).Netlify?.env?.get(k)?.trim() || process.env[k]?.trim() || '';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });
const fallo = (status: number, mensaje: string) => json(status, { ok: false, error: mensaje });

async function cargarSharp() {
  const m: any = await import('sharp');
  return m.default || m;
}

// ---------- la AI ----------
const ESQUEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['es_valida', 'tipo', 'mucho_texto', 'razones'],
  properties: {
    es_valida: { type: 'boolean' },
    tipo: { type: 'string', enum: ['logo', 'foto', 'flyer', 'menu', 'captura', 'otro'] },
    mucho_texto: { type: 'boolean' },
    razones: { type: 'array', items: { type: 'string' }, maxItems: 3 },
  },
};

function instrucciones(tipo: 'logo' | 'galeria', negocio: string) {
  const comun = `Eres el revisor de imágenes de Findixi, una guía de negocios locales de Puerto Rico. El negocio se llama "${negocio}".
Contesta solo con el JSON pedido. Si es_valida es false, da de 1 a 3 razones cortas (máximo 14 palabras cada una), en español sencillo de Puerto Rico, hablándole al dueño de tú, sin regañar. Si es_valida es true, razones va vacío.`;
  if (tipo === 'logo') {
    return `${comun}
Decide si la imagen sirve como LOGO del negocio, que se verá pequeño dentro de un círculo en la app.
SÍ sirve: un logotipo o marca (símbolo, nombre estilizado o ambos), con o sin fondo de color, aunque el nombre del logo no sea idéntico al del negocio.
NO sirve: un flyer o anuncio (precios, horarios, teléfonos, ofertas, direcciones, mucho texto), un menú, una foto de comida, del local o de personas, una captura de pantalla, un collage, o una imagen tan borrosa que no se entiende.
mucho_texto es true si tiene más texto que el nombre y un lema corto.`;
  }
  return `${comun}
Decide si la imagen sirve para la GALERÍA de fotos del negocio (la primera es la portada).
SÍ sirve: fotos del local por dentro o por fuera, comida, bebidas, productos, servicios, ambiente, el equipo de trabajo, eventos. También un logo sobre una foto.
NO sirve: un flyer o anuncio con mucho texto (precios, horarios, ofertas, teléfonos), un menú con precios (eso va en la sección de Menú), una captura de pantalla, un meme, o contenido sexual, violento u ofensivo.
mucho_texto es true si el texto ocupa una parte importante de la imagen.`;
}

async function revisarConAI(buf: Buffer, tipo: 'logo' | 'galeria', negocio: string) {
  const apiKey = env('OPENAI_API_KEY') || env('OPENAI_KEY');
  if (!apiKey) throw new Error('sin_ai');
  const sharp = await cargarSharp();
  const vista = await sharp(buf, { failOn: 'none' }).rotate().resize(768, 768, { fit: 'inside', withoutEnlargement: true })
    .flatten({ background: '#ffffff' }).jpeg({ quality: 82 }).toBuffer();
  const model = env('IMAGEN_AI_MODEL') || env('FE_MODEL') || DEFAULT_FE_MODEL;
  const r = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, store: false, ...modelRequestOptions(model),
      instructions: instrucciones(tipo, negocio),
      input: [{ role: 'user', content: [
        { type: 'input_text', text: tipo === 'logo' ? 'Revisa este logo.' : 'Revisa esta foto para la galería.' },
        { type: 'input_image', image_url: `data:image/jpeg;base64,${vista.toString('base64')}`, detail: 'low' },
      ] }],
      text: { format: { type: 'json_schema', name: 'revision_imagen', schema: ESQUEMA, strict: true } },
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!r.ok) throw new Error(`ai_${r.status}: ${(await r.text().catch(() => '')).slice(0, 300)}`);
  const d = await r.json();
  const texto = d.output_text || (d.output || []).flatMap((o: any) => o.content || []).filter((c: any) => c.type === 'output_text').map((c: any) => c.text).join('');
  const v = JSON.parse(texto);
  const razones = (Array.isArray(v.razones) ? v.razones : []).map((x: any) => String(x).slice(0, 140)).filter(Boolean).slice(0, 3);
  if (!v.es_valida && !razones.length) razones.push(tipo === 'logo' ? 'No parece un logo.' : 'Esta foto no va con la galería.');
  return { aprobado: Boolean(v.es_valida), tipo: String(v.tipo || 'otro'), mucho_texto: Boolean(v.mucho_texto), razones, modelo: model };
}

// ---------- acomodar el logo en el círculo ----------
// Logo sin fondo: se recorta y se centra en un cuadrado transparente.
// Logo con fondo de un color: se llena el cuadrado con ese color y se centra el logo.
// Así, dentro del círculo de la app, el logo entero cabe y el fondo llena el círculo.
async function acomodarLogo(buf: Buffer) {
  const sharp = await cargarSharp();
  const base = await sharp(buf, { failOn: 'none' }).rotate().resize(1400, 1400, { fit: 'inside', withoutEnlargement: true }).ensureAlpha().png().toBuffer();
  const { data, info } = await sharp(base).raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const borde: number[][] = [];
  const paso = Math.max(1, Math.floor((W + H) / 400));
  const tomar = (x: number, y: number) => { const i = (y * W + x) * C; borde.push([data[i], data[i + 1], data[i + 2], data[i + 3]]); };
  for (let x = 0; x < W; x += paso) { tomar(x, 0); tomar(x, H - 1); }
  for (let y = 0; y < H; y += paso) { tomar(0, y); tomar(W - 1, y); }

  const transparentes = borde.filter((p) => p[3] < 20).length / borde.length;
  let fondo: { r: number; g: number; b: number; alpha: number };
  let recortado: Buffer;
  let tipoFondo: 'transparente' | 'color' | 'foto';

  if (transparentes > 0.6) {
    tipoFondo = 'transparente';
    fondo = { r: 0, g: 0, b: 0, alpha: 0 };
    recortado = await sharp(base).trim({ threshold: 8 }).toBuffer().catch(() => base);
  } else {
    const opacos = borde.filter((p) => p[3] >= 20);
    const mediana = (k: number) => { const v = opacos.map((p) => p[k]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)] ?? 255; };
    const [r, g, b] = [mediana(0), mediana(1), mediana(2)];
    const parecidos = opacos.filter((p) => Math.abs(p[0] - r) + Math.abs(p[1] - g) + Math.abs(p[2] - b) < 60).length / Math.max(1, opacos.length);
    if (parecidos < 0.8) {
      // fondo con dibujo o foto: se recorta al cuadrado por el centro
      const out = await sharp(base).resize(LADO, LADO, { fit: 'cover' }).jpeg({ quality: 90 }).toBuffer();
      return { buffer: out, ext: 'jpg', tipo: 'image/jpeg', fondo: 'foto' as const, color: null };
    }
    tipoFondo = 'color';
    fondo = { r, g, b, alpha: 1 };
    recortado = await sharp(base).flatten({ background: { r, g, b } })
      .trim({ background: { r, g, b }, threshold: 30 }).toBuffer().catch(() => base);
  }

  const m = await sharp(recortado).metadata();
  const w = m.width || W, h = m.height || H;
  const lado = Math.max(w, h, Math.ceil(Math.hypot(w, h) / 0.9));
  const lienzo = sharp({ create: { width: lado, height: lado, channels: 4, background: fondo } })
    .composite([{ input: recortado, gravity: 'center' }]);
  const cuadrado = await lienzo.png().toBuffer();
  const final = sharp(cuadrado).resize(LADO, LADO);
  const color = tipoFondo === 'color' ? `#${[fondo.r, fondo.g, fondo.b].map((n) => n.toString(16).padStart(2, '0')).join('')}` : null;
  if (tipoFondo === 'transparente') return { buffer: await final.png({ compressionLevel: 9 }).toBuffer(), ext: 'png', tipo: 'image/png', fondo: tipoFondo, color };
  return { buffer: await final.flatten({ background: fondo }).jpeg({ quality: 90 }).toBuffer(), ext: 'jpg', tipo: 'image/jpeg', fondo: tipoFondo, color };
}

// ---------- ayudas de base de datos ----------
const urlPublica = (db: any, nombre: string) => db.storage.from(BUCKET).getPublicUrl(nombre).data.publicUrl as string;

async function descargar(db: any, nombre: string) {
  const { data, error } = await db.storage.from(BUCKET).download(nombre);
  if (error || !data) throw new Error('No encontramos la imagen que subiste. Súbela otra vez.');
  const buf = Buffer.from(await data.arrayBuffer());
  if (buf.length > 10 * 1024 * 1024) throw new Error('La imagen pesa demasiado (máximo 10 MB).');
  return buf;
}

async function descargarUrl(db: any, url: string) {
  const prefijo = urlPublica(db, '');
  if (url.startsWith(prefijo)) return descargar(db, decodeURIComponent(url.slice(prefijo.length)));
  const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('No se pudo bajar la imagen.');
  return Buffer.from(await r.arrayBuffer());
}

async function subirLogoAcomodado(db: any, buf: Buffer) {
  const listo = await acomodarLogo(buf);
  const nombre = `logo_${Date.now()}_${crypto.randomUUID()}_circulo.${listo.ext}`;
  const { error } = await db.storage.from(BUCKET).upload(nombre, listo.buffer, { contentType: listo.tipo, cacheControl: '31536000', upsert: false });
  if (error) throw new Error(`No se pudo guardar el logo: ${error.message}`);
  return { nombre, url: urlPublica(db, nombre), fondo: listo.fondo, color: listo.color };
}

// Pone el logo en el negocio: archiva el anterior y apunta Comercios.logo al nuevo
async function ponerLogo(db: any, idComercio: number, nombre: string, url: string) {
  const { data: viejos } = await db.from('imagenesComercios').select('id, imagen, portada, logo, ruta').eq('idComercio', idComercio).eq('logo', true);
  if (viejos?.length) {
    const { error: ea } = await db.from('imagenesComercios_archivo').insert(viejos.map((f: any) => ({ id: f.id, idComercio, imagen: f.imagen, portada: f.portada, logo: f.logo, ruta: f.ruta ?? null, motivo: 'logo reemplazado' })));
    if (ea) console.warn('[imagen] archivo', ea.message);
    else await db.from('imagenesComercios').delete().in('id', viejos.map((f: any) => f.id));
  }
  const { error: ei } = await db.from('imagenesComercios').insert({ idComercio, imagen: nombre, logo: true, portada: false });
  if (ei) console.warn('[imagen] fila logo', ei.message);
  const { error } = await db.from('Comercios').update({ logo: url }).eq('id', idComercio);
  if (error) throw new Error(`No se pudo poner el logo: ${error.message}`);
}

async function ponerEnGaleria(db: any, idComercio: number, nombre: string) {
  const { data: fotos } = await db.from('imagenesComercios').select('id, portada').eq('idComercio', idComercio).eq('logo', false);
  const sinPortada = !(fotos || []).some((f: any) => f.portada);
  const { data, error } = await db.from('imagenesComercios').insert({ idComercio, imagen: nombre, logo: false, portada: sinPortada })
    .select('id, imagen, portada, logo, ruta').single();
  if (error) throw new Error(`No se pudo guardar la foto: ${error.message}`);
  if (sinPortada) await db.from('Comercios').update({ portada: urlPublica(db, nombre) }).eq('id', idComercio);
  return data;
}

async function puedeEditar(db: any, userId: string, idComercio: number, esAdmin: boolean) {
  if (esAdmin) return true;
  const [{ data: c }, { data: uc }] = await Promise.all([
    db.from('Comercios').select('owner_user_id').eq('id', idComercio).maybeSingle(),
    db.from('UsuarioComercios').select('idUsuario').eq('idComercio', idComercio).eq('idUsuario', userId).limit(1),
  ]);
  return c?.owner_user_id === userId || Boolean(uc?.length);
}

// ---------- handler ----------
export default async function handler(request: Request) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return fallo(405, 'Método no permitido.');
  const url = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return fallo(500, 'Falta configuración del servidor.');
  const db = createClient(url, key, { auth: { persistSession: false } });

  let body: any = {};
  try { body = await request.json(); } catch { return fallo(400, 'Pedido inválido.'); }
  const accion = String(body?.accion || '');

  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return fallo(401, 'Entra a tu cuenta primero.');
  const { data: u, error: ue } = await db.auth.getUser(token);
  if (ue || !u?.user) return fallo(401, 'Tu sesión venció. Entra de nuevo.');
  const user = u.user;
  const esAdmin = ROLES_ADMIN.has(String(user.app_metadata?.rol_app || '').trim().toLowerCase());

  try {
    // ===== Moderación (admin) =====
    if (accion === 'admin_resolver' || accion === 'admin_quitar') {
      if (!esAdmin) return fallo(403, 'Solo administradores.');
      const { data: s } = await db.from('solicitudes_cambio_comercio').select('*').eq('id', String(body.id || '')).maybeSingle();
      if (!s) return fallo(404, 'No encontramos esa solicitud.');
      const nota = String(body.nota || '').trim().slice(0, 500) || null;

      if (accion === 'admin_quitar') {
        if (s.estado !== 'aprobada' || s.campo !== 'logo') return fallo(400, 'Solo se puede quitar un logo ya aprobado.');
        const anterior = s.valor_actual?.logo || null;
        const { error } = await db.from('Comercios').update({ logo: anterior }).eq('id', s.idComercio);
        if (error) throw error;
        await db.from('solicitudes_cambio_comercio').update({ estado: 'cancelada', revisado_por: user.id, revisado_en: new Date().toISOString(), nota_revision: nota || 'Logo quitado en Moderación' }).eq('id', s.id);
        return json(200, { ok: true, logo: anterior });
      }

      const decision = String(body.decision || '');
      if (!['aprobada', 'rechazada'].includes(decision)) return fallo(400, 'Decisión inválida.');
      if (s.estado !== 'pendiente') return fallo(409, 'Esa solicitud ya se resolvió.');
      const v = s.valor_solicitado || {};

      if (decision === 'aprobada') {
        if (s.campo === 'logo') {
          let nombre = v.nombre_archivo, nuevo = v.logo;
          if (!v.acomodado) {
            const listo = await subirLogoAcomodado(db, await descargarUrl(db, String(v.original || v.logo || '')));
            nombre = listo.nombre; nuevo = listo.url;
          }
          await ponerLogo(db, s.idComercio, nombre || String(nuevo).split('/').pop(), nuevo);
          v.logo = nuevo;
        } else if (s.campo === 'galeria') {
          const nombre = String(v.nombre_archivo || '');
          if (!NOMBRE_OK.test(nombre)) return fallo(400, 'La foto de esta solicitud no es válida.');
          await ponerEnGaleria(db, s.idComercio, nombre);
        } else if (s.campo === 'nombre') {
          const nombre = String(v.nombre || '').trim();
          if (!nombre) return fallo(400, 'Falta el nombre nuevo.');
          const { error } = await db.from('Comercios').update({ nombre }).eq('id', s.idComercio);
          if (error) throw error;
        } else if (s.campo === 'coordenadas') {
          const lat = Number(v.latitud), lon = Number(v.longitud);
          if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (!lat && !lon)) return fallo(400, 'Las coordenadas no son válidas. Escríbelas en el editor del negocio.');
          const { error } = await db.from('Comercios').update({ latitud: lat, longitud: lon }).eq('id', s.idComercio);
          if (error) throw error;
        } else return fallo(400, 'Este tipo de solicitud se resuelve en otra pantalla.');
      }
      const { error } = await db.from('solicitudes_cambio_comercio').update({
        estado: decision, valor_solicitado: v, revisado_por: user.id, revisado_en: new Date().toISOString(), nota_revision: nota,
      }).eq('id', s.id);
      if (error) throw error;
      return json(200, { ok: true });
    }

    // ===== Dueño =====
    const idComercio = Number(body.idComercio);
    if (!Number.isInteger(idComercio) || idComercio <= 0) return fallo(400, 'Negocio inválido.');
    if (!(await puedeEditar(db, user.id, idComercio, esAdmin))) return fallo(403, 'No tienes acceso a este negocio.');
    const { data: comercio } = await db.from('Comercios').select('id, nombre, logo, plan_nivel').eq('id', idComercio).maybeSingle();
    if (!comercio) return fallo(404, 'No encontramos el negocio.');

    if (accion === 'apelar') {
      const motivo = String(body.motivo || '').trim().slice(0, 600);
      if (motivo.length < 3) return fallo(400, 'Cuéntanos por qué debe aprobarse.');
      const { data: s } = await db.from('solicitudes_cambio_comercio').select('id, idComercio, estado, nota_revision, valor_solicitado')
        .eq('id', String(body.id || '')).eq('idComercio', idComercio).maybeSingle();
      if (!s || s.estado !== 'rechazada' || s.nota_revision !== 'AI') return fallo(400, 'Esta imagen no se puede apelar.');
      const { error } = await db.from('solicitudes_cambio_comercio').update({
        estado: 'pendiente', motivo, user_id: user.id, revisado_en: null, revisado_por: null, nota_revision: null,
      }).eq('id', s.id);
      if (error) throw error;
      return json(200, { ok: true });
    }

    if (accion !== 'revisar') return fallo(400, 'Acción inválida.');
    const tipo = body.tipo === 'logo' ? 'logo' : body.tipo === 'galeria' ? 'galeria' : '';
    const nombre = String(body.nombre || '');
    if (!tipo) return fallo(400, 'Tipo inválido.');
    if (!NOMBRE_OK.test(nombre)) return fallo(400, 'Archivo inválido.');

    if (tipo === 'galeria' && Number(comercio.plan_nivel || 0) < 1) {
      const { count } = await db.from('imagenesComercios').select('id', { count: 'exact', head: true }).eq('idComercio', idComercio).eq('logo', false);
      if ((count || 0) >= 1) return fallo(403, 'Con tu plan puedes tener 1 foto (la portada). Para más fotos, sube a Findixi Regular.');
    }

    const buf = await descargar(db, nombre);
    const original = urlPublica(db, nombre);
    let ai: any;
    try {
      ai = await revisarConAI(buf, tipo, String(comercio.nombre || ''));
    } catch (e: any) {
      console.warn('[imagen] AI no disponible', e?.message || e);
      ai = null;
    }

    if (tipo === 'galeria') {
      // Si la AI no contesta, la foto entra igual (no detenemos al dueño)
      if (!ai || ai.aprobado) {
        const fila = await ponerEnGaleria(db, idComercio, nombre);
        return json(200, { ok: true, aprobado: true, foto: fila });
      }
      const { data: s, error } = await db.from('solicitudes_cambio_comercio').insert({
        idComercio, user_id: user.id, campo: 'galeria', estado: 'rechazada', nota_revision: 'AI', revisado_en: new Date().toISOString(),
        valor_actual: {}, valor_solicitado: { galeria: original, nombre_archivo: nombre, ai },
      }).select('id').single();
      if (error) throw error;
      return json(200, { ok: true, aprobado: false, razones: ai.razones, solicitud: s.id, imagen: original });
    }

    // logo
    if (ai && !ai.aprobado) {
      const { data: s, error } = await db.from('solicitudes_cambio_comercio').insert({
        idComercio, user_id: user.id, campo: 'logo', estado: 'rechazada', nota_revision: 'AI', revisado_en: new Date().toISOString(),
        valor_actual: { logo: comercio.logo || null }, valor_solicitado: { logo: original, original, ai },
      }).select('id').single();
      if (error) throw error;
      return json(200, { ok: true, aprobado: false, razones: ai.razones, solicitud: s.id, imagen: original });
    }

    const listo = await subirLogoAcomodado(db, buf);
    if (!ai) {
      // La AI no contestó: lo revisa una persona
      const { error } = await db.from('solicitudes_cambio_comercio').insert({
        idComercio, user_id: user.id, campo: 'logo', valor_actual: { logo: comercio.logo || null },
        valor_solicitado: { logo: listo.url, original, nombre_archivo: listo.nombre, acomodado: true, fondo: listo.fondo, color: listo.color },
      });
      if (error) throw error;
      return json(200, { ok: true, aprobado: false, en_revision: true, logo: listo.url });
    }
    await ponerLogo(db, idComercio, listo.nombre, listo.url);
    await db.from('solicitudes_cambio_comercio').insert({
      idComercio, user_id: user.id, campo: 'logo', estado: 'aprobada', nota_revision: 'AI', revisado_en: new Date().toISOString(),
      valor_actual: { logo: comercio.logo || null },
      valor_solicitado: { logo: listo.url, original, nombre_archivo: listo.nombre, acomodado: true, fondo: listo.fondo, color: listo.color, ai },
    });
    return json(200, { ok: true, aprobado: true, logo: listo.url, fondo: listo.fondo });
  } catch (e: any) {
    console.error('[imagen-revisar]', accion, e?.message || e);
    return fallo(500, e?.message || 'Algo falló. Intenta otra vez.');
  }
}

export const config = { rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
