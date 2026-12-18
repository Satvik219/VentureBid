// Campaign schemas request boundary par enums, sizes aur integer money units
// validate karte hain. Services database clock ko deadline ka final authority rakhte hain.
import { z } from 'zod';

const shortText = (max) => z.string().trim().max(max);
const positivePaise = z.string().regex(/^[1-9]\d{0,14}$/, 'Enter a positive amount in paise.');
const optionalPaise = z
  .string()
  .regex(/^\d{1,15}$/)
  .nullable()
  .optional();
const acquisitionPaise = z.string().regex(/^[1-9]\d{0,14}$/, 'Enter a positive amount in paise.');
const bps = z.number().int().min(0).max(10_000);
const timestamp = z
  .string()
  .datetime({ offset: true })
  .transform((value) => new Date(value));
const links = z.array(z.string().url().max(500)).max(10);
const textList = z.array(shortText(240).min(1)).min(1).max(24);

const common = {
  type: z.enum(['FUNDING', 'PARTNERSHIP']),
  title: shortText(140).min(5),
  description: shortText(5000).min(20),
  startsAt: timestamp,
  endsAt: timestamp,
  visibility: z.enum(['PUBLIC', 'PRIVATE']).default('PUBLIC'),
  offerVisibility: z.enum(['PRIVATE', 'COUNT_ONLY', 'PUBLIC_TERMS']).default('PRIVATE'),
};

const fundingDetails = z.strictObject({
  targetPaise: positivePaise,
  minimumPaise: positivePaise,
  maxEquityBps: z.number().int().min(1).max(10_000),
  purpose: shortText(2000).min(5),
  investorRequirements: shortText(2000).default(''),
});

const partnershipDetails = z.strictObject({
  requiredSkills: z.array(shortText(60).min(1)).max(30).default([]),
  desiredExperience: shortText(2000).default(''),
  responsibilities: shortText(3000).min(5),
  weeklyHours: z.number().int().min(1).max(168).nullable().optional(),
  capitalContributionPaise: optionalPaise,
  minOwnershipBps: bps.nullable().optional(),
  maxOwnershipBps: bps.nullable().optional(),
  locationPreference: shortText(160).default('REMOTE'),
});

const acquisitionDetails = z.strictObject({
  assetsIncluded: textList,
  assetsExcluded: z.array(shortText(240).min(1)).max(24).default([]),
  sellerOwnershipRights: shortText(3000).min(20),
  licenseInformation: shortText(3000).min(10),
  sourceCodeAvailability: z.enum(['AVAILABLE', 'PARTIAL', 'NOT_INCLUDED', 'NOT_APPLICABLE']),
  demoUrl: z.string().url().max(500),
  technicalDocumentationUrl: z.string().url().max(500),
  businessModel: shortText(2000).min(10),
  marketResearch: shortText(3000).min(10),
  transferConditions: shortText(3000).min(10),
  ownershipDeclarationAccepted: z.literal(true),
  startingPricePaise: acquisitionPaise,
  reservePricePaise: acquisitionPaise,
  reservePricePublic: z.boolean().default(false),
  minimumBidIncrementPaise: acquisitionPaise,
});

export const createCampaignSchema = z
  .discriminatedUnion('type', [
    z.strictObject({ ...common, type: z.literal('FUNDING'), details: fundingDetails }),
    z.strictObject({ ...common, type: z.literal('PARTNERSHIP'), details: partnershipDetails }),
    z.strictObject({ ...common, type: z.literal('ACQUISITION'), details: acquisitionDetails }),
  ])
  .superRefine((input, context) => {
    if (input.endsAt <= input.startsAt) {
      context.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'End time must be after start time.',
      });
    }
    if (
      input.type === 'FUNDING' &&
      BigInt(input.details.minimumPaise) > BigInt(input.details.targetPaise)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['details', 'minimumPaise'],
        message: 'Minimum investment cannot exceed the funding target.',
      });
    }
    if (
      input.type === 'PARTNERSHIP' &&
      input.details.minOwnershipBps != null &&
      input.details.maxOwnershipBps != null &&
      input.details.minOwnershipBps > input.details.maxOwnershipBps
    ) {
      context.addIssue({
        code: 'custom',
        path: ['details', 'maxOwnershipBps'],
        message: 'Maximum ownership must be at least the minimum.',
      });
    }
    if (
      input.type === 'ACQUISITION' &&
      BigInt(input.details.reservePricePaise) < BigInt(input.details.startingPricePaise)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['details', 'reservePricePaise'],
        message: 'Reserve price must be at least the starting price.',
      });
    }
  });

export const editCampaignSchema = z
  .strictObject({
    title: common.title.optional(),
    description: common.description.optional(),
    startsAt: timestamp.optional(),
    endsAt: timestamp.optional(),
    visibility: common.visibility.optional(),
    offerVisibility: common.offerVisibility.optional(),
    details: z
      .union([
        fundingDetails.partial(),
        partnershipDetails.partial(),
        acquisitionDetails.omit({ ownershipDeclarationAccepted: true }).partial(),
      ])
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, 'Provide at least one field to update.');

export const fundingProposalSchema = z.strictObject({
  investmentPaise: positivePaise,
  equityBps: z.number().int().min(1).max(10_000),
  mentorship: shortText(2000).default(''),
  industryConnections: shortText(2000).default(''),
  marketingSupport: shortText(2000).default(''),
  operationalSupport: shortText(2000).default(''),
  conditions: shortText(3000).default(''),
});

export const partnershipProposalSchema = z.strictObject({
  skills: z.array(shortText(60).min(1)).max(30),
  experience: shortText(2000).default(''),
  responsibilities: shortText(3000).min(5),
  weeklyHours: z.number().int().min(1).max(168),
  capitalContributionPaise: optionalPaise,
  requestedOwnershipBps: bps,
  motivation: shortText(2000).min(10),
  portfolioLinks: links.default([]),
});

export const manualBidSchema = z.strictObject({ amountPaise: acquisitionPaise });
export const proxyBidSchema = z.strictObject({ maximumPaise: acquisitionPaise });

export const campaignListSchema = z.strictObject({
  type: z.enum(['FUNDING', 'PARTNERSHIP', 'ACQUISITION']).optional(),
  status: z
    .enum(['DRAFT', 'SCHEDULED', 'ACTIVE', 'CLOSED', 'SELECTED', 'CANCELLED', 'NO_DEAL'])
    .optional(),
  startupId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(12),
});

export const proposalIdSchema = z.uuid();
export const campaignIdSchema = z.uuid();
export const idempotencyKeySchema = z.string().min(8).max(128);
