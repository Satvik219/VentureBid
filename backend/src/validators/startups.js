// Draft me sirf naam chahiye. Publish par complete public profile validate hoti
// hai, aur strict request schema owner ID, status aur storage keys ko reject karta hai.
import { z } from 'zod';
import {
  campaignTypes,
  startupIndustries,
  startupImageLimits,
  startupStages,
  startupVisibility,
} from '../../../shared/startup-options.js';

const text = (max) => z.string().trim().max(max);
const url = text(500).refine((value) => {
  if (!value) return true;
  const parsed = URL.parse(value);
  return (
    parsed && ['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password
  );
}, 'Enter an HTTP or HTTPS URL without credentials.');

const fields = {
  name: text(100).min(2, 'Enter at least two characters.'),
  tagline: text(160),
  industry: z.enum(Object.keys(startupIndustries)).nullable(),
  stage: z.enum(Object.keys(startupStages)).nullable(),
  problem: text(2000),
  solution: text(2000),
  description: text(2400),
  businessModel: text(1400),
  targetCustomers: text(1400),
  techStack: z.array(text(50).min(1)).max(20),
  founderInfo: text(1200),
  teamSize: z.number().int().min(1).max(100_000).nullable(),
  traction: text(1400),
  revenue: text(500),
  demoUrl: url,
  websiteUrl: url,
  visibility: z.enum(Object.keys(startupVisibility)),
};

export const createStartupSchema = z.strictObject({
  ...Object.fromEntries(Object.entries(fields).map(([key, schema]) => [key, schema.optional()])),
  name: fields.name,
});
export const editStartupSchema = z
  .strictObject(fields)
  .partial()
  .refine((input) => Object.keys(input).length > 0, 'Provide at least one field to update.');

export const publishStartupSchema = z.object({
  name: fields.name,
  tagline: text(160).min(1),
  industry: fields.industry.unwrap(),
  stage: fields.stage.unwrap(),
  problem: text(2000).min(1),
  solution: text(2000).min(1),
  description: text(2400).min(1),
  founderInfo: text(1200).min(1),
  visibility: z.literal('PUBLIC'),
});

export const startupIdSchema = z.uuid();
export const imageKindSchema = z.enum(Object.keys(startupImageLimits));

const pagination = {
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
};
export const startupPaginationSchema = z.strictObject(pagination);
export const startupSearchSchema = z
  .strictObject({
    ...pagination,
    q: text(100).default(''),
    industry: z.enum(Object.keys(startupIndustries)).optional(),
    stage: z.enum(Object.keys(startupStages)).optional(),
    campaign: z.enum(Object.keys(campaignTypes)).optional(),
    sort: z.enum(['recent', 'name', 'relevance']).default('recent'),
    recent: z.literal('1').optional(),
    ending: z.literal('1').optional(),
    semantic: z.literal('1').optional(),
    sellingMode: z.enum(['LIVE_NOW', 'SCHEDULED_AUCTION', 'OPEN_MARKETPLACE']).optional(),
    campaignStatus: z
      .enum(['SCHEDULED', 'ACTIVE', 'CLOSED', 'SELECTED', 'CANCELLED', 'NO_DEAL'])
      .optional(),
    fundingMin: z
      .string()
      .regex(/^\d{1,15}$/)
      .optional(),
    fundingMax: z
      .string()
      .regex(/^\d{1,15}$/)
      .optional(),
    priceMin: z
      .string()
      .regex(/^\d{1,15}$/)
      .optional(),
    priceMax: z
      .string()
      .regex(/^\d{1,15}$/)
      .optional(),
  })
  .refine(
    (query) =>
      [
        [query.fundingMin, query.fundingMax],
        [query.priceMin, query.priceMax],
      ].every(([min, max]) => !min || !max || Number(min) <= Number(max)),
    'Minimum must be at most the maximum.',
  );
