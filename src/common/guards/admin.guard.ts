import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { Request } from 'express';

/**
 * Compara dois segredos em tempo constante.
 * Os valores passam por SHA-256 antes, para terem sempre o mesmo tamanho
 * (timingSafeEqual exige buffers iguais e o tamanho não pode vazar).
 */
export function safeEqual(received: string, expected: string): boolean {
  const a = createHash('sha256').update(received).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/** Aceita só header com valor único (string); arrays e ausência viram undefined. */
function singleHeader(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/**
 * AdminGuard
 *
 * Protege rotas administrativas (como clear-cache, debug e tests)
 * verificando um token presente no cabeçalho 'x-api-key' ou 'x-revalidate-token'.
 *
 * Utiliza a variável de ambiente `ADMIN_API_KEY` ou `GALLERY_REVALIDATE_TOKEN` como fallback.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    // 1. Verifica token administrativo (API Key manual)
    const token =
      singleHeader(request.headers['x-api-key']) ?? singleHeader(request.headers['x-revalidate-token']);
    const expectedToken = process.env.ADMIN_API_KEY || process.env.GALLERY_REVALIDATE_TOKEN;

    // 2. Verifica token de Cron da Vercel
    const authHeader = singleHeader(request.headers['authorization']);
    const cronSecret = process.env.CRON_SECRET;

    // Se a requisição veio do Vercel Cron, está autorizada.
    if (cronSecret && authHeader && safeEqual(authHeader, `Bearer ${cronSecret}`)) {
      return true;
    }

    if (!expectedToken) {
      // Se não há token configurado no ambiente, por segurança negamos acesso.
      throw new UnauthorizedException('Chave administrativa não configurada no servidor.');
    }

    if (!token || !safeEqual(token, expectedToken)) {
      throw new UnauthorizedException('Token administrativo ou Cron inválido ou ausente.');
    }

    return true;
  }
}
