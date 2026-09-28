import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AdminGuard, safeEqual } from './admin.guard';

const ctx = (headers: Record<string, unknown>) =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  }) as unknown as ExecutionContext;

describe('AdminGuard', () => {
  const guard = new AdminGuard();
  const env = { ...process.env };

  beforeEach(() => {
    process.env = {
      ...env,
      ADMIN_API_KEY: 'segredo-admin',
      CRON_SECRET: 'segredo-cron',
    };
    delete process.env.GALLERY_REVALIDATE_TOKEN;
  });
  afterAll(() => (process.env = env));

  it('libera com o token certo', () => {
    expect(guard.canActivate(ctx({ 'x-api-key': 'segredo-admin' }))).toBe(true);
  });

  it('libera o Vercel Cron com o CRON_SECRET', () => {
    expect(
      guard.canActivate(ctx({ authorization: 'Bearer segredo-cron' })),
    ).toBe(true);
  });

  it('bloqueia token errado, ausente ou em array', () => {
    expect(() => guard.canActivate(ctx({ 'x-api-key': 'errado' }))).toThrow(
      UnauthorizedException,
    );
    expect(() => guard.canActivate(ctx({}))).toThrow(UnauthorizedException);
    expect(() =>
      guard.canActivate(ctx({ 'x-api-key': ['segredo-admin'] })),
    ).toThrow(UnauthorizedException);
  });

  it('nega tudo se nenhum token estiver configurado', () => {
    delete process.env.ADMIN_API_KEY;
    expect(() => guard.canActivate(ctx({ 'x-api-key': '' }))).toThrow(
      UnauthorizedException,
    );
  });

  it('safeEqual compara valores de tamanhos diferentes sem lançar erro', () => {
    expect(safeEqual('a', 'a')).toBe(true);
    expect(safeEqual('a', 'abc')).toBe(false);
  });
});
