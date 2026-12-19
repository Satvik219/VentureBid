import { loadEnv } from '../../config/env.js';
import { createEmailService } from './email-service.js';

async function verifyEmail() {
  const emailService = createEmailService(loadEnv());
  if (!emailService.configured) {
    throw new Error('Set the environment variables for the selected email transport.');
  }

  try {
    await emailService.verify();
  } catch (error) {
    const code = /^[A-Z][A-Z0-9_]{1,31}$/.test(error.code ?? '') ? ` (${error.code})` : '';
    const status = Number.isInteger(error.status) ? ` HTTP ${error.status}.` : '';
    throw new Error(`Email transport verification failed${code}.${status}`, { cause: error });
  }
  console.log(
    emailService.provider === 'brevo'
      ? 'Brevo authentication and active sender verified.'
      : 'SMTP connection and authentication succeeded.',
  );
}

try {
  await verifyEmail();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
