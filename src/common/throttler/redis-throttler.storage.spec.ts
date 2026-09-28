import { RedisThrottlerStorage } from './redis-throttler.storage';

describe('RedisThrottlerStorage', () => {
  it('converte o retorno do script (ms) para segundos', async () => {
    const redis = { eval: jest.fn().mockResolvedValue([3, 45_500, 0]) };
    const storage = new RedisThrottlerStorage(redis as any);
    await expect(
      storage.increment('k', 60_000, 5, 60_000, 'default'),
    ).resolves.toEqual({
      totalHits: 3,
      timeToExpire: 46,
      isBlocked: false,
      timeToBlockExpire: 0,
    });
    expect(redis.eval.mock.calls[0][1]).toEqual([
      'throttle:default:k',
      'throttle:default:k:blocked',
    ]);
  });

  it('marca bloqueio quando o script devolve tempo de bloqueio', async () => {
    const redis = { eval: jest.fn().mockResolvedValue([6, 30_000, 60_000]) };
    const r = await new RedisThrottlerStorage(redis as any).increment(
      'k',
      60_000,
      5,
      60_000,
      'default',
    );
    expect(r.isBlocked).toBe(true);
    expect(r.timeToBlockExpire).toBe(60);
  });

  it('libera a requisição se o Redis estiver fora (não derruba o site)', async () => {
    const redis = { eval: jest.fn().mockRejectedValue(new Error('timeout')) };
    const r = await new RedisThrottlerStorage(redis as any).increment(
      'k',
      60_000,
      5,
      60_000,
      'default',
    );
    expect(r.isBlocked).toBe(false);
  });
});
