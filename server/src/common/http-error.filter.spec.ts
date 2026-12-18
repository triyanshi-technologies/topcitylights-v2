import { BadRequestException, type ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { HttpErrorFilter, pgCode } from './http-error.filter.js';
import { RequestContext } from './request-context.js';

function host() {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const h = { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost;
  return { res, h };
}

describe('pgCode', () => {
  it('maps Prisma P2002 to 23505', () => expect(pgCode({ code: 'P2002' })).toBe('23505'));
  it('reads a driver code through cause', () => expect(pgCode(new Error('x', { cause: { code: '23503' } }))).toBe('23503'));
  it('ignores other Prisma codes', () => expect(pgCode({ code: 'P2025' })).toBeUndefined());
});

describe('HttpErrorFilter', () => {
  it('shapes an HttpException with the request id', () => {
    const { res, h } = host();
    RequestContext.run({ requestId: 'r1' }, () => new HttpErrorFilter().catch(new BadRequestException('bad'), h));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({ statusCode: 400, message: 'bad', errorCode: 'Bad Request', requestId: 'r1' });
  });

  it('answers a unique violation with 409', () => {
    const { res, h } = host();
    new HttpErrorFilter().catch({ code: 'P2002' }, h);
    expect(res.status).toHaveBeenCalledWith(409);
  });
});
