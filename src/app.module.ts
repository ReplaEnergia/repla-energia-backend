import { Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { Redis } from '@upstash/redis';
import { ReviewsModule } from './reviews/reviews.module';
import { GalleryModule } from './gallery/gallery.module';
import { MailModule } from './modules/mail/mail.module';
import { validateEnv } from './common/env.validation';
import { ClientIpThrottlerGuard } from './common/throttler/client-ip-throttler.guard';
import { RedisThrottlerStorage } from './common/throttler/redis-throttler.storage';

@Module({
  imports: [
    /**
     * Falha no boot se faltar variável obrigatória (ver common/env.validation.ts).
     */
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: validateEnv,
    }),
    /**
     * Rate limit global: 60 requisições por minuto por IP (rotas de leitura).
     * O envio de e-mail tem limite próprio, mais restrito (MailController).
     * Contadores no Upstash Redis, compartilhados entre as instâncias da Vercel.
     */
    ThrottlerModule.forRootAsync({
      useFactory: () => ({
        throttlers: [{ name: 'default', ttl: 60_000, limit: 60 }],
        storage: new RedisThrottlerStorage(
          new Redis({
            url: process.env.KV_REST_API_URL!,
            token: process.env.KV_REST_API_TOKEN!,
          }),
        ),
      }),
    }),
    ReviewsModule,
    GalleryModule,
    MailModule,
  ],
  providers: [
    /**
     * Validação dos DTOs registrada no módulo (e não no main.ts) para valer em
     * qualquer entrypoint, inclusive src/api/index.ts, que é o usado na Vercel.
     * - whitelist: remove campos não declarados no DTO
     * - forbidNonWhitelisted: retorna 400 se campos extras forem enviados
     * - transform: converte tipos primitivos e objetos (class-transformer)
     */
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
    /**
     * Rate limit em todos os endpoints, identificando o cliente pelo IP real (proxy da Vercel).
     */
    {
      provide: APP_GUARD,
      useClass: ClientIpThrottlerGuard,
    },
  ],
})
export class AppModule { }
