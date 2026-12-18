// Browser retries same logical operation ko stable key dete hain; success ke
// baad entry hata dete hain taaki next proposal ya revision nayi operation ho.
const STORAGE_KEY = 'venturebid:pending-campaign-operations';

export async function requestFingerprint(payload) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function getIdempotencyKey(scope, fingerprint) {
  const operations = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  const operationKey = `${scope}:${fingerprint}`;
  if (!operations[operationKey]) operations[operationKey] = crypto.randomUUID();
  localStorage.setItem(STORAGE_KEY, JSON.stringify(operations));
  return operations[operationKey];
}

export function clearIdempotencyKey(scope, fingerprint) {
  const operations = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
  delete operations[`${scope}:${fingerprint}`];
  if (Object.keys(operations).length) localStorage.setItem(STORAGE_KEY, JSON.stringify(operations));
  else localStorage.removeItem(STORAGE_KEY);
}
