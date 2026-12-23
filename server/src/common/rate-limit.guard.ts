import {
  type CanActivate,
  type ExecutionContext,
  HttpException,
  Injectable,
} from '@nestjs/common';
import type { Request, Response } from 'express';

const WINDOW_MS = 60_000;
const LIMIT = 10;

/** IPv6 counts per /64, which one customer usually holds whole. IPv4 (mapped ones too) counts per address. */
export function ipKey(ip = ''): string {
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4 || !ip.includes(':')) return v4 ?? ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const zeros = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array<string>(Math.max(0, zeros)).fill('0'), ...right]
    .slice(0, 4)
    .map((part) => parseInt(part, 16).toString(16))
    .join(':');
}

/**
 * At most 10 requests a minute to one route, per IP and per email in the body.
 * Replaces @nestjs/throttler: it is CommonJS and require()s NestJS 12 (ESM only), which Vercel's loader refuses.
 * Known limit: in-memory counters, per instance; move to a shared store if several instances must count together.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  /** Times of the accepted requests of the last minute, by key. */
  private readonly hits = new Map<string, number[]>();
  private sweptAt = 0;

  canActivate(context: ExecutionContext): boolean {
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const route = `${context.getClass().name}.${context.getHandler().name}`;
    const email = (req.body as { email?: unknown } | undefined)?.email;
    const keys = [`${route} ip:${ipKey(req.ip)}`];
    if (typeof email === 'string')
      keys.push(`${route} email:${email.trim().toLowerCase()}`);

    const now = Date.now();
    this.sweep(now);
    for (const key of keys) {
      const recent = this.recent(key, now);
      if (recent.length >= LIMIT) {
        const seconds = Math.ceil((recent[0]! + WINDOW_MS - now) / 1000);
        http.getResponse<Response>().setHeader('Retry-After', seconds);
        throw new HttpException(
          'Too many requests. Try again in a minute.',
          429,
        );
      }
      this.hits.set(key, [...recent, now]);
    }
    return true;
  }

  private recent(key: string, now: number) {
    return (this.hits.get(key) ?? []).filter((at) => at > now - WINDOW_MS);
  }

  /** Once a minute: forgets keys without recent requests, so the map can't grow forever. */
  private sweep(now: number) {
    if (now - this.sweptAt < WINDOW_MS) return;
    this.sweptAt = now;
    for (const key of this.hits.keys())
      if (!this.recent(key, now).length) this.hits.delete(key);
  }
}
