import { z } from 'zod';

/** Emails are compared and stored trimmed and lowercased. */
export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

/** Rules for new passwords only (sign-in accepts whatever was valid when it was set). */
export const newPassword = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128);

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(4096),
});
export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(4096),
  newPassword,
});
export const forgotSchema = z.object({ email });
export const resetSchema = z.object({
  token: z.string().min(10).max(200),
  password: newPassword,
});
export const acceptInviteSchema = resetSchema;
export const mfaCodeSchema = z.object({
  code: z.string().trim().min(6).max(64),
});
export const mfaVerifySchema = z.union([
  z.object({ code: z.string().trim().min(6).max(10) }),
  z.object({ recoveryCode: z.string().trim().min(6).max(64) }),
]);
