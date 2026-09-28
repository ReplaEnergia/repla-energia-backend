import {
  Injectable,
  InternalServerErrorException,
  Logger,
  BadRequestException,
} from '@nestjs/common';
import { Resend } from 'resend';
import { SendEmailDto, EmailType, AttachmentDto, MAX_ATTACHMENT_BYTES } from './dto/send-email.dto';
import { buildContactTemplate } from './templates/contact.template';
import { buildResumeTemplate } from './templates/resume.template';

import { ConfigService } from '@nestjs/config';

/** Assinatura que todo arquivo PDF tem nos primeiros bytes. */
const PDF_SIGNATURE = Buffer.from('%PDF-');

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  private resend: Resend;
  private readonly toEmail: string;
  private readonly fromContactEmail: string;
  private readonly fromResumeEmail: string;

  constructor(private readonly configService: ConfigService) {
    // RESEND_API_KEY e MAIL_TO são validadas no boot (common/env.validation.ts):
    // sem elas a API não sobe, em vez de cair em chave falsa ou destinatário de terceiros.
    this.resend = new Resend(this.configService.getOrThrow<string>('RESEND_API_KEY'));
    this.toEmail = this.configService.getOrThrow<string>('MAIL_TO');

    // Remetentes: defaults no domínio da própria empresa
    this.fromContactEmail =
      this.configService.get<string>('MAIL_FROM') ?? 'Site <contato@replaenergia.com.br>';
    this.fromResumeEmail =
      this.configService.get<string>('MAIL_RESUME_FROM') ?? 'Site <curriculo@replaenergia.com.br>';
  }

  /**
   * Envia um e-mail utilizando o Resend SDK.
   *
   * Fluxo:
   * 1. Valida o anexo (só currículo, só PDF real, até 3MB)
   * 2. Seleciona o template HTML com base no campo `type`
   * 3. Monta e envia o e-mail via Resend
   * 4. Retorna resposta padronizada de sucesso ou lança exceção
   */
  async sendEmail(dto: SendEmailDto): Promise<{ success: boolean; message: string }> {
    const { type, name, email, subject, message, attachment, phone, area } = dto;

    if (type === EmailType.CONTACT && attachment) {
      throw new BadRequestException('Mensagens de contato não aceitam anexo.');
    }

    const safeAttachment = attachment ? this.validateAttachment(attachment) : null;

    // Seleciona o template correto baseado no tipo de e-mail
    const htmlTemplate = this.buildTemplate(type, { name, email, subject, message, phone, area });

    // Seleciona o remetente apropriado de acordo com o tipo
    const fromSender = type === EmailType.RESUME ? this.fromResumeEmail : this.fromContactEmail;

    try {
      const { error } = await this.resend.emails.send({
        from: fromSender,
        to: [this.toEmail],
        subject,
        html: htmlTemplate,
        attachments: safeAttachment ? [safeAttachment] : [],
      });

      if (error) {
        this.logger.error(`Erro retornado pela API Resend: ${JSON.stringify(error)}`);
        throw new InternalServerErrorException('Erro ao enviar e-mail');
      }

      this.logger.log(`E-mail do tipo "${type}" enviado com sucesso`);
      return { success: true, message: 'Email enviado com sucesso' };
    } catch (err) {
      // Re-lança erros HTTP do NestJS (BadRequest, etc.)
      if (err instanceof BadRequestException || err instanceof InternalServerErrorException) {
        throw err;
      }

      this.logger.error(`Falha inesperada ao enviar e-mail: ${err?.message ?? err}`);
      throw new InternalServerErrorException('Erro ao enviar email');
    }
  }

  /**
   * Valida o anexo no servidor (o formulário do site pode ser contornado):
   * - conteúdo decodificado de até 3MB
   * - começa com a assinatura %PDF- (é um PDF de verdade, não só no nome)
   * - nome do arquivo normalizado e sempre terminando em .pdf
   *
   * @throws BadRequestException se o anexo não for um PDF válido
   */
  validateAttachment(attachment: AttachmentDto): { filename: string; content: Buffer } {
    const base64Data = attachment.content.includes(',')
      ? attachment.content.split(',')[1]
      : attachment.content;
    const content = Buffer.from(base64Data, 'base64');

    if (content.length === 0) {
      throw new BadRequestException('O anexo está vazio.');
    }

    if (content.length > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException('O anexo excede o limite máximo de 3MB.');
    }

    if (!content.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) {
      throw new BadRequestException('Apenas arquivos PDF são aceitos.');
    }

    return { filename: this.sanitizeFilename(attachment.filename), content };
  }

  /**
   * Remove caminho, caracteres de controle e símbolos do nome, e força a extensão .pdf.
   */
  sanitizeFilename(filename: string): string {
    const base = filename.split(/[\\/]/).pop() ?? '';
    const stem = base
      .replace(/\.pdf$/i, '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^A-Za-z0-9 _().-]/g, '')
      .replace(/\.+/g, '.')
      .trim()
      .slice(0, 100);
    return `${stem || 'curriculo'}.pdf`;
  }

  /**
   * Seleciona e constrói o template HTML correto com base no tipo de e-mail.
   *
   * @param type    - Tipo do e-mail (contact | resume)
   * @param data    - Dados para preenchimento do template
   * @returns HTML string do template selecionado
   */
  private buildTemplate(
    type: EmailType,
    data: { name?: string; email?: string; subject: string; message: string; phone?: string; area?: string },
  ): string {
    switch (type) {
      case EmailType.CONTACT:
        return buildContactTemplate(
          data.name || 'Anônimo (Feedback)',
          data.email || 'Não informado',
          data.subject,
          data.message,
        );
      case EmailType.RESUME:
        // No resume é obrigatório pelo DTO, mas garantimos strings válidas aqui.
        return buildResumeTemplate(data.name || 'Candidato', data.email || 'Não informado', data.phone || 'Não informado', data.area || 'Não informado', data.message);
      default:
        // Proteção em runtime além da validação do DTO
        throw new BadRequestException('Tipo de e-mail inválido.');
    }
  }
}
