import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface RequestMeta {
  requestId: string;
  ip?: string;
  userAgent?: string;
  /** Actor for public routes that act for a known user before sign-in (invite accept). */
  actorId?: string;
}

const storage = new AsyncLocalStorage<RequestMeta>();

/** Metadata of the HTTP request being handled; `undefined` outside one (jobs, scripts). */
export const RequestContext = {
  get: (): RequestMeta | undefined => storage.getStore(),
  run: <T>(meta: RequestMeta, fn: () => T): T => storage.run(meta, fn),
  /** Attributes this request's writes to `actorId` when nobody is signed in. */
  setActor(actorId: string) {
    const meta = storage.getStore();
    if (meta) meta.actorId = actorId;
  },
};

const SAFE_ID = /^[\w.-]{1,128}$/;

/** First middleware: every response, refused ones included, carries X-Request-Id. */
export function requestContextMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header('x-request-id');
  const requestId = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', requestId);
  storage.run({ requestId, ip: req.ip, userAgent: req.header('user-agent')?.slice(0, 512) }, next);
}
