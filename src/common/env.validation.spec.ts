import { REQUIRED_ENV, validateEnv } from './env.validation';

describe('validateEnv', () => {
  const completo = Object.fromEntries(REQUIRED_ENV.map((k) => [k, 'valor']));

  it('aceita quando todas as obrigatórias existem', () => {
    expect(validateEnv(completo)).toBe(completo);
  });

  it('falha listando as ausentes ou vazias', () => {
    expect(() =>
      validateEnv({ ...completo, MAIL_TO: '', RESEND_API_KEY: undefined }),
    ).toThrow(/RESEND_API_KEY, MAIL_TO/);
  });
});
