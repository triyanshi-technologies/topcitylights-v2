import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { setupOpenApi } from './openapi.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureApp(app, process.env.WEB_ORIGIN!); // validated by ConfigModule during create()
  app.enableShutdownHooks();
  setupOpenApi(app, process.env.npm_package_version ?? '0.0.0');

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
