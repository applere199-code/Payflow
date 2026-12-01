import nodemailer, { type Transporter } from 'nodemailer';
import { capabilities, config } from './config.js';

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!capabilities.email) return null;
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.port === 465,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
  return transporter;
}

export interface MailResult {
  sent: boolean;
  error?: string;
}

export interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

export async function sendMail(options: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: MailAttachment[];
}): Promise<MailResult> {
  const tx = getTransporter();
  if (!tx) {
    console.warn(`[mail] SMTP non configuré — e-mail non envoyé à ${options.to}`);
    return { sent: false, error: 'email_not_configured' };
  }
  try {
    await tx.sendMail({
      from: config.smtp.from,
      to: options.to,
      subject: options.subject,
      html: options.html,
      text: options.text ?? options.html.replace(/<[^>]+>/g, ' '),
      attachments: options.attachments,
    });
    return { sent: true };
  } catch (error) {
    console.error('[mail] envoi échoué', (error as Error).message);
    return { sent: false, error: (error as Error).message };
  }
}

function layout(title: string, body: string): string {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#F5F7F6;font-family:Inter,Arial,sans-serif;color:#202A35">
  <div style="max-width:560px;margin:0 auto;padding:32px 16px">
    <div style="background:#10251F;border-radius:16px 16px 0 0;padding:24px;color:#fff">
      <span style="font-size:20px;font-weight:700;letter-spacing:-0.02em">PayFlow</span>
      <div style="color:#57D6A0;font-size:12px;margin-top:4px">Your business. Your money. Your flow.</div>
    </div>
    <div style="background:#fff;padding:28px;border-radius:0 0 16px 16px">
      <h1 style="font-size:20px;margin:0 0 16px">${title}</h1>
      ${body}
      <p style="color:#7A8794;font-size:12px;margin-top:28px">Cet e-mail vous a été envoyé par PayFlow. Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.</p>
    </div>
  </div></body></html>`;
}

export function verificationEmail(link: string): { subject: string; html: string } {
  return {
    subject: 'Confirmez votre adresse e-mail — PayFlow',
    html: layout(
      'Confirmez votre adresse e-mail',
      `<p>Bienvenue sur PayFlow. Cliquez sur le bouton ci-dessous pour activer votre compte.</p>
       <p><a href="${link}" style="display:inline-block;background:#57D6A0;color:#10251F;font-weight:600;padding:12px 20px;border-radius:10px;text-decoration:none">Vérifier mon e-mail</a></p>
       <p style="color:#7A8794;font-size:13px">Ce lien expire dans 24 heures.</p>`,
    ),
  };
}

export function resetEmail(link: string): { subject: string; html: string } {
  return {
    subject: 'Réinitialisation de votre mot de passe — PayFlow',
    html: layout(
      'Réinitialiser votre mot de passe',
      `<p>Vous avez demandé la réinitialisation de votre mot de passe PayFlow.</p>
       <p><a href="${link}" style="display:inline-block;background:#57D6A0;color:#10251F;font-weight:600;padding:12px 20px;border-radius:10px;text-decoration:none">Choisir un nouveau mot de passe</a></p>
       <p style="color:#7A8794;font-size:13px">Ce lien expire dans 1 heure. Si vous n'êtes pas à l'origine de cette demande, aucune action n'est nécessaire.</p>`,
    ),
  };
}

export function reminderEmail(options: {
  invoiceNumber: string;
  clientName: string;
  amount: string;
  dueDate: string;
  message: string;
  orgName: string;
}): { subject: string; html: string } {
  return {
    subject: `Relance — facture ${options.invoiceNumber}`,
    html: layout(
      `Rappel de paiement : facture ${options.invoiceNumber}`,
      `<p>Bonjour ${options.clientName},</p>
       <p>${options.message.replace(/\n/g, '<br/>')}</p>
       <ul style="padding-left:18px">
         <li>Facture : <strong>${options.invoiceNumber}</strong></li>
         <li>Montant dû : <strong>${options.amount}</strong></li>
         <li>Échéance : <strong>${options.dueDate}</strong></li>
       </ul>
       <p>Cordialement,<br/><strong>${options.orgName}</strong></p>`,
    ),
  };
}
