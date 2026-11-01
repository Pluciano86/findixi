import { regularHoursState, prClock } from '../../../public/shared/experienceHours.js';
export { regularHoursState, prClock };
// Server-owned search policy: model output never becomes SQL or an arbitrary query.
export const normalize = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const nullable = (type, extra = {}) => ({ type: [type, 'null'], ...extra });
export const constraintProperties = {
  presupuesto_max: nullable('number', { minimum: 0, maximum: 100000 }),
  presupuesto_base: { type: ['string', 'null'], enum: ['persona', 'total', null] },
  presupuesto_preferencia: { type: ['string', 'null'], enum: ['economico', 'indiferente', null] },
  adultos: nullable('integer', { minimum: 1, maximum: 100 }),
  menores: nullable('integer', { minimum: 0, maximum: 100 }),
  edades_menores: nullable('array', { items: { type: 'integer', minimum: 0, maximum: 17 }, maxItems: 20 }),
  solo_gratis: nullable('boolean'),
  ambiente: { type: ['string', 'null'], enum: ['interior', 'exterior', 'indiferente', null] },
  excluir_terminos: nullable('array', { items: { type: 'string', minLength: 1, maxLength: 80 }, maxItems: 12 }),
  fecha_visita: nullable('string', { pattern: '^\\d{4}-\\d{2}-\\d{2}$' }),
  hora_visita: nullable('string', { pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' }),
  abierto_ahora: nullable('boolean'),
  cerca_de_mi: nullable('boolean'),
  radio_km: nullable('number', { minimum: 0.1, maximum: 100 }),
};
export const constraintSchema = { type: 'object', additionalProperties: false, properties: constraintProperties, required: Object.keys(constraintProperties) };
export const emptyConstraints = () => Object.fromEntries(Object.keys(constraintProperties).map(k => [k, null]));

// Small schema validator for this bounded JSON contract, also applied to mocked and
// non-strict provider responses. Strict output is not a substitute for validation.
export function matchesSchema(value, schema) {
  const types = Array.isArray(schema.type) ? schema.type : [schema.type];
  const kind = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  if (!types.includes(kind) && !(types.includes('integer') && Number.isSafeInteger(value))) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (value === null) return true;
  if (kind === 'number' && (!Number.isFinite(value) || schema.minimum != null && value < schema.minimum || schema.maximum != null && value > schema.maximum)) return false;
  if (kind === 'string' && (value.length > (schema.maxLength ?? 300) || value.length < (schema.minLength ?? 0) || schema.pattern && !new RegExp(schema.pattern).test(value))) return false;
  if (kind === 'array') return value.length >= (schema.minItems ?? 0) && value.length <= (schema.maxItems ?? 20) && value.every(v => matchesSchema(v, schema.items));
  if (kind === 'object') return (!schema.additionalProperties ? Object.keys(value).every(k => Object.hasOwn(schema.properties, k)) : true) && (schema.required || []).every(k => Object.hasOwn(value, k)) && Object.entries(value).every(([k,v]) => schema.properties[k] && matchesSchema(v, schema.properties[k]));
  return true;
}
// Fill only an omitted count explicitly present in an affirmative group phrase.
// Ages corroborate that "hijos" means minors; never count all children as minors.
export function completeExplicitMinorCount(question, patch) {
  if(patch.menores!==null)return patch;
  const text=normalize(question);
  if(/\b(?:no|sin|tampoco|excepto|menos|quizas|tal|vez|podria|si|o)\b/.test(text))return patch;
  const words={un:1,uno:1,una:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10};
  const matches=[...text.matchAll(/\b(?:mis|con|somos|vamos)(?: mis)? (\d{1,2}|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez) (hijos?|hijas?|menores?|ninos?|ninas?|nenes?|nenas?)\b/g)];
  if(matches.length!==1)return patch;
  const [,amount,noun]=matches[0],count=words[amount]??Number(amount);
  if(count<1||count>20)return patch;
  if(/^hij/.test(noun)&&patch.edades_menores?.length!==count)return patch;
  return {...patch,menores:count};
}
// The model may propose a basis, but an amount alone never establishes it.
export function requireExplicitBudgetBasis(question, patch) {
  if(patch.presupuesto_base===null)return patch;
  const text=normalize(question);
  const pattern=patch.presupuesto_base==='persona'?/\b(?:(?:por|cada) (?:persona|adulto|menor|nino|nina)|cada uno|individual(?:mente)?|por cabeza)\b/g:/\b(?:(?:para|por) (?:todo el |el |nuestro )?(?:grupo|familia)|en total|presupuesto total|total de|entre todos|para todos|para ambos|para los dos)\b/g;
  const supported=[...text.matchAll(pattern)].some(m=>!/\b(?:no|sin)(?: es| son)? $/.test(text.slice(0,m.index)));
  return supported?patch:{...patch,presupuesto_base:null};
}
export function mergeConstraints(previous, patch, reset = [], newSearch = false) {
  const next = { ...emptyConstraints(), ...(newSearch ? {} : previous) };
  for (const key of reset) next[key] = null;
  for (const [key, value] of Object.entries(patch)) if (value !== null) next[key] = value;
  return next;
}
const realDate = value => value == null || /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
export function constraintQuestion(c, { hasLocation = false, today } = {}) {
  if (!realDate(c.fecha_visita)) return 'Esa fecha no es válida. ¿Qué día quieres ir?';
  if (c.fecha_visita && today && c.fecha_visita < today) return 'Esa fecha ya pasó. ¿Qué día quieres ir?';
  if (c.presupuesto_max !== null && !c.presupuesto_base) return '¿Ese presupuesto es por persona o para todo el grupo?';
  if (c.presupuesto_max !== null && c.presupuesto_base === 'total' && (c.adultos === null || c.menores === null)) return '¿Cuántos adultos y menores van con ese presupuesto total?';
  if (c.edades_menores?.length && c.menores !== null && c.edades_menores.length !== c.menores) return '¿Cuántos menores van y qué edades tienen?';
  if (c.cerca_de_mi && !hasLocation) return 'Para buscar cerca de ti necesito tu ubicación. Puedes activarla o decirme en qué municipio estás.';
  return null;
}
export function validPosition(position) {
  return position?.latitud != null && position?.longitud != null && String(position.latitud).trim() !== '' && String(position.longitud).trim() !== '' && Number.isFinite(Number(position.latitud)) && Number.isFinite(Number(position.longitud)) && Number(position.latitud) >= 17 && Number(position.latitud) <= 19 && Number(position.longitud) >= -68 && Number(position.longitud) <= -65;
}
export function positiveLocationMention(question, name) {
  const text=' '+normalize(question)+' ', target=' '+normalize(name)+' ';
  const at=text.indexOf(target);
  if(at<0)return false;
  const prefix=text.slice(Math.max(0,at-90),at).split(/\b(?:pero|sino|ahora|prefiero|mejor)\b/).pop();
  return !/\b(?:no|sin|excepto|evita|descarta|fuera de)\b/.test(prefix);
}
function distance(a, b) {
  if (!validPosition(a) || !validPosition(b)) return null;
  const rad = n => n * Math.PI / 180;
  const term = Math.sin(rad(Number(a.latitud) - Number(b.latitud))/2)**2 + Math.cos(rad(Number(a.latitud))) * Math.cos(rad(Number(b.latitud))) * Math.sin(rad(Number(a.longitud) - Number(b.longitud))/2)**2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, term)));
}
const excludesPhrase=(text,term)=>{
 const words=text.split(' '),phrase=normalize(term).split(' ');
 return words.some((_,i)=>phrase.every((word,j)=>words[i+j]===word||words[i+j]===word+'s'||word===words[i+j]+'s'));
};
export function knownEntryPrice(row, type) {
  if (row.gratis === true) return 0;
  // Imported Google price levels and menu means are not an entry/meal price.
  if (type === 'comercio' || row.gratis === false && Number(row.precioEntrada ?? row.costo) === 0) return null;
  const raw = type === 'evento' ? row.costo : row.precioEntrada;
  if (raw == null || String(raw).trim() === '') return null;
  if (!/^\$?\s*\d+(?:\.\d{1,2})?$/.test(String(raw).trim())) return null;
  const number = Number(String(raw).replace('$','').trim());
  return number > 0 ? number : null;
}
export function indoorEvidence(row) {
  const text = normalize([row.descripcion, ...(row.amenidades || [])].join(' '));
  if (/\b(?:sin|no tiene|no hay|no cuenta con) (?:area |espacio )?(?:interior|cubiert[oa]|techo)\b|\bal aire libre\b/.test(text)) return false;
  return /\b(?:bajo techo|area interior|espacio interior|salon interior|espacio cubierto|area cubierta)\b/.test(text) ? true : null;
}
export function outdoorEvidence(row) {
 const text=normalize([row.descripcion,...(row.amenidades||[])].join(' '));
 if(/\b(?:sin|no tiene|no hay|no cuenta con) (?:area |espacio )?exterior\b/.test(text))return false;
 return /\b(?:al aire libre|area exterior|espacio exterior)\b/.test(text)?true:null;
}
export function searchCandidates(rows, type, c, { origin = null, now = new Date(), question = '', hours = [] } = {}) {
  const clock = prClock(now), reasons = new Set(), all = [];
  const terms = normalize(question).split(' ').filter(t => t.length > 3 && !['quiero','puedo','hacer','para','como','donde','mejor','opciones','lugar','comer','ponce','hoy','manana'].includes(t));
  for (const row of rows) {
    if (row.activo === false || row.cerradoTemporalmente === true) continue;
    const text = normalize([row.nombre,row.descripcion,...(row.amenidades||[]),...(row.experience?.tipos_cocina||[])].join(' '));
    if ((c.excluir_terminos || []).some(t => excludesPhrase(text,t))) continue;
    const indoor = indoorEvidence(row), outdoor=outdoorEvidence(row), price = knownEntryPrice(row,type);
    if (c.ambiente === 'interior' && indoor !== true || c.ambiente === 'exterior' && outdoor !== true) { reasons.add('ambiente'); continue; }
    if (c.solo_gratis && price !== 0) { reasons.add('precio'); continue; }
    if (c.presupuesto_max !== null) {
      // Different child tariffs and fees prevent a reliable group total. Only
      // confirmed free entry can satisfy a total budget without a tariff table.
      if (c.presupuesto_base === 'total' && price !== 0 || price === null || price > c.presupuesto_max) { reasons.add('presupuesto'); continue; }
    }
    const date = c.abierto_ahora ? clock.date : c.fecha_visita, time = c.abierto_ahora ? clock.time : c.hora_visita;
    let schedule = null;
    if (c.abierto_ahora || date && time) {
      schedule = row.abiertoSiempre === true ? true : type === 'comercio' ? regularHoursState(hours.filter(h => h.idComercio === row.id),date,time) : null;
      if (schedule !== true) { reasons.add('horario'); continue; }
    }
    const km = distance(origin,row);
    if (c.cerca_de_mi && (km === null || km > (c.radio_km ?? 15))) { reasons.add('distancia'); continue; }
    const relevance = terms.reduce((sum,t)=>sum+(text.includes(t)?1:0),0);
    const quality = Number(!!row.descripcion)+Number(validPosition(row))+Number(price!==null)+Number(indoor!==null);
    const consulted=Date.parse(String(row.fecha_consulta||'')+'T12:00:00Z');
    const age=(now.getTime()-consulted)/86400000;
    const freshness=Number.isFinite(age)&&age>=0?Math.max(0,1-age/365):0;
    const economical = c.presupuesto_preferencia === 'economico' && price !== null ? 5/(1+price) : 0;
    all.push({...row,distancia_referencia:(c.cerca_de_mi||row.distancia_km==null)&&validPosition(origin)?(origin.nombre?'el centro de '+origin.nombre:'tu ubicación'):row.distancia_referencia,distancia_km:c.cerca_de_mi?km:row.distancia_km??km,fe_relevance:relevance,fe_score:relevance*10+quality+economical+freshness,fe_evidence:{precio_entrada:price,interior:indoor,horario_regular:schedule}});
  }
  all.sort((a,b)=>(c.cerca_de_mi?(b.fe_relevance-a.fe_relevance || (a.distancia_km ?? Infinity)-(b.distancia_km ?? Infinity)):0) || b.fe_score-a.fe_score || (a.distancia_km ?? Infinity)-(b.distancia_km ?? Infinity) || String(a.id).localeCompare(String(b.id)));
  return { rows: all, reasons:[...reasons] };
}
export function searchLimitations(c, reasons = []) {
  const notes=[];
  if (reasons.includes('ambiente')) notes.push('Faltan datos que confirmen el ambiente solicitado para algunas opciones.');
  if (c.presupuesto_max !== null) notes.push(c.presupuesto_base === 'total' ? 'Sin tarifas completas del grupo, solo puedo confirmar el presupuesto total cuando la entrada está registrada como gratis; consumos y cargos adicionales quedan por confirmar.' : 'Los importes confirmados son de entrada; no incluyen consumos ni cargos adicionales. La media de un menú no confirma gasto por persona.');
  if (c.ambiente && c.ambiente !== 'indiferente' && !reasons.includes('ambiente')) notes.push('Solo incluí opciones con evidencia del ambiente solicitado.');
  if (c.solo_gratis || reasons.includes('precio')) notes.push('Gratis requiere confirmación explícita de entrada sin costo.');
  if (c.abierto_ahora || c.fecha_visita && c.hora_visita) notes.push('El horario regular es una referencia; no confirma apertura excepcional, feriados ni disponibilidad.');
  if (c.cerca_de_mi) notes.push('Las distancias son en línea recta, no distancias de ruta ni tiempos de viaje.');
  return notes;
}
