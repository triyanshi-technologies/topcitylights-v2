import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  PasswordResetHandler,
  type PasswordResetLink,
} from '@nestjs/authentication';
import { SystemMail } from '../mail/system-mail.service.js';
import { UsersRepository } from '../users/users.repository.js';

/** Plugs our users and mailer into @nestjs/authentication's PasswordResetService. */
@Injectable()
export class ResetHandler extends PasswordResetHandler {
  constructor(
    registry: AuthenticationRegistry,
    private readonly users: UsersRepository,
    private readonly mail: SystemMail,
  ) {
    super();
    registry.registerHandler('passwordReset', this);
  }

  findUser(email: string) {
    return this.users.findForReset(email);
  }

  send(link: PasswordResetLink) {
    return this.mail.passwordReset(link.email, link.url, link.expiresAt);
  }

  updatePassword(userId: string, passwordHash: string) {
    return this.users.setPassword(userId, passwordHash);
  }
}
