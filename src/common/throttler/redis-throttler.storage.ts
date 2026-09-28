import { Logger } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { Redis } from '@upstash/redis';

type ThrottlerStorageRecord = Awaited<
  ReturnType<ThrottlerStorage['increment']>
>;

/**
 * Contagem atômica em uma única ida ao Redis:
 * KEYS[1] = contador de hits, KEYS[2] = marcador de bloqueio
 * ARGV[1] = ttl (ms), ARGV[2] = limite, ARGV[3] = duração do bloqueio (ms)
 * Retorno: { hits, ttlMs, bloqueadoMs }
 */
const INCREMENT_SCRIPT = `
local blocked = redis.call('PTTL', KEYS[2])
if blocked > 0 then
  return { tonumber(ARGV[2]) + 1, blocked, blocked }
end
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return { hits, ttl, tonumber(ARGV[3]) }
end
return { hits, ttl, 0 }
`;

/**
 * Storage do ThrottlerGuard no Upstash Redis.
 *
 * O storage padrão guarda os contadores em memória: na Vercel cada instância da função
 * tem o próprio contador (que zera no cold start), então o limite não valia de fato.
 * Aqui o contador é compartilhado entre todas as instâncias.
 */
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly logger = new Logger(RedisThrottlerStorage.name);

  constructor(private readonly redis: Redis) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const hitsKey = `throttle:${throttlerName}:${key}`;
    const blockKey = `${hitsKey}:blocked`;

    try {
      const [totalHits, ttlMs, blockedMs] = await this.redis.eval<
        string[],
        number[]
      >(
        INCREMENT_SCRIPT,
        [hitsKey, blockKey],
        [String(ttl), String(limit), String(blockDuration)],
      );

      return {
        totalHits,
        timeToExpire: Math.max(0, Math.ceil(ttlMs / 1000)),
        isBlocked: blockedMs > 0,
        timeToBlockExpire: Math.max(0, Math.ceil(blockedMs / 1000)),
      };
    } catch (error: unknown) {
      // Se o Redis cair, não derruba o site: libera a requisição e registra o erro
      this.logger.error(
        `Rate limit indisponível (Redis): ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        totalHits: 0,
        timeToExpire: 0,
        isBlocked: false,
        timeToBlockExpire: 0,
      };
    }
  }
}
