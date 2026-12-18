import { BadRequestException, Logger, UnauthorizedException, type ArgumentsHost } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCode } from './errors.js';
import { HttpErrorFilter, pgCode } from './http-error.filter.js';
import { RequestContext } from './request-context.js';

function run(exception: unknown) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const host = { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost;
  RequestContext.run({ requestId: 'r1' }, () => new HttpErrorFilter().catch(exception, host));
  return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
}

describe('pgCode', () => {
  it('maps Prisma P2002 / P2003', () => {
    expect(pgCode({ code: 'P2002' })).toBe('23505');
    expect(pgCode({ code: 'P2003' })).toBe('23503');
  });
  it('reads a driver code through cause', () => expect(pgCode(new Error('x', { cause: { code: '23503' } }))).toBe('23503'));
  it('ignores other Prisma codes', () => expect(pgCode({ code: 'P2025' })).toBeUndefined());
});

describe('HttpErrorFilter', () => {
  it('shapes a plain HttpException with a status-derived code', () => {
    expect(run(new BadRequestException('bad'))).toEqual({
      status: 400,
      body: { success: false, statusCode: 400, errorCode: 'BAD_REQUEST', message: 'bad', requestId: 'r1' },
    });
  });

  it('keeps a domain code and details', () => {
    const { status, body } = run(new AppError(409, ErrorCode.ROLE_IN_USE, 'in use', [{ field: 'x', message: 'y' }]));
    expect(status).toBe(409);
    expect(body).toMatchObject({ success: false, errorCode: 'ROLE_IN_USE', details: [{ field: 'x', message: 'y' }] });
  });

  it("normalizes a library's code", () => {
    const { body } = run(new UnauthorizedException({ message: 'Unauthorized', errorCode: 'missing_credentials' }));
    expect(body.errorCode).toBe('MISSING_CREDENTIALS');
  });

  it('answers unique and FK violations with 409', () => {
    expect(run({ code: 'P2002' }).body).toMatchObject({ statusCode: 409, errorCode: 'ALREADY_EXISTS' });
    expect(run({ code: 'P2003' }).body).toMatchObject({ statusCode: 409, errorCode: 'IN_USE' });
  });

  it('hides unknown errors behind a 500', () => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    expect(run(new Error('db password is hunter2'))).toEqual({
      status: 500,
      body: { success: false, statusCode: 500, errorCode: 'INTERNAL_ERROR', message: 'Internal server error', requestId: 'r1' },
    });
  });
});
