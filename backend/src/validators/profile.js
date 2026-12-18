import { z } from 'zod';
import { name } from './auth.js';

const shortList = z.array(z.string().trim().min(1).max(60)).max(20);
const portfolioLink = z
  .string()
  .trim()
  .max(512)
  .pipe(z.url({ protocol: /^https?$/ }))
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  }, 'Links cannot contain credentials.');

export const profileSchema = z
  .strictObject({
    name,
    headline: z.string().trim().max(120),
    bio: z.string().trim().max(2000),
    skills: shortList,
    experience: z.string().trim().max(2000),
    interests: shortList,
    portfolioLinks: z.array(portfolioLink).max(10),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Submit at least one field.');
