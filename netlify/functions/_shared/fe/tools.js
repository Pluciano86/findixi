// Tools the FE model can call. Each tool reads Findixi data, returns compact
// facts for the model, and registers full cards that only the server renders.
import { beachCard } from '../experience-beaches.js';
import { placeCard } from '../experience-places.js';
import { selectEvents, rankEventOccurrences, eventCard, puertoRicoDate } from '../experience-events.js';
import { collectBeachWeather } from '../experience-weather.js';
import { loadBeachEvidence } from '../experience-beach-evidence.js';
import {
  norm, loadTowns, loadBeaches, loadPlaces, loadMerchants, loadEvents, loadMerchantHours,
  loadMerchantMenu, loadMerchantSpecials, loadMerchantExtras, resolveScope, inScope, textMatch, distanceKm, drivingMinutes, point,
} from './data.js';

const nullable = (type, extra = {}) => ({ type: [type, 'null'], ...extra });
const ZONAS = ['Norte', 'Sur', 'Este', 'Oeste', 'Metro', 'Centro'];

// Campos de la ficha verificada de cada playa (tanda a tanda). Solo se envían los que existen.
const FICHA_FIELDS = ['nombre', 'descripcion', 'ideal_para', 'tipo_agua', 'servicios', 'consejo_local'];
const fichaPlaya = (r) => {
  const out = {};
  const put = (k, v, max = 200) => { const t = typeof v === 'string' ? v.trim() : ''; if (t) out[k] = t.length > max ? t.slice(0, max - 1) + '…' : t; };
  put('ideal_para', r.ideal_para); put('tipo_agua', r.tipo_agua); put('servicios', r.servicios);
  put('costo', r.costo, 120); put('mejor_momento', r.mejor_momento, 120); put('consejo_local', r.consejo_local);
  put('advertencias', r.advertencias);
  if (r.verificado_en) out.ficha_verificada = String(r.verificado_en).slice(0, 10);
  return out;
};

const fn = (name, description, properties) => ({
  type: 'function', name, description, strict: true,
  parameters: { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) },
});

export const TOOL_DEFINITIONS = [
  fn('buscar_playas', 'Busca playas del catálogo de Findixi con clima y estado del mar de hoy cuando hay datos. Úsala para cualquier plan de playa.', {
    municipio: nullable('string', { description: 'Municipio exacto, ej. "Guánica". null si no aplica.' }),
    zona: nullable('string', { enum: [...ZONAS, null], description: 'Región de la isla si la persona la menciona.' }),
    actividad: nullable('string', { enum: ['nadar', 'surfear', 'snorkeling', null] }),
    busca: nullable('string', { description: 'Lo que la persona quiere de la playa en palabras cortas, ej. "nenes salvavidas", "kayak mangles", "fotos atardecer", "sombra baños". null si no dijo nada específico.' }),
    tranquila: { type: 'boolean', description: 'true si busca mar llano/tranquilo (nenes, flotar, relajarse).' },
    cerca_de_mi: { type: 'boolean', description: 'true si pide algo cerca de su ubicación actual.' },
    limite: { type: 'integer', description: 'Cuántos resultados (1–6).' },
  }),
  fn('buscar_lugares', 'Busca lugares de interés verificados: charcos, ríos, cascadas, miradores, museos, parques, historia, naturaleza.', {
    texto: nullable('string', { description: 'Palabras clave cortas: "charco", "museo", "mirador", "cascada"…' }),
    municipio: nullable('string'),
    zona: nullable('string', { enum: [...ZONAS, null] }),
    solo_gratis: { type: 'boolean' },
    cerca_de_mi: { type: 'boolean' },
    limite: { type: 'integer', description: 'Cuántos resultados (1–6).' },
  }),
  fn('buscar_eventos', 'Busca eventos publicados (conciertos, teatro, comedia, festivales, deportes) por fecha y lugar.', {
    texto: nullable('string', { description: 'Tipo o artista, ej. "comedia", "salsa". null para todos.' }),
    municipio: nullable('string'),
    zona: nullable('string', { enum: [...ZONAS, null] }),
    desde: nullable('string', { description: 'Fecha inicial YYYY-MM-DD (hora de Puerto Rico). null = hoy.' }),
    hasta: nullable('string', { description: 'Fecha final YYYY-MM-DD. null = sin límite.' }),
    limite: { type: 'integer', description: 'Cuántos resultados (1–6).' },
  }),
  fn('buscar_comercios', 'Busca comercios en Findixi: restaurantes, cafés, bares, panaderías y tiendas.', {
    texto: nullable('string', { description: 'Qué busca: "pizza", "mofongo", "café", "bar"…' }),
    municipio: nullable('string'),
    zona: nullable('string', { enum: [...ZONAS, null] }),
    cerca_de: nullable('string', { description: 'Referencia de un resultado anterior "tipo:id" para buscar alrededor, ej. "playa:454".' }),
    abierto_ahora: { type: 'boolean' },
    limite: { type: 'integer', description: 'Cuántos resultados (1–6).' },
  }),
  fn('detalle', 'Trae todos los datos de un resultado ya mostrado o encontrado (horario, menú completo, descripción completa, clima).', {
    ref: { type: 'string', description: 'Referencia "tipo:id", ej. "comercio:13", "playa:454", "lugar:15348", "evento:88".' },
    buscar_en_menu: nullable('string', { description: 'Solo comercios: plato, bebida o palabra a buscar en el menú, ej. "mofongo", "vegano", "postre". null para ver el menú general.' }),
  }),
  fn('clima', 'Clima de AHORA MISMO en un municipio de Puerto Rico.', {
    municipio: { type: 'string' },
  }),
  fn('pronostico', 'Pronóstico del tiempo para hoy más tarde y los próximos días (hasta 5 días) en un municipio: temperatura, probabilidad de lluvia y viento, por día y por horas.', {
    municipio: { type: 'string' },
    fecha: nullable('string', { description: 'Día que interesa YYYY-MM-DD (hora de Puerto Rico) para ver el detalle por horas. null = resumen de los próximos días.' }),
  }),
  fn('mostrar_tarjetas', 'Elige qué resultados mostrar como tarjetas debajo de tu respuesta, en orden. Llámala antes de escribir la respuesta final cuando recomiendes lugares concretos.', {
    refs: { type: 'array', items: { type: 'string' }, description: 'Referencias "tipo:id" obtenidas de las búsquedas.' },
  }),
];

// ---------- helpers ----------

const today = () => puertoRicoDate();
const trim = (text, max = 280) => {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s;
};
const httpsOrNull = (url) => { try { const u = new URL(url); return u.protocol === 'https:' ? u.href : null; } catch { return null; } };

function travel(row, origin) {
  const km = origin ? distanceKm(origin, row) : null;
  return Number.isFinite(km) ? { distancia_km: Math.round(km), minutos_aprox: drivingMinutes(km) } : {};
}

function seaFrom(evidence) {
  if (!evidence || evidence.status === 'missing' || evidence.status === 'unavailable') return null;
  const severe = (evidence.alerts || []).find((a) => ['Severe', 'Extreme'].includes(a.severity) || /rip_current|high_surf|small_craft|tsunami|hurricane|storm_surge/i.test(a.classification || ''));
  const observed = (evidence.marine || []).map((m) => m.values?.wave_height_ft).find(Number.isFinite);
  const forecast = evidence.forecast?.values?.wave_height_ft;
  const waves = Number.isFinite(observed) ? observed : Number.isFinite(forecast) ? forecast : null;
  let estado = 'sin_datos';
  if (severe) estado = 'aviso';
  else if (waves != null) estado = waves <= 2 ? 'tranquilo' : waves <= 4 ? 'moderado' : 'picado';
  return {
    estado,
    olas_pies: waves != null ? Math.round(waves * 10) / 10 : null,
    aviso: severe ? (severe.event || 'Aviso marino activo') : null,
  };
}

function weatherFact(w) {
  if (!w) return null;
  return { descripcion: w.description, temperatura_f: Math.round(w.temp), viento_mph: Math.round(w.wind), favorable: w.favorable };
}

// ---------- executor ----------

export function createToolbox({ db, weatherKey = null, userLocation = null, known = new Map(), now = Date.now(), fetchImpl = fetch }) {
  const remember = (ref, card) => { known.set(ref, card); return ref; };
  const originFor = async (args) => {
    if (args.cerca_de_mi && point(userLocation || {})) return { ...userLocation };
    if (args.municipio) {
      const { towns } = await loadTowns(db);
      return towns.find((t) => norm(t.nombre) === norm(args.municipio)) || null;
    }
    return point(userLocation || {}) ? { ...userLocation } : null;
  };

  const tools = {
    async buscar_playas(args) {
      const [rows, geo] = await Promise.all([loadBeaches(db), loadTowns(db)]);
      const scope = resolveScope(args, geo);
      const origin = await originFor(args);
      let list = rows.filter((r) => inScope(r, scope) && (!args.actividad || r[args.actividad] === true));
      if (args.cerca_de_mi && origin) list = list.filter((r) => (distanceKm(origin, r) ?? 999) <= 60);
      if (!list.length) return { resultados: [], nota: scope ? `No hay playas registradas que cumplan eso en ${scope.label}.` : 'No hay playas registradas que cumplan eso.' };
      // Pre-rank cheaply, then fetch live conditions only for the best few.
      const base = list.map((r) => {
        const km = origin ? distanceKm(origin, r) : null;
        const fit = args.busca ? textMatch(r, args.busca, FICHA_FIELDS) : 0;
        const calmWanted = args.tranquila || args.actividad === 'nadar';
        return { r, km, pre: (r.imagen ? 1 : 0) + (String(r.descripcion || '').length > 80 ? 1 : 0) + (r.verificado_en ? 1.5 : 0)
          + fit * 4 + (calmWanted && r.nadar === false ? -6 : 0) + (Number.isFinite(km) ? 3 / (1 + km / 20) : 0) };
      }).sort((a, b) => b.pre - a.pre).slice(0, 10);
      const [weatherRows, marine] = await Promise.all([
        weatherKey ? collectBeachWeather(base.map((b) => b.r), { apiKey: weatherKey, fetchImpl, now }) : Promise.resolve([]),
        loadBeachEvidence(db, base.map((b) => b.r), now).catch(() => new Map()),
      ]);
      const weatherById = new Map(weatherRows.filter((w) => w?.weather).map((w) => [w.beach.id, w.weather]));
      const scored = base.map((b) => {
        const weather = weatherById.get(b.r.id) || null;
        const mar = seaFrom(marine.get(b.r.id));
        let score = b.pre + (weather?.favorable ? 2 : weather ? 0.5 : 0);
        if (mar?.estado === 'aviso') score -= 10;
        if (args.tranquila || args.actividad === 'nadar') score += mar?.estado === 'tranquilo' ? 3 : mar?.estado === 'picado' ? -4 : 0;
        if (args.actividad === 'surfear') score += mar?.estado === 'moderado' ? 2 : mar?.estado === 'picado' ? 1 : 0;
        return { ...b, weather, mar, score };
      }).sort((a, b) => b.score - a.score).slice(0, args.limite || 4);
      return {
        zona: scope?.label || null,
        resultados: scored.map(({ r, weather, mar }) => {
          const ref = remember(`playa:${r.id}`, { ...beachCard(r), mar, clima: weatherFact(weather), ...travel(r, origin) });
          return {
            ref, nombre: r.nombre, municipio: r.municipio, costa: r.costa,
            actividades: ['nadar', 'surfear', 'snorkeling'].filter((k) => r[k] === true),
            acceso: trim(r.acceso, 160) || null, estacionamiento: trim(r.estacionamiento, 120) || null,
            solo_en_bote: r.bote === true, descripcion: trim(r.descripcion), ...fichaPlaya(r),
            clima_ahora: weatherFact(weather), mar_ahora: mar, ...travel(r, origin),
          };
        }),
      };
    },

    async buscar_lugares(args) {
      const [rows, geo] = await Promise.all([loadPlaces(db), loadTowns(db)]);
      const scope = resolveScope(args, geo);
      const origin = await originFor(args);
      let list = rows.filter((r) => inScope(r, scope) && (!args.solo_gratis || r.gratis === true));
      if (args.cerca_de_mi && origin) list = list.filter((r) => (distanceKm(origin, r) ?? 999) <= 50);
      const scored = list.map((r) => {
        const match = args.texto ? textMatch(r, args.texto) : 1;
        const km = origin ? distanceKm(origin, r) : null;
        return { r, match, score: match * 5 + (r.verificado ? 1 : 0) + (r.imagen ? 1 : 0) + (String(r.descripcion || '').length > 120 ? 1 : 0) + (Number.isFinite(km) ? 3 / (1 + km / 20) : 0) };
      }).filter((s) => s.match > 0).sort((a, b) => b.score - a.score).slice(0, args.limite || 4);
      if (!scored.length) return { resultados: [], nota: 'No encontré lugares con esa búsqueda. El catálogo todavía está creciendo.' };
      return {
        zona: scope?.label || null,
        resultados: scored.map(({ r }) => {
          // Solo los lugares verificados tienen tarjeta y perfil. Los otros se pueden mencionar, sin tarjeta.
          const ref = remember(`lugar:${r.id}`, { ...placeCard(r), gratis: r.gratis, ...travel(r, origin), ...(r.verificado ? {} : { sinTarjeta: true }) });
          return {
            ref, nombre: r.nombre, municipio: r.municipio, descripcion: trim(r.descripcion),
            verificado: r.verificado ? 'sí' : 'no: info general; horario, precio y acceso sin confirmar',
            ...(r.verificado ? {} : { tarjeta: 'no: no está verificado, no tiene tarjeta ni perfil en Findixi; menciónalo solo en el texto' }),
            gratis: r.gratis ?? 'sin confirmar', precio_entrada: r.precioEntrada ?? null,
            horario: r.abiertoSiempre ? 'abierto siempre' : (r.horario ? trim(typeof r.horario === 'string' ? r.horario : JSON.stringify(r.horario), 200) : 'sin confirmar'),
            ...travel(r, origin),
          };
        }),
      };
    },

    async buscar_eventos(args) {
      const [events, geo] = await Promise.all([loadEvents(db), loadTowns(db)]);
      const scope = resolveScope(args, geo);
      const valid = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
      let rows = selectEvents(events, geo.towns, {
        municipio: null, terminos: args.texto ? norm(args.texto).split(' ').filter((w) => w.length > 2) : [],
        categorias: [], desde: valid(args.desde), hasta: valid(args.hasta),
      }, today()).filter((e) => inScope(e, scope));
      if (point(userLocation || {})) rows = rankEventOccurrences(rows, userLocation);
      // One card per event: its first matching occurrence, others listed as extra dates.
      const byEvent = new Map();
      for (const e of rows) {
        if (!byEvent.has(e.id)) byEvent.set(e.id, { ...e, occurrences: [] });
        byEvent.get(e.id).occurrences.push(e);
      }
      const picked = [...byEvent.values()].slice(0, args.limite || 4);
      if (!picked.length) return { resultados: [], nota: 'No hay eventos publicados para esa búsqueda.' };
      return {
        resultados: picked.map((e) => {
          const ref = remember(`evento:${e.id}`, eventCard(e));
          return {
            ref, nombre: e.nombre, fecha: e.fecha, hora: e.horainicio || null, lugar: e.lugar, municipio: e.municipio,
            costo: e.gratis ? 'gratis' : (e.costo || 'ver boletería'), otras_fechas: e.occurrences.length - 1,
            descripcion: trim(e.descripcion, 200),
          };
        }),
      };
    },

    async buscar_comercios(args) {
      const [rows, geo] = await Promise.all([loadMerchants(db), loadTowns(db)]);
      let origin = await originFor(args);
      let scope = resolveScope(args, geo);
      if (args.cerca_de && known.has(args.cerca_de)) { origin = known.get(args.cerca_de); scope = null; }
      let list = rows.filter((r) => inScope(r, scope));
      if (args.cerca_de && origin) list = list.filter((r) => (distanceKm(origin, r) ?? 999) <= 15);
      const extras = await loadMerchantExtras(db, list.slice(0, 400).map((r) => r.id)).catch(() => ({ experience: [], amenities: [] }));
      const scored = list.map((r) => {
        const exp = extras.experience.find((e) => e.comercio_id === r.id) || {};
        const searchable = { ...r, extra: [...(exp.tipos_cocina || []), r.categoria].join(' ') };
        const match = args.texto ? textMatch(searchable, args.texto, ['nombre', 'descripcion', 'extra']) : 1;
        const km = origin ? distanceKm(origin, r) : null;
        // Los verificados siempre van primero; los "por reclamar" solo completan si faltan
        return { r, exp, match, score: (r.verificado ? 100 : 0) + match * 5 + (r.portada ? 1 : 0) + (Number.isFinite(km) ? 3 / (1 + km / 10) : 0) };
      }).filter((s) => s.match > 0).sort((a, b) => b.score - a.score).slice(0, 12);
      const hours = await loadMerchantHours(db, scored.map((s) => s.r.id)).catch(() => []);
      const clock = prClock(new Date(now));
      const [specials, platos] = await Promise.all([
        loadMerchantSpecials(db, scored.map((s) => s.r.id), clock.date, 0).catch(() => []),
        loadDailySpecials(db, scored.map((s) => s.r.id), clock.date).catch(() => []),
      ]);
      let withHours = scored.map((s) => {
        const h = hours.filter((x) => x.idComercio === s.r.id);
        const sp = specials.find((x) => x.comercio_id === s.r.id && x.fecha === clock.date);
        return { ...s, horarios: h, especialHoy: sp || null, abierto: sp ? specialHoursState(sp, clock.time) : regularHoursState(h, clock.date, clock.time) };
      });
      if (args.abierto_ahora) withHours = withHours.filter((s) => s.abierto !== false);
      const picked = withHours.slice(0, args.limite || 4);
      if (!picked.length) return { resultados: [], nota: 'No encontré comercios en Findixi con esa búsqueda todavía.' };
      return {
        resultados: picked.map(({ r, exp, horarios, abierto, especialHoy }) => {
          // No verificados: tarjeta gris mínima (nombre, pueblo, distancia), sin perfil, foto, teléfono ni horario.
          const ref = remember(`comercio:${r.id}`, r.verificado ? {
            tipo: 'comercio', id: r.id, nombre: r.nombre, nombreSucursal: r.tieneSucursales ? r.nombreSucursal : null,
            municipio: r.municipio, portada: httpsOrNull(r.portada), logo: httpsOrNull(r.logo),
            telefono: r.telefono_publico || r.telefono || null, latitud: r.latitud, longitud: r.longitud,
            perfil: `/perfilComercio.html?id=${r.id}`, horarios, ...travel(r, origin),
          } : {
            tipo: 'comercio', id: r.id, nombre: r.nombre, municipio: r.municipio,
            latitud: r.latitud, longitud: r.longitud, sinVerificar: true, ...travel(r, origin),
          });
          return {
            ref, nombre: r.nombre + (r.tieneSucursales && r.nombreSucursal ? ` (${r.nombreSucursal})` : ''),
            municipio: r.municipio, categoria: r.categoria || null, cocina: exp.tipos_cocina || [],
            abierto_ahora: abierto === null ? 'sin confirmar' : abierto, descripcion: trim(r.descripcion, 200),
            ...(especialHoy ? { horario_especial_hoy: specialFact(especialHoy) } : {}),
            ...(platos.some((p) => p.idcomercio === r.id) ? { especiales_hoy: platos.filter((p) => p.idcomercio === r.id).slice(0, 4).map(dailySpecialFact) } : {}),
            tiene_menu_en_findixi: r.permite_menu === true, ...travel(r, origin),
            verificado: r.verificado ? 'sí' : 'no: el comercio no lo ha verificado en Findixi; no sabemos su información actual (horario, si sigue abierto)',
          };
        }),
      };
    },

    async detalle({ ref, buscar_en_menu = null }) {
      const [tipo, rawId] = String(ref || '').split(':');
      const id = Number(rawId);
      if (!Number.isFinite(id)) return { error: 'referencia_invalida' };
      if (tipo === 'playa') {
        const row = (await loadBeaches(db)).find((r) => r.id === id);
        if (!row) return { error: 'no_encontrado' };
        const [w] = weatherKey ? await collectBeachWeather([row], { apiKey: weatherKey, fetchImpl, now }) : [];
        const marine = await loadBeachEvidence(db, [row], now).catch(() => new Map());
        remember(ref, { ...beachCard(row), mar: seaFrom(marine.get(id)), clima: weatherFact(w?.weather) });
        return { ...row, descripcion: trim(row.descripcion, 900), clima_ahora: weatherFact(w?.weather), mar_ahora: seaFrom(marine.get(id)) };
      }
      if (tipo === 'lugar') {
        const row = (await loadPlaces(db)).find((r) => r.id === id);
        if (!row) return { error: 'no_encontrado' };
        remember(ref, { ...placeCard(row), ...(row.verificado ? {} : { sinTarjeta: true }) });
        return { nombre: row.nombre, municipio: row.municipio, descripcion: trim(row.descripcion, 900), verificado: row.verificado ? 'sí' : 'no: info general; horario, precio y acceso sin confirmar', telefono: row.telefono, gratis: row.gratis ?? 'sin confirmar', precio_entrada: row.precioEntrada ?? null, horario: row.horario ?? 'sin confirmar', abierto_siempre: row.abiertoSiempre ?? null, dato_consultado: row.fecha_consulta || null };
      }
      if (tipo === 'evento') {
        const rows = selectEvents(await loadEvents(db), (await loadTowns(db)).towns, { municipio: null, terminos: [], categorias: [] }, today()).filter((e) => e.id === id);
        if (!rows.length) return { error: 'no_encontrado' };
        remember(ref, eventCard({ ...rows[0], occurrences: rows }));
        return { nombre: rows[0].nombre, descripcion: trim(rows[0].descripcion, 900), costo: rows[0].gratis ? 'gratis' : rows[0].costo, fechas: rows.slice(0, 8).map((e) => ({ fecha: e.fecha, hora: e.horainicio, lugar: e.lugar, municipio: e.municipio })) };
      }
      if (tipo === 'comercio') {
        const row = (await loadMerchants(db)).find((r) => r.id === id);
        if (!row) return { error: 'no_encontrado' };
        const clock = prClock(new Date(now));
        const [hours, menu, extras, specials] = await Promise.all([loadMerchantHours(db, [id]), loadMerchantMenu(db, id), loadMerchantExtras(db, [id]), loadMerchantSpecials(db, [id], clock.date, 30).catch(() => [])]);
        const specialToday = specials.find((x) => x.fecha === clock.date);
        const days = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
        return {
          nombre: row.nombre, municipio: row.municipio, categoria: row.categoria, descripcion: trim(row.descripcion, 700),
          verificado: row.verificado ? 'sí' : 'no: el comercio no lo ha verificado en Findixi; no sabemos su información actual',
          telefono: row.telefono_publico || row.telefono || null,
          abierto_ahora: (specialToday ? specialHoursState(specialToday, clock.time) : regularHoursState(hours, clock.date, clock.time)) ?? 'sin confirmar',
          horarios_especiales: specials.map(specialFact),
          horario_regular: hours.map((h) => ({ dia: days[Number(h.diaSemana)] || h.diaSemana, abre: h.apertura, cierra: h.cierre, cerrado: h.cerrado })),
          amenidades: extras.amenities.map((a) => a.nombre),
          ...menuFacts(menu, buscar_en_menu), nota: specials.length ? 'Horario regular más los horarios especiales registrados (feriados o cierres). Cambios de último momento no confirmados.' : 'Horario regular; no hay feriados ni cierres especiales registrados, y cambios del día no confirmados.',
        };
      }
      return { error: 'tipo_desconocido' };
    },

    async clima({ municipio }) {
      if (!weatherKey) return { error: 'clima_no_disponible' };
      const { towns } = await loadTowns(db);
      const town = towns.find((t) => norm(t.nombre) === norm(municipio));
      if (!town || !point(town)) return { error: 'municipio_desconocido' };
      const [w] = await collectBeachWeather([{ ...town, id: `town-${town.id}` }], { apiKey: weatherKey, fetchImpl, now });
      return w?.weather ? { municipio: town.nombre, ...weatherFact(w.weather) } : { error: 'clima_no_disponible' };
    },

    async pronostico({ municipio, fecha = null }) {
      if (!weatherKey) return { error: 'pronostico_no_disponible' };
      const { towns } = await loadTowns(db);
      const town = towns.find((t) => norm(t.nombre) === norm(municipio));
      if (!town || !point(town)) return { error: 'municipio_desconocido' };
      const slots = await loadForecast(town, weatherKey, fetchImpl, now);
      if (!slots) return { error: 'pronostico_no_disponible' };
      const dias = summarizeForecast(slots);
      const out = { municipio: town.nombre, fuente: 'OpenWeather (pronóstico, puede cambiar)', dias };
      if (fecha) {
        const horas = slots.filter((s) => s.fecha === fecha);
        if (!horas.length) return { ...out, nota: `No hay pronóstico para ${fecha}; solo cubre unos 5 días desde hoy.` };
        out.por_horas = horas.map((s) => ({ hora: s.hora, temperatura_f: s.temp, prob_lluvia: `${s.pop}%`, cielo: s.desc, viento_mph: s.wind }));
      }
      return out;
    },

    async mostrar_tarjetas({ refs }) {
      // Los verificados siempre primero; los comercios sin verificar salen como tarjeta gris al final.
      const accepted = [...new Set(refs || [])].filter((r) => known.has(r) && !known.get(r)?.sinTarjeta)
        .sort((a, b) => (known.get(a)?.sinVerificar ? 1 : 0) - (known.get(b)?.sinVerificar ? 1 : 0)).slice(0, 4);
      const sinTarjeta = (refs || []).filter((r) => known.get(r)?.sinTarjeta);
      return { mostradas: accepted, ignoradas: (refs || []).filter((r) => !accepted.includes(r)), ...(sinTarjeta.length ? { nota: 'Los lugares no verificados no llevan tarjeta; si los recomiendas, aclara en el texto que su información no está verificada.' } : {}) };
    },
  };

  return {
    known,
    async run(name, rawArgs) {
      const clampLimit = (a) => (a && 'limite' in a ? { ...a, limite: Math.min(6, Math.max(1, Number(a.limite) || 4)) } : a);
      const tool = tools[name];
      if (!tool) return { error: 'herramienta_desconocida' };
      let args;
      try { args = typeof rawArgs === 'string' ? JSON.parse(rawArgs || '{}') : rawArgs || {}; } catch { return { error: 'argumentos_invalidos' }; }
      try { return await tool(clampLimit(args)); } catch (error) { return { error: error?.message === 'database_unavailable' ? 'datos_no_disponibles' : 'fallo_herramienta' }; }
    },
  };
}

// ---------- regular hours (same rules as public/shared/experienceHours.js) ----------

const minutes = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v) ? Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5)) : null;
// Estado abierto/cerrado según un horario especial del día (feriado, cierre u horario distinto).
export function specialHoursState(sp, time) {
  if (!sp) return null;
  if (sp.cerrado) return false;
  const a = minutes(sp.apertura), c = minutes(sp.cierre), at = minutes(time);
  if (a === null || c === null || at === null || a === c) return null;
  return a < c ? at >= a && at < c : at >= a || at < c;
}

// Especiales del día (almuerzos y happy hours) que el comercio publicó para hoy.
async function loadDailySpecials(db, ids, date) {
  if (!ids.length || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return [];
  const dia = new Date(date + 'T12:00:00Z').getUTCDay();
  const { data, error } = await db.from('especialesDia')
    .select('idcomercio,nombre,descripcion,precio,tipo')
    .in('idcomercio', ids).eq('activo', true).eq('diasemana', dia)
    .or(`permanente.eq.true,fecha.is.null,fecha.eq.${date}`);
  if (error) return [];
  return data || [];
}
const dailySpecialFact = (p) => ({
  tipo: p.tipo === 'happyhour' ? 'happy hour' : 'almuerzo',
  nombre: String(p.nombre || '').trim().slice(0, 80),
  precio: Number(p.precio) > 0 ? Number(p.precio) : null,
  detalle: p.descripcion ? String(p.descripcion).replace(/\s+/g, ' ').slice(0, 90) : null,
});

function specialFact(sp) {
  return { fecha: sp.fecha, cerrado: !!sp.cerrado, abre: sp.cerrado ? null : sp.apertura, cierra: sp.cerrado ? null : sp.cierre, motivo: sp.motivo || null };
}

export function regularHoursState(rows, date, time) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || minutes(time) === null) return null;
  const day = new Date(date + 'T12:00:00Z').getUTCDay(), at = minutes(time);
  const todayRows = rows.filter((h) => Number(h.diaSemana) === day);
  const yesterday = rows.filter((h) => Number(h.diaSemana) === (day + 6) % 7);
  const valid = (h) => h.cerrado === false && minutes(h.apertura) !== null && minutes(h.cierre) !== null && minutes(h.apertura) !== minutes(h.cierre);
  if (todayRows.some((h) => valid(h) && (minutes(h.apertura) < minutes(h.cierre) ? at >= minutes(h.apertura) && at < minutes(h.cierre) : at >= minutes(h.apertura)))) return true;
  if (yesterday.some((h) => valid(h) && minutes(h.apertura) > minutes(h.cierre) && at < minutes(h.cierre))) return true;
  if (todayRows.length && todayRows.every((h) => h.cerrado === true || valid(h))) return false;
  return null;
}
// ---------- menú ----------
const MENU_MAX = 60;
export function menuFacts(menu, query) {
  if (!menu.length) return { menu: [], menu_nota: 'Este comercio no tiene menú en Findixi.' };
  let items = menu;
  let nota = null;
  if (query) {
    const words = norm(query).split(/\s+/).filter((w) => w.length > 2);
    const hits = menu.filter((m) => { const t = norm(`${m.seccion || ''} ${m.nombre} ${m.detalle || ''}`); return words.some((w) => t.includes(w)); });
    nota = hits.length ? `Coinciden ${hits.length} con "${query}".` : `No encontré "${query}" en el menú; te muestro el menú general.`;
    if (hits.length) items = hits;
  }
  const total = items.length;
  if (total > MENU_MAX) {
    // reparte entre secciones para dar una idea completa del menú
    const bySection = new Map();
    for (const m of items) { const k = m.seccion || ''; if (!bySection.has(k)) bySection.set(k, []); bySection.get(k).push(m); }
    const per = Math.max(2, Math.floor(MENU_MAX / bySection.size));
    items = [...bySection.values()].flatMap((list) => list.slice(0, per)).slice(0, MENU_MAX);
    nota = `${nota ? nota + ' ' : ''}El menú tiene ${total} productos; muestro ${items.length}. Para algo específico usa buscar_en_menu.`;
  }
  return {
    menu: items.map((m) => ({ seccion: m.seccion, nombre: m.nombre, detalle: m.detalle, precio: m.precio ?? m.precio_texto ?? 'sin precio' })),
    menu_secciones: [...new Set(menu.map((m) => m.seccion).filter(Boolean))],
    menu_total: menu.length,
    ...(nota ? { menu_nota: nota } : {}),
  };
}

// ---------- pronóstico ----------
const forecastCache = new Map();
async function loadForecast(town, apiKey, fetchImpl, now) {
  const key = `${Number(town.latitud).toFixed(2)},${Number(town.longitud).toFixed(2)}`;
  const hit = forecastCache.get(key);
  if (hit && now - hit.at < 30 * 60 * 1000) return hit.slots;
  try {
    const params = new URLSearchParams({ lat: String(town.latitud), lon: String(town.longitud), units: 'imperial', lang: 'es', appid: apiKey });
    const res = await fetchImpl(`https://api.openweathermap.org/data/2.5/forecast?${params}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    const slots = (data.list || []).map((x) => {
      const c = prClock(new Date(Number(x.dt) * 1000));
      return { fecha: c.date, hora: c.time, temp: Math.round(x.main?.temp), wind: Math.round(x.wind?.speed), pop: Math.round((x.pop || 0) * 100), desc: String(x.weather?.[0]?.description || '') };
    }).filter((s) => Number.isFinite(s.temp));
    if (forecastCache.size > 200) forecastCache.clear();
    forecastCache.set(key, { at: now, slots });
    return slots;
  } catch { return null; }
}
export function summarizeForecast(slots) {
  const days = new Map();
  for (const s of slots) { if (!days.has(s.fecha)) days.set(s.fecha, []); days.get(s.fecha).push(s); }
  return [...days.entries()].map(([fecha, list]) => {
    const desc = new Map(); list.forEach((s) => desc.set(s.desc, (desc.get(s.desc) || 0) + 1));
    const lluviaHoras = list.filter((s) => s.pop >= 50).map((s) => s.hora);
    return {
      fecha,
      min_f: Math.min(...list.map((s) => s.temp)), max_f: Math.max(...list.map((s) => s.temp)),
      prob_lluvia_max: `${Math.max(...list.map((s) => s.pop))}%`,
      lluvia_probable_a_las: lluviaHoras,
      viento_max_mph: Math.max(...list.map((s) => s.wind)),
      cielo: [...desc.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null,
      horas_cubiertas: `${list[0].hora}–${list[list.length - 1].hora}`,
    };
  });
}

export function prClock(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Puerto_Rico', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
