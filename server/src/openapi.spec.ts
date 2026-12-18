import type { OpenAPIObject } from '@nestjs/swagger';
import { SwaggerModule } from '@nestjs/swagger';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorCode } from './common/errors.js';
import { setupOpenApi, withEnvelope } from './openapi.js';

const doc = (): OpenAPIObject =>
  ({
    openapi: '3.0.0',
    info: { title: 't', version: '1' },
    paths: {
      '/users': {
        post: {
          responses: {
            '201': {
              description: 'created',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: { id: { type: 'string' } },
                  },
                },
              },
            },
          },
        },
      },
      '/auth/oidc/google': {
        get: { responses: { '302': { description: 'redirect' } } },
      },
    },
  }) as unknown as OpenAPIObject;

describe('withEnvelope', () => {
  it('wraps 2xx bodies in the success envelope and adds ApiError as the default response', () => {
    const out = withEnvelope(doc());
    const op = out.paths['/users']!.post!;
    const schema = (op.responses['201'] as any).content['application/json']
      .schema;
    expect(schema.properties.success).toEqual({
      type: 'boolean',
      enum: [true],
    });
    expect(schema.properties.data).toEqual({
      type: 'object',
      properties: { id: { type: 'string' } },
    });
    expect(
      (op.responses.default as any).content['application/json'].schema,
    ).toEqual({ $ref: '#/components/schemas/ApiError' });
    expect(
      (out.components!.schemas!.ApiError as any).properties.errorCode.enum,
    ).toEqual(Object.values(ErrorCode));
  });

  it('leaves redirects (@RawResponse) unwrapped', () => {
    const op = withEnvelope(doc()).paths['/auth/oidc/google']!.get!;
    expect(op.responses).toEqual({ '302': { description: 'redirect' } });
  });
});

describe('setupOpenApi', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('serves nothing in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const setup = vi.spyOn(SwaggerModule, 'setup').mockImplementation(() => {});
    setupOpenApi({} as never, '1.0.0');
    expect(setup).not.toHaveBeenCalled();
  });
});
