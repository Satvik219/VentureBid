import { z } from 'zod';

export const email = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const name = z.string().trim().min(2).max(80);
const bcryptPassword = z
  .string()
  .min(1)
  .refine(
    (password) => Buffer.byteLength(password, 'utf8') <= 72,
    'Password must be 72 UTF-8 bytes or fewer.',
  );

export const registerSchema = z.strictObject({
  email,
  name,
  password: bcryptPassword.refine(
    (password) => password.length >= 12,
    'Use at least 12 characters.',
  ),
});

export const loginSchema = z.strictObject({ email, password: bcryptPassword });
export const googleSchema = z.strictObject({ credential: z.string().min(1).max(8192) });
const resetPassword = bcryptPassword.refine(
  (password) => password.length >= 12,
  'Use at least 12 characters.',
);

export const forgotPasswordSchema = z.strictObject({ email });
export const resetPasswordSchema = z
  .strictObject({
    email,
    otp: z.string().regex(/^\d{6}$/, 'Enter the six-digit code.'),
    password: resetPassword,
    confirmPassword: resetPassword,
  })
  .refine((fields) => fields.password === fields.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  });
