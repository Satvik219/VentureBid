// Server aur worker start hone par dotenv values deta hai aur Zod unhe
// validate karta hai. Galat config par process traffic accept karne se pehle rukta hai.
import 'dotenv/config';
import { z } from 'zod';
import {
  startupImageBytes,
  startupImageLimits,
  startupLogoBytes,
} from '../../../shared/startup-options.js';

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
    PUBLIC_DEMO_STARTUP_IDS: z
      .string()
      .default('')
      .transform((value) => [
        ...new Set(
          value
            .split(',')
            .map((id) => id.trim().toLowerCase())
            .filter(Boolean),
        ),
      ])
      .pipe(z.array(z.uuid()).max(100)),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    GOOGLE_CLIENT_ID: optionalText,
    EMAIL_TRANSPORT: z.enum(['smtp', 'brevo']).default('smtp'),
    BREVO_API_KEY: optionalText,
    BREVO_SENDER_EMAIL: z.preprocess((value) => value || undefined, z.email().optional()),
    SMTP_HOST: optionalText,
    SMTP_PORT: z.preprocess(
      (value) => (value === '' || value == null ? undefined : value),
      z.coerce.number().int().min(1).max(65535).optional(),
    ),
    SMTP_SECURE: z.preprocess(
      (value) => (value === '' || value == null ? undefined : value),
      z
        .enum(['true', 'false'])
        .transform((value) => value === 'true')
        .optional(),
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
    STARTUP_IMAGE_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1)
      .max(startupImageBytes)
      .default(startupImageBytes),
    STARTUP_LOGO_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1)
      .max(startupLogoBytes)
      .default(startupLogoBytes),
    STARTUP_MAX_SCREENSHOTS: z.coerce
      .number()
      .int()
      .min(1)
      .max(startupImageLimits.SCREENSHOT)
      .default(startupImageLimits.SCREENSHOT),
    DOCUMENT_MAX_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(20 * 1024 * 1024)
      .default(10 * 1024 * 1024),
    DOCUMENT_MAX_PAGES: z.coerce.number().int().min(1).max(150).default(60),
    DOCUMENT_MAX_COUNT: z.coerce.number().int().min(1).max(100).default(20),
    GEMINI_API_KEY: optionalText,
    GEMINI_CHAT_MODEL: optionalText,
    GEMINI_CHAT_FALLBACK_MODEL: optionalText,
    GEMINI_EMBEDDING_MODEL: optionalText,
    EMBEDDING_DIMENSION: z.coerce.number().int().min(1).max(3072).default(768),
    RAG_CHUNK_SIZE: z.coerce.number().int().min(250).max(2000).default(1000),
    RAG_CHUNK_OVERLAP: z.coerce.number().int().min(0).max(500).default(200),
    RAG_RRF_CONSTANT: z.coerce.number().int().min(1).max(200).default(60),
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
      env.EMAIL_TRANSPORT === 'smtp' &&
      smtpFields.some((value) => value !== undefined) &&
      smtpFields.some((value) => value === undefined)
    ) {
      invalid('SMTP_HOST', 'Set all SMTP settings together to enable password reset email');
    }
    if (env.EMAIL_TRANSPORT === 'brevo') {
      if (!env.BREVO_API_KEY)
        invalid('BREVO_API_KEY', 'Set the Brevo API key for password reset email');
      if (!env.BREVO_SENDER_EMAIL)
        invalid('BREVO_SENDER_EMAIL', 'Set a verified Brevo sender address');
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
    if (env.RAG_CHUNK_OVERLAP >= env.RAG_CHUNK_SIZE / 2) {
      invalid('RAG_CHUNK_OVERLAP', 'Use overlap smaller than half the chunk size');
    }
  });

export function loadEnv(source = process.env) {
  const result = schema.safeParse(source);
  if (result.success) return result.data;
  const issues = result.error.issues.map(({ path, message }) => `${path.join('.')}: ${message}`);
  throw new Error(`Invalid configuration:\n${issues.join('\n')}`);
}
