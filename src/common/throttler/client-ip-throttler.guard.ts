import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';

/**
 * ThrottlerGuard que identifica o cliente pelo IP real.
 *
 * Na Vercel a requisição chega por proxy: o IP do visitante vem em x-real-ip /
 * x-forwarded-for, que a própria Vercel define (o valor enviado pelo cliente é sobrescrito).
 */
@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, any>): Promise<string> {
    const { headers, ip } = req as Request;

    const realIp = headers['x-real-ip'];
    if (typeof realIp === 'string' && realIp) return Promise.resolve(realIp);

    const forwarded = headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded) {
      return Promise.resolve(forwarded.split(',')[0].trim());
    }

    return Promise.resolve(ip ?? 'unknown');
  }
}
