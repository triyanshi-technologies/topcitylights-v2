import { describe, expect, it } from 'vitest';
import { validateEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  ENCRYPTION_KEY: 'x'.repeat(32),
  APP_URL: 'http://localhost:3000',
  WEB_ORIGIN: 'http://localhost:5173',
};

describe('validateEnv', () => {
  it('parses a valid env and applies defaults', () => {
    const env = validateEnv(base);
    expect(env.PORT).toBe(3000);
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
  });

  it('rejects a missing DATABASE_URL', () => {
    const { DATABASE_URL: _, ...rest } = base;
    expect(() => validateEnv(rest)).toThrow(/DATABASE_URL/);
  });

  it('rejects an ENCRYPTION_KEY shorter than 32 chars', () => {
    expect(() => validateEnv({ ...base, ENCRYPTION_KEY: 'short' })).toThrow(/ENCRYPTION_KEY/);
  });

  it('requires a Resend key in production, and checks its format', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(/RESEND_API_KEY/);
    expect(() => validateEnv({ ...base, RESEND_API_KEY: 'sk_x' })).toThrow(/re_/);
    expect(validateEnv({ ...base, NODE_ENV: 'production', RESEND_API_KEY: 're_123' }).RESEND_API_KEY).toBe('re_123');
  });

  it('requires the Google secret when the Google client id is set', () => {
    expect(() => validateEnv({ ...base, GOOGLE_CLIENT_ID: 'id' })).toThrow(/GOOGLE_CLIENT_SECRET/);
  });

  it('MAIL_FROM drops pasted quotes and names a bad value', () => {
    const from = (MAIL_FROM: string) => validateEnv({ ...base, MAIL_FROM }).MAIL_FROM;
    expect(from('"TopCity CRM <a@b.com>"')).toBe('TopCity CRM <a@b.com>');
    expect(from('"TopCity, CRM" <a@b.com>')).toBe('"TopCity, CRM" <a@b.com>');
    expect(from('a@b.com')).toBe('a@b.com');
    for (const bad of ['', 'TopCity CRM <a@b.com', 'MAIL_FROM="TopCity CRM <a@b.com>"', 'a@b.com, c@d.com']) {
      expect(() => from(bad)).toThrow(/MAIL_FROM: must look like/);
    }
  });

  it('GEOIP_ENABLED defaults to true and parses "false"', () => {
    expect(validateEnv(base).GEOIP_ENABLED).toBe(true);
    expect(validateEnv({ ...base, GEOIP_ENABLED: 'false' }).GEOIP_ENABLED).toBe(false);
  });
});
