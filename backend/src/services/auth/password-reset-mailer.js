// Nodemailer SMTP se email deliver karta hai. Provider credentials sirf server
// environment me rehte hain; unconfigured transport password reset ko fail closed rakhta hai.
import nodemailer from 'nodemailer';

export function createPasswordResetMailer(env) {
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

  return {
    configured,
    async sendOtp(email, otp) {
      if (!transporter) throw new Error('SMTP is not configured');
      await transporter.sendMail({
        from: env.SMTP_FROM,
        to: email,
        subject: 'Your VentureBid password reset code',
        text: `Your VentureBid password reset code is ${otp}. It expires in 10 minutes. If you did not request a password reset, you can ignore this email.`,
        html: `<p>Use this code to reset your VentureBid password:</p><p style="font-size:24px;font-weight:700;letter-spacing:5px">${otp}</p><p>This code expires in 10 minutes. If you did not request a password reset, you can ignore this email.</p>`,
      });
    },
  };
}
