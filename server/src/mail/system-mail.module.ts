import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { LogMailTransport, MailModule, SmtpTransport } from '@nestjs/mail';
import type { Env } from '../config/env.js';
import { SystemMail } from './system-mail.service.js';

@Module({
  imports: [
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const host = config.get('SMTP_HOST', { infer: true });
        const user = config.get('SMTP_USER', { infer: true });
        return {
          from: config.get('MAIL_FROM', { infer: true }),
          // No SMTP configured (dev): mails are written to the log instead.
          transport: host
            ? new SmtpTransport({
                host,
                port: config.get('SMTP_PORT', { infer: true }),
                auth: user ? { user, pass: config.get('SMTP_PASS', { infer: true }) ?? '' } : undefined,
              })
            : new LogMailTransport(),
        };
      },
    }),
  ],
  providers: [SystemMail],
  exports: [SystemMail],
})
export class SystemMailModule {}
