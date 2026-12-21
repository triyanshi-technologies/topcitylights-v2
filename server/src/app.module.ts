import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthenticationModule, google } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { AccountModule } from './account/account.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ApiResponseInterceptor } from './common/api-response.js';
import { HttpErrorFilter } from './common/http-error.filter.js';
import { validateEnv, type Env } from './config/env.js';
import { CustomersModule } from './customers/customers.module.js';
import { DepartmentsModule } from './departments/departments.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ProductsModule } from './products/products.module.js';
import { RbacModule } from './rbac/rbac.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      // Tests set exactly the env they need; never pick up a developer's real keys from .env.
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
    // Authentication before authorization: its guard sets the user that authorization reads.
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const web = config.get('WEB_ORIGIN', { infer: true });
        const googleId = config.get('GOOGLE_CLIENT_ID', { infer: true });
        return {
          session: {
            idleTtl: '30m',
            absoluteTtl: '7d',
            trustedOrigins: [web],
            metadata: (req) => ({
              ip: req.ip,
              userAgent: String(req.headers['user-agent'] ?? '').slice(0, 512),
            }),
          },
          passwordReset: { url: `${web}/reset-password`, ttl: '1h' },
          mfa: {
            encryption: {
              keys: [config.get('ENCRYPTION_KEY', { infer: true })],
            },
            issuer: 'TopCity CRM',
          },
          ...(googleId && {
            oidc: {
              callbackUrl: `${config.get('APP_URL', { infer: true })}/auth/oidc/:provider/callback`,
              providers: {
                google: google({
                  clientId: googleId,
                  clientSecret: config.get('GOOGLE_CLIENT_SECRET', {
                    infer: true,
                  })!,
                }),
              },
              redirectAfterLogin: `${web}/`,
            },
          }),
        };
      },
    }),
    AuthorizationModule.forRoot(),
    ScheduleModule.forRoot(),
    // Only applied where ThrottlerGuard is used (the auth routes).
    // ponytail: in-memory counters, per instance; move to Redis storage when running more than one API instance.
    ThrottlerModule.forRoot({
      errorMessage: 'Too many requests. Try again in a minute.',
      throttlers: [
        { name: 'ip', ttl: 60_000, limit: 10 },
        {
          name: 'email',
          ttl: 60_000,
          limit: 10,
          getTracker: (req) =>
            typeof req.body?.email === 'string'
              ? `email:${req.body.email.trim().toLowerCase()}`
              : req.ip,
        },
      ],
    }),
    PrismaModule,
    AuditModule,
    AuthModule,
    RbacModule,
    DepartmentsModule,
    UsersModule,
    SettingsModule,
    AccountModule,
    CustomersModule,
    ProductsModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: HttpErrorFilter },
    { provide: APP_INTERCEPTOR, useClass: ApiResponseInterceptor },
  ],
})
export class AppModule {}
