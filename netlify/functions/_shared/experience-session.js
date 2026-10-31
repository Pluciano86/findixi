import { createHmac, timingSafeEqual } from 'node:crypto';

// Ephemeral, user-bound context. No database write and no model-side storage.
// The service credential is used only to derive a separate signing key.
const lifetime = 2 * 60 * 60 * 1000;
const sign = (value, secret) => createHmac('sha256', secret).update('findixi-fe-session-v1\0' + value).digest('base64url');
export function sealSession(state, userId, secret, now = Date.now()) {
  const value = Buffer.from(JSON.stringify({ v: 1, userId, expires: now + lifetime, state })).toString('base64url');
  if (value.length > 22000) throw new Error('session_too_large');
  return value + '.' + sign(value, secret);
}
export function openSession(token, userId, secret, now = Date.now()) {
  if (token == null) return null;
  if (typeof token !== 'string' || token.length > 22100) throw new Error('invalid_session');
  const parts = token.split('.');
  if (parts.length !== 2) throw new Error('invalid_session');
  const expected = Buffer.from(sign(parts[0], secret));
  const supplied = Buffer.from(parts[1]);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) throw new Error('invalid_session');
  let payload;
  try { payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString()); } catch { throw new Error('invalid_session'); }
  if (payload.v !== 1 || payload.userId !== userId || !Number.isFinite(payload.expires) || payload.expires <= now || payload.expires > now + lifetime || !payload.state || typeof payload.state !== 'object') throw new Error('invalid_session');
  return payload.state;
}
