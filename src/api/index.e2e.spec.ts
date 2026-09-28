/**
 * Testa o entrypoint de PRODUÇÃO (src/api/index.ts, usado pela Vercel).
 * Garante que validação, rate limit e guards valem nele, e não só no main.ts.
 * Resend e Upstash Redis são simulados: nada sai para a rede.
 */
import request from 'supertest';

const sendMock = jest.fn().mockResolvedValue({ error: null });
jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({ emails: { send: sendMock } })),
}));

// Redis falso: implementa só o que o rate limit usa (eval do script de contagem)
const hits = new Map<string, number>();
jest.mock('@upstash/redis', () => ({
  Redis: jest.fn().mockImplementation(() => ({
    eval: jest.fn(async (_script: string, keys: string[], args: string[]) => {
      const total = (hits.get(keys[0]) ?? 0) + 1;
      hits.set(keys[0], total);
      const blocked = total > Number(args[1]) ? Number(args[2]) : 0;
      return [total, Number(args[0]), blocked];
    }),
    get: jest.fn().mockResolvedValue(null),
    ttl: jest.fn().mockResolvedValue(-2),
    setex: jest.fn(),
    del: jest.fn(),
  })),
}));

Object.assign(process.env, {
  RESEND_API_KEY: 're_test',
  MAIL_TO: 'destino-teste@replaenergia.com.br',
  SUPABASE_URL: 'http://127.0.0.1:1',
  SUPABASE_SERVICE_ROLE_KEY: 'service-role-teste',
  KV_REST_API_URL: 'http://127.0.0.1:1',
  KV_REST_API_TOKEN: 'kv-teste',
  GOOGLE_PLACE_ID: 'place-teste',
  GOOGLE_API_KEY: 'google-teste',
  ADMIN_API_KEY: 'admin-teste',
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const handler = require('./index').default;

const PDF_BASE64 = Buffer.from('%PDF-1.4\n%fake pdf para teste\n').toString(
  'base64',
);

// Mesmo formato enviado pelo site (FeedbackSection.tsx e TrabalheConosco.tsx)
const feedbackPayload = {
  type: 'contact',
  name: 'Visitante (Feedback)',
  email: 'feedback@repla.com.br',
  subject: 'Novo Feedback do Site',
  message: 'Gostei do site!',
};

const resumePayload = (overrides: Record<string, unknown> = {}) => ({
  type: 'resume',
  name: 'Maria Silva',
  email: 'maria@example.com',
  phone: '(11) 99999-9999',
  area: 'Eletricista',
  subject: 'Candidatura: Eletricista',
  message: 'Não informada',
  attachment: {
    filename: 'curriculo.pdf',
    content: PDF_BASE64,
    type: 'application/pdf',
  },
  ...overrides,
});

// Cada teste usa um IP diferente para não esbarrar no rate limit dos outros
let ipSeq = 0;
const post = (body: unknown) =>
  request(handler)
    .post('/api/mail/send')
    .set('x-real-ip', `10.0.0.${++ipSeq}`)
    .send(body);

describe('src/api/index.ts (entrypoint da Vercel)', () => {
  beforeEach(() => sendMock.mockClear());

  it('aplica o ValidationPipe: type inválido é barrado pelo DTO', async () => {
    const res = await post({ type: 'invalido' });
    expect(res.status).toBe(400);
    expect(res.body.message).toContain(
      'O tipo deve ser "contact" ou "resume".',
    );
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('rejeita campos não declarados (forbidNonWhitelisted)', async () => {
    const res = await post({ ...feedbackPayload, cc: 'atacante@example.com' });
    expect(res.status).toBe(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('aceita o feedback exatamente como o site envia (sem phone/area)', async () => {
    const res = await post(feedbackPayload);
    expect(res.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0].to).toEqual([
      'destino-teste@replaenergia.com.br',
    ]);
  });

  it('aceita currículo em PDF válido', async () => {
    const res = await post(resumePayload());
    expect(res.status).toBe(200);
    const attachment = sendMock.mock.calls[0][0].attachments[0];
    expect(attachment.filename).toBe('curriculo.pdf');
  });

  it('rejeita anexo com extensão diferente de .pdf', async () => {
    const res = await post(
      resumePayload({
        attachment: {
          filename: 'curriculo.exe',
          content: PDF_BASE64,
          type: 'application/pdf',
        },
      }),
    );
    expect(res.status).toBe(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('rejeita .pdf cujo conteúdo não é PDF', async () => {
    const html = Buffer.from('<html><script>alert(1)</script></html>').toString(
      'base64',
    );
    const res = await post(
      resumePayload({
        attachment: {
          filename: 'curriculo.pdf',
          content: html,
          type: 'application/pdf',
        },
      }),
    );
    expect(res.status).toBe(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('rejeita anexo em mensagem de contato', async () => {
    const res = await post({
      ...feedbackPayload,
      attachment: {
        filename: 'a.pdf',
        content: PDF_BASE64,
        type: 'application/pdf',
      },
    });
    expect(res.status).toBe(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('limita o envio de e-mail a 5 por minuto por IP', async () => {
    const send = () =>
      request(handler)
        .post('/api/mail/send')
        .set('x-real-ip', '10.9.9.9')
        .send(feedbackPayload);
    for (let i = 0; i < 5; i++) expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(429);
  });

  it('rotas administrativas exigem token', async () => {
    const semToken = await request(handler)
      .get('/api/reviews/keys')
      .set('x-real-ip', '10.1.1.1');
    expect(semToken.status).toBe(401);

    const tokenErrado = await request(handler)
      .get('/api/reviews/keys')
      .set('x-real-ip', '10.1.1.2')
      .set('x-api-key', 'errado');
    expect(tokenErrado.status).toBe(401);
  });

  it('CORS só libera as origens do site', async () => {
    const site = await request(handler)
      .options('/api/mail/send')
      .set('Origin', 'https://www.replaenergia.com.br')
      .set('Access-Control-Request-Method', 'POST');
    expect(site.headers['access-control-allow-origin']).toBe(
      'https://www.replaenergia.com.br',
    );

    const outro = await request(handler)
      .options('/api/mail/send')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(outro.headers['access-control-allow-origin']).toBeUndefined();
  });
});
