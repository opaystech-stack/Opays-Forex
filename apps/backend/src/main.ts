import 'reflect-metadata';
import { ValidationPipe, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

function parseCorsOrigin(): boolean | string | string[] {
  const raw = process.env.CORS_ORIGIN;
  if (!raw) {
    // En production, on ne veut pas d'origine joker.
    return process.env.NODE_ENV === 'production' ? [] : true;
  }
  if (raw === '*') return true;
  if (raw.includes(',')) return raw.split(',').map((o) => o.trim());
  return raw;
}

async function bootstrap() {
  // `rawBody: true` conserve le corps brut des requêtes (Buffer `req.rawBody`), nécessaire à la
  // vérification de signature HMAC des webhooks WhatsApp entrants (R13.1) sans altérer le parsing.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // cookie-parser pour lire les cookies (OAuth Google state CSRF, etc.)
  app.use(cookieParser());

  // CORS : origines de confiance en production, permissif en dev.
  const corsOrigin = parseCorsOrigin();
  app.enableCors({
    origin: corsOrigin,
    credentials: true,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Documentation OpenAPI / Swagger sur /docs.
  const swaggerConfig = new DocumentBuilder()
    .setTitle('OpaysBiz API')
    .setDescription('API publique OpaysBiz — gestion commerciale intelligente')
    .setVersion('1.0')
    .addBearerAuth()
    .addApiKey({ type: 'apiKey', name: 'x-api-key', in: 'header' }, 'api-key')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document);

  const port = Number(process.env.BACKEND_PORT ?? 3000);
  const host = process.env.BACKEND_HOST ?? '0.0.0.0';
  await app.listen(port, host);

  const logger = new Logger('Bootstrap');
  logger.log(`OpaysBiz backend démarré sur http://${host}:${port} (docs: /docs)`);
  logger.log(`CORS actif : ${JSON.stringify(corsOrigin)}`);
}

bootstrap();
