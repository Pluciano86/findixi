// Puerto Rico regular-hours evidence shared by the browser and search server.
const minutes = v => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v) ? Number(v.slice(0,2))*60+Number(v.slice(3,5)) : null;
export function regularHoursState(rows, date, time) {
  if (!(typeof date==='string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date) || !date || minutes(time) === null) return null;
  const day = new Date(date+'T12:00:00Z').getUTCDay(), at = minutes(time);
  const today = rows.filter(h => Number(h.diaSemana) === day);
  const yesterday = rows.filter(h => Number(h.diaSemana) === (day+6)%7);
  const valid = h => h.cerrado === false && minutes(h.apertura) !== null && minutes(h.cierre) !== null && minutes(h.apertura) !== minutes(h.cierre);
  // A crossing-midnight shift belongs to its starting day, never tomorrow morning.
  if (today.some(h => valid(h) && (minutes(h.apertura) < minutes(h.cierre) ? at >= minutes(h.apertura) && at < minutes(h.cierre) : at >= minutes(h.apertura)))) return true;
  if (yesterday.some(h => valid(h) && minutes(h.apertura) > minutes(h.cierre) && at < minutes(h.cierre))) return true;
  if (today.length && today.every(h => h.cerrado === true || valid(h)) && (yesterday.some(valid) || yesterday.some(h => h.cerrado === true))) return false;
  return null;
}
export function prClock(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone:'America/Puerto_Rico',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23' }).formatToParts(now).map(p=>[p.type,p.value]));
  return { date:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}` };
}
