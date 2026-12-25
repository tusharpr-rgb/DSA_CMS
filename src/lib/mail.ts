import nodemailer from "nodemailer";

export type MailResult = { sent: boolean; skipped?: boolean; error?: string };

export function mailConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export async function sendMailSafe(message: { to: string; subject: string; text: string; html?: string }): Promise<MailResult> {
  if (!mailConfigured()) return { sent: false, skipped: true };
  try {
    const port = Number(process.env.SMTP_PORT || 587);
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: process.env.SMTP_SECURE === "true" || port === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
    await transporter.sendMail({
      from: process.env.MAIL_FROM || `MSI DSA <${process.env.SMTP_USER}>`,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
    return { sent: true };
  } catch (error) {
    console.error("Email delivery failed", error);
    return { sent: false, error: error instanceof Error ? error.message : "Email delivery failed" };
  }
}
