// Seed IDs aur synthetic owner dono verify hote hain; unrelated listings untouched rehti hain.
import { createHash } from 'node:crypto';
import { access } from 'node:fs/promises';
import { v2 as cloudinary } from 'cloudinary';
import sharp from 'sharp';
import { loadEnv } from '../config/env.js';
import { createDatabase } from '../config/infrastructure.js';
import { createStartupStorage } from '../services/profile/cloudinary.js';
import { demoArtwork } from '../services/demo/artwork.js';
import { demoAssetKinds, demoCatalog, photoDemoCatalog } from '../services/demo/catalog.js';

const env = loadEnv();
if (env.NODE_ENV === 'production')
  throw new Error('Demo seeds require a development or test environment.');
const database = createDatabase(env.DATABASE_URL);
const storage = createStartupStorage(env);
const demoOwner = 'marketplace-demo@venturebid.example.invalid';
const legacyIds = ['110', '111', '112'].map(
  (suffix) => '63aa7556-978d-4c18-ac50-0b87fd86d' + suffix,
);
const configured = Boolean(env.CLOUDINARY_CLOUD_NAME);
const photosOnly = process.argv.includes('--photos-only');
const entries = photosOnly ? photoDemoCatalog : demoCatalog;
const day = 24 * 60 * 60 * 1000;
const creds = {
  cloud_name: env.CLOUDINARY_CLOUD_NAME,
  api_key: env.CLOUDINARY_API_KEY,
  api_secret: env.CLOUDINARY_API_SECRET,
  timeout: 10000,
};

function uuid(key) {
  const hash = createHash('sha256')
    .update('venturebid-demo-v2:' + key)
    .digest('hex');
  return (
    hash.slice(0, 8) +
    '-' +
    hash.slice(8, 12) +
    '-4' +
    hash.slice(13, 16) +
    '-a' +
    hash.slice(17, 20) +
    '-' +
    hash.slice(20, 32)
  );
}

async function asset(slug, kind) {
  if (!configured) return { publicId: 'demo-local/' + slug + '/' + kind, secureUrl: null };
  const svg = demoArtwork(slug, kind);
  const version = createHash('sha256').update(svg).digest('hex').slice(0, 12);
  const publicId = 'venturebid/demo/v2/' + slug + '/' + kind + '-' + version;
  try {
    const existing = await cloudinary.api.resource(publicId, {
      ...creds,
      resource_type: 'image',
      type: 'authenticated',
    });
    if (existing.public_id !== publicId || !existing.secure_url?.startsWith('https://'))
      throw new Error('Invalid Cloudinary asset response.');
    return { publicId, secureUrl: existing.secure_url };
  } catch (error) {
    if (Number(error.http_code ?? error.error?.http_code) !== 404) {
      throw new Error('Could not check existing demo artwork in Cloudinary.', { cause: error });
    }
  }
  return {
    publicId,
    secureUrl: await storage.upload(await sharp(Buffer.from(svg)).webp().toBuffer(), publicId),
  };
}

function details(entry, now) {
  if (entry.type === 'PARTNERSHIP')
    return {
      partnershipDetails: {
        create: {
          requiredSkills: [entry.terms],
          responsibilities:
            'Review the fictional roadmap and share feedback on distribution and operations.',
          desiredExperience: 'Experience serving the proposed customer segment.',
          weeklyHours: 6,
          minOwnershipBps: 500,
          maxOwnershipBps: 1200,
        },
      },
    };
  const amount = BigInt(entry.terms) * 100n;
  if (entry.type === 'FUNDING')
    return {
      fundingDetails: {
        create: {
          targetPaise: amount,
          minimumPaise: 2500000n,
          maxEquityBps: 1200,
          purpose: 'Prototype validation, customer interviews and onboarding.',
        },
      },
    };
  const openMarket = entry.sellingMode === 'OPEN_MARKETPLACE';
  return {
    acquisitionDetails: {
      create: {
        assetsIncluded: ['Fictional prototype and deployment notes'],
        assetsExcluded: ['Customer data and third-party service accounts'],
        sellerOwnershipRights: 'Fictional ownership declaration for this demo.',
        licenseInformation: 'Example only. No software licence is offered.',
        sourceCodeAvailability: 'AVAILABLE',
        businessModel: entry.businessModel,
        marketResearch: 'Synthetic diligence notes only.',
        transferConditions: entry.openForPractice
          ? 'Practice submissions use simulated amounts. No sale, payment or transfer takes place.'
          : 'Read-only demonstration. No sale or transfer takes place.',
        sellerDeclarationAcceptedAt: now,
        startingPricePaise: openMarket ? null : amount,
        currentBidPaise: openMarket ? null : amount,
        reservePricePaise: openMarket ? null : amount,
        minimumBidIncrementPaise: openMarket ? null : 500000n,
      },
    },
  };
}

function campaignWindow(entry, now) {
  const startsAt = new Date(now.getTime() - (entry.openForPractice ? 60_000 : 30 * day));
  if (entry.sellingMode === 'OPEN_MARKETPLACE') {
    const expectedPricePaise = BigInt(entry.terms) * 100n;
    return {
      startsAt,
      endsAt: null,
      sellingMode: entry.sellingMode,
      expectedPricePaise,
      expectedPricePublic: true,
      minimumOfferPaise: (expectedPricePaise * 8n) / 10n,
      offerVisibility: 'PRIVATE',
    };
  }
  if (entry.sellingMode === 'LIVE_NOW') {
    const endsAt = new Date(startsAt);
    endsAt.setUTCFullYear(endsAt.getUTCFullYear() + 2);
    return {
      startsAt,
      endsAt,
      sellingMode: entry.sellingMode,
      auctionDurationMinutes: (endsAt - startsAt) / 60_000,
    };
  }
  return {
    startsAt,
    endsAt: new Date(now.getTime() + (entry.openForPractice ? 30 * day : -day)),
  };
}

try {
  const owner = await database.user.upsert({
    where: { email: demoOwner },
    update: {},
    create: {
      email: demoOwner,
      name: 'VentureBid demonstration team',
      googleSubject: 'local-marketplace-demo',
    },
  });
  if (owner.passwordHash || owner.googleSubject !== 'local-marketplace-demo')
    throw new Error('Demo owner identity did not match the seed.');
  const prepared = [];
  for (const entry of entries) {
    if (entry.photoCover) {
      await access(new URL(`../services/demo/photos/${entry.photoCover}`, import.meta.url));
      prepared.push({
        entry,
        images: [
          {
            kind: 'COVER',
            position: 0,
            publicId: `demo-local/${entry.slug}/cover`,
            secureUrl: null,
          },
        ],
      });
      continue;
    }
    const images = await Promise.all(
      demoAssetKinds.map(async (kind, index) => ({
        kind: index === 0 ? 'LOGO' : index === 1 ? 'COVER' : 'SCREENSHOT',
        position: index < 2 ? 0 : index - 2,
        ...(await asset(entry.slug, kind)),
      })),
    );
    prepared.push({ entry, images });
  }
  const removed = await database.$transaction(
    async (tx) => {
      const [{ now }] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
      for (const { entry, images } of prepared) {
        const id = uuid(entry.slug);
        const existing = await tx.startup.findUnique({
          where: { id },
          select: { ownerId: true, isDemo: true },
        });
        if (existing && (!existing.isDemo || existing.ownerId !== owner.id))
          throw new Error('Demo startup identifier is already in use.');
        const fields = {
          name: entry.name,
          tagline: entry.tagline,
          industry: entry.industry,
          stage: entry.stage,
          problem: entry.problem,
          solution: entry.solution,
          description:
            entry.solution +
            (entry.photoCover
              ? ' This is a fictional startup. The cover photo is illustrative.'
              : ' The screens and business assumptions are fictional.'),
          businessModel: entry.businessModel,
          targetCustomers: entry.customers,
          techStack: entry.techStack,
          founderInfo: 'VentureBid demonstration team · fictional founder profile.',
          isDemo: true,
          status: 'PUBLISHED',
          visibility: 'PUBLIC',
        };
        await tx.startup.upsert({
          where: { id },
          create: { ...fields, id, ownerId: owner.id, publishedAt: now },
          update: fields,
        });
        for (const { kind, position, ...record } of images) {
          await tx.startupImage.upsert({
            where: { startupId_kind_position: { startupId: id, kind, position } },
            create: { startupId: id, kind, position, ...record },
            update: record,
          });
        }
        const campaignId = uuid(entry.slug + ':campaign');
        const auctionCampaignId = uuid(entry.slug + ':auction-v1');
        const current = await tx.campaign.findUnique({
          where: { id: campaignId },
          select: { startupId: true, founderId: true, sellingMode: true, type: true, status: true },
        });
        const existingAuction = await tx.campaign.findUnique({
          where: { id: auctionCampaignId },
          select: { startupId: true, founderId: true, sellingMode: true, type: true },
        });
        if (
          existingAuction &&
          (existingAuction.startupId !== id ||
            existingAuction.founderId !== owner.id ||
            existingAuction.type !== 'ACQUISITION' ||
            existingAuction.sellingMode !== 'LIVE_NOW')
        )
          throw new Error('Demo auction identifier is already in use.');
        if (current && (current.startupId !== id || current.founderId !== owner.id))
          throw new Error('Demo campaign identifier is already in use.');
        if (!current)
          await tx.campaign.create({
            data: {
              id: campaignId,
              startupId: id,
              founderId: owner.id,
              type: entry.type,
              title: 'Demo · ' + entry.name,
              description: entry.openForPractice
                ? `${entry.tagline} Open for practice ${entry.sellingMode === 'OPEN_MARKETPLACE' ? 'offers' : entry.type === 'ACQUISITION' ? 'bids' : 'proposals'} using simulated terms.`
                : `Fictional ${entry.type.toLowerCase()} example. Figures and terms are illustrative.`,
              ...campaignWindow(entry, now),
              status: entry.openForPractice ? 'ACTIVE' : 'CLOSED',
              visibility: 'PUBLIC',
              ...details(entry, now),
            },
          });
        else if (
          current.type === 'ACQUISITION' &&
          current.sellingMode === 'OPEN_MARKETPLACE' &&
          entry.sellingMode === 'LIVE_NOW' &&
          !existingAuction
        ) {
          const [offers, bids, proxies] = await Promise.all([
            tx.acquisitionOffer.count({ where: { campaignId } }),
            tx.acquisitionBid.count({ where: { campaignId } }),
            tx.proxyBid.count({ where: { campaignId } }),
          ]);
          if (offers || bids || proxies)
            throw new Error('Cannot convert a demo marketplace with existing activity.');
          const window = campaignWindow(entry, now);
          await tx.campaign.update({
            where: { id: campaignId },
            data: { status: 'CLOSED', version: { increment: 1 } },
          });
          await tx.campaign.create({
            data: {
              id: auctionCampaignId,
              startupId: id,
              founderId: owner.id,
              type: 'ACQUISITION',
              title: 'Demo Â· ' + entry.name,
              description: `${entry.tagline} Open for practice bids using simulated terms.`,
              ...window,
              status: 'ACTIVE',
              visibility: 'PUBLIC',
              ...details(entry, now),
            },
          });
        }
      }
      if (photosOnly) return { count: 0 };
      return tx.startup.deleteMany({
        where: {
          id: { in: legacyIds },
          ownerId: owner.id,
          isDemo: true,
          campaigns: { none: {} },
          images: { none: {} },
        },
      });
    },
    { timeout: 30000 },
  );
  console.log(
    `${entries.length} demo startups and campaigns seeded using ` +
      (photosOnly
        ? 'local photo covers.'
        : 'local photos and ' + (configured ? 'Cloudinary artwork.' : 'local fallback artwork.')) +
      ' Legacy demos removed: ' +
      removed.count +
      '.',
  );
} catch (error) {
  console.error('Demo seed could not complete.', error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
