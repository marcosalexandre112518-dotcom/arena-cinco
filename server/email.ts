import nodemailer, { type Transporter } from 'nodemailer';
import type { Config } from './config.ts';
import type { Contas } from './contas.ts';

/** Devolve null sem SMTP configurado: a conta funciona e aparece como "e-mail não verificado". */
export function envioDeEmail(cfg: Config, transporte?: Transporter): Contas['enviar'] {
  if (!transporte && !cfg.smtpUrl) return null;
  if (!cfg.remetente || !cfg.urlPublica) throw new Error('Com SMTP_URL definido, configure também EMAIL_REMETENTE e URL_PUBLICA.');
  const t = transporte ?? nodemailer.createTransport(cfg.smtpUrl);
  return async (para, link) => {
    await t.sendMail({ from: cfg.remetente, to: para, subject: `Confirme seu e-mail na ${cfg.marca}`,
      text: `Para confirmar seu e-mail no ambiente de demonstração, abra:\n\n${link}\n\nO link vale por 24 horas. Se você não criou esta conta, ignore a mensagem.` });
  };
}
