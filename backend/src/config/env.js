// Server aur worker start hone par dotenv values deta hai aur Zod unhe
// validate karta hai. Galat config par process traffic accept karne se pehle rukta hai.
import 'dotenv/config';
import { z } from 'zod';

const optionalText = z.preprocess((value) => value || undefined, z.string().min(1).optional());
const serviceUrl = (protocols) =>
  z.url().refine((value) => protocols.some((protocol) => value.startsWith(protocol)));

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().default('127.0.0.1'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    DATABASE_URL: serviceUrl(['postgresql://', 'postgres://']),
    REDIS_URL: serviceUrl(['redis://', 'rediss://']),
    CLIENT_ORIGINS: z
      .string()
      .transform((value) => value.split(',').map((origin) => origin.trim())),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    GOOGLE_CLIENT_ID: optionalText,
    SMTP_HOST: optionalText,
    SMTP_PORT: z.preprocess(
      (value) => (value === '' || value == null ? undefined : value),
      z.coerce.number().int().min(1).max(65535).optional(),
    ),
    SMTP_SECURE: z.preprocess(
      (value) => (value === '' || value == null ? undefined : value),
      z.enum(['true', 'false']).transform((value) => value === 'true').optional(),
    ),
    SMTP_USER: optionalText,
    SMTP_PASSWORD: optionalText,
    SMTP_FROM: z.preprocess(
      (value) => (value === '' || value == null ? undefined : value),
      z.email().optional(),
    ),
    CLOUDINARY_CLOUD_NAME: optionalText,
    CLOUDINARY_API_KEY: optionalText,
    CLOUDINARY_API_SECRET: optionalText,
  })
  .superRefine((env, context) => {
    const invalid = (path, message) => context.addIssue({ code: 'custom', path: [path], message });
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      invalid('JWT_REFRESH_SECRET', 'Access and refresh secrets must differ');
    }
    if (env.COOKIE_SAME_SITE === 'none' && env.NODE_ENV !== 'production') {
      invalid('COOKIE_SAME_SITE', 'SameSite=None requires production HTTPS');
    }
    const smtpFields = [
      env.SMTP_HOST,
      env.SMTP_PORT,
      env.SMTP_SECURE,
      env.SMTP_USER,
      env.SMTP_PASSWORD,
      env.SMTP_FROM,
    ];
    if (
      smtpFields.some((value) => value !== undefined) &&
      smtpFields.some((value) => value === undefined)
    ) {
      invalid('SMTP_HOST', 'Set all SMTP settings together to enable password reset email');
    }
    for (const origin of env.CLIENT_ORIGINS) {
      const url = URL.parse(origin);
      if (!url || url.origin !== origin || !['http:', 'https:'].includes(url.protocol)) {
        invalid('CLIENT_ORIGINS', 'Use exact HTTP(S) origins without trailing slashes');
      } else if (env.NODE_ENV === 'production' && url.protocol !== 'https:') {
        invalid('CLIENT_ORIGINS', 'Production origins must use HTTPS');
      }
    }
    const cloudinaryFields = [
      env.CLOUDINARY_CLOUD_NAME,
      env.CLOUDINARY_API_KEY,
      env.CLOUDINARY_API_SECRET,
    ];
    if (cloudinaryFields.some(Boolean) && !cloudinaryFields.every(Boolean)) {
      invalid('CLOUDINARY_CLOUD_NAME', 'Set all Cloudinary credentials together');
    }
  });

export function loadEnv(source = process.env) {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const issues = result.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`);
  throw new Error(`Invalid configuration:\n${issues.join('\n')}`);
}
