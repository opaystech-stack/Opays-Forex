import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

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
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`OpaysBiz backend démarré sur http://localhost:${port} (docs: /docs)`);
}

bootstrap();
