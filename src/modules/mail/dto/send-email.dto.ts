import {
  IsBase64,
  IsEmail,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Tipos de e-mail suportados, cada um com seu próprio template HTML.
 */
export enum EmailType {
  CONTACT = 'contact',
  RESUME = 'resume',
}

/** Tamanho máximo do currículo: 3 MB (mesmo limite do formulário do site). */
export const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024;

/** 3 MB em base64 (4 caracteres para cada 3 bytes). */
const MAX_ATTACHMENT_BASE64_LENGTH = Math.ceil(MAX_ATTACHMENT_BYTES / 3) * 4;

/** Sem quebras de linha: o valor vai para cabeçalho de e-mail (assunto). */
const SINGLE_LINE = /^[^\r\n]*$/;

/**
 * DTO para o anexo do e-mail (somente currículo em PDF).
 * O conteúdo real do arquivo (assinatura %PDF-) é conferido no MailService.
 */
export class AttachmentDto {
  @IsString()
  @IsNotEmpty({ message: 'O nome do arquivo é obrigatório.' })
  @MaxLength(150, { message: 'O nome do arquivo é muito longo.' })
  @Matches(/\.pdf$/i, { message: 'Apenas arquivos PDF são aceitos.' })
  filename: string;

  /**
   * Conteúdo do arquivo em base64 (sem o prefixo data:...;base64,).
   */
  @IsString()
  @IsNotEmpty({ message: 'O conteúdo do arquivo é obrigatório.' })
  @MaxLength(MAX_ATTACHMENT_BASE64_LENGTH, {
    message: 'O anexo excede o limite de 3MB.',
  })
  @IsBase64({}, { message: 'O conteúdo do arquivo deve estar em base64.' })
  content: string;

  @IsIn(['application/pdf'], { message: 'Apenas arquivos PDF são aceitos.' })
  type: string;
}

/**
 * DTO principal para envio de e-mail.
 * Valida todos os campos antes de chegar ao MailService.
 */
export class SendEmailDto {
  /**
   * Define qual template HTML será utilizado:
   * - "contact": feedback do site (sem anexo)
   * - "resume": envio de currículo com anexo PDF
   */
  @IsEnum(EmailType, {
    message: 'O tipo deve ser "contact" ou "resume".',
  })
  type: EmailType;

  /**
   * Nome: obrigatório se for currículo. Opcional para contato (feedback anônimo).
   */
  @ValidateIf((o) => o.type === EmailType.RESUME || (o.name !== undefined && o.name !== ''))
  @IsString()
  @IsNotEmpty({ message: 'O nome é obrigatório para envio de currículos.' })
  @MaxLength(120)
  name?: string;

  /**
   * Email: obrigatório se for currículo. Opcional para contato (feedback anônimo).
   */
  @ValidateIf((o) => o.type === EmailType.RESUME || (o.email !== undefined && o.email !== ''))
  @IsEmail({}, { message: 'Informe um e-mail válido.' })
  @IsNotEmpty({ message: 'O e-mail é obrigatório para envio de currículos.' })
  @MaxLength(254)
  email?: string;

  /**
   * Telefone e área: obrigatórios só no currículo (o feedback não envia esses campos).
   */
  @ValidateIf((o) => o.type === EmailType.RESUME || o.phone !== undefined)
  @IsString()
  @IsNotEmpty({ message: 'O telefone é obrigatório.' })
  @MaxLength(30)
  phone?: string;

  @ValidateIf((o) => o.type === EmailType.RESUME || o.area !== undefined)
  @IsString()
  @IsNotEmpty({ message: 'A área de interesse é obrigatória.' })
  @MaxLength(100)
  area?: string;

  @IsString()
  @IsNotEmpty({ message: 'O assunto é obrigatório.' })
  @MaxLength(150)
  @Matches(SINGLE_LINE, { message: 'O assunto não pode ter quebras de linha.' })
  subject: string;

  @IsString()
  @IsNotEmpty({ message: 'A mensagem é obrigatória.' })
  @MaxLength(5000, { message: 'A mensagem deve ter no máximo 5000 caracteres.' })
  message: string;

  /**
   * Anexo obrigatório para currículos. Em "contact" é recusado no MailService.
   */
  @ValidateIf((o) => o.type === EmailType.RESUME || o.attachment !== undefined)
  @IsNotEmpty({ message: 'O currículo deve ser enviado em anexo.' })
  @ValidateNested()
  @Type(() => AttachmentDto)
  attachment?: AttachmentDto;
}
