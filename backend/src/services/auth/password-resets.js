// Password reset OTP Redis me short-lived HMAC ke roop me store hota hai.
// Successful reset password update aur sab sessions revoke karne ko ek DB transaction me karta hai.
import { createHash, createHmac, randomInt } from 'node:crypto';
import bcrypt from 'bcrypt';
import { BCRYPT_ROUNDS, PASSWORD_RESET_OTP_SECONDS } from '../../constants/security.js';
import { AppError } from '../../utils/app-error.js';

const REQUEST_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;

const consumeOtpScript = `
  local record = redis.call('GET', KEYS[1])
  if not record then return 0 end
  local separator = string.find(record, ':', 1, true)
  if not separator then
    redis.call('DEL', KEYS[1])
    return 0
  end
  local expected = string.sub(record, 1, separator - 1)
  local attempts = tonumber(string.sub(record, separator + 1)) or ARGV[2]
  if expected == ARGV[1] then
    redis.call('DEL', KEYS[1])
    return 1
  end
  attempts = attempts + 1
  if attempts >= tonumber(ARGV[2]) then
    redis.call('DEL', KEYS[1])
  else
    redis.call('SET', KEYS[1], expected .. ':' .. attempts, 'KEEPTTL')
  end
  return -1
`;

const unavailable = () =>
  new AppError(503, 'PASSWORD_RESET_UNAVAILABLE', 'Password reset is temporarily unavailable.');
const invalidOtp = () =>
  new AppError(400, 'INVALID_RESET_CODE', 'The code is invalid or expired. Request a new one.');

export function createPasswordResetService(database, redis, emailService, secret) {
  const emailDigest = (email) => createHash('sha256').update(email).digest('hex');
  const otpDigest = (email, otp) =>
    createHmac('sha256', secret)
      .update(`venturebid:password-reset:v1:${email}:${otp}`)
      .digest('hex');
  const otpKey = (email) => `venturebid:password-reset:otp:${emailDigest(email)}`;

  async function request(email) {
    if (!emailService.configured) throw unavailable();

    const digest = emailDigest(email);
    try {
      const created = await redis.set(
        `venturebid:password-reset:request:${digest}`,
        '1',
        'EX',
        REQUEST_COOLDOWN_SECONDS,
        'NX',
      );
      if (created !== 'OK') return;
    } catch {
      throw unavailable();
    }

    const account = await database.user.findUnique({ where: { email }, select: { id: true } });
    if (!account) return;

    const otp = randomInt(0, 1_000_000).toString().padStart(6, '0');
    try {
      await redis.set(
        otpKey(email),
        `${otpDigest(email, otp)}:0`,
        'EX',
        PASSWORD_RESET_OTP_SECONDS,
      );
    } catch {
      throw unavailable();
    }

    try {
      await emailService.sendPasswordResetOtp(email, otp);
    } catch (error) {
      await redis.del(otpKey(email)).catch(() => {});
      // Email, OTP, provider response aur SMTP credentials log nahi karte.
      console.error('Password reset email delivery failed.', {
        transport: emailService.provider,
        code: /^[A-Z][A-Z0-9_]{1,31}$/.test(error.code ?? '')
          ? error.code
          : 'EMAIL_DELIVERY_FAILED',
        ...(Number.isInteger(error.status) && { providerStatus: error.status }),
      });
    }
  }

  async function reset({ email, otp, password }) {
    let consumed;
    try {
      consumed = await redis.eval(
        consumeOtpScript,
        1,
        otpKey(email),
        otpDigest(email, otp),
        MAX_OTP_ATTEMPTS,
      );
    } catch {
      throw unavailable();
    }
    if (Number(consumed) !== 1) throw invalidOtp();

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await database.$transaction(async (transaction) => {
      const account = await transaction.user.findUnique({ where: { email }, select: { id: true } });
      if (!account) throw invalidOtp();

      await transaction.user.update({ where: { id: account.id }, data: { passwordHash } });
      // Password badalne ke baad purane access/refresh sessions bhi valid nahi rehne chahiye.
      await transaction.authSession.deleteMany({ where: { userId: account.id } });
    });
  }

  return { request, reset };
}
