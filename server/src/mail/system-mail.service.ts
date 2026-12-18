import { Injectable } from '@nestjs/common';
import { html, Mailer } from '@nestjs/mail';
import { createHash } from 'node:crypto';

const fmt = (d: Date) => d.toUTCString();
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * Mail the system sends on its own behalf (via Resend): invites and password resets.
 * Each send carries an idempotency key `<event>/<id>` (Resend keeps it 24h), so a
 * retried request never delivers the same link twice.
 */
@Injectable()
export class SystemMail {
  constructor(private readonly mailer: Mailer) {}

  /** `inviteId` is the stored token hash: one key per invite link. */
  async invite(
    to: { email: string; name: string },
    url: string,
    expiresAt: Date,
    inviteId: string,
    invitedBy?: string,
  ) {
    const by = invitedBy ?? 'An administrator';
    await this.mailer.send({
      to: { name: to.name, address: to.email },
      subject: "You're invited to TopCity CRM",
      text: `Hi ${to.name},\n\n${by} invited you to TopCity CRM.\nSet your password here: ${url}\nOr sign in with Google using this email address.\n\nThe link expires ${fmt(expiresAt)}.`,
      html: html`<p>Hi ${to.name},</p>
        <p>${by} invited you to TopCity CRM.</p>
        <p>
          <a href="${url}">Set your password</a>, or sign in with Google using
          this email address.
        </p>
        <p>The link expires ${fmt(expiresAt)}.</p>`,
      idempotencyKey: `user-invite/${inviteId}`,
    });
  }

  async passwordReset(to: string, url: string, expiresAt: Date) {
    await this.mailer.send({
      to,
      subject: 'Reset your TopCity CRM password',
      text: `Reset your password here: ${url}\n\nThe link expires ${fmt(expiresAt)}. If you didn't ask for this, ignore this email.`,
      html: html`<p><a href="${url}">Reset your password</a>.</p>
        <p>
          The link expires ${fmt(expiresAt)}. If you didn't ask for this, ignore
          this email.
        </p>`,
      // The URL holds the one-time token, so its hash identifies this link without exposing it.
      idempotencyKey: `password-reset/${sha256(url)}`,
    });
  }
}
