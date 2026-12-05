import { INestApplication } from '@nestjs/common';

/**
 * Origens liberadas no CORS quando CORS_ORIGINS não está definida.
 * CORS_ORIGINS aceita uma lista separada por vírgula (ex.: para previews da Vercel).
 */
const DEFAULT_ORIGINS = [
  'https://www.replaenergia.com.br',
  'https://replaenergia.com.br',
  'https://homolog.replaenergia.com.br', // homologação (branch homolog do front)
  'http://localhost:8080', // vite dev
  'http://localhost:4173', // vite preview
];

export function allowedOrigins(): string[] {
  const fromEnv = process.env.CORS_ORIGINS?.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return fromEnv?.length ? fromEnv : DEFAULT_ORIGINS;
}

/**
 * Configuração comum aos dois entrypoints (src/main.ts local e src/api/index.ts na Vercel).
 * Validação (ValidationPipe) e rate limit ficam no AppModule (APP_PIPE / APP_GUARD),
 * então valem em qualquer entrypoint sem depender deste arquivo.
 */
export function configureApp(app: INestApplication): void {
  app.enableCors({
    origin: allowedOrigins(),
    methods: 'GET,POST',
    allowedHeaders: 'Content-Type',
  });
}
