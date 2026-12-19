import nodemailer from 'nodemailer';
import { PASSWORD_RESET_OTP_SECONDS } from '../../constants/security.js';

const otpMinutes = PASSWORD_RESET_OTP_SECONDS / 60;

function passwordResetMessage(otp) {
  return {
    subject: 'Your VentureBid password reset code',
    text: `Your VentureBid password reset code is ${otp}. It expires in ${otpMinutes} minutes. If you did not request a password reset, you can ignore this email.`,
    html: `<p>Use this code to reset your VentureBid password:</p><p style="font-size:24px;font-weight:700;letter-spacing:5px">${otp}</p><p>This code expires in ${otpMinutes} minutes. If you did not request a password reset, you can ignore this email.</p>`,
  };
}

function createBrevoEmailService(env, fetcher) {
  const configured = Boolean(env.BREVO_API_KEY && env.BREVO_SENDER_EMAIL);

  async function call(path, payload) {
    if (!configured) throw new Error('Brevo is not configured');
    let response;
    try {
      response = await fetcher('https://api.brevo.com/v3/' + path, {
        headers: {
          'api-key': env.BREVO_API_KEY,
          accept: 'application/json',
          ...(payload && { 'content-type': 'application/json' }),
        },
        ...(payload && { method: 'POST', body: JSON.stringify(payload) }),
        redirect: 'error',
        signal: AbortSignal.timeout(8_000),
      });
    } catch {
      throw Object.assign(new Error('Brevo API connection failed'), { code: 'BREVO_CONNECTION' });
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw Object.assign(new Error('Brevo API rejected the request'), {
        code: 'BREVO_REJECTED',
        status: response.status,
      });
    }
    return response.json().catch(() => {
      throw Object.assign(new Error('Brevo API returned an invalid response'), {
        code: 'BREVO_RESPONSE',
      });
    });
  }

  return {
    configured,
    provider: 'brevo',
    async verify() {
      const senders = (await call('senders'))?.senders;
      const verified =
        Array.isArray(senders) &&
        senders.some(
          ({ active, email }) =>
            active === true && email?.toLowerCase() === env.BREVO_SENDER_EMAIL.toLowerCase(),
        );
      if (!verified) {
        throw Object.assign(new Error('Brevo sender is not active'), {
          code: 'BREVO_SENDER_INACTIVE',
        });
      }
    },
    async sendPasswordResetOtp(email, otp) {
      const { subject, text, html } = passwordResetMessage(otp);
      const result = await call('smtp/email', {
        sender: { name: 'VentureBid', email: env.BREVO_SENDER_EMAIL },
        to: [{ email }],
        subject,
        textContent: text,
        htmlContent: html,
      });
      if (typeof result?.messageId !== 'string' || !result.messageId) {
        throw Object.assign(new Error('Brevo did not acknowledge the message'), {
          code: 'BREVO_RESPONSE',
        });
      }
    },
  };
}

export function createEmailService(env, fetcher = fetch) {
  if (env.EMAIL_TRANSPORT === 'brevo') return createBrevoEmailService(env, fetcher);

  const configured = Boolean(
    env.SMTP_HOST &&
    env.SMTP_PORT &&
    env.SMTP_SECURE !== undefined &&
    env.SMTP_USER &&
    env.SMTP_PASSWORD &&
    env.SMTP_FROM,
  );
  const transporter = configured
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_SECURE,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 10_000,
      })
    : null;

  function requireTransport() {
    if (!transporter) throw new Error('SMTP is not configured');
    return transporter;
  }

  return {
    configured,
    provider: 'smtp',
    async verify() {
      await requireTransport().verify();
    },
    async sendPasswordResetOtp(email, otp) {
      await requireTransport().sendMail({
        from: { name: 'VentureBid', address: env.SMTP_FROM },
        to: email,
        ...passwordResetMessage(otp),
      });
    },
  };
}
