// Eventos desde Instagram: lee los posts nuevos de las cuentas que Findixi vigila
// (Business Discovery de Meta, desde la cuenta findixipr), la AI decide si el post
// es un evento y saca sus datos, y queda en "eventos_sugeridos" como pendiente.
// Nada se publica aquí: un admin lo aprueba en el panel.
import { DEFAULT_FE_MODEL, modelRequestOptions } from './experience-model.js';

const GRAPH = 'https://graph.facebook.com/v25.0';
const BUCKET = 'galeriaeventos';
const IG_USER_POR_DEFECTO = '17841424625817402'; // findixipr
const POSTS_POR_CUENTA = 12;
const DIAS_ATRAS = 10;

export const CATEGORIAS = {
  1: 'Concierto', 2: 'Festival', 3: 'Deportivo', 4: 'Feria', 5: 'Actividad Familiar', 6: 'Party / Discoteca',
  7: 'Cultura / Teatro', 8: 'Gastronómico', 9: 'Otro', 10: 'Comedia', 12: 'Horror', 13: 'Charla / Conferencia',
  14: 'Comicon / Cosplay', 15: 'Experiencia', 16: 'Magia / Ilusionismo',
};

// Guía de cada categoría (por nombre, así sirve aunque cambien los ids).
const GUIA = {
  'concierto': 'un artista o banda tocando en tarima (aunque sea gratis o en una plaza).',
  'festival': 'fiestas patronales, festivales o celebraciones grandes de un pueblo con varios artistas, kioscos y actividades.',
  'deportivo': 'carreras, torneos, juegos, maratones, ciclismo, pesca (competencias o juegos para ver o participar).',
  'salud ejercicio': 'clases o sesiones para ejercitarse y cuidarse: zumba, yoga, pilates, bailoterapia, caminatas, entrenamientos al aire libre, meditación, clínicas o pruebas de salud.',
  'feria': 'mercaditos, ferias de artesanos, bazares, ferias de empleo, salud o agrícolas.',
  'actividad familiar': 'pensada para niños y familias (cuentacuentos, actividades infantiles, días familiares). En temporada navideña, Reyes Magos y Santa Claus van en Experiencia Navideña.',
  'party discoteca': 'fiestas de noche, DJ, discotecas, bares.',
  'cultura teatro': 'teatro, danza, ballet, ópera, cine, poesía, historia y tradiciones.',
  'arte exposiciones': 'exposiciones, galerías, murales, develaciones de arte, clases o talleres de pintura y arte, artesanía como arte.',
  'gastronomico': 'el centro es la comida o la bebida (food fest, catas, festivales de comida, rutas gastronómicas).',
  'comedia': 'stand-up, comedia, improvisación.',
  'charla conferencia': 'charlas, conferencias, foros, orientaciones, presentaciones de libros.',
  'experiencia': 'experiencias inmersivas o recorridos guiados con taquilla (no la uses para talleres, clases ni exposiciones).',
  'experiencia navidena': 'SOLO en temporada navideña: fiestones navideños, parrandas, trullas, encendidos de luces, mercaditos y villas navideñas, visitas de los Reyes Magos o de Santa Claus.',
  'otro': 'solo si ninguna otra encaja.',
};
const esNavidad = (hoy) => { const md = hoy.slice(5); return md >= '11-15' || md <= '01-25'; };

export async function cargarCategorias(db) {
  const { data } = await db.from('categoriaEventos').select('id,nombre').order('id');
  return data?.length ? data : Object.entries(CATEGORIAS).map(([id, nombre]) => ({ id: Number(id), nombre }));
}

function guiaCategorias(cats, hoy) {
  const navidad = esNavidad(hoy);
  return cats
    .filter((c) => navidad || norm(c.nombre) !== 'experiencia navidena')
    .map((c) => `  ${c.id} ${c.nombre}${GUIA[norm(c.nombre)] ? `: ${GUIA[norm(c.nombre)]}` : ''}`)
    .join('\n');
}

export const norm = (v) => String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

export function hoyPR(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(now);
}

// ---------- acceso a Meta ----------
// En Netlify está el acceso del usuario (vence a los 60 días). Con él se saca una sola vez
// el acceso de la página Findixi, que no vence, y se guarda en config_privada (solo servidor).
const CLAVE_TOKEN = 'meta_ig_page_token';
export async function accesoMeta(db, { tokenEnv, igUserId = IG_USER_POR_DEFECTO, fetchImpl = fetch, renovar = false }) {
  if (!renovar) {
    const { data } = await db.from('config_privada').select('valor').eq('clave', CLAVE_TOKEN).maybeSingle();
    if (data?.valor) return data.valor;
  }
  const url = `${GRAPH}/me/accounts?fields=id,access_token,instagram_business_account&limit=100&access_token=${encodeURIComponent(tokenEnv)}`;
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(6000) });
  const j = await r.json().catch(() => ({}));
  const pagina = (j.data || []).find((p) => p.instagram_business_account?.id === igUserId);
  if (!pagina?.access_token) return tokenEnv; // si no se puede, se usa el del usuario tal cual
  await db.from('config_privada').upsert({ clave: CLAVE_TOKEN, valor: pagina.access_token, actualizado: new Date().toISOString() });
  return pagina.access_token;
}

// ---------- Instagram ----------
export async function postsDeCuenta(usuario, { token, igUserId = IG_USER_POR_DEFECTO, fetchImpl = fetch, timeoutMs = 8000 }) {
  const campos = `business_discovery.username(${usuario}){username,name,media_count,media.limit(${POSTS_POR_CUENTA}){id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url}}}`;
  const url = `${GRAPH}/${igUserId}?fields=${encodeURIComponent(campos)}&access_token=${encodeURIComponent(token)}`;
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(Math.max(2000, timeoutMs)) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.error) {
    const msg = data?.error?.message || `HTTP ${r.status}`;
    const e = new Error(/business|professional|Invalid user id|cannot be found/i.test(msg) ? 'No se puede leer: no es una cuenta de negocio o creador, o no existe.' : /token|session|OAuth/i.test(msg) ? 'La conexión con Instagram venció. Hay que renovar el acceso.' : msg);
    e.codigo = data?.error?.code;
    throw e;
  }
  const bd = data.business_discovery || {};
  return { nombre: bd.name || null, total: bd.media_count ?? null, posts: bd.media?.data || [] };
}

export function imagenDelPost(p) {
  if (p.media_type === 'IMAGE') return p.media_url;
  if (p.media_type === 'VIDEO') return p.thumbnail_url || null;
  if (p.media_type === 'CAROUSEL_ALBUM') {
    const hijo = (p.children?.data || []).find((c) => c.media_type === 'IMAGE');
    return hijo?.media_url || p.media_url || null;
  }
  return p.media_url || null;
}

// ---------- AI ----------
function esquema(ids) { return {
  type: 'object', additionalProperties: false,
  required: ['es_evento', 'nombre', 'sedes', 'desde', 'hasta', 'gratis', 'costo', 'categoria_id', 'descripcion', 'confianza'],
  properties: {
    es_evento: { type: 'boolean' },
    nombre: { type: 'string' },
    sedes: {
      type: 'array', maxItems: 8,
      items: {
        type: 'object', additionalProperties: false,
        required: ['lugar', 'direccion', 'municipio', 'horarios'],
        properties: {
          lugar: { type: 'string' },
          direccion: { type: 'string' },
          municipio: { type: 'string' },
          horarios: {
            type: 'array', maxItems: 20,
            items: {
              type: 'object', additionalProperties: false,
              required: ['fecha', 'dia_semana', 'hora'],
              properties: {
                fecha: { type: 'string', description: 'YYYY-MM-DD de una fecha específica, o vacío si se repite cada semana' },
                dia_semana: { type: 'integer', description: '0=domingo ... 6=sábado si se repite cada semana; -1 si es una fecha específica' },
                hora: { type: 'string', description: 'HH:MM en 24 horas o vacío' },
              },
            },
          },
        },
      },
    },
    desde: { type: 'string', description: 'YYYY-MM-DD desde cuándo aplica lo semanal, o vacío' },
    hasta: { type: 'string', description: 'YYYY-MM-DD hasta cuándo aplica lo semanal, o vacío si no lo dice' },
    gratis: { type: 'string', enum: ['si', 'no', 'no_dice'] },
    costo: { type: 'string' },
    categoria_id: { type: 'integer', enum: ids },
    descripcion: { type: 'string' },
    confianza: { type: 'string', enum: ['alta', 'media', 'baja'] },
  },
}; }

function instrucciones({ hoy, cuenta, pueblo, fechaPost, cats }) {
  return `Lees posts de Instagram de cuentas de turismo y municipios de Puerto Rico para Findixi, una guía de lo que hay que hacer en la isla.
Mira la imagen (muchas veces es un flyer) y el texto del post, y decide si anuncia UN evento con fecha al que la gente puede ir (concierto, festival, feria, clase, actividad familiar, deporte, charla, etc.).
NO es evento: fotos bonitas del pueblo, promociones de negocios sin fecha, recordatorios generales, felicitaciones, resúmenes de algo que ya pasó, sorteos, avisos de servicio.
Hoy es ${hoy} (Puerto Rico). El post se publicó el ${fechaPost}. La cuenta es @${cuenta}${pueblo ? `, que casi siempre habla de ${pueblo}` : ''}.
Reglas:
- Saca solo lo que dice el post o el flyer. Si un dato no aparece, déjalo vacío (""). No inventes.
- sedes: una por cada LUGAR donde ocurre (si el flyer da 3 lugares, son 3 sedes). Cada sede con su lugar, dirección (si la da), municipio y sus horarios.
- horarios de cada sede: una línea por cada fecha y hora. Fecha específica: fecha YYYY-MM-DD y dia_semana -1. Si dice "hoy", "este sábado" o "mañana", calcula la fecha a partir de la fecha del post. Si se repite cada semana ("lunes y miércoles 6:30pm", "todos los sábados"), una línea por cada día con fecha "" y dia_semana (0=domingo, 1=lunes ... 6=sábado). Si en un mismo lugar cambia la hora según el día, va una línea por día con su hora.
- desde / hasta: solo si lo semanal dice desde o hasta cuándo ("hasta el 26 de diciembre"); si no, "".
- hora en 24 horas HH:MM (6:30pm = 18:30); si no la dice, "".
- municipio: el pueblo de Puerto Rico donde es. Si no lo dice pero el lugar es claramente de ${pueblo || 'un pueblo'}, usa ese.
- gratis: "si" si dice gratis, libre de costo o entrada libre; "no" si da un precio; si no dice nada, "no_dice". costo: el precio tal como lo dice (ej. "$10", "$15 en la puerta"), o "".
- categoria_id (escoge la que mejor describe lo que la gente va a HACER allí; en temporada navideña, lo navideño va en Experiencia Navideña):
${guiaCategorias(cats, hoy)}
- nombre: corto y claro, sin hashtags ni emojis.
- descripcion: 1 o 2 oraciones en español, tono amigable, sin emojis ni hashtags, sin inventar.
- confianza: "alta" si las fechas, las horas y los lugares están claros; "media" si falta algo; "baja" si dudas que sea un evento.
Si no es un evento, es_evento false, sedes vacío y lo demás vacío (categoria_id el de Otro, gratis "no_dice", confianza "alta").`;
}

export async function leerConAI({ imagenB64, caption, hoy, cuenta, pueblo, fechaPost, apiKey, model, cats, fetchImpl = fetch, timeoutMs = 20000 }) {
  const content = [{ type: 'input_text', text: `Texto del post:\n${String(caption || '(sin texto)').slice(0, 2500)}` }];
  if (imagenB64) content.push({ type: 'input_image', image_url: `data:image/jpeg;base64,${imagenB64}`, detail: 'auto' });
  const m = model || DEFAULT_FE_MODEL;
  const r = await fetchImpl('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: m, store: false, ...modelRequestOptions(m),
      instructions: instrucciones({ hoy, cuenta, pueblo, fechaPost, cats }),
      input: [{ role: 'user', content }],
      text: { format: { type: 'json_schema', name: 'evento_instagram', schema: esquema(cats.map((c) => c.id)), strict: true } },
    }),
    signal: AbortSignal.timeout(Math.max(2000, timeoutMs)),
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    const msg = String(j?.error?.code || j?.error?.type || '').slice(0, 60);
    throw new Error(`AI ${r.status}${msg ? ` (${msg})` : ''}`);
  }
  const data = await r.json();
  const texto = data.output_text || (data.output || []).flatMap((o) => o.content || []).find((c) => c.type === 'output_text')?.text;
  return JSON.parse(texto);
}

// ---------- limpiar lo que devolvió la AI ----------
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const SEMANAS_POR_DEFECTO = 4;   // lo semanal sin fecha final se pone por las próximas 4 semanas
const MAX_FECHAS_POR_SEDE = 40;

// Lo semanal se convierte en fechas reales (desde hoy o "desde", hasta "hasta" o 4 semanas)
export function expandirHorarios(horarios, { hoy, desde = '', hasta = '' }) {
  const fechas = [];
  const inicio = FECHA.test(desde) && desde > hoy ? desde : hoy;
  const finDefecto = new Date(Date.parse(inicio + 'T12:00:00Z') + SEMANAS_POR_DEFECTO * 7 * 864e5).toISOString().slice(0, 10);
  const fin = FECHA.test(hasta) && hasta >= inicio ? (hasta < new Date(Date.parse(inicio + 'T12:00:00Z') + 120 * 864e5).toISOString().slice(0, 10) ? hasta : finDefecto) : finDefecto;
  for (const h of horarios || []) {
    const hora = HORA.test(h.hora || '') ? h.hora : '';
    if (FECHA.test(h.fecha || '')) { fechas.push({ fecha: h.fecha, hora }); continue; }
    const dia = Number(h.dia_semana);
    if (!(dia >= 0 && dia <= 6)) continue;
    for (let t = Date.parse(inicio + 'T12:00:00Z'); ; t += 864e5) {
      const f = new Date(t).toISOString().slice(0, 10);
      if (f > fin) break;
      if (new Date(t).getUTCDay() === dia) fechas.push({ fecha: f, hora });
    }
  }
  const unicas = new Map();
  for (const f of fechas) unicas.set(`${f.fecha} ${f.hora}`, f);
  return [...unicas.values()].sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora)).slice(0, MAX_FECHAS_POR_SEDE);
}

// Resumen plano (fecha, hora, lugar, pueblo, otras_fechas) a partir de las sedes: lo usan la lista y la búsqueda de repetidos
export function resumirSedes(datos) {
  const sedes = datos.sedes || [];
  const todas = sedes.flatMap((s) => (s.fechas || []).map((f) => f.fecha)).filter(Boolean).sort();
  const unicas = [...new Set(todas)];
  const primera = sedes.flatMap((s) => (s.fechas || []).map((f) => ({ ...f, s }))).sort((a, b) => (a.fecha + a.hora).localeCompare(b.fecha + b.hora))[0];
  const sede = primera?.s || sedes[0] || {};
  return {
    ...datos,
    fecha: unicas[0] || '', hora: primera?.hora || '', otras_fechas: unicas.slice(1),
    lugar: sede.lugar || '', direccion: sede.direccion || '', municipio_id: sede.municipio_id ?? null,
    municipio_por_defecto: !!sede.municipio_por_defecto,
  };
}

export function limpiarDatos(ai, { municipios, municipioFuente, cats = null, hoy = hoyPR() }) {
  const t = (v, max = 200) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const desde = FECHA.test(ai.desde || '') ? ai.desde : '';
  const hasta = FECHA.test(ai.hasta || '') ? ai.hasta : '';
  const semanal = (ai.sedes || []).some((s) => (s.horarios || []).some((h) => !FECHA.test(h.fecha || '') && h.dia_semana >= 0));
  const sedes = (ai.sedes || []).map((s) => {
    const muni = municipios.find((m) => norm(m.nombre) === norm(s.municipio)) || null;
    return {
      lugar: t(s.lugar, 140), direccion: t(s.direccion, 200),
      municipio_id: muni?.id ?? municipioFuente ?? null, municipio_por_defecto: !muni && municipioFuente != null,
      fechas: expandirHorarios(s.horarios, { hoy, desde, hasta }),
      semanal: (s.horarios || []).filter((h) => !FECHA.test(h.fecha || '') && h.dia_semana >= 0).map((h) => ({ dia: h.dia_semana, hora: HORA.test(h.hora || '') ? h.hora : '' })),
    };
  }).filter((s) => s.lugar || s.fechas.length).slice(0, 8);
  const datos = resumirSedes({
    nombre: t(ai.nombre, 140), sedes, semanal, hasta,
    gratis: ai.gratis === 'si' ? true : ai.gratis === 'no' ? false : null,
    costo: t(ai.costo, 80),
    categoria: (cats ? cats.some((c) => c.id === ai.categoria_id) : CATEGORIAS[ai.categoria_id]) ? ai.categoria_id : 9,
    descripcion: t(ai.descripcion, 600),
  });
  const faltan = [];
  if (!datos.nombre) faltan.push('nombre');
  if (!datos.fecha) faltan.push('fecha');
  if (!sedes.length || sedes.some((s) => !s.lugar)) faltan.push('lugar');
  if (!sedes.length || sedes.some((s) => !s.municipio_id)) faltan.push('pueblo');
  if (sedes.some((s) => s.lugar && !s.fechas.length)) faltan.push('fecha de un lugar');
  return { datos, faltan: [...new Set(faltan)] };
}

// ¿Ya existe este evento? Se busca, para cualquiera de sus fechas, un evento publicado
// (de boletería, de Instagram o creado a mano) o un sugerido pendiente con nombre parecido.
const PALABRAS_VACIAS = new Set(['para', 'como', 'este', 'esta', 'todos', 'todas', 'desde', 'hasta', 'with', 'from', 'that', 'this', 'gratis', 'evento', 'ponce', 'puerto', 'rico', '2025', '2026', '2027', 'presenta', 'presentan']);
const palabras = (t) => new Set(norm(t).split(' ').filter((w) => w.length > 3 && !PALABRAS_VACIAS.has(w)));
export function nombresParecidos(a, b) {
  const pa = palabras(a), pb = palabras(b);
  if (!pa.size || !pb.size) return norm(a) === norm(b);
  const comunes = [...pa].filter((w) => pb.has(w)).length;
  return comunes / Math.min(pa.size, pb.size) >= 0.6;
}

export async function buscarDuplicado(db, datos, { excluirSugerido = null } = {}) {
  const fechas = [...new Set([datos.fecha, ...(datos.otras_fechas || [])].filter((x) => FECHA.test(x || '')))];
  if (!fechas.length || !datos.nombre) return null;
  // 1) eventos publicados esas fechas
  const { data: ef } = await db.from('eventoFechas').select('evento_municipio_id').in('fecha', fechas).limit(1000);
  const sedes = [...new Set((ef || []).map((x) => x.evento_municipio_id))];
  if (sedes.length) {
    const { data: em } = await db.from('eventos_municipios').select('event_id').in('id', sedes.slice(0, 900));
    const ids = [...new Set((em || []).map((x) => x.event_id))];
    if (ids.length) {
      const { data: evs } = await db.from('eventos').select('id,nombre').in('id', ids.slice(0, 900)).eq('activo', true);
      const igual = (evs || []).find((e) => nombresParecidos(e.nombre, datos.nombre));
      if (igual) return { evento_id: igual.id };
    }
  }
  // 2) otro post (de esta u otra cuenta) del mismo evento que ya está por aprobar o publicado
  const { data: sug } = await db.from('eventos_sugeridos').select('id,datos,evento_id,estado').in('estado', ['pendiente', 'publicado']).in('datos->>fecha', fechas).limit(300);
  const otro = (sug || []).find((x) => x.id !== excluirSugerido && nombresParecidos(x.datos?.nombre, datos.nombre));
  if (otro) return { evento_id: otro.evento_id || null, sugerido_id: otro.id };
  return null;
}

// ---------- una pasada completa ----------
export async function revisarCuentas(db, { token, apiKey, model, igUserId, soloFuenteId = null, presupuestoMs = 24000, sharp, now = Date.now(), fetchImpl = fetch, log = () => {} }) {
  const inicio = Date.now();
  const quedaTiempo = (ms) => Date.now() - inicio < presupuestoMs - ms;
  const restante = () => presupuestoMs - (Date.now() - inicio);
  const hoy = hoyPR(new Date(now));
  const limite = new Date(now - DIAS_ATRAS * 864e5).toISOString();

  let tokenUsado = await accesoMeta(db, { tokenEnv: token, igUserId, fetchImpl }).catch(() => token);
  let renovado = false;
  let q = db.from('fuentes_eventos').select('*').eq('activo', true).is('eliminada_en', null).order('ultima_revision', { ascending: true, nullsFirst: true });
  if (soloFuenteId) q = db.from('fuentes_eventos').select('*').eq('id', soloFuenteId);
  const [{ data: fuentes }, { data: municipios }, cats] = await Promise.all([q, db.from('Municipios').select('id,nombre'), cargarCategorias(db)]);
  const resumen = { cuentas: 0, nuevos: 0, eventos: 0, publicados_solos: 0, repetidos: 0, no_eventos: 0, pendientes_por_tiempo: 0, errores: [] };

  for (const f of fuentes || []) {
    if (!quedaTiempo(4000)) { resumen.pendientes_por_tiempo++; break; }
    resumen.cuentas++;
    let lista;
    try {
      try {
        lista = await postsDeCuenta(f.usuario, { token: tokenUsado, igUserId, fetchImpl, timeoutMs: Math.min(8000, restante() - 3000) });
      } catch (e) {
        // El acceso guardado dejó de servir: se saca otro con el de Netlify y se intenta una vez más
        if (renovado || !/venció|renovar/.test(e.message)) throw e;
        renovado = true;
        tokenUsado = await accesoMeta(db, { tokenEnv: token, igUserId, fetchImpl, renovar: true });
        lista = await postsDeCuenta(f.usuario, { token: tokenUsado, igUserId, fetchImpl, timeoutMs: Math.min(8000, restante() - 3000) });
      }
      await db.from('fuentes_eventos').update({ nombre: f.nombre || lista.nombre, total_posts: lista.total, ultimo_error: null }).eq('id', f.id);
    } catch (e) {
      resumen.errores.push(`@${f.usuario}: ${e.message}`);
      await db.from('fuentes_eventos').update({ ultima_revision: new Date().toISOString(), ultimo_error: e.message }).eq('id', f.id);
      continue;
    }
    const recientes = lista.posts.filter((p) => p.timestamp >= limite);
    const ids = recientes.map((p) => p.id);
    const { data: vistos } = ids.length ? await db.from('eventos_sugeridos').select('post_id').in('post_id', ids) : { data: [] };
    const yaVistos = new Set((vistos || []).map((v) => v.post_id));
    const nuevos = recientes.filter((p) => !yaVistos.has(p.id));
    const pueblo = municipios?.find((m) => m.id === f.municipio_id)?.nombre || null;

    let terminados = 0;
    // de 3 en 3 para no pasarnos del tiempo
    for (let i = 0; i < nuevos.length; i += 3) {
      if (!quedaTiempo(6500)) { resumen.pendientes_por_tiempo += nuevos.length - i; break; }
      await Promise.all(nuevos.slice(i, i + 3).map(async (p) => {
        try {
          const fila = await procesarPost(db, p, { f, pueblo, municipios: municipios || [], cats, hoy, apiKey, model, sharp, fetchImpl, restante });
          resumen.nuevos++;
          if (fila.estado === 'no_evento') resumen.no_eventos++;
          else if (fila.estado === 'pendiente') resumen.eventos++;
          else if (fila.auto) resumen.publicados_solos++;
          else if (fila.estado === 'repetido') resumen.repetidos++;
          terminados++;
        } catch (e) {
          log(`post ${p.id}: ${e.message}`);
          resumen.errores.push(`@${f.usuario} post: ${e.message}`);
        }
      }));
    }
    if (terminados === nuevos.length) await db.from('fuentes_eventos').update({ ultima_revision: new Date().toISOString() }).eq('id', f.id);
  }
  return resumen;
}

async function procesarPost(db, p, { f, pueblo, municipios, cats, hoy, apiKey, model, sharp, fetchImpl, restante }) {
  const src = imagenDelPost(p);
  let buf = null;
  if (src) {
    const r = await fetchImpl(src, { signal: AbortSignal.timeout(Math.min(8000, Math.max(1500, restante() - 5000))) });
    if (r.ok) buf = Buffer.from(await r.arrayBuffer());
  }
  let vista = null, guardada = null;
  if (buf && sharp) {
    vista = await sharp(buf, { failOn: 'none' }).rotate().resize(900, 900, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 82 }).toBuffer();
    guardada = await sharp(buf, { failOn: 'none' }).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
  }
  const fechaPost = p.timestamp ? hoyPR(new Date(p.timestamp)) : hoy;
  const ai = await leerConAI({ imagenB64: vista?.toString('base64'), caption: p.caption, hoy, cuenta: f.usuario, pueblo, fechaPost, apiKey, model, cats, fetchImpl, timeoutMs: restante() - 1200 });

  const base = { fuente_id: f.id, post_id: p.id, permalink: p.permalink || null, post_fecha: p.timestamp || null, caption: String(p.caption || '').slice(0, 4000) };
  if (!ai.es_evento) {
    const { data } = await db.from('eventos_sugeridos').insert({ ...base, estado: 'no_evento', confianza: ai.confianza }).select('estado').single();
    return data || { estado: 'no_evento' };
  }
  const { datos, faltan } = limpiarDatos(ai, { municipios, municipioFuente: f.municipio_id, cats, hoy });
  const ultima = [datos.fecha, ...datos.otras_fechas].filter(Boolean).sort().pop();
  const estado = ultima && ultima < hoy ? 'pasado' : 'pendiente';

  let imagen = null;
  if (guardada && estado === 'pendiente') {
    const nombre = `instagram/${f.usuario}_${p.id}.jpg`;
    const { error } = await db.storage.from(BUCKET).upload(nombre, guardada, { contentType: 'image/jpeg', upsert: true, cacheControl: '31536000' });
    if (!error) imagen = db.storage.from(BUCKET).getPublicUrl(nombre).data.publicUrl;
  }
  return conCandado(async () => {
  const dup = estado === 'pendiente' ? await buscarDuplicado(db, datos).catch(() => null) : null;
  // Si es el mismo evento que otro post que ya vimos, no se repite: queda como descartado y apuntando al original
  const repetido = dup && (dup.sugerido_id || dup.evento_id);
  const { data, error } = await db.from('eventos_sugeridos').insert({
    ...base, estado: repetido && dup.sugerido_id ? 'descartado' : estado, imagen, datos: repetido && dup.sugerido_id ? { ...datos, repetido_de: dup.sugerido_id } : datos,
    faltan, confianza: ai.confianza, duplicado_evento_id: dup?.evento_id || null,
  }).select('id, estado').single();
  if (error) throw new Error(error.message);
  if (repetido && dup.sugerido_id) return { estado: 'repetido' };
  const duplicado = repetido;

  // Si la AI está segura y no falta nada, se publica solo. Lo dudoso se queda en "Por aprobar".
  if (puedePublicarSolo({ estado, datos, faltan, confianza: ai.confianza, duplicado, imagen, hoy })) {
    try {
      await publicarEvento(db, { id: data.id, imagen }, datos, { cuenta: f.usuario, permalink: p.permalink });
      return { estado: 'publicado', auto: true };
    } catch (e) {
      console.warn('[eventos-instagram] no se pudo publicar solo:', e.message);
    }
  }
  return data;
  });
}

// Uno a la vez al guardar/publicar, para que dos posts del mismo evento no se publiquen juntos
let cola = Promise.resolve();
function conCandado(fn) {
  const r = cola.then(fn, fn);
  cola = r.catch(() => {});
  return r;
}

export function puedePublicarSolo({ estado, datos, faltan, confianza, duplicado, imagen, hoy }) {
  if (estado !== 'pendiente' || confianza !== 'alta' || faltan?.length || duplicado || !imagen) return false;
  if (!datos.nombre || !datos.fecha || !datos.lugar || !datos.municipio_id) return false;
  if ((datos.sedes || []).some((x) => x.municipio_por_defecto || !x.lugar || !x.fechas?.length)) return false;
  // Fechas raras (muy lejos) las revisa una persona
  const dias = (Date.parse(datos.fecha + 'T12:00:00Z') - Date.parse(hoy + 'T12:00:00Z')) / 864e5;
  return dias >= 0 && dias <= 120;
}

// Igual que el admin: se crea apagado, se le ponen lugares y fechas, y se enciende.
export function sedesParaPublicar(d) {
  if (d.sedes?.length) return d.sedes.filter((x) => x.lugar && x.municipio_id && x.fechas?.length);
  const fechas = [...new Set([d.fecha, ...(d.otras_fechas || [])].filter((x) => FECHA.test(x || '')))].sort();
  return [{ lugar: d.lugar, direccion: d.direccion, municipio_id: d.municipio_id, fechas: fechas.map((f) => ({ fecha: f, hora: d.hora || '' })) }];
}

export async function publicarEvento(db, sugerido, d, { cuenta = null, permalink = null } = {}) {
  const sedes = sedesParaPublicar(d);
  if (!sedes.length) throw new Error('sin lugares con fecha');
  const principal = sedes[0];
  const payload = {
    nombre: d.nombre.trim(), descripcion: (d.descripcion || '').trim(), categoria: Number(d.categoria) || 9,
    gratis: !!d.gratis, costo: d.gratis ? (d.costo?.trim() || 'Libre de Costo') : (d.costo || '').trim(),
    boletos_por_localidad: false, enlaceboletos: null, imagen: sugerido.imagen || null,
    lugar: principal.lugar.trim(), direccion: (principal.direccion || '').trim(), municipio_id: Number(principal.municipio_id),
  };
  const { data: ev, error } = await db.from('eventos').insert({ ...payload, activo: false }).select('id').single();
  if (error) throw new Error(error.message);
  for (const x of sedes) {
    const { data: sede, error: e1 } = await db.from('eventos_municipios').insert({ event_id: ev.id, municipio_id: Number(x.municipio_id), lugar: x.lugar.trim(), direccion: (x.direccion || '').trim(), enlaceboletos: null }).select('id').single();
    if (e1) throw new Error(e1.message);
    const { error: e2 } = await db.from('eventoFechas').insert(x.fechas.map((f) => ({ evento_municipio_id: sede.id, fecha: f.fecha, horainicio: f.hora || null, mismahora: false })));
    if (e2) throw new Error(e2.message);
  }
  // De dónde vino: sale en la tarjeta con el logo de Instagram y la @cuenta
  if (cuenta && permalink) {
    await db.from('eventos_boleterias').insert({ evento_id: ev.id, source: 'instagram', source_display: `@${cuenta}`, logo_key: 'instagram', url_evento: permalink, prioridad: 200 }).then(() => {}, () => {});
  }
  const { error: e3 } = await db.from('eventos').update({ activo: true }).eq('id', ev.id);
  if (e3) throw new Error(e3.message);
  await db.from('eventos_sugeridos').update({ estado: 'publicado', evento_id: ev.id, datos: { ...d, auto: true }, revisado_en: new Date().toISOString() }).eq('id', sugerido.id);
  return ev.id;
}


// Leer otra vez un post con la AI (desde el admin). No publica: deja el resultado por aprobar.
export async function releerSugerido(db, id, { apiKey, model, sharp, fetchImpl = fetch }) {
  const { data: row } = await db.from('eventos_sugeridos').select('*, fuentes_eventos(usuario, municipio_id)').eq('id', id).maybeSingle();
  if (!row) throw new Error('No encontramos ese post.');
  const [{ data: municipios }, cats] = await Promise.all([db.from('Municipios').select('id,nombre'), cargarCategorias(db)]);
  const hoy = hoyPR();
  let vista = null;
  if (row.imagen) {
    const r = await fetchImpl(row.imagen, { signal: AbortSignal.timeout(6000) }).catch(() => null);
    if (r?.ok) {
      const buf = Buffer.from(await r.arrayBuffer());
      vista = sharp ? await sharp(buf, { failOn: 'none' }).resize(900, 900, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer() : buf;
    }
  }
  const pueblo = municipios?.find((m) => m.id === row.fuentes_eventos?.municipio_id)?.nombre || null;
  const fechaPost = row.post_fecha ? hoyPR(new Date(row.post_fecha)) : hoy;
  const ai = await leerConAI({ imagenB64: vista?.toString('base64'), caption: row.caption, hoy, cuenta: row.fuentes_eventos?.usuario || '', pueblo, fechaPost, apiKey, model, cats, fetchImpl, timeoutMs: 8500 });
  if (!ai.es_evento) {
    await db.from('eventos_sugeridos').update({ estado: 'no_evento', confianza: ai.confianza }).eq('id', id);
    return { estado: 'no_evento' };
  }
  const { datos, faltan } = limpiarDatos(ai, { municipios: municipios || [], municipioFuente: row.fuentes_eventos?.municipio_id ?? null, cats, hoy });
  await db.from('eventos_sugeridos').update({ estado: 'pendiente', datos, faltan, confianza: ai.confianza }).eq('id', id);
  return { estado: 'pendiente', datos, faltan };
}
