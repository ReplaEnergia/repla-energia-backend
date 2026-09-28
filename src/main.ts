import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './common/app-setup';

// Entrypoint local (npm run start). Na Vercel o entrypoint é src/api/index.ts.
// Validação e rate limit ficam no AppModule, então valem nos dois.
async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();
