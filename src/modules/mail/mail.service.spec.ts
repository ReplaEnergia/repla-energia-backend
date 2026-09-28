import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';
import { MAX_ATTACHMENT_BYTES } from './dto/send-email.dto';

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({ emails: { send: jest.fn() } })),
}));

const config = (values: Record<string, string>) =>
  ({
    get: (k: string) => values[k],
    getOrThrow: (k: string) => {
      if (!values[k]) throw new Error(`${k} ausente`);
      return values[k];
    },
  }) as unknown as ConfigService;

const pdf = (body = 'conteudo') =>
  Buffer.from(`%PDF-1.7\n${body}`).toString('base64');

describe('MailService', () => {
  const service = new MailService(
    config({ RESEND_API_KEY: 're_x', MAIL_TO: 'rh@replaenergia.com.br' }),
  );

  it('não aceita subir sem MAIL_TO (sem default de terceiros)', () => {
    expect(() => new MailService(config({ RESEND_API_KEY: 're_x' }))).toThrow(
      /MAIL_TO/,
    );
  });

  describe('validateAttachment', () => {
    it('aceita PDF real e devolve o conteúdo decodificado', () => {
      const r = service.validateAttachment({
        filename: 'cv.pdf',
        content: pdf(),
        type: 'application/pdf',
      });
      expect(r.filename).toBe('cv.pdf');
      expect(r.content.subarray(0, 5).toString()).toBe('%PDF-');
    });

    it('recusa conteúdo que não é PDF', () => {
      const exe = Buffer.from('MZ\x90\x00executavel').toString('base64');
      expect(() =>
        service.validateAttachment({
          filename: 'cv.pdf',
          content: exe,
          type: 'application/pdf',
        }),
      ).toThrow(BadRequestException);
    });

    it('recusa arquivo acima de 3MB', () => {
      const grande = pdf('x'.repeat(MAX_ATTACHMENT_BYTES));
      expect(() =>
        service.validateAttachment({
          filename: 'cv.pdf',
          content: grande,
          type: 'application/pdf',
        }),
      ).toThrow(/3MB/);
    });
  });

  describe('sanitizeFilename', () => {
    it.each([
      ['../../etc/passwd.pdf', 'passwd.pdf'],
      ['C:\\Users\\x\\Currículo João.pdf', 'Curriculo Joao.pdf'],
      ['cv.pdf.exe', 'cv.pdf.exe.pdf'],
      ['<script>.pdf', 'script.pdf'],
      ['.pdf', 'curriculo.pdf'],
    ])('%s → %s', (entrada, esperado) => {
      expect(service.sanitizeFilename(entrada)).toBe(esperado);
    });
  });
});
