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
  const apiKey = env('OPENAI_KEY') || env('OPENAI_API_KEY');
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
    signal: AbortSignal.timeout(7000), // la función tiene ~10 s; si la AI tarda, lo revisa una persona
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
// 1) Se quita el fondo de afuera (transparente o de un solo color).
// 2) Si el logo tiene su propio fondo (una placa de color o un degradado que llega al borde),
//    ese fondo se EXPANDE hasta llenar el círculo.
// 3) Si no, el logo se centra y el círculo se llena con el color de fondo (o queda transparente).
type Pixel = number[];
async function leerBorde(sharp: any, buf: Buffer) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const pts: Pixel[] = [];
  const paso = Math.max(1, Math.floor((W + H) / 500));
  const tomar = (x: number, y: number) => { const i = (y * W + x) * C; pts.push([data[i], data[i + 1], data[i + 2], data[i + 3]]); };
  for (let x = 0; x < W; x += paso) tomar(x, 0);
  for (let y = 0; y < H; y += paso) tomar(W - 1, y);
  for (let x = W - 1; x >= 0; x -= paso) tomar(x, H - 1);
  for (let y = H - 1; y >= 0; y -= paso) tomar(0, y);
  const transp = pts.filter((p) => p[3] < 20).length / pts.length;
  const op = pts.filter((p) => p[3] >= 20);
  const med = (k: number) => { const v = op.map((p) => p[k]).sort((m, n) => m - n); return v[Math.floor(v.length / 2)] ?? 255; };
  const color = [med(0), med(1), med(2)];
  const dif = (p: Pixel, q: number[]) => Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) + Math.abs(p[2] - q[2]);
  const uniforme = op.filter((p) => dif(p, color) < 60).length / Math.max(1, op.length);
  let saltos = 0, suma = 0;
  for (let i = 1; i < op.length; i++) { const d = dif(op[i], op[i - 1]); suma += d; if (d > 60) saltos++; }
  const suave = op.length > 8 && suma / op.length < 14 && saltos / op.length < 0.02;
  return { transp, uniforme, color, suave, data, W, H, C };
}

// Radio real del dibujo (pixel más lejano del centro que no es fondo)
function radioContenido(b: { data: Buffer; W: number; H: number; C: number }, fondo: number[] | null) {
  const { data, W, H, C } = b;
  const cx = (W - 1) / 2, cy = (H - 1) / 2;
  let r2 = 0;
  const paso = Math.max(1, Math.floor(Math.max(W, H) / 700));
  for (let y = 0; y < H; y += paso) for (let x = 0; x < W; x += paso) {
    const i = (y * W + x) * C;
    if (data[i + 3] < 40) continue;
    if (fondo && Math.abs(data[i] - fondo[0]) + Math.abs(data[i + 1] - fondo[1]) + Math.abs(data[i + 2] - fondo[2]) < 45) continue;
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (d > r2) r2 = d;
  }
  return Math.sqrt(r2) + paso;
}

async function acomodarLogo(buf: Buffer) {
  const sharp = await cargarSharp();
  const base = await sharp(buf, { failOn: 'none' }).rotate().resize(1400, 1400, { fit: 'inside', withoutEnlargement: true }).ensureAlpha().png().toBuffer();
  const afuera = await leerBorde(sharp, base);
  const hex = (c: number[]) => `#${c.map((n) => n.toString(16).padStart(2, '0')).join('')}`;

  // Expandir el fondo propio del logo (placa o degradado) hasta llenar el cuadrado
  const expandir = async (img: Buffer, borde: Awaited<ReturnType<typeof leerBorde>>) => {
    const w = borde.W, h = borde.H;
    // que todo lo que no es fondo (letras, dibujo) quepa dentro del círculo
    const lado = Math.max(w, h, Math.ceil((2 * radioContenido(borde, borde.color)) / 0.92));
    const izq = Math.floor((lado - w) / 2), arr = Math.floor((lado - h) / 2);
    const out = await sharp(img).extend({ top: arr, bottom: lado - h - arr, left: izq, right: lado - w - izq, extendWith: 'copy' })
      .resize(LADO, LADO).flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();
    return { buffer: out, ext: 'jpg', tipo: 'image/jpeg', fondo: 'expandido' as const, color: null as string | null };
  };

  let contenido: Buffer;
  let fondoAfuera: number[] | null = null;
  if (afuera.transp > 0.6) {
    contenido = await sharp(base).trim({ threshold: 8 }).toBuffer().catch(() => base);
  } else if (afuera.uniforme >= 0.8) {
    fondoAfuera = afuera.color;
    const [r, g, b] = afuera.color;
    contenido = await sharp(base).flatten({ background: { r, g, b } }).trim({ background: { r, g, b }, threshold: 30 }).toBuffer().catch(() => base);
  } else if (afuera.suave) {
    return expandir(base, afuera); // el fondo es un degradado de borde a borde
  } else {
    const out = await sharp(base).resize(LADO, LADO, { fit: 'cover' }).flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();
    return { buffer: out, ext: 'jpg', tipo: 'image/jpeg', fondo: 'foto' as const, color: null };
  }

  // ¿El logo trae su propia placa de color o degradado? (ej: LEGO: cuadro rojo con un filo negro)
  // Se mira un poco hacia adentro para saltar el filo o la línea del borde.
  const dentro = await leerBorde(sharp, contenido);
  const k = Math.max(3, Math.round(Math.min(dentro.W, dentro.H) * 0.02));
  let placa: Buffer | null = null;
  if (dentro.W > 4 * k && dentro.H > 4 * k) {
    placa = await sharp(contenido).extract({ left: k, top: k, width: dentro.W - 2 * k, height: dentro.H - 2 * k }).png().toBuffer();
  }
  if (placa) {
    const p = await leerBorde(sharp, placa);
    const mismoQueAfuera = fondoAfuera && Math.abs(p.color[0] - fondoAfuera[0]) + Math.abs(p.color[1] - fondoAfuera[1]) + Math.abs(p.color[2] - fondoAfuera[2]) < 60;
    if (p.transp < 0.1 && (p.uniforme >= 0.85 || p.suave) && !mismoQueAfuera) {
      const r = await expandir(placa, p);
      return { ...r, color: p.uniforme >= 0.85 ? hex(p.color) : null };
    }
  }

  // Logo suelto: se centra completo dentro del círculo
  const radio = radioContenido(dentro, fondoAfuera);
  const m = await sharp(contenido).metadata();
  const w = m.width || afuera.W, h = m.height || afuera.H;
  const lado = Math.max(w, h, Math.ceil((2 * radio) / 0.9));
  const fondo = fondoAfuera ? { r: fondoAfuera[0], g: fondoAfuera[1], b: fondoAfuera[2], alpha: 1 } : { r: 0, g: 0, b: 0, alpha: 0 };
  const cuadrado = await sharp({ create: { width: lado, height: lado, channels: 4, background: fondo } })
    .composite([{ input: contenido, gravity: 'center' }]).png().toBuffer();
  const final = sharp(cuadrado).resize(LADO, LADO);
  if (!fondoAfuera) return { buffer: await final.png({ compressionLevel: 9 }).toBuffer(), ext: 'png', tipo: 'image/png', fondo: 'transparente' as const, color: null };
  return { buffer: await final.flatten({ background: fondo }).jpeg({ quality: 90 }).toBuffer(), ext: 'jpg', tipo: 'image/jpeg', fondo: 'color' as const, color: hex(fondoAfuera) };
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

// Las solicitudes nacen "pendiente" (regla S03). El cambio de estado pasa por fn_imagen_transicion.
async function crearSolicitud(db: any, fila: Record<string, unknown>) {
  const { data, error } = await db.from('solicitudes_cambio_comercio').insert(fila).select('id').single();
  if (error) throw new Error(`No se pudo guardar la solicitud: ${error.message}`);
  return data.id as string;
}
async function transicion(db: any, id: string, estado: string, actor: string | null, nota: string | null) {
  const { error } = await db.rpc('fn_imagen_transicion', { p_id: id, p_estado: estado, p_actor: actor, p_nota: nota });
  if (error) throw new Error(`No se pudo cambiar la solicitud: ${error.message}`);
}
// Nombre y ubicación: la vía de Moderación que ya existe (revisar + resolver)
async function moderarS03(db: any, id: string, actor: string, decision: string, nota: string) {
  const { data: rev, error: e1 } = await db.rpc('fn_s03_moderar_comercio', { p_action: 'review', p_kind: 'solicitud', p_id: id, p_actor: actor, p_review: null, p_decision: null, p_note: null });
  if (e1) throw new Error(e1.message);
  if (!rev?.ok) throw new Error(rev?.error || 'No se pudo revisar.');
  const { data: res, error: e2 } = await db.rpc('fn_s03_moderar_comercio', { p_action: 'resolve', p_kind: 'solicitud', p_id: id, p_actor: actor, p_review: rev.review_id, p_decision: decision, p_note: nota });
  if (e2) throw new Error(e2.message);
  if (!res?.ok) throw new Error(res?.error || 'No se pudo resolver.');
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
        await transicion(db, s.id, 'cancelada', user.id, nota || 'Logo quitado en Moderación');
        return json(200, { ok: true, logo: anterior });
      }

      const decision = String(body.decision || '');
      if (!['aprobada', 'rechazada'].includes(decision)) return fallo(400, 'Decisión inválida.');
      if (s.estado !== 'pendiente') return fallo(409, 'Esa solicitud ya se resolvió.');
      const v = s.valor_solicitado || {};

      if (s.campo === 'nombre' || s.campo === 'coordenadas') {
        await moderarS03(db, s.id, user.id, decision, nota || (decision === 'aprobada' ? 'Aprobado en Moderación' : 'Rechazado en Moderación'));
        return json(200, { ok: true });
      }
      if (s.campo !== 'logo' && s.campo !== 'galeria') return fallo(400, 'Este tipo de solicitud se resuelve en otra pantalla.');
      if (decision === 'aprobada') {
        if (s.campo === 'logo') {
          let nombre = v.nombre_archivo, nuevo = v.logo;
          if (!v.acomodado) {
            const listo = await subirLogoAcomodado(db, await descargarUrl(db, String(v.original || v.logo || '')));
            nombre = listo.nombre; nuevo = listo.url;
          }
          await ponerLogo(db, s.idComercio, nombre || String(nuevo).split('/').pop(), nuevo);
        } else {
          const nombre = String(v.nombre_archivo || '');
          if (!NOMBRE_OK.test(nombre)) return fallo(400, 'La foto de esta solicitud no es válida.');
          await ponerEnGaleria(db, s.idComercio, nombre);
        }
      }
      await transicion(db, s.id, decision, user.id, nota);
      return json(200, { ok: true });
    }

    // ===== Dueño =====
    const idComercio = Number(body.idComercio);
    if (!Number.isInteger(idComercio) || idComercio <= 0) return fallo(400, 'Negocio inválido.');
    if (!(await puedeEditar(db, user.id, idComercio, esAdmin))) return fallo(403, 'No tienes acceso a este negocio.');
    const { data: comercio } = await db.from('Comercios').select('id, nombre, logo, plan_nivel').eq('id', idComercio).maybeSingle();
    if (!comercio) return fallo(404, 'No encontramos el negocio.');

    // Los pedidos del negocio y lo que Findixi decidió (para el panel del dueño)
    if (accion === 'mis_solicitudes') {
      const { data, error } = await db.from('solicitudes_cambio_comercio')
        .select('id, campo, estado, motivo, nota_revision, created_at, revisado_en, valor_solicitado')
        .eq('idComercio', idComercio).in('campo', ['logo', 'galeria', 'nombre', 'coordenadas'])
        .order('created_at', { ascending: false }).limit(25);
      if (error) throw error;
      const apeladas = new Set((data || []).map((r: any) => r.valor_solicitado?.apelacion_de).filter(Boolean));
      return json(200, {
        ok: true,
        pedidos: (data || [])
          .filter((r: any) => !(r.estado === 'aprobada' && r.nota_revision === 'AI' && r.campo === 'galeria'))
          .map((r: any) => {
            const v = r.valor_solicitado || {};
            const ai = r.nota_revision === 'AI';
            return {
              id: r.id, campo: r.campo, estado: r.estado, creado: r.created_at, revisado: r.revisado_en,
              por_ai: ai, apelado: apeladas.has(r.id), es_apelacion: Boolean(v.apelacion_de), tu_motivo: r.motivo || null,
              imagen: r.campo === 'logo' ? v.logo || null : r.campo === 'galeria' ? v.galeria || null : null,
              nombre: r.campo === 'nombre' ? v.nombre || null : null,
              razones: ai ? (v.ai?.razones || []) : (r.nota_revision ? [r.nota_revision] : []),
            };
          }),
      });
    }

    if (accion === 'apelar') {
      const motivo = String(body.motivo || '').trim().slice(0, 600);
      if (motivo.length < 3) return fallo(400, 'Cuéntanos por qué debe aprobarse.');
      const { data: s } = await db.from('solicitudes_cambio_comercio').select('id, idComercio, campo, estado, nota_revision, valor_solicitado')
        .eq('id', String(body.id || '')).eq('idComercio', idComercio).maybeSingle();
      if (!s || s.estado !== 'rechazada' || s.nota_revision !== 'AI') return fallo(400, 'Esta imagen no se puede apelar.');
      const { data: ya } = await db.from('solicitudes_cambio_comercio').select('id').eq('idComercio', idComercio)
        .eq('valor_solicitado->>apelacion_de', s.id).limit(1);
      if (ya?.length) return fallo(409, 'Ya enviaste esta imagen a revisión.');
      await crearSolicitud(db, {
        idComercio, user_id: user.id, campo: s.campo, motivo,
        valor_actual: s.campo === 'logo' ? { logo: comercio.logo || null } : {},
        valor_solicitado: { ...(s.valor_solicitado || {}), apelacion_de: s.id },
      });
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
      const sid = await crearSolicitud(db, { idComercio, user_id: user.id, campo: 'galeria', valor_actual: {}, valor_solicitado: { galeria: original, nombre_archivo: nombre, ai } });
      await transicion(db, sid, 'rechazada', null, 'AI');
      return json(200, { ok: true, aprobado: false, razones: ai.razones, solicitud: sid, imagen: original });
    }

    // logo
    if (ai && !ai.aprobado) {
      const sid = await crearSolicitud(db, { idComercio, user_id: user.id, campo: 'logo', valor_actual: { logo: comercio.logo || null }, valor_solicitado: { logo: original, original, ai } });
      await transicion(db, sid, 'rechazada', null, 'AI');
      return json(200, { ok: true, aprobado: false, razones: ai.razones, solicitud: sid, imagen: original });
    }

    const listo = await subirLogoAcomodado(db, buf);
    if (!ai) {
      // La AI no contestó: lo revisa una persona
      await crearSolicitud(db, {
        idComercio, user_id: user.id, campo: 'logo', valor_actual: { logo: comercio.logo || null },
        valor_solicitado: { logo: listo.url, original, nombre_archivo: listo.nombre, acomodado: true, fondo: listo.fondo, color: listo.color },
      });
      return json(200, { ok: true, aprobado: false, en_revision: true, logo: listo.url });
    }
    await ponerLogo(db, idComercio, listo.nombre, listo.url);
    try {
      const sid = await crearSolicitud(db, {
        idComercio, user_id: user.id, campo: 'logo', valor_actual: { logo: comercio.logo || null },
        valor_solicitado: { logo: listo.url, original, nombre_archivo: listo.nombre, acomodado: true, fondo: listo.fondo, color: listo.color, ai },
      });
      await transicion(db, sid, 'aprobada', null, 'AI');
    } catch (e: any) { console.warn('[imagen] registro del logo aprobado', e?.message || e); }
    return json(200, { ok: true, aprobado: true, logo: listo.url, fondo: listo.fondo });
  } catch (e: any) {
    console.error('[imagen-revisar]', accion, e?.message || e);
    return fallo(500, e?.message || 'Algo falló. Intenta otra vez.');
  }
}

export const config = { rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
