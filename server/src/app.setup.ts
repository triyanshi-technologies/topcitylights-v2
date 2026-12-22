import type { NestExpressApplication } from '@nestjs/platform-express';
import { createValidationPipe } from './common/api-response.js';
import { requestContextMiddleware } from './common/request-context.js';

/** The HTTP setup main.ts and the e2e harness share, so tests exercise the real one. */
export function configureApp(app: NestExpressApplication, webOrigin: string) {
  // First: every response, refused ones included, carries X-Request-Id.
  app.use(requestContextMiddleware);
  // Known limit: one proxy hop (Cloud Run / a load balancer); adjust to the real number of hops.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.enableCors({ origin: [webOrigin], credentials: true });
  app.enableCsrfProtection({ trustedOrigins: [webOrigin] });
  app.useGlobalPipes(createValidationPipe());
}
