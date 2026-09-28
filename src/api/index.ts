import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { ExpressAdapter } from '@nestjs/platform-express';
import express from 'express';
import { configureApp } from '../common/app-setup';

const server = express();
let app: any;

// Entrypoint da Vercel. Validação (APP_PIPE) e rate limit (APP_GUARD) vêm do AppModule.
async function bootstrap() {
  if (!app) {
    app = await NestFactory.create(
      AppModule,
      new ExpressAdapter(server),
    );

    configureApp(app);

    await app.init();
  }

  return server;
}

export default async function handler(req: any, res: any) {
  const server = await bootstrap();
  return server(req, res);
}
