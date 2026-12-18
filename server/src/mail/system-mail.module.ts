import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LogMailTransport, MailModule, ResendTransport } from '@nestjs/mail';
import type { Env } from '../config/env.js';
import { SystemMail } from './system-mail.service.js';

@Module({
  imports: [
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const apiKey = config.get('RESEND_API_KEY', { infer: true });
        return {
          // Must be on a domain verified in Resend, or Resend answers 403.
          from: config.get('MAIL_FROM', { infer: true }),
          // Retries 429/5xx with backoff; idempotency keys (SystemMail) stop a retry from sending twice.
          retry: 3,
          // No key (dev, tests): mails are written to the log, links included.
          transport: apiKey
            ? new ResendTransport({ apiKey })
            : new LogMailTransport(),
        };
      },
    }),
  ],
  providers: [SystemMail],
  exports: [SystemMail],
})
export class SystemMailModule {}
