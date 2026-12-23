import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of } from 'rxjs';
import { describe, expect, it } from 'vitest';
import {
  ApiResponseInterceptor,
  createValidationPipe,
  Page,
  RawResponse,
} from './api-response.js';
import { RequestContext } from './request-context.js';

function ctx(statusCode: number, handler: () => void = () => {}) {
  return {
    getType: () => 'http',
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getResponse: () => ({ statusCode }) }),
  } as unknown as ExecutionContext;
}
const call = (value: unknown, context: ExecutionContext) =>
  RequestContext.run({ requestId: 'r1' }, () =>
    firstValueFrom(
      new ApiResponseInterceptor(new Reflector()).intercept(context, {
        handle: () => of(value),
      } as CallHandler),
    ),
  );

describe('ApiResponseInterceptor', () => {
  it('wraps data with success, status and request id', async () => {
    expect(await call({ id: 1 }, ctx(201))).toEqual({
      success: true,
      statusCode: 201,
      data: { id: 1 },
      requestId: 'r1',
    });
  });

  it('turns undefined into data: null', async () => {
    expect(await call(undefined, ctx(200))).toMatchObject({
      success: true,
      data: null,
    });
  });

  it('answers a Page as data + meta.nextCursor', async () => {
    expect(await call(new Page([1, 2], 'c2'), ctx(200))).toMatchObject({
      data: [1, 2],
      meta: { nextCursor: 'c2' },
    });
  });

  it('adds the total of a numbered page', async () => {
    expect(await call(new Page([1, 2], null, 27), ctx(200))).toMatchObject({ meta: { nextCursor: null, total: 27 } });
  });

  it('leaves @RawResponse() handlers alone', async () => {
    class C {
      @RawResponse()
      redirect(this: void) {}
    }
    expect(await call({ url: '/x' }, ctx(302, C.prototype.redirect))).toEqual({
      url: '/x',
    });
  });
});

describe('createValidationPipe', () => {
  it('reports each invalid field', async () => {
    const { z } = await import('zod');
    const pipe = createValidationPipe();
    const schema = z.object({ email: z.email(), age: z.number() });
    const err = await pipe
      .transform({ email: 'x', age: 'y' }, {
        type: 'body',
        metatype: undefined,
        data: undefined,
        schema,
      } as any)
      .catch((e) => e);
    expect(err.getStatus()).toBe(400);
    expect(err.getResponse()).toMatchObject({
      errorCode: 'VALIDATION_ERROR',
      details: [{ field: 'email' }, { field: 'age' }],
    });
  });
});
