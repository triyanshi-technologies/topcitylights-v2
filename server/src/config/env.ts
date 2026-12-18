import { z } from 'zod';

const optional = z.string().trim().min(1).optional();

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    /** Runtime connection (Supabase: the pooler URL is fine). */
    DATABASE_URL: z.url(),
    /** Public URL of this API, for the Google callback. */
    APP_URL: z.url(),
    /** The web app's origin: CORS, CSRF and the links in emails. */
    WEB_ORIGIN: z.url(),
    /** AES-256-GCM key material for TOTP secrets: a random string of at least 32 characters. */
    ENCRYPTION_KEY: z.string().min(32, 'ENCRYPTION_KEY must be at least 32 characters'),
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    /** Unset: mail is written to the log (dev). */
    SMTP_HOST: optional,
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: optional,
    SMTP_PASS: optional,
    MAIL_FROM: z.string().default('TopCity CRM <no-reply@localhost>'),
  })
  .refine((e) => !e.GOOGLE_CLIENT_ID || e.GOOGLE_CLIENT_SECRET, {
    path: ['GOOGLE_CLIENT_SECRET'],
    message: 'GOOGLE_CLIENT_SECRET is required when GOOGLE_CLIENT_ID is set',
  });

export type Env = z.infer<typeof envSchema>;

/** For `ConfigModule.forRoot({ validate })`: throws a readable error naming each bad variable. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment:\n${lines.join('\n')}`);
  }
  return result.data;
}
