import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { createValidationPipe } from './common/api-response.js';
import { requestContextMiddleware } from './common/request-context.js';
import { setupOpenApi } from './openapi.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const web = process.env.WEB_ORIGIN!; // validated by ConfigModule during create()

  // First: every response, refused ones included, carries X-Request-Id.
  app.use(requestContextMiddleware);
  // ponytail: one proxy hop (Cloud Run / a load balancer); adjust to the real number of hops.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.enableCors({ origin: [web], credentials: true });
  app.enableCsrfProtection({ trustedOrigins: [web] });
  app.useGlobalPipes(createValidationPipe());
  app.enableShutdownHooks();
  setupOpenApi(app, process.env.npm_package_version ?? '0.0.0');

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
