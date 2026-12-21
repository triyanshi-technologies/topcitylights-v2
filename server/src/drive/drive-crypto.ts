import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

/** A separate 256-bit key per use, derived from ENCRYPTION_KEY, so the TOTP keys are never reused here. */
const derive = (secret: string, info: string) =>
  Buffer.from(hkdfSync('sha256', secret, '', info, 32));

/** AES-256-GCM: `v1.<iv>.<tag>.<ciphertext>`, base64url. */
export function seal(secret: string, plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', derive(secret, 'drive-token'), iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return ['v1', ...[iv, c.getAuthTag(), body].map((b) => b.toString('base64url'))].join('.');
}

/** Throws when the value was tampered with or sealed with another key. */
export function unseal(secret: string, sealed: string): string {
  const [v, iv, tag, body] = sealed.split('.');
  if (v !== 'v1' || !iv || !tag || body === undefined) throw new Error('Not a sealed value');
  const d = createDecipheriv('aes-256-gcm', derive(secret, 'drive-token'), Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(body, 'base64url')), d.final()]).toString('utf8');
}

const mac = (secret: string, userId: string, exp: number) =>
  createHmac('sha256', derive(secret, 'drive-oauth-state')).update(`${userId}.${exp}`).digest('base64url');

/** The OAuth `state`: binds the callback to the admin who started it, for 10 minutes. */
export function signState(secret: string, userId: string, now = Date.now()): string {
  const exp = now + 10 * 60_000;
  return `${exp}.${mac(secret, userId, exp)}`;
}

export function verifyState(secret: string, state: string, userId: string, now = Date.now()): boolean {
  const [expText, sig] = state.split('.');
  const exp = Number(expText);
  if (!sig || !Number.isSafeInteger(exp) || exp < now) return false;
  const want = Buffer.from(mac(secret, userId, exp));
  const got = Buffer.from(sig);
  return got.length === want.length && timingSafeEqual(got, want);
}
