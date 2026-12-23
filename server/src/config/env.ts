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
    /**
     * Google sign-in and the product-image Drive. Authorised redirect URIs on the OAuth client:
     * {APP_URL}/auth/oidc/google/callback and {APP_URL}/settings/drive/callback.
     */
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    /** Resend API key (re_...). Unset: mail is written to the log instead (dev). */
    RESEND_API_KEY: z.string().startsWith('re_', 'RESEND_API_KEY must start with re_').optional(),
    /** Must be on a domain verified in Resend. */
    MAIL_FROM: z
      .string()
      // Hosting dashboards keep the quotes a .env file drops.
      .transform((v) => v.trim().replace(/^(["'])(.*)\1$/, '$2').trim())
      .pipe(
        z.string().regex(/^(?:[^<>]*<[^\s<>@]+@[^\s<>@]+>|[^\s<>@,;]+@[^\s<>@,;]+)$/, {
          error: (i) => `must look like: TopCity CRM <no-reply@example.com> (got: ${String(i.input)})`,
        }),
      )
      .default('TopCity CRM <no-reply@topcity.com>'),
    /** IP → country lookups (api.country.is) for login history. "false" turns them off. */
    GEOIP_ENABLED: z.stringbool().default(true),
  })
  .refine((e) => !e.GOOGLE_CLIENT_ID || e.GOOGLE_CLIENT_SECRET, {
    path: ['GOOGLE_CLIENT_SECRET'],
    message: 'GOOGLE_CLIENT_SECRET is required when GOOGLE_CLIENT_ID is set',
  })
  .refine((e) => e.NODE_ENV !== 'production' || e.RESEND_API_KEY, {
    path: ['RESEND_API_KEY'],
    message: 'RESEND_API_KEY is required in production (invites and password resets are emailed)',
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
