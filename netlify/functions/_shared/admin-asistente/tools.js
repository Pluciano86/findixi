// Herramientas del asistente del admin.
// - Las de consulta leen la base de datos (solo lectura).
// - Las "proponer_*" NO cambian nada: arman una propuesta que el admin aprueba en su pantalla,
//   y es el navegador del admin (con su sesión) el que la aplica.

import { CRUD_TOOLS, crearCrud } from './crud.js';

const nullable = (type, extra = {}) => ({ type: [type, 'null'], ...extra });
const fn = (name, description, properties) => ({
  type: 'function', name, description, strict: true,
  parameters: { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) },
});

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const FILTROS = ['sin_horario', 'sin_descripcion', 'sin_logo', 'sin_portada', 'sin_coordenadas', 'sin_telefono',
  'borrador', 'publicado', 'inactivo', 'no_reclamado', 'verificado', 'habilitado_por_admin', 'menu_web_con_error'];
// Campos que el asistente puede proponer cambiar en Comercios.
export const CAMPOS_EDITABLES = {
  nombre: 'texto', nombreSucursal: 'texto', telefono: 'texto', whatsapp: 'texto', descripcion: 'texto', direccion: 'texto',
  facebook: 'url', instagram: 'url', tiktok: 'url', webpage: 'url',
  activo: 'bool', estado_listing: 'listing', habilitado_por_admin: 'bool',
  permite_perfil: 'bool', aparece_en_cercanos: 'bool', permite_menu: 'bool', permite_especiales: 'bool', permite_ordenes: 'bool',
  municipio: 'municipio', latitud: 'lat', longitud: 'lon',
};
const COLS = 'id,nombre,nombreSucursal,municipio,telefono,whatsapp,descripcion,direccion,facebook,instagram,tiktok,webpage,latitud,longitud,logo,portada,activo,estado_listing,estado_propiedad,habilitado_por_admin,plan_id,plan_nivel,plan_nombre,permite_perfil,aparece_en_cercanos,permite_menu,permite_especiales,permite_ordenes,tiendaFisica,tiendaOnline';


// ---------- Otras secciones del admin (banners, eventos, lugares, playas, categorías, paquetes) ----------
// Mismo modelo: el asistente consulta y PROPONE; el admin aprueba y su navegador aplica el cambio.
// Solo estos campos se pueden cambiar (el navegador vuelve a revisar la misma lista antes de aplicar).
export const SECCIONES = {
  banner: { tabla: 'banners', nombre: 'titulo', etiqueta: 'banner', campos: {
    activo: 'bool', titulo: 'texto', descripcion: 'texto', fechaInicio: 'fecha', fechaFin: 'fecha', urlExterna: 'url',
    alcance: 'alcance', comercio: 'comercio_id' } },
  evento: { tabla: 'eventos', nombre: 'nombre', etiqueta: 'evento', campos: {
    activo: 'bool', nombre: 'texto', descripcion: 'texto', costo: 'texto', gratis: 'bool', enlaceboletos: 'url', categoria: 'cat_evento' } },
  lugar: { tabla: 'LugaresTuristicos', nombre: 'nombre', etiqueta: 'lugar', campos: {
    activo: 'bool', visible_publico: 'bool', cerradoTemporalmente: 'bool', abiertoSiempre: 'bool', nombre: 'texto', alias: 'texto', descripcion: 'texto',
    telefono: 'texto', web: 'url', facebook: 'url', instagram: 'url', tiktok: 'url', gratis: 'bool', precioEntrada: 'texto',
    direccion: 'texto', municipio: 'municipio', latitud: 'lat', longitud: 'lon', categoria_principal: 'texto', imagen_credito: 'texto' } },
  playa: { tabla: 'playas', nombre: 'nombre', etiqueta: 'playa', campos: {
    activo: 'bool', experience_engine_enabled: 'bool', nombre: 'texto', descripcion: 'texto', consejo_local: 'texto',
    costa: 'costa', tipo_agua: 'texto', ideal_para: 'texto', bote: 'bool', direccion: 'texto', municipio: 'municipio', latitud: 'lat', longitud: 'lon',
    acceso: 'texto', estacionamiento: 'texto', servicios: 'texto', costo: 'texto', mejor_momento: 'texto', advertencias: 'texto', imagen_credito: 'texto' } },
  categoria: { tabla: 'Categorias', nombre: 'nombre', etiqueta: 'categoría', campos: { activa: 'bool', nombre: 'texto' } },
  plan: { tabla: 'planes', nombre: 'nombre', etiqueta: 'paquete', campos: { activo: 'bool', disponibilidad: 'disponibilidad' } },
};
const TIPOS_LECTURA = [...Object.keys(SECCIONES), 'usuario'];
const FILTROS_SECCION = {
  banner: ['activos', 'inactivos', 'vencidos', 'vigentes'],
  evento: ['proximos', 'esta_semana', 'pasados', 'sin_fecha', 'sin_imagen', 'inactivos'],
  lugar: ['publicados', 'escondidos', 'sin_foto', 'sin_verificar', 'cerrados', 'inactivos'],
  playa: ['activas', 'sin_foto', 'sin_revisar', 'en_fe', 'inactivas'],
  categoria: ['activas', 'apagadas'],
  plan: ['activos', 'inactivos'],
  usuario: ['admins', 'con_comercio'],
};
const TODOS_FILTROS = [...new Set(Object.values(FILTROS_SECCION).flat())];

export const TOOL_DEFINITIONS = [
  fn('buscar_comercios', 'Busca comercios por nombre y/o municipio, o con un filtro de calidad (ej. los que no tienen horario). Devuelve el total y una lista corta.', {
    texto: nullable('string', { description: 'Parte del nombre, ej. "sazón". null para no filtrar por nombre.' }),
    municipio: nullable('string', { description: 'Municipio exacto, ej. "Ponce". null si no aplica.' }),
    filtro: nullable('string', { enum: [...FILTROS, null] }),
    limite: { type: 'integer', description: 'Cuántos listar (1–25).' },
  }),
  fn('ver_comercio', 'Trae todos los datos de un comercio: generales, categorías, horario, horarios especiales, permisos, plan, fotos y menú.', {
    id: { type: 'integer' },
  }),
  fn('proponer_cambio_comercio', 'Prepara un cambio de datos de UN comercio para que el admin lo apruebe. No cambia nada por sí sola.', {
    id: { type: 'integer' },
    cambios: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['campo', 'valor'], properties: {
      campo: { type: 'string', enum: Object.keys(CAMPOS_EDITABLES) },
      valor: nullable('string', { description: 'Nuevo valor. Para sí/no usa "true" o "false". Para estado_listing usa "publicado" o "borrador". null para vaciar un texto.' }),
    } } },
  }),
  fn('proponer_horario', 'Prepara el horario regular de UN comercio (solo los días indicados) para que el admin lo apruebe.', {
    id: { type: 'integer' },
    dias: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['dia', 'abierto', 'apertura', 'cierre'], properties: {
      dia: { type: 'string', enum: DIAS },
      abierto: { type: 'boolean' },
      apertura: nullable('string', { description: 'HH:MM en 24 horas. null si está cerrado.' }),
      cierre: nullable('string', { description: 'HH:MM en 24 horas. null si está cerrado.' }),
    } } },
  }),
  fn('proponer_horario_especial', 'Prepara un feriado, cierre u horario distinto en UNA fecha para uno o varios comercios (máx. 200), para que el admin lo apruebe.', {
    ids: { type: 'array', items: { type: 'integer' } },
    fecha: { type: 'string', description: 'YYYY-MM-DD' },
    cerrado: { type: 'boolean' },
    apertura: nullable('string', { description: 'HH:MM si abre con horario distinto; null si cerrado.' }),
    cierre: nullable('string', { description: 'HH:MM si abre con horario distinto; null si cerrado.' }),
    motivo: nullable('string', { description: 'Ej. "Navidad". null si no hay.' }),
  }),
  fn('proponer_quitar_horario_especial', 'Prepara quitar (desactivar) el horario especial de una fecha para uno o varios comercios.', {
    ids: { type: 'array', items: { type: 'integer' } },
    fecha: { type: 'string', description: 'YYYY-MM-DD' },
  }),
  fn('proponer_plan', 'Prepara el cambio de plan de UN comercio. Al aplicarse, los permisos pasan a ser los del plan.', {
    id: { type: 'integer' },
    plan: { type: 'string', description: 'Nombre del plan, ej. "Findixi Regular".' },
  }),
  fn('resumen_admin', 'Cuenta lo que necesita atención en el admin hoy (lo mismo que el Dashboard): banners vencidos activos, eventos de la semana, eventos sin fecha, playas sin foto o sin revisar, lugares sin foto o sin verificar, solicitudes pendientes.', {}),
  fn('buscar_registros', 'Busca banners, eventos, lugares, playas, categorías, paquetes (planes) o usuarios por texto y/o filtro. Devuelve el total y una lista corta con ID. Para comercios usa buscar_comercios.', {
    tipo: { type: 'string', enum: TIPOS_LECTURA },
    texto: nullable('string', { description: 'Parte del nombre/título. null para no filtrar.' }),
    municipio: nullable('string', { description: 'Pueblo exacto (solo lugares, playas y eventos). null si no aplica.' }),
    filtro: nullable('string', { enum: [...TODOS_FILTROS, null], description: 'banner: activos|inactivos|vencidos|vigentes. evento: proximos|esta_semana|pasados|sin_fecha|sin_imagen|inactivos. lugar: publicados|escondidos|sin_foto|sin_verificar|cerrados|inactivos. playa: activas|sin_foto|sin_revisar|en_fe|inactivas. categoria: activas|apagadas. plan: activos|inactivos. usuario: admins|con_comercio.' }),
    limite: { type: 'integer', description: 'Cuántos listar (1–50).' },
  }),
  fn('ver_registro', 'Trae los datos de UN banner, evento (con sus fechas y lugares), lugar, playa, categoría o paquete.', {
    tipo: { type: 'string', enum: Object.keys(SECCIONES) },
    id: { type: 'integer' },
  }),
  fn('proponer_cambios', 'Prepara cambios en uno o varios (máx. 200) banners, eventos, lugares, playas, categorías o paquetes, para que el admin los apruebe. No cambia nada por sí sola. Para "quitar" algo se apaga (activo=false; en categorías activa=false); nunca se borra.', {
    tipo: { type: 'string', enum: Object.keys(SECCIONES) },
    ids: { type: 'array', items: { type: 'integer' } },
    cambios: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['campo', 'valor'], properties: {
      campo: { type: 'string', enum: [...new Set(Object.values(SECCIONES).flatMap((x) => Object.keys(x.campos)))] },
      valor: nullable('string', { description: 'Nuevo valor. Sí/no: "true" o "false". Fechas: YYYY-MM-DD. disponibilidad: disponible|proximamente|no_disponible. municipio: nombre del pueblo. alcance (banner): "isla", "area:<Área>" o "pueblo:<Pueblo>". comercio (banner): ID del comercio. categoria (evento): nombre. costa: Norte|Sur|Este|Oeste|Metro|Islas Municipio. null para vaciar un texto.' }),
    } } },
  }),
  ...CRUD_TOOLS,
];

const hora = (t) => (t ? String(t).slice(0, 5) : null);
const horaValida = (t) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const fechaValida = (f) => typeof f === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(f) && !Number.isNaN(Date.parse(f + 'T12:00:00Z'));
const recortar = (v, n = 160) => (typeof v === 'string' && v.length > n ? v.slice(0, n - 1) + '…' : v);
const hoyPR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date());

async function leerTodos(consulta, tam = 1000, max = 10000) {
  const out = [];
  for (let desde = 0; desde < max; desde += tam) {
    const { data, error } = await consulta().range(desde, desde + tam - 1);
    if (error) throw new Error('base_de_datos');
    out.push(...(data || []));
    if (!data || data.length < tam) break;
  }
  return out;
}

export function createToolbox({ db, fotos = 0 }) {
  const propuestas = [];
  let n = 0;
  const nueva = (p) => { const id = `p${++n}`; propuestas.push({ id, ...p }); return id; };
  const crud = crearCrud({ db, nueva, fotos });
  const ESPECIALES = new Set(['municipio', 'lat', 'lon', 'alcance', 'comercio_id', 'cat_evento', 'costa']);
  const comercio = async (id) => {
    const { data } = await db.from('Comercios').select(COLS).eq('id', id).maybeSingle();
    return data;
  };
  const nombreDe = (c) => c.nombre + (c.nombreSucursal ? ` (${c.nombreSucursal})` : '');
  const norm = (v) => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const fotoOk = (v) => { const t = String(v || '').trim(); return !!t && !t.endsWith('/'); };
  async function eventosConFechas() {
    const hoy = hoyPR();
    const [r, m] = await Promise.all([
      db.from('eventos').select('id,nombre,activo,imagen,eventos_municipios(municipio_id,eventoFechas(fecha))'),
      db.from('Municipios').select('id,nombre'),
    ]);
    if (r.error) throw new Error('base_de_datos');
    const mun = new Map((m.data || []).map((x) => [x.id, x.nombre]));
    return (r.data || []).map((e) => {
      const fechas = (e.eventos_municipios || []).flatMap((s) => (s.eventoFechas || []).map((f) => f.fecha)).sort();
      return { id: e.id, nombre: e.nombre, activo: e.activo, imagen: e.imagen, fechas, proxima: fechas.find((f) => f >= hoy) || null,
        municipios: [...new Set((e.eventos_municipios || []).map((s) => mun.get(s.municipio_id)).filter(Boolean))] };
    });
  }

  const run = {
    async buscar_comercios({ texto, municipio, filtro, limite }) {
      const lim = Math.max(1, Math.min(25, Number(limite) || 10));
      const base = () => {
        let q = db.from('Comercios').select('id,nombre,nombreSucursal,municipio,activo,estado_listing,estado_propiedad,habilitado_por_admin,plan_nombre,descripcion,logo,portada,latitud,longitud,telefono').order('id');
        if (texto) q = q.ilike('nombre', `%${texto}%`);
        if (municipio) q = q.ilike('municipio', municipio);
        if (filtro === 'borrador') q = q.eq('estado_listing', 'borrador');
        if (filtro === 'publicado') q = q.eq('estado_listing', 'publicado');
        if (filtro === 'inactivo') q = q.eq('activo', false);
        if (filtro === 'no_reclamado') q = q.eq('estado_propiedad', 'no_reclamado');
        if (filtro === 'verificado') q = q.eq('estado_propiedad', 'verificado');
        if (filtro === 'habilitado_por_admin') q = q.eq('habilitado_por_admin', true);
        return q;
      };
      let filas = await leerTodos(base);
      const vacio = (v) => !String(v ?? '').trim();
      if (filtro === 'sin_descripcion') filas = filas.filter((r) => vacio(r.descripcion) || String(r.descripcion).trim().length < 30);
      if (filtro === 'sin_logo') filas = filas.filter((r) => vacio(r.logo));
      if (filtro === 'sin_portada') filas = filas.filter((r) => vacio(r.portada));
      if (filtro === 'sin_coordenadas') filas = filas.filter((r) => !r.latitud || !r.longitud);
      if (filtro === 'sin_telefono') filas = filas.filter((r) => vacio(r.telefono));
      if (filtro === 'sin_horario') {
        const conHorario = new Set((await leerTodos(() => db.from('Horarios').select('idComercio').not('diaSemana', 'is', null).order('id'))).map((h) => h.idComercio));
        filas = filas.filter((r) => !conHorario.has(r.id));
      }
      if (filtro === 'menu_web_con_error') {
        const { data } = await db.from('comercio_menu_web').select('comercio_id,estado').ilike('estado', 'error%');
        const err = new Map((data || []).map((x) => [x.comercio_id, x.estado]));
        filas = filas.filter((r) => err.has(r.id)).map((r) => ({ ...r, menu_web: err.get(r.id) }));
      }
      return {
        total: filas.length,
        comercios: filas.slice(0, lim).map((r) => ({
          id: r.id, nombre: nombreDe(r), municipio: r.municipio, activo: r.activo, listing: r.estado_listing,
          propiedad: r.estado_propiedad, habilitado_por_admin: r.habilitado_por_admin, plan: r.plan_nombre, ...(r.menu_web ? { menu_web: r.menu_web } : {}),
        })),
        nota: filas.length > lim ? `Hay ${filas.length}; muestro ${lim}.` : undefined,
      };
    },

    async ver_comercio({ id }) {
      const c = await comercio(id);
      if (!c) return { error: 'no_encontrado' };
      const [cats, subs, hs, esp, fotos, menus, web] = await Promise.all([
        db.from('ComercioCategorias').select('Categorias(nombre)').eq('idComercio', id),
        db.from('ComercioSubcategorias').select('subCategoria(nombre)').eq('idComercio', id),
        db.from('Horarios').select('diaSemana,apertura,cierre,cerrado').eq('idComercio', id).not('diaSemana', 'is', null),
        db.from('comercio_horario_especial').select('fecha,cerrado,apertura,cierre,motivo').eq('comercio_id', id).eq('activo', true).gte('fecha', hoyPR()).order('fecha').limit(20),
        db.from('imagenesComercios').select('id', { count: 'exact', head: true }).eq('idComercio', id),
        db.from('menus').select('id,activo,origen').eq('idComercio', id),
        db.from('comercio_menu_web').select('url,modo,importar,estado,productos,actualizado').eq('comercio_id', id).maybeSingle(),
      ]);
      const horario = (hs.data || []).sort((a, b) => a.diaSemana - b.diaSemana)
        .map((h) => ({ dia: DIAS[h.diaSemana], ...(h.cerrado || !h.apertura ? { cerrado: true } : { abre: hora(h.apertura), cierra: hora(h.cierre) }) }));
      return {
        ...c, descripcion: recortar(c.descripcion, 400),
        categorias: (cats.data || []).map((x) => x.Categorias?.nombre).filter(Boolean),
        subcategorias: (subs.data || []).map((x) => x.subCategoria?.nombre).filter(Boolean),
        horario: horario.length ? horario : 'sin horario',
        horarios_especiales: esp.data || [],
        fotos: fotos.count ?? 0,
        menu: { secciones_activas: (menus.data || []).filter((m) => m.activo).length, web: web.data || null },
        perfil_admin: `/comercio.html?id=${id}`,
      };
    },

    async proponer_cambio_comercio({ id, cambios }) {
      const c = await comercio(id);
      if (!c) return { error: 'no_encontrado' };
      const valores = {}, filas = [], errores = [];
      for (const { campo, valor } of cambios || []) {
        const tipo = CAMPOS_EDITABLES[campo];
        if (!tipo) { errores.push(`${campo}: no se puede cambiar desde el asistente`); continue; }
        if (ESPECIALES.has(tipo)) {
          const r = await crud.resolver('comercio', [{ campo, valor }], { [campo]: tipo });
          if (r.errores.length) { errores.push(...r.errores); continue; }
          const col = campo === 'municipio' ? 'municipio' : campo;
          if (String(c[col] ?? '') === String(r.valores[col] ?? '')) continue;
          Object.assign(valores, r.valores);
          filas.push({ campo, antes: recortar(c[col] ?? null, 120), despues: r.vista[0]?.despues ?? null });
          continue;
        }
        let v = valor === null ? null : String(valor).trim();
        if (tipo === 'bool') { if (!['true', 'false'].includes(v)) { errores.push(`${campo}: debe ser true o false`); continue; } v = v === 'true'; }
        if (tipo === 'listing' && !['publicado', 'borrador'].includes(v)) { errores.push(`${campo}: publicado o borrador`); continue; }
        if (tipo === 'url' && v && !/^https?:\/\//i.test(v)) v = `https://${v}`;
        if (tipo === 'texto' && campo === 'nombre' && !v) { errores.push('nombre: no puede quedar vacío'); continue; }
        if (String(c[campo] ?? '') === String(v ?? '')) continue;
        valores[campo] = v;
        const ver = (x) => (typeof x === 'boolean' ? (x ? 'Sí' : 'No') : recortar(x ?? null, 120));
        filas.push({ campo, antes: ver(c[campo]), despues: ver(v) });
      }
      if (!filas.length) return { error: errores.length ? errores.join('; ') : 'no_hay_cambios' };
      const pid = nueva({ tipo: 'cambio_comercio', titulo: `Cambiar datos de ${nombreDe(c)}`, comercios: [{ id, nombre: nombreDe(c) }], filas,
        ops: [{ op: 'update_comercio', id, valores }] });
      return { propuesta: pid, resumen: filas, avisos: errores, nota: 'Preparado. El admin debe aprobarlo en su pantalla.' };
    },

    async proponer_horario({ id, dias }) {
      const c = await comercio(id);
      if (!c) return { error: 'no_encontrado' };
      const { data: hs } = await db.from('Horarios').select('diaSemana,apertura,cierre,cerrado').eq('idComercio', id).not('diaSemana', 'is', null);
      const filasOp = [], filas = [];
      for (const d of dias || []) {
        const n = DIAS.indexOf(d.dia);
        if (n < 0) continue;
        if (d.abierto && (!horaValida(d.apertura) || !horaValida(d.cierre))) return { error: `Hora inválida para ${d.dia}. Usa HH:MM (24 horas).` };
        const antes = (hs || []).find((h) => h.diaSemana === n);
        filasOp.push({ idComercio: id, diaSemana: n, apertura: d.abierto ? d.apertura : null, cierre: d.abierto ? d.cierre : null, cerrado: !d.abierto });
        const txtAntes = !antes ? 'sin horario' : (antes.cerrado || !antes.apertura ? 'cerrado' : `${hora(antes.apertura)}–${hora(antes.cierre)}`);
        filas.push({ campo: d.dia, antes: txtAntes, despues: d.abierto ? `${d.apertura}–${d.cierre}` : 'cerrado' });
      }
      if (!filasOp.length) return { error: 'no_hay_dias' };
      const pid = nueva({ tipo: 'horario', titulo: `Horario de ${nombreDe(c)}`, comercios: [{ id, nombre: nombreDe(c) }], filas, ops: [{ op: 'upsert_horario', id, filas: filasOp }] });
      return { propuesta: pid, resumen: filas, nota: 'Preparado. El admin debe aprobarlo.' };
    },

    async proponer_horario_especial({ ids, fecha, cerrado, apertura, cierre, motivo }) {
      if (!fechaValida(fecha)) return { error: 'fecha_invalida' };
      if (fecha < hoyPR()) return { error: 'esa_fecha_ya_paso' };
      if (!cerrado && (!horaValida(apertura) || !horaValida(cierre) || apertura === cierre)) return { error: 'Faltan horas válidas (HH:MM).' };
      const lista = [...new Set((ids || []).map(Number).filter(Number.isFinite))].slice(0, 200);
      if (!lista.length) return { error: 'no_hay_comercios' };
      const { data: cs } = await db.from('Comercios').select('id,nombre,nombreSucursal').in('id', lista);
      if (!cs?.length) return { error: 'no_encontrado' };
      const det = cerrado ? 'Cerrado' : `${apertura}–${cierre}`;
      const pid = nueva({
        tipo: 'horario_especial', titulo: `${det} el ${fecha}${motivo ? ` (${motivo})` : ''} · ${cs.length} comercio${cs.length > 1 ? 's' : ''}`,
        comercios: cs.map((c) => ({ id: c.id, nombre: nombreDe(c) })), filas: [{ campo: fecha, antes: 'horario regular', despues: det + (motivo ? ` · ${motivo}` : '') }],
        ops: cs.map((c) => ({ op: 'especial_set', comercio_id: c.id, fecha, cerrado: !!cerrado, apertura: cerrado ? null : apertura, cierre: cerrado ? null : cierre, motivo: motivo ? String(motivo).slice(0, 80) : null })),
      });
      return { propuesta: pid, comercios: cs.length, nota: 'Preparado. El admin debe aprobarlo.' };
    },

    async proponer_quitar_horario_especial({ ids, fecha }) {
      if (!fechaValida(fecha)) return { error: 'fecha_invalida' };
      const lista = [...new Set((ids || []).map(Number).filter(Number.isFinite))].slice(0, 200);
      const { data } = await db.from('comercio_horario_especial').select('comercio_id,cerrado,apertura,cierre,motivo').in('comercio_id', lista).eq('fecha', fecha).eq('activo', true);
      if (!data?.length) return { error: 'no_hay_horario_especial_en_esa_fecha' };
      const { data: cs } = await db.from('Comercios').select('id,nombre,nombreSucursal').in('id', data.map((x) => x.comercio_id));
      const pid = nueva({
        tipo: 'quitar_especial', titulo: `Quitar horario especial del ${fecha} · ${cs.length} comercio${cs.length > 1 ? 's' : ''}`,
        comercios: cs.map((c) => ({ id: c.id, nombre: nombreDe(c) })), filas: [{ campo: fecha, antes: 'horario especial', despues: 'horario regular' }],
        ops: data.map((x) => ({ op: 'especial_quitar', comercio_id: x.comercio_id, fecha })),
      });
      return { propuesta: pid, nota: 'Preparado. El admin debe aprobarlo.' };
    },

    async proponer_plan({ id, plan }) {
      const c = await comercio(id);
      if (!c) return { error: 'no_encontrado' };
      const { data: planes } = await db.from('planes').select('id,nombre,nivel,activo');
      const norm = (s) => String(s || '').toLowerCase().replace(/findixi\s*/g, '').trim();
      const p = (planes || []).find((x) => norm(x.nombre) === norm(plan));
      if (!p) return { error: `Plan no encontrado. Opciones: ${(planes || []).map((x) => x.nombre).join(', ')}` };
      if (p.id === c.plan_id) return { error: 'ya_tiene_ese_plan' };
      const pid = nueva({ tipo: 'plan', titulo: `Plan de ${nombreDe(c)}`, comercios: [{ id, nombre: nombreDe(c) }],
        filas: [{ campo: 'plan', antes: c.plan_nombre || 'sin plan', despues: p.nombre + (p.activo ? '' : ' (no disponible para la venta)') }],
        ops: [{ op: 'plan', id, plan_id: p.id, nivel: Number(p.nivel ?? 0), nombre: p.nombre }] });
      return { propuesta: pid, nota: 'Preparado. El admin debe aprobarlo. Al aplicarse, los permisos pasan a ser los del plan.' };
    },

    // ---------- otras secciones ----------
    async resumen_admin() {
      const hoy = hoyPR();
      const en7 = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date(Date.now() + 7 * 86400000));
      const contar = async (q) => { const { count, error } = await q; return error ? null : count ?? 0; };
      const [sol, disp, bv, lf, lv, ev, pl, port] = await Promise.all([
        contar(db.from('solicitudes_cambio_comercio').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente')),
        contar(db.from('disputas_comercio').select('id', { count: 'exact', head: true }).eq('estado', 'pendiente')),
        contar(db.from('banners').select('id', { count: 'exact', head: true }).eq('activo', true).lt('fechaFin', hoy)),
        contar(db.from('LugaresTuristicos').select('id', { count: 'exact', head: true }).not('activo', 'is', false).or('imagen.is.null,imagen.eq.,imagen.like.*/')),
        contar(db.from('LugaresTuristicos').select('id', { count: 'exact', head: true }).not('activo', 'is', false).or('verification_status.is.null,verification_status.not.like.verificado*')),
        eventosConFechas(),
        db.from('playas').select('id,imagen,activo,verificado_en'),
        db.from('imagenesPlayas').select('idPlaya,imagen').eq('portada', true),
      ]);
      const act = ev.filter((e) => e.activo !== false);
      const porId = new Map((port.data || []).map((x) => [Number(x.idPlaya), x.imagen]));
      const playasAct = (pl.data || []).filter((p) => p.activo !== false);
      return {
        hoy,
        solicitudes_y_disputas_pendientes: (sol || 0) + (disp || 0),
        banners_vencidos_activos: bv,
        eventos_esta_semana: act.filter((e) => e.proxima && e.proxima <= en7).length,
        eventos_sin_fecha: act.filter((e) => !e.fechas.length).length,
        playas_sin_foto: playasAct.filter((p) => !(fotoOk(porId.get(Number(p.id))) || fotoOk(p.imagen))).length,
        playas_sin_revisar: playasAct.filter((p) => !p.verificado_en).length,
        lugares_sin_foto: lf,
        lugares_sin_verificar: lv,
      };
    },

    async buscar_registros({ tipo, texto, municipio, filtro, limite }) {
      const lim = Math.max(1, Math.min(50, Number(limite) || 15));
      const hoy = hoyPR();
      const q = String(texto || '').trim();
      if (filtro && !(FILTROS_SECCION[tipo] || []).includes(filtro)) return { error: `Filtro no válido para ${tipo}. Opciones: ${(FILTROS_SECCION[tipo] || []).join(', ')}` };
      let filas = [];
      if (tipo === 'banner') {
        let b = db.from('banners').select('id,titulo,tipo,activo,fechaInicio,fechaFin,idArea,idMunicipio,idComercio,urlExterna').order('id', { ascending: false });
        if (q) b = b.ilike('titulo', `%${q}%`);
        const { data, error } = await b; if (error) throw new Error('base_de_datos');
        filas = (data || []).map((x) => ({ id: x.id, nombre: x.titulo, activo: x.activo, donde: x.tipo, desde: x.fechaInicio, hasta: x.fechaFin, vencido: !!(x.fechaFin && String(x.fechaFin).slice(0, 10) < hoy) }));
        if (filtro === 'activos') filas = filas.filter((x) => x.activo);
        if (filtro === 'inactivos') filas = filas.filter((x) => !x.activo);
        if (filtro === 'vencidos') filas = filas.filter((x) => x.activo && x.vencido);
        if (filtro === 'vigentes') filas = filas.filter((x) => x.activo && !x.vencido);
      } else if (tipo === 'evento') {
        const en7 = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico' }).format(new Date(Date.now() + 7 * 86400000));
        let evs = await eventosConFechas();
        if (q) evs = evs.filter((e) => norm(e.nombre).includes(norm(q)));
        if (municipio) evs = evs.filter((e) => e.municipios.some((m) => norm(m) === norm(municipio)));
        const act = (e) => e.activo !== false;
        if (filtro === 'proximos') evs = evs.filter((e) => act(e) && e.proxima);
        if (filtro === 'esta_semana') evs = evs.filter((e) => act(e) && e.proxima && e.proxima <= en7);
        if (filtro === 'pasados') evs = evs.filter((e) => e.fechas.length && !e.proxima);
        if (filtro === 'sin_fecha') evs = evs.filter((e) => act(e) && !e.fechas.length);
        if (filtro === 'sin_imagen') evs = evs.filter((e) => act(e) && !e.imagen);
        if (filtro === 'inactivos') evs = evs.filter((e) => !act(e));
        evs.sort((a, b) => (a.proxima || '9999').localeCompare(b.proxima || '9999'));
        filas = evs.map((e) => ({ id: e.id, nombre: e.nombre, activo: e.activo !== false, proxima_fecha: e.proxima, total_fechas: e.fechas.length, pueblos: e.municipios.slice(0, 4) }));
      } else if (tipo === 'lugar') {
        const base = () => {
          let b = db.from('LugaresTuristicos').select('id,nombre,municipio,activo,visible_publico,verification_status,cerradoTemporalmente,imagen,categoria_principal').order('id');
          if (q) b = b.ilike('nombre', `%${q}%`);
          if (municipio) b = b.ilike('municipio', municipio);
          return b;
        };
        let ls = await leerTodos(base);
        const act = (l) => l.activo !== false;
        if (filtro === 'publicados') ls = ls.filter((l) => act(l) && l.visible_publico);
        if (filtro === 'escondidos') ls = ls.filter((l) => act(l) && !l.visible_publico);
        if (filtro === 'sin_foto') ls = ls.filter((l) => act(l) && !fotoOk(l.imagen));
        if (filtro === 'sin_verificar') ls = ls.filter((l) => act(l) && !String(l.verification_status || '').startsWith('verificado'));
        if (filtro === 'cerrados') ls = ls.filter((l) => act(l) && l.cerradoTemporalmente);
        if (filtro === 'inactivos') ls = ls.filter((l) => !act(l));
        filas = ls.map((l) => ({ id: l.id, nombre: l.nombre, municipio: l.municipio, categoria: l.categoria_principal, activo: act(l), publicado: !!l.visible_publico, verificacion: l.verification_status }));
      } else if (tipo === 'playa') {
        let b = db.from('playas').select('id,nombre,municipio,costa,activo,imagen,verificado_en,experience_engine_enabled').order('nombre');
        if (q) b = b.ilike('nombre', `%${q}%`);
        if (municipio) b = b.ilike('municipio', municipio);
        const [{ data, error }, port] = await Promise.all([b, db.from('imagenesPlayas').select('idPlaya,imagen').eq('portada', true)]);
        if (error) throw new Error('base_de_datos');
        const porId = new Map((port.data || []).map((x) => [Number(x.idPlaya), x.imagen]));
        let ps = (data || []).map((p) => ({ ...p, foto: !!(fotoOk(porId.get(Number(p.id))) || fotoOk(p.imagen)) }));
        const act = (p) => p.activo !== false;
        if (filtro === 'activas') ps = ps.filter(act);
        if (filtro === 'sin_foto') ps = ps.filter((p) => act(p) && !p.foto);
        if (filtro === 'sin_revisar') ps = ps.filter((p) => act(p) && !p.verificado_en);
        if (filtro === 'en_fe') ps = ps.filter((p) => act(p) && p.experience_engine_enabled);
        if (filtro === 'inactivas') ps = ps.filter((p) => !act(p));
        filas = ps.map((p) => ({ id: p.id, nombre: p.nombre, municipio: p.municipio, costa: p.costa, activo: act(p), foto: p.foto, revisada: p.verificado_en }));
      } else if (tipo === 'categoria') {
        const { data, error } = await db.from('Categorias').select('id,nombre,tipo_perfil,orden,activa').order('orden');
        if (error) throw new Error('base_de_datos');
        filas = (data || []).filter((c) => !q || norm(c.nombre).includes(norm(q))).map((c) => ({ id: c.id, nombre: c.nombre, tipo: c.tipo_perfil, orden: c.orden, activa: c.activa !== false }));
        if (filtro === 'activas') filas = filas.filter((c) => c.activa);
        if (filtro === 'apagadas') filas = filas.filter((c) => !c.activa);
      } else if (tipo === 'plan') {
        const { data, error } = await db.from('planes').select('id,nombre,nivel,precio,activo,disponibilidad,oferta_activa,precio_oferta,oferta_hasta').order('orden');
        if (error) throw new Error('base_de_datos');
        filas = (data || []).filter((p) => !q || norm(p.nombre).includes(norm(q)));
        if (filtro === 'activos') filas = filas.filter((p) => p.activo !== false);
        if (filtro === 'inactivos') filas = filas.filter((p) => p.activo === false);
      } else if (tipo === 'usuario') {
        // Solo consulta: el asistente no cambia usuarios.
        const { data, error } = await db.from('usuarios').select('id,nombre,apellido,email,rol_app,creado_en,Municipios(nombre),UsuarioComercios(rol)').order('creado_en', { ascending: false });
        if (error) throw new Error('base_de_datos');
        filas = (data || []).map((u) => ({ id: u.id, nombre: `${u.nombre || ''} ${u.apellido || ''}`.trim() || 'Sin nombre', email: u.email, pueblo: u.Municipios?.nombre || null, rol_app: u.rol_app || null, comercios: (u.UsuarioComercios || []).length, desde: String(u.creado_en || '').slice(0, 10) }))
          .filter((u) => !q || norm(`${u.nombre} ${u.email}`).includes(norm(q)));
        if (filtro === 'admins') filas = filas.filter((u) => u.rol_app);
        if (filtro === 'con_comercio') filas = filas.filter((u) => u.comercios > 0);
      } else return { error: 'tipo_desconocido' };
      return { total: filas.length, registros: filas.slice(0, lim), nota: filas.length > lim ? `Hay ${filas.length}; muestro ${lim}.` : undefined, ids_todos: filas.length <= 200 ? filas.map((f) => f.id) : undefined };
    },

    ...crud.handlers,

    async ver_registro({ tipo, id }) {
      const sec = SECCIONES[tipo];
      if (!sec) return { error: 'tipo_desconocido' };
      const { data } = await db.from(sec.tabla).select('*').eq('id', id).maybeSingle();
      if (!data) return { error: 'no_encontrado' };
      const out = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, recortar(v, 400)]));
      if (tipo === 'evento') {
        const { data: sedes } = await db.from('eventos_municipios').select('lugar,direccion,Municipios(nombre),eventoFechas(fecha,horainicio)').eq('event_id', id);
        out.sedes = (sedes || []).map((s) => ({ pueblo: s.Municipios?.nombre, lugar: s.lugar, fechas: (s.eventoFechas || []).map((f) => `${f.fecha} ${hora(f.horainicio) || ''}`.trim()).sort() }));
      }
      out.campos_que_puedo_proponer = Object.keys(sec.campos);
      return out;
    },

    async proponer_cambios({ tipo, ids, cambios }) {
      const sec = SECCIONES[tipo];
      if (!sec) return { error: 'tipo_desconocido' };
      const lista = [...new Set((ids || []).map(Number).filter((x) => Number.isFinite(x) && x > 0))];
      if (!lista.length) return { error: 'no_hay_ids' };
      if (lista.length > 200) return { error: 'Máximo 200 a la vez.' };
      const valores = {}, errores = [], visible = {};
      const VCOL = { alcance: 'tipo', comercio: 'idComercio', municipio: 'municipio' };
      for (const { campo, valor } of cambios || []) {
        const t = sec.campos[campo];
        if (!t) { errores.push(`${campo}: no se puede cambiar en ${sec.etiqueta}`); continue; }
        if (ESPECIALES.has(t)) {
          const r = await crud.resolver(tipo, [{ campo, valor }], { [campo]: t });
          if (r.errores.length) { errores.push(...r.errores); continue; }
          Object.assign(valores, r.valores);
          visible[VCOL[campo] || campo] = { campo, despues: r.vista[0]?.despues ?? null };
          continue;
        }
        let v = valor === null ? null : String(valor).trim();
        if (t === 'bool') { if (!['true', 'false'].includes(v)) { errores.push(`${campo}: true o false`); continue; } v = v === 'true'; }
        if (t === 'fecha' && v !== null && !fechaValida(v)) { errores.push(`${campo}: fecha YYYY-MM-DD`); continue; }
        if (t === 'url' && v && !/^https?:\/\//i.test(v)) v = `https://${v}`;
        if (t === 'disponibilidad' && !['disponible', 'proximamente', 'no_disponible'].includes(v)) { errores.push(`${campo}: disponible, proximamente o no_disponible`); continue; }
        if (campo === sec.nombre && !v) { errores.push(`${campo}: no puede quedar vacío`); continue; }
        valores[campo] = v;
      }
      if (!Object.keys(valores).length) return { error: errores.join('; ') || 'no_hay_cambios' };
      const enGrupoOk = new Set(['bool', 'fecha', 'disponibilidad', 'alcance', 'costa', 'cat_evento']);
      if (lista.length > 1 && (cambios || []).some((c) => sec.campos[c.campo] && !enGrupoOk.has(sec.campos[c.campo])))
        return { error: 'Para cambiar textos, hazlo de uno en uno. En grupo solo se cambian interruptores, fechas o disponibilidad.' };
      const cols = ['id', sec.nombre, ...Object.keys(valores)].filter((v, i, a) => a.indexOf(v) === i).join(',');
      const { data: regs, error } = await db.from(sec.tabla).select(cols).in('id', lista);
      if (error) throw new Error('base_de_datos');
      if (!regs?.length) return { error: 'no_encontrado' };
      const ver = (x) => (typeof x === 'boolean' ? (x ? 'Sí' : 'No') : recortar(x ?? null, 120));
      const conCambio = regs.filter((r) => Object.entries(valores).some(([k, v]) => String(r[k] ?? '') !== String(v ?? '')));
      if (!conCambio.length) return { error: 'Ya están así; no hay nada que cambiar.' };
      const muestra = conCambio[0];
      // Columnas de apoyo (ids del pueblo/área) no se enseñan; se enseña el campo que pidió el admin.
      const pedidos = new Set((cambios || []).map((c) => c.campo));
      const apoyo = (k) => ['idMunicipio', 'idArea', 'area'].includes(k) || (k === 'urlExterna' && !pedidos.has('urlExterna'));
      const filas = Object.entries(valores).filter(([k]) => !apoyo(k)).map(([k, v]) => {
        const antes = [...new Set(conCambio.map((r) => String(ver(r[k]))))];
        return { campo: visible[k]?.campo || k, antes: antes.length > 1 ? 'varios' : ver(muestra[k]), despues: visible[k] ? visible[k].despues : ver(v) };
      });
      const n = conCambio.length;
      const accion = valores.activo === false || valores.activa === false ? 'Apagar' : valores.activo === true || valores.activa === true ? 'Encender' : 'Cambiar';
      const pid = nueva({
        tipo: 'registros', titulo: `${accion} ${n === 1 ? `${sec.etiqueta} "${muestra[sec.nombre]}"` : `${n} ${sec.etiqueta === 'categoría' ? 'categorías' : sec.etiqueta + 's'}`}`,
        comercios: conCambio.map((r) => ({ id: r.id, nombre: r[sec.nombre] || `ID ${r.id}` })), filas,
        ops: [{ op: 'update_registros', tipo, ids: conCambio.map((r) => r.id), valores }],
      });
      return { propuesta: pid, registros: n, resumen: filas, avisos: errores, nota: 'Preparado. El admin debe aprobarlo en su pantalla.' };
    },
  };

  return {
    propuestas,
    async run(name, rawArgs) {
      const f = run[name];
      if (!f) return { error: 'herramienta_desconocida' };
      let args = rawArgs;
      if (typeof args === 'string') { try { args = JSON.parse(args); } catch { return { error: 'argumentos_invalidos' }; } }
      try { return await f(args || {}); } catch (e) { return { error: String(e?.message || e).slice(0, 120) }; }
    },
  };
}

export function instrucciones({ nombreAdmin }) {
  return `Eres el asistente del panel de administración de Findixi (Puerto Rico). Hablas en español sencillo, breve y directo. Estás ayudando a ${nombreAdmin || 'un administrador'}.

Qué puedes hacer:
- Consultar comercios (buscar_comercios, ver_comercio) y responder preguntas sobre los datos.
- Consultar el resto del admin: banners, eventos, lugares, playas, categorías, paquetes y usuarios (buscar_registros, ver_registro), y ver qué necesita atención hoy (resumen_admin).
- Preparar cambios con las herramientas proponer_*. Esas herramientas NO cambian nada: crean una propuesta que el admin revisa y aprueba con un botón en su pantalla.
- Con proponer_cambios puedes apagar/encender o editar banners, eventos, lugares, playas, categorías y paquetes, uno o en grupo (máx. 200). Ej.: "apaga los banners vencidos" → buscar_registros(banner, filtro vencidos) y luego proponer_cambios con esos ids y activo=false. También puedes cambiar el pueblo, la dirección y las coordenadas, la categoría de un evento, el alcance de un banner (toda la isla, un área o un pueblo) y a qué comercio lleva.
- Fotos (proponer_imagen): la imagen de un banner o evento; la portada o una foto más de la galería de un lugar o playa; el logo, la portada o una foto de galería de un comercio. Usa la foto que el admin adjuntó EN ESTE MISMO MENSAJE (foto 1, 2…) o un enlace https que él te dé. Si pide cambiar una foto y no adjuntó ninguna, pídele que la adjunte junto con el pedido. No inventes enlaces de imágenes.
- Crear (proponer_crear): banners (título, fechas, alcance y foto), eventos (nombre, pueblo, lugar y fechas), comercios, lugares, playas y categorías. Comercios, lugares, playas y categorías se crean apagados para revisarlos antes de publicar; dilo.
- Categorías de un comercio: proponer_categorias_comercio.
- Usuarios: solo consulta; no puedes cambiarlos.

Reglas:
- Nunca digas que algo ya se cambió. Di que lo dejaste listo para aprobar.
- Antes de proponer, identifica el comercio exacto (usa buscar_comercios). Si hay varios con nombre parecido, pregunta cuál.
- No inventes datos (teléfonos, horarios, precios, descripciones). Si el admin no te dio el dato y no está en Findixi, pregúntalo.
- Nunca se borra nada: para "quitar" un comercio se desactiva (activo=false) o se pasa a borrador.
- Horas en formato HH:MM de 24 horas. Fechas YYYY-MM-DD; hoy en Puerto Rico es ${hoyPR()}.
- Para cambios en muchos comercios a la vez, solo horario especial (feriados/cierres) está permitido, máximo 200. En las otras secciones, en grupo solo se cambian interruptores, fechas o disponibilidad.
- Si algo no se puede hacer con tus herramientas (menú, horarios de lugares, cambiar fechas de un evento que ya existe, usuarios), dilo y sugiere la página del admin que lo hace.
- Una foto adjunta puede ser para leerla (horario, flyer) o para ponerla como imagen: si no está claro, pregunta.
- Si el admin adjunta fotos (horario en una puerta, letrero, menú, flyer, captura de Facebook/Google), lee el texto con cuidado y transcríbelo. Muestra brevemente lo que leíste antes de proponer, y marca con "(no se lee claro)" cualquier parte dudosa: no adivines horas ni números dudosos; pregunta.
- Convierte horarios leídos a HH:MM de 24 horas (ej. "11am-9pm" → 11:00–21:00). Si la foto dice "cerrado" un día, ese día va cerrado.
- Para descripciones sacadas de una foto, puedes corregir ortografía, pero no añadas datos que no estén.
- Responde corto. Cuando listes comercios, pon nombre, municipio e ID.`;
}
