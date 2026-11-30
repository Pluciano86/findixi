// Herramientas nuevas del asistente del admin: fotos, crear registros y campos "inteligentes"
// (pueblo, área, categoría, alcance de un banner). Igual que el resto: solo PROPONEN.
// El navegador del admin vuelve a revisar todo antes de aplicar (asistenteAdmin.js).

const nullable = (type, extra = {}) => ({ type: [type, 'null'], ...extra });
const fn = (name, description, properties) => ({
  type: 'function', name, description, strict: true,
  parameters: { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) },
});
const norm = (v) => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const recortar = (v, n = 120) => (typeof v === 'string' && v.length > n ? v.slice(0, n - 1) + '…' : v);
const fechaValida = (f) => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f + 'T12:00:00Z'));
const horaValida = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export const COSTAS = ['Norte', 'Sur', 'Este', 'Oeste', 'Metro', 'Islas Municipio'];

// Campos para CREAR, por sección. Tipos especiales:
//  municipio → idMunicipio + municipio (y área en comercios) · alcance → tipo/idArea/idMunicipio de un banner
//  comercio_id → idComercio de un banner · cat_evento / cat_comercio → categoría por nombre
export const CREABLES = {
  banner: { tabla: 'banners', etiqueta: 'banner', requeridos: ['titulo', 'fechaInicio', 'fechaFin'], campos: {
    titulo: 'texto', descripcion: 'texto', fechaInicio: 'fecha', fechaFin: 'fecha', urlExterna: 'url', alcance: 'alcance', comercio: 'comercio_id', activo: 'bool' } },
  evento: { tabla: 'eventos', etiqueta: 'evento', requeridos: ['nombre', 'sede_pueblo', 'sede_lugar'], campos: {
    nombre: 'texto', descripcion: 'texto', costo: 'texto', gratis: 'bool', enlaceboletos: 'url', categoria: 'cat_evento',
    sede_pueblo: 'texto', sede_lugar: 'texto', sede_direccion: 'texto' } },
  comercio: { tabla: 'Comercios', etiqueta: 'comercio', requeridos: ['nombre', 'municipio'], campos: {
    nombre: 'texto', telefono: 'texto', direccion: 'texto', descripcion: 'texto', municipio: 'municipio', latitud: 'lat', longitud: 'lon', categoria: 'cat_comercio' } },
  lugar: { tabla: 'LugaresTuristicos', etiqueta: 'lugar', requeridos: ['nombre', 'municipio'], campos: {
    nombre: 'texto', descripcion: 'texto', direccion: 'texto', municipio: 'municipio', latitud: 'lat', longitud: 'lon',
    categoria_principal: 'texto', telefono: 'texto', web: 'url', gratis: 'bool' } },
  playa: { tabla: 'playas', etiqueta: 'playa', requeridos: ['nombre', 'municipio'], campos: {
    nombre: 'texto', descripcion: 'texto', direccion: 'texto', municipio: 'municipio', costa: 'costa', latitud: 'lat', longitud: 'lon',
    acceso: 'texto', estacionamiento: 'texto' } },
  categoria: { tabla: 'Categorias', etiqueta: 'categoría', requeridos: ['nombre'], campos: { nombre: 'texto' } },
};
const TODOS_CAMPOS_CREAR = [...new Set(Object.values(CREABLES).flatMap((s) => Object.keys(s.campos)))];

// Qué foto se puede poner en cada sección
const USOS = { banner: ['principal'], evento: ['principal'], lugar: ['principal', 'galeria'], playa: ['principal', 'galeria'], comercio: ['logo', 'principal', 'galeria'] };
const TABLA = { banner: 'banners', evento: 'eventos', lugar: 'LugaresTuristicos', playa: 'playas', comercio: 'Comercios' };
const NOMBRE = { banner: 'titulo', evento: 'nombre', lugar: 'nombre', playa: 'nombre', comercio: 'nombre' };
const COL_FOTO = { banner: 'imagenurl', evento: 'imagen', lugar: 'imagen', playa: 'imagen', comercio: 'portada' };

export const CRUD_TOOLS = [
  fn('proponer_imagen', 'Prepara poner o cambiar una foto: la imagen de un banner o evento; la portada o una foto más de la galería de un lugar o playa; el logo, la portada o una foto de galería de un comercio. La foto sale de las que el admin adjuntó EN ESTE MENSAJE (foto 1, 2…) o de un enlace https.', {
    tipo: { type: 'string', enum: Object.keys(USOS) },
    id: { type: 'integer' },
    uso: { type: 'string', enum: ['principal', 'logo', 'galeria'], description: 'principal = imagen del banner/evento o portada; logo = logo del comercio; galeria = una foto más.' },
    foto: nullable('integer', { description: 'Número de la foto adjunta en este mensaje (1 = la primera). null si viene de un enlace.' }),
    url: nullable('string', { description: 'Enlace https de la imagen. null si es una foto adjunta.' }),
  }),
  fn('proponer_crear', 'Prepara crear un registro NUEVO (banner, evento, comercio, lugar, playa o categoría) para que el admin lo apruebe. Comercios, lugares y playas se crean apagados (para revisarlos antes de publicar). Un evento necesita pueblo, lugar y al menos una fecha. Un banner necesita título, fechas y una foto (adjunta o enlace).', {
    tipo: { type: 'string', enum: Object.keys(CREABLES) },
    datos: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['campo', 'valor'], properties: {
      campo: { type: 'string', enum: TODOS_CAMPOS_CREAR, description: 'municipio/sede_pueblo: nombre del pueblo. alcance (banner): "todo pr" (toda la isla), "area:<Área>" o "pueblo:<Pueblo>". comercio (banner): ID del comercio al que lleva. categoria: nombre de la categoría.' },
      valor: nullable('string'),
    } } },
    fechas: { type: 'array', description: 'Solo eventos: fechas con hora de inicio. [] para otros tipos.', items: { type: 'object', additionalProperties: false, required: ['fecha', 'hora'], properties: {
      fecha: { type: 'string', description: 'YYYY-MM-DD' }, hora: nullable('string', { description: 'HH:MM 24 horas, null si no se sabe.' }),
    } } },
    foto: nullable('integer', { description: 'Foto adjunta en este mensaje para la imagen principal. null si no hay.' }),
    url: nullable('string', { description: 'O un enlace https de la imagen. null si no hay.' }),
  }),
  fn('proponer_categorias_comercio', 'Prepara cambiar las categorías de UN comercio (reemplaza las que tiene por estas).', {
    id: { type: 'integer' },
    categorias: { type: 'array', items: { type: 'string' }, description: 'Nombres de las categorías, ej. ["Restaurantes"].' },
  }),
];

export function crearCrud({ db, nueva, fotos = 0 }) {
  let cache = null;
  const catalogo = async () => {
    if (cache) return cache;
    const [m, a, ce, cc] = await Promise.all([
      db.from('Municipios').select('id,nombre,idArea'),
      db.from('Area').select('idArea,nombre'),
      db.from('categoriaEventos').select('id,nombre'),
      db.from('Categorias').select('id,nombre'),
    ]);
    cache = { municipios: m.data || [], areas: a.data || [], catEventos: ce.data || [], categorias: cc.data || [] };
    return cache;
  };
  const buscarPor = (lista, campo, valor) => lista.find((x) => norm(x[campo]) === norm(valor)) || lista.find((x) => String(x.id ?? x.idArea) === String(valor).trim());

  // Convierte {campo: valor} del asistente en columnas de la base de datos.
  async function resolver(tipo, pares, campos) {
    const cat = await catalogo();
    const valores = {}, vista = [], errores = [], extra = {};
    for (const { campo, valor } of pares || []) {
      const t = campos[campo];
      if (!t) { errores.push(`${campo}: no se puede usar aquí`); continue; }
      let v = valor === null || valor === undefined ? null : String(valor).trim();
      const ok = (cols, mostrar = v) => { Object.assign(valores, cols); vista.push({ campo, despues: mostrar }); };
      if (t === 'texto') { if (v && v.length > 4000) v = v.slice(0, 4000); ok({ [campo]: v || null }); continue; }
      if (t === 'url') { if (v && !/^https?:\/\//i.test(v)) v = `https://${v}`; ok({ [campo]: v || null }); continue; }
      if (t === 'bool') { if (!['true', 'false'].includes(v)) { errores.push(`${campo}: true o false`); continue; } ok({ [campo]: v === 'true' }, v === 'true' ? 'Sí' : 'No'); continue; }
      if (t === 'fecha') { if (!fechaValida(v)) { errores.push(`${campo}: fecha YYYY-MM-DD`); continue; } ok({ [campo]: v }); continue; }
      if (t === 'lat' || t === 'lon') {
        const n = Number(v);
        const bien = t === 'lat' ? n > 17.5 && n < 18.8 : n > -68 && n < -65;
        if (!Number.isFinite(n) || !bien) { errores.push(`${campo}: coordenada fuera de Puerto Rico`); continue; }
        ok({ [campo]: n }, String(n)); continue;
      }
      if (t === 'costa') { const c = COSTAS.find((x) => norm(x) === norm(v)); if (!c) { errores.push(`costa: ${COSTAS.join(', ')}`); continue; } ok({ costa: c }, c); continue; }
      if (t === 'municipio') {
        const m = buscarPor(cat.municipios, 'nombre', v);
        if (!m) { errores.push(`${campo}: no encontré el pueblo "${v}"`); continue; }
        const cols = { idMunicipio: m.id, municipio: m.nombre };
        if (tipo === 'comercio') { const ar = cat.areas.find((x) => x.idArea === m.idArea); cols.idArea = m.idArea ?? null; cols.area = ar?.nombre ?? null; }
        ok(cols, m.nombre); continue;
      }
      if (t === 'alcance') {
        const s = norm(v);
        if (!s || /^(isla|toda la isla|global|todo pr|todo puerto rico|puerto rico|pr)$/.test(s)) { ok({ tipo: 'global', idArea: null, idMunicipio: null }, 'Todo PR'); continue; }
        const [clase, ...resto] = s.split(':'); const nom = resto.join(':').trim();
        if (clase === 'area') { const ar = buscarPor(cat.areas, 'nombre', nom); if (!ar) { errores.push(`alcance: no encontré el área "${nom}"`); continue; } ok({ tipo: 'area', idArea: ar.idArea, idMunicipio: null }, `Área ${ar.nombre}`); continue; }
        if (clase === 'pueblo' || clase === 'municipio') { const m = buscarPor(cat.municipios, 'nombre', nom); if (!m) { errores.push(`alcance: no encontré el pueblo "${nom}"`); continue; } ok({ tipo: 'municipio', idArea: null, idMunicipio: m.id }, `Pueblo ${m.nombre}`); continue; }
        errores.push('alcance: "isla", "area:<Área>" o "pueblo:<Pueblo>"'); continue;
      }
      if (t === 'comercio_id') {
        if (!v) { ok({ idComercio: null }, 'ninguno'); continue; }
        const { data: c } = await db.from('Comercios').select('id,nombre').eq('id', Number(v)).maybeSingle();
        if (!c) { errores.push(`comercio: no existe el ID ${v}`); continue; }
        ok({ idComercio: c.id, urlExterna: null }, `${c.nombre} (ID ${c.id})`); continue;
      }
      if (t === 'cat_evento') { const c = buscarPor(cat.catEventos, 'nombre', v); if (!c) { errores.push(`categoria: no existe "${v}" en eventos (hay: ${cat.catEventos.map((x) => x.nombre).join(', ')})`); continue; } ok({ categoria: c.id }, c.nombre); continue; }
      if (t === 'cat_comercio') { const c = buscarPor(cat.categorias, 'nombre', v); if (!c) { errores.push(`categoria: no existe "${v}"`); continue; } extra.categoriaIds = [c.id]; ok({ categoria: c.nombre }, c.nombre); continue; }
      if (t === 'texto_libre') { ok({ [campo]: v }); continue; }
      errores.push(`${campo}: tipo desconocido`);
    }
    return { valores, vista, errores, extra };
  }

  function fuenteImagen(foto, url) {
    if (foto != null) {
      if (!Number.isInteger(foto) || foto < 1 || foto > fotos) return { error: fotos ? `Solo hay ${fotos} foto(s) adjunta(s) en este mensaje.` : 'No hay fotos adjuntas en este mensaje. Pide al admin que la adjunte junto con el pedido.' };
      return { foto, ver: `Foto adjunta #${foto}` };
    }
    if (url) {
      const u = String(url).trim();
      if (!/^https:\/\/\S+$/i.test(u)) return { error: 'El enlace de la imagen debe empezar con https://' };
      return { url: u, ver: recortar(u, 80) };
    }
    return null;
  }

  const handlers = {
    async proponer_imagen({ tipo, id, uso, foto, url }) {
      if (!USOS[tipo]?.includes(uso)) return { error: `En ${tipo} se puede usar: ${USOS[tipo]?.join(', ')}` };
      const fuente = fuenteImagen(foto, url);
      if (!fuente) return { error: 'Falta la foto (adjunta) o el enlace.' };
      if (fuente.error) return { error: fuente.error };
      const colActual = uso === 'logo' ? 'logo' : COL_FOTO[tipo];
      const { data: r } = await db.from(TABLA[tipo]).select(`id,${NOMBRE[tipo]},${colActual}`).eq('id', id).maybeSingle();
      if (!r) return { error: 'no_encontrado' };
      const nombre = r[NOMBRE[tipo]] || `ID ${id}`;
      const que = uso === 'logo' ? 'Logo' : uso === 'galeria' ? 'Foto nueva en la galería' : (tipo === 'banner' || tipo === 'evento' ? 'Imagen' : 'Portada');
      const pid = nueva({
        tipo: 'imagen', titulo: `${que} de ${nombre}`, comercios: [{ id, nombre }],
        filas: [{ campo: que, antes: uso === 'galeria' ? '—' : recortar(r[colActual] || null, 60), despues: fuente.ver }],
        foto: fuente.foto || null,
        ops: [{ op: 'imagen', tipo, id, uso, foto: fuente.foto || null, url: fuente.url || null }],
      });
      return { propuesta: pid, nota: 'Preparado. El admin debe aprobarlo en su pantalla.' };
    },

    async proponer_crear({ tipo, datos, fechas, foto, url }) {
      const sec = CREABLES[tipo];
      if (!sec) return { error: 'tipo_desconocido' };
      const { valores, vista, errores, extra } = await resolver(tipo, datos, sec.campos);
      const dados = new Set((datos || []).filter((d) => d.valor != null && String(d.valor).trim() !== '').map((d) => d.campo));
      const faltan = sec.requeridos.filter((r) => !dados.has(r));
      if (faltan.length) return { error: `Falta: ${faltan.join(', ')}`, avisos: errores };
      if (errores.length) return { error: errores.join('; ') };
      const fuente = fuenteImagen(foto, url);
      if (fuente?.error) return { error: fuente.error };
      if (tipo === 'banner') {
        if (!fuente) return { error: 'Un banner necesita una foto (adjunta en este mensaje) o un enlace de imagen.' };
        if (valores.fechaFin < valores.fechaInicio) return { error: 'La fecha final es antes de la inicial.' };
        if (!('tipo' in valores)) Object.assign(valores, { tipo: 'global', idArea: null, idMunicipio: null });
        if (!('activo' in valores)) valores.activo = true;
      }
      let sede = null, fechasOk = [];
      if (tipo === 'evento') {
        const cat = await catalogo();
        const m = buscarPor(cat.municipios, 'nombre', valores.sede_pueblo);
        if (!m) return { error: `No encontré el pueblo "${valores.sede_pueblo}".` };
        sede = { municipio_id: m.id, lugar: valores.sede_lugar, direccion: valores.sede_direccion || '' };
        delete valores.sede_pueblo; delete valores.sede_lugar; delete valores.sede_direccion;
        fechasOk = (fechas || []).filter((f) => fechaValida(f.fecha)).map((f) => ({ fecha: f.fecha, horainicio: horaValida(f.hora) ? f.hora : null }));
        if (!fechasOk.length) return { error: 'Un evento necesita al menos una fecha (YYYY-MM-DD).' };
        if (valores.gratis && !valores.costo) valores.costo = 'Libre de Costo';
        vista.push({ campo: 'fechas', despues: fechasOk.map((f) => `${f.fecha}${f.horainicio ? ' ' + f.horainicio : ''}`).join(', ') });
        vista.forEach((f) => { if (f.campo === 'sede_pueblo') f.despues = m.nombre; });
      }
      if (['comercio', 'lugar', 'playa'].includes(tipo)) valores.activo = false;
      if (tipo === 'comercio') valores.estado_listing = 'borrador';
      if (tipo === 'categoria') valores.activa = false;
      if (fuente) vista.push({ campo: 'imagen', despues: fuente.ver });
      const nombre = valores[sec.campos.titulo ? 'titulo' : 'nombre'];
      const pid = nueva({
        tipo: 'crear', titulo: `Crear ${sec.etiqueta} "${nombre}"`, comercios: [],
        filas: vista.map((f) => ({ campo: f.campo, antes: null, despues: recortar(f.despues ?? null, 120) })),
        foto: fuente?.foto || null,
        ops: [{ op: 'crear', tipo, valores, extra: { categoriaIds: extra.categoriaIds || [], sede, fechas: fechasOk }, imagen: fuente ? { foto: fuente.foto || null, url: fuente.url || null } : null }],
      });
      const nota = ['comercio', 'lugar', 'playa', 'categoria'].includes(tipo) ? 'Se crea apagado para revisarlo antes de publicarlo.' : undefined;
      return { propuesta: pid, nota: ['Preparado. El admin debe aprobarlo en su pantalla.', nota].filter(Boolean).join(' ') };
    },

    async proponer_categorias_comercio({ id, categorias }) {
      const cat = await catalogo();
      const { data: c } = await db.from('Comercios').select('id,nombre,categoria').eq('id', id).maybeSingle();
      if (!c) return { error: 'no_encontrado' };
      const elegidas = [], malas = [];
      for (const n of categorias || []) { const x = buscarPor(cat.categorias, 'nombre', n); if (x) elegidas.push(x); else malas.push(n); }
      if (malas.length) return { error: `No existen: ${malas.join(', ')}. Hay: ${cat.categorias.map((x) => x.nombre).join(', ')}` };
      if (!elegidas.length) return { error: 'Escoge al menos una categoría.' };
      const { data: rel } = await db.from('ComercioCategorias').select('idCategoria').eq('idComercio', id);
      const antes = (rel || []).map((r) => cat.categorias.find((x) => x.id === r.idCategoria)?.nombre).filter(Boolean).join(', ') || null;
      const pid = nueva({
        tipo: 'categorias', titulo: `Categorías de ${c.nombre}`, comercios: [{ id, nombre: c.nombre }],
        filas: [{ campo: 'categorías', antes, despues: elegidas.map((x) => x.nombre).join(', ') }],
        ops: [{ op: 'categorias_comercio', id, ids: elegidas.map((x) => x.id), texto: elegidas[0].nombre }],
      });
      return { propuesta: pid, nota: 'Preparado. El admin debe aprobarlo en su pantalla.' };
    },
  };

  return { handlers, resolver };
}
