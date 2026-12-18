import { loadEnv } from '../../config/env.js';
import { createEmailService } from './email-service.js';

async function verifySmtp() {
  const emailService = createEmailService(loadEnv());
  if (!emailService.configured) {
    throw new Error('Set all SMTP_* values in backend/.env to verify email delivery.');
  }

  try {
    await emailService.verify();
  } catch (error) {
    const code = /^[A-Z][A-Z0-9_]{1,31}$/.test(error.code ?? '') ? ` (${error.code})` : '';
    throw new Error(`SMTP connection or authentication failed${code}.`, { cause: error });
  }
  console.log('SMTP connection and authentication succeeded.');
}

try {
  await verifySmtp();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
