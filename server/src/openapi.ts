import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';
import { ErrorCode } from './common/errors.js';

/** The session cookie set by @nestjs/authentication (`__Host-sid` over HTTPS, `sid` otherwise). */
export const SESSION_COOKIE = '__Host-sid';

type Schema = Record<string, unknown>;

const API_ERROR: Schema = {
  type: 'object',
  required: ['success', 'statusCode', 'errorCode', 'message'],
  properties: {
    success: { type: 'boolean', enum: [false] },
    statusCode: { type: 'integer', example: 400 },
    errorCode: { type: 'string', enum: Object.values(ErrorCode) },
    message: { type: 'string' },
    details: {
      type: 'array',
      items: {
        type: 'object',
        required: ['message'],
        properties: {
          field: { type: 'string' },
          message: { type: 'string' },
          row: { type: 'integer' },
        },
      },
    },
    requestId: { type: 'string' },
  },
};

const envelope = (status: number, data: Schema | undefined): Schema => ({
  type: 'object',
  required: ['success', 'statusCode', 'data'],
  properties: {
    success: { type: 'boolean', enum: [true] },
    statusCode: { type: 'integer', example: status },
    // Handlers return plain objects, so most data shapes are not described (yet).
    data: data ?? { nullable: true },
    meta: {
      type: 'object',
      description:
        'Lists only: pass nextCursor back as ?cursor= for the next page; null on the last page.',
      properties: {
        nextCursor: { type: 'string', nullable: true },
        total: { type: 'integer', description: 'All matching rows. Only with ?page=.' },
      },
    },
    requestId: { type: 'string' },
  },
});

/**
 * ApiResponseInterceptor and HttpErrorFilter wrap every response; Swagger only sees the
 * handlers. This rewrites each 2xx response as the success envelope and adds the error
 * envelope as the `default` response. Redirects (3xx, @RawResponse) are left alone.
 */
export function withEnvelope(doc: OpenAPIObject): OpenAPIObject {
  doc.components ??= {};
  doc.components.schemas = { ...doc.components.schemas, ApiError: API_ERROR };
  for (const item of Object.values(doc.paths)) {
    for (const op of Object.values(item)) {
      if (!op || typeof op !== 'object' || !('responses' in op)) continue;
      const responses = op.responses as Record<
        string,
        { description?: string; content?: Record<string, { schema?: Schema }> }
      >;
      if (Object.keys(responses).some((s) => s.startsWith('3'))) continue;
      for (const [status, res] of Object.entries(responses)) {
        if (!status.startsWith('2')) continue;
        res.content = {
          'application/json': {
            schema: envelope(
              Number(status),
              res.content?.['application/json']?.schema,
            ),
          },
        };
      }
      responses.default = {
        description:
          'Error: `errorCode` says what went wrong, `details` lists invalid fields.',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/ApiError' },
          },
        },
      };
    }
  }
  return doc;
}

export function buildOpenApiDocument(
  app: INestApplication,
  version: string,
): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('TopCity CRM API')
    .setVersion(version)
    .setDescription(
      [
        'Every response is an envelope: `{ success: true, statusCode, data, meta?, requestId }` or',
        '`{ success: false, statusCode, errorCode, message, details?, requestId }`.',
        '',
        'Sign in with `POST /auth/login`: the session is an httpOnly cookie, sent automatically by the browser.',
        'State-changing requests from another site are refused (403): browsers send `Origin`, so calls from',
        "the web app and from this page work; other clients must send `Origin` set to the web app's origin.",
      ].join('\n'),
    )
    .addCookieAuth(SESSION_COOKIE)
    .build();
  return withEnvelope(SwaggerModule.createDocument(app, config));
}

/**
 * Swagger UI at /docs, the document at /docs/json and /docs/yaml.
 * Not in production: guards don't run on these routes, so the API surface would be public.
 */
export function setupOpenApi(app: INestApplication, version: string) {
  if (process.env.NODE_ENV === 'production') return;
  SwaggerModule.setup('docs', app, () => buildOpenApiDocument(app, version), {
    jsonDocumentUrl: 'docs/json',
    yamlDocumentUrl: 'docs/yaml',
    customSiteTitle: 'TopCity CRM API',
    swaggerOptions: { persistAuthorization: true, withCredentials: true },
  });
}
