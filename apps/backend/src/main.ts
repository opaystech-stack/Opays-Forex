import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  // `rawBody: true` conserve le corps brut des requêtes (Buffer `req.rawBody`), nécessaire à la
  // vérification de signature HMAC des webhooks WhatsApp entrants (R13.1) sans altérer le parsing.
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // CORS : autorise le frontend web (origine configurable) à appeler l'API depuis le navigateur.
  // En production, restreindre via CORS_ORIGIN (liste d'origines de confiance).
  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? true,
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
  // Écoute sur 0.0.0.0 (toutes les interfaces) pour que les appareils du
  // réseau Wi-Fi (téléphones de test) puissent joindre l'API, pas seulement
  // localhost.
  const host = process.env.BACKEND_HOST ?? '0.0.0.0';
  await app.listen(port, host);
  // eslint-disable-next-line no-console
  console.log(
    `OpaysBiz backend démarré sur http://${host}:${port} (docs: /docs)`,
  );
}

bootstrap();
