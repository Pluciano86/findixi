// Signed (not encrypted) conversation state kept by the client between turns.
// Anonymous conversations can be continued after the person logs in.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const LIFETIME_MS = 2 * 60 * 60 * 1000;
const MAX_LENGTH = 24000;

const sign = (value, secret) => createHmac('sha256', secret).update('findixi-fe-v2\0' + value).digest('base64url');

export function sessionSecret(env) {
  const own = env('FE_SESSION_SECRET');
  if (own && own.length >= 32) return own;
  const service = env('SUPABASE_SERVICE_ROLE_KEY');
  // Derive a separate key so the service credential itself never signs tokens.
  return service ? createHmac('sha256', service).update('fe-session-signing-key').digest('hex') : null;
}

export function newAnonId() { return 'anon:' + randomUUID(); }

export function seal(state, uid, secret, now = Date.now()) {
  const copy = structuredClone(state);
  const encode = () => Buffer.from(JSON.stringify({ v: 2, uid, exp: now + LIFETIME_MS, state: copy })).toString('base64url');
  let value = encode();
  while (value.length > MAX_LENGTH && copy.history?.length > 1) { copy.history.shift(); value = encode(); }
  while (value.length > MAX_LENGTH && copy.known?.length) { copy.known.shift(); value = encode(); }
  return value + '.' + sign(value, secret);
}

// Returns { uid, state } or null when the token is missing, expired or tampered.
export function open(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || !token || token.length > MAX_LENGTH + 100) return null;
  const [value, signature, extra] = token.split('.');
  if (!value || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(value, secret));
  const supplied = Buffer.from(signature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const payload = JSON.parse(Buffer.from(value, 'base64url').toString());
    if (payload.v !== 2 || typeof payload.uid !== 'string' || !(payload.exp > now) || payload.exp > now + LIFETIME_MS) return null;
    return { uid: payload.uid, state: payload.state || {} };
  } catch { return null; }
}
