// Acquisition forms local time aur rupee inputs ko UTC timestamps aur paise me serialize karte hain.
import { rupeesToPaise } from '@/lib/acquisition-money';
import { clearIdempotencyKey, getIdempotencyKey, requestFingerprint } from '@/lib/idempotency';

export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
export const money = (value) => {
  const paise = BigInt(value ?? 0);
  const minor = paise % 100n;
  return `₹${(paise / 100n).toLocaleString('en-IN')}${minor ? '.' + String(minor).padStart(2, '0') : ''}`;
};
export const rupees = (value) => (value == null ? '' : money(value).replace(/[₹,]/g, ''));
export function localInput(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export function formValues(form) {
  const value = (name) => String(form.get(name) ?? '').trim();
  return {
    value,
    checked: (name) => form.get(name) === 'on',
    paise: (name) => (value(name) ? rupeesToPaise(value(name)) : null),
    date: (name) => (value(name) ? new Date(value(name)).toISOString() : null),
  };
}

export async function mutation(request, path, method, payload, data = payload) {
  const scope = `${method}:${path}`;
  const fingerprint = await requestFingerprint(payload);
  const key = getIdempotencyKey(scope, fingerprint);
  const result = await request(path, { method, data, headers: { 'Idempotency-Key': key } });
  clearIdempotencyKey(scope, fingerprint);
  return result;
}
