import { Module } from '@nestjs/common';
import { AccountModule } from '../account/account.module.js';
import { AuditModule } from '../audit/audit.module.js';
import { SystemMailModule } from '../mail/system-mail.module.js';
import { UsersRepository } from '../users/users.repository.js';
import { AuthController } from './auth.controller.js';
import { PrismaAuthStore } from './auth-store.js';
import { CredentialsService } from './credentials.service.js';
import { GoogleResolver } from './google.resolver.js';
import { InvitesService } from './invites.service.js';
import { MeController } from './me.controller.js';
import { ResetHandler } from './password-reset.handler.js';
import { SessionAuth } from './session-auth.provider.js';

@Module({
  imports: [AuditModule, AccountModule, SystemMailModule],
  controllers: [AuthController, MeController],
  providers: [
    PrismaAuthStore,
    UsersRepository,
    SessionAuth,
    CredentialsService,
    ResetHandler,
    GoogleResolver,
    InvitesService,
  ],
  exports: [UsersRepository, InvitesService],
})
export class AuthModule {}
