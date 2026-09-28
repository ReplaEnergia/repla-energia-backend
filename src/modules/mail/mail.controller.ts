import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { MailService } from './mail.service';
import { SendEmailDto } from './dto/send-email.dto';

/**
 * MailController
 *
 * Gerencia a rota de envio de e-mails.
 *
 * Rota: POST /api/mail/send
 */
@Controller('api/mail')
export class MailController {
  constructor(private readonly mailService: MailService) { }

  /**
   * Endpoint para envio de e-mail.
   *
   * Validações automáticas via ValidationPipe global (APP_PIPE no AppModule,
   * vale em produção e local). Em caso de dados inválidos, retorna 400 Bad Request.
   * Rate limit próprio: 5 envios por minuto por IP (429 Too Many Requests).
   *
   * @param sendEmailDto - Payload validado pelo class-validator
   * @returns Objeto com `success` e `message` indicando resultado do envio
   */
  @Post('send')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async sendEmail(
    @Body() sendEmailDto: SendEmailDto,
  ): Promise<{ success: boolean; message: string }> {
    return this.mailService.sendEmail(sendEmailDto);
  }
}
