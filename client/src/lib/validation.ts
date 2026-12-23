import type { ParseKeys, TFunction } from 'i18next'
import { z } from 'zod'

/*
 * Messages are i18n keys, translated when shown (see fieldError), so a language switch
 * re-translates errors already on screen.
 */

export const emailField = z.string().trim().min(1, 'validation.emailRequired').pipe(z.email('validation.email'))

/** Same rules as the server's newPassword: 8-128 characters. */
export const newPasswordSchema = z
  .object({
    password: z.string().min(8, 'validation.passwordMin').max(128, 'validation.passwordMax'),
    confirm: z.string(),
  })
  .refine((d) => d.password === d.confirm, { path: ['confirm'], message: 'validation.passwordMismatch' })

export function fieldError(t: TFunction, error?: { message?: string }) {
  return error?.message ? t(error.message as ParseKeys) : undefined
}
