// Idempotency row aur business mutation ek PostgreSQL transaction me commit hote hain.
// Lock duplicate keys ko serialize karta hai; rollback failure par adhura PROCESSING record nahi chhodta.
import { createHash } from 'node:crypto';
import { AppError } from '../../utils/app-error.js';

const canonical = (value) =>
  Array.isArray(value)
    ? `[${value.map(canonical).join(',')}]`
    : value && typeof value === 'object'
      ? `{${Object.keys(value)
          .sort()
          .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
          .join(',')}}`
      : JSON.stringify(value);

export const requestFingerprint = (value) =>
  createHash('sha256').update(canonical(value)).digest('hex');

export async function runIdempotent(
  tx,
  { userId, campaignId, scope, key, payload, successStatus = 200 },
  mutate,
) {
  const bodyHash = requestFingerprint(payload);
  // Idempotency same logical retry replay karta hai; campaign row lock competing buyers ko latest state par serialize karta hai.
  // Expired keys can be reused; active keys serialize on the unique index and row lock.
  await tx.$executeRaw`
    INSERT INTO idempotency_records (id, user_id, scope, campaign_id, key, fingerprint, expires_at)
    VALUES (gen_random_uuid(), ${userId}::uuid, ${scope}, ${campaignId}::uuid, ${key}, ${bodyHash}, clock_timestamp() + interval '24 hours')
    ON CONFLICT (user_id, scope, key) DO UPDATE SET
      fingerprint = EXCLUDED.fingerprint, status = 'PROCESSING', response_status = NULL, response_body = NULL,
      created_at = clock_timestamp(), expires_at = EXCLUDED.expires_at
    WHERE idempotency_records.expires_at <= clock_timestamp()
  `;
  const [record] = await tx.$queryRaw`
    SELECT id, fingerprint, status, response_status, response_body FROM idempotency_records
    WHERE user_id = ${userId}::uuid AND scope = ${scope} AND key = ${key} FOR UPDATE
  `;
  if (record.fingerprint !== bodyHash)
    throw new AppError(409, 'IDEMPOTENCY_KEY_REUSED', 'Use a new key for a different request.');
  if (record.status === 'COMPLETED')
    return { status: record.response_status, body: record.response_body, replayed: true };

  const result = await mutate();
  const body = JSON.parse(
    JSON.stringify(result, (_key, value) => (typeof value === 'bigint' ? value.toString() : value)),
  );
  await tx.idempotencyRecord.update({
    where: { id: record.id },
    data: { status: 'COMPLETED', responseStatus: successStatus, responseBody: body },
  });
  return { status: successStatus, body, replayed: false };
}
