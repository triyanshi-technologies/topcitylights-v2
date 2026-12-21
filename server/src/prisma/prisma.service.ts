import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationContext } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { RequestContext } from '../common/request-context.js';
import type { Env } from '../config/env.js';

const WRITES = new Set([
  'create',
  'createMany',
  'createManyAndReturn',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'upsert',
  'delete',
  'deleteMany',
]);

/** What the audit trigger reads: who and which request. Empty strings mean "not set". */
export function auditSettings(actorId: string | undefined): Prisma.Sql {
  const meta = RequestContext.get();
  return Prisma.sql`SELECT
    set_config('app.actor_id',   ${actorId ?? meta?.actorId ?? ''}, true),
    set_config('app.request_id', ${meta?.requestId ?? ''}, true),
    set_config('app.ip',         ${meta?.ip ?? ''}, true),
    set_config('app.user_agent', ${meta?.userAgent ?? ''}, true)`;
}

function extend(base: PrismaClient, actor: () => string | undefined) {
  return base.$extends({
    query: {
      $allModels: {
        async $allOperations({ operation, args, query }) {
          if (!WRITES.has(operation)) return query(args);
          // Same transaction as the write, so the audit trigger sees the actor.
          const [, result] = await base.$transaction([
            base.$queryRaw(auditSettings(actor())),
            query(args),
          ]);
          return result;
        },
      },
    },
  });
}

export type Db = ReturnType<typeof extend>;
export type Tx = Prisma.TransactionClient;

/** One client per process. Use `db` for queries and `tx()` for multi-statement transactions. */
@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly base: PrismaClient;
  readonly db: Db;

  constructor(
    config: ConfigService<Env, true>,
    private readonly auth: AuthenticationContext,
  ) {
    this.base = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: config.get('DATABASE_URL', { infer: true }),
      }),
      // Prisma's defaults (2s to get a connection, 5s per transaction) are too tight for a remote
      // database: a cold TLS connection to Supabase measured ~2.0s and each query ~280ms.
      // Every write is a transaction (see extend()), so a too-short maxWait fails plain writes with P2028.
      transactionOptions: { maxWait: 10_000, timeout: 15_000 },
    });
    this.db = extend(this.base, () => this.actorId());
  }

  /** Interactive transaction with the audit settings applied first. Pass `timeout` for long ones (imports). */
  tx<T>(
    fn: (tx: Tx) => Promise<T>,
    options?: { timeout?: number },
  ): Promise<T> {
    return this.base.$transaction(async (tx) => {
      await tx.$queryRaw(auditSettings(this.actorId()));
      return fn(tx);
    }, options);
  }

  private actorId(): string | undefined {
    return (this.auth.user as { id?: string } | null)?.id;
  }

  async onModuleDestroy() {
    await this.base.$disconnect();
  }
}
