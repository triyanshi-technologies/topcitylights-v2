import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { UsersRepository } from '../users/users.repository.js';
import type { AuthUser } from './auth-user.js';

@Injectable()
export class CredentialsService {
  constructor(
    private readonly users: UsersRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  /**
   * The user, or null for a wrong email or password. The hash is always checked
   * (a dummy one when there is no account), so timing doesn't reveal registered emails.
   */
  async verify(email: string, password: string): Promise<AuthUser | null> {
    const found = await this.users.findCredentials(email);
    const valid = await this.hasher.verify(
      password,
      found?.passwordHash ?? undefined,
    );
    if (!valid || !found?.passwordHash) return null;
    if (this.hasher.needsRehash(found.passwordHash)) {
      await this.users.updatePasswordHash(
        found.user.id,
        await this.hasher.hash(password),
      );
    }
    return found.user;
  }
}
