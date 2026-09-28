/**
 * Variáveis sem as quais a API não deve subir.
 * Antes, a falta de algumas delas caía em defaults perigosos
 * (ex.: currículos enviados para "destino@email.com").
 */
export const REQUIRED_ENV = [
  'RESEND_API_KEY',
  'MAIL_TO',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'KV_REST_API_URL',
  'KV_REST_API_TOKEN',
  'GOOGLE_PLACE_ID',
  'GOOGLE_API_KEY',
] as const;

/** Usado pelo ConfigModule: falha no boot com a lista do que falta. */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const missing = REQUIRED_ENV.filter((key) => {
    const value = config[key];
    return typeof value !== 'string' || value.trim() === '';
  });

  if (missing.length > 0) {
    throw new Error(
      `Variáveis de ambiente obrigatórias ausentes: ${missing.join(', ')}. Veja .env.exemple.`,
    );
  }

  return config;
}
