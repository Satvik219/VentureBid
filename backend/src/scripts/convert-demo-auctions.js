// QuietDesk and FieldKind were originally seeded as private-offer demos.
// This guarded migration closes those records and creates activity-free demo auctions.
import { createHash } from 'node:crypto';
import { loadEnv } from '../config/env.js';
import { createDatabase } from '../config/infrastructure.js';

const ownerEmail = 'marketplace-demo@venturebid.example.invalid';
const apply = process.argv.includes('--apply');
const targets = [
  {
    name: 'QuietDesk',
    slug: 'quietdesk',
    startupId: '3ddfd4d2-3fb5-400d-acb5-cf7170d6b67e',
    campaignId: '2699e878-d6af-43cc-a856-961c8dd8e4b9',
    auctionCampaignId: demoUuid('quietdesk:auction-v1'),
    startingPricePaise: 18_000_000n,
  },
  {
    name: 'FieldKind',
    slug: 'fieldkind',
    startupId: '2fbbfc4c-283f-41ca-a0b7-d1b39f8fd517',
    campaignId: 'a94ea031-cb0b-4f2e-af41-047feade5121',
    auctionCampaignId: demoUuid('fieldkind:auction-v1'),
    startingPricePaise: 22_500_000n,
  },
];

function demoUuid(key) {
  const hash = createHash('sha256')
    .update('venturebid-demo-v2:' + key)
    .digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

const database = createDatabase(loadEnv().DATABASE_URL);

async function inspect(tx, target) {
  const auction = await tx.campaign.findUnique({
    where: { id: target.auctionCampaignId },
    include: { acquisitionDetails: true },
  });
  if (auction) {
    const source = await tx.campaign.findUnique({
      where: { id: target.campaignId },
      select: { startupId: true, sellingMode: true, status: true },
    });
    if (
      !source ||
      source.startupId !== target.startupId ||
      source.sellingMode !== 'OPEN_MARKETPLACE' ||
      source.status !== 'CLOSED' ||
      auction.startupId !== target.startupId ||
      auction.type !== 'ACQUISITION' ||
      auction.sellingMode !== 'LIVE_NOW' ||
      auction.status !== 'ACTIVE' ||
      auction.startsAt > new Date() ||
      !auction.endsAt ||
      auction.endsAt <= new Date() ||
      auction.acquisitionDetails?.startingPricePaise !== target.startingPricePaise ||
      auction.acquisitionDetails?.currentBidPaise !== target.startingPricePaise ||
      auction.acquisitionDetails?.bidSequence !== 0n
    ) {
      throw new Error(`${target.name} auction record did not match the expected live demo.`);
    }
    return { target, alreadyConverted: true, endsAt: auction.endsAt };
  }

  const campaign = await tx.campaign.findUnique({
    where: { id: target.campaignId },
    include: {
      startup: { include: { owner: { select: { email: true } } } },
      acquisitionDetails: true,
    },
  });
  if (
    !campaign ||
    campaign.startupId !== target.startupId ||
    campaign.startup.name !== target.name ||
    campaign.startup.owner.email !== ownerEmail ||
    !campaign.startup.isDemo ||
    campaign.startup.status !== 'PUBLISHED' ||
    campaign.startup.visibility !== 'PUBLIC' ||
    campaign.type !== 'ACQUISITION' ||
    campaign.visibility !== 'PUBLIC'
  ) {
    throw new Error(`${target.name} did not match the approved public demo record.`);
  }
  if (campaign.sellingMode !== 'OPEN_MARKETPLACE' || campaign.status !== 'ACTIVE') {
    throw new Error(`${target.name} is not an active open-marketplace demo.`);
  }

  const [offers, bids, proxies] = await Promise.all([
    tx.acquisitionOffer.count({ where: { campaignId: target.campaignId } }),
    tx.acquisitionBid.count({ where: { campaignId: target.campaignId } }),
    tx.proxyBid.count({ where: { campaignId: target.campaignId } }),
  ]);
  if (offers || bids || proxies || campaign.acceptedOfferId) {
    throw new Error(`${target.name} has existing activity; refusing to reset it.`);
  }
  return {
    target,
    alreadyConverted: false,
    founderId: campaign.founderId,
    acquisitionDetails: campaign.acquisitionDetails,
  };
}

try {
  const result = await database.$transaction(async (tx) => {
    const plans = [];
    for (const target of targets) {
      if (apply) {
        await tx.$queryRaw`
          SELECT c.id FROM campaigns c
          JOIN startups s ON s.id = c.startup_id
          WHERE c.id = ${target.campaignId}::uuid
            AND s.id = ${target.startupId}::uuid
          FOR UPDATE OF c, s
        `;
      }
      const plan = await inspect(tx, target);
      plans.push(plan);
      if (!apply || plan.alreadyConverted) continue;

      const [{ now }] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
      const startsAt = new Date(now.getTime() - 60_000);
      const endsAt = new Date(startsAt);
      endsAt.setUTCFullYear(endsAt.getUTCFullYear() + 2);
      await tx.campaign.update({
        where: { id: target.campaignId },
        data: { status: 'CLOSED', version: { increment: 1 } },
      });
      await tx.campaign.create({
        data: {
          id: target.auctionCampaignId,
          startupId: target.startupId,
          founderId: plan.founderId,
          type: 'ACQUISITION',
          title: `Demo · ${target.name}`,
          description: `${campaignDescription(target.name)} Open for practice bids using simulated terms.`,
          sellingMode: 'LIVE_NOW',
          status: 'ACTIVE',
          visibility: 'PUBLIC',
          startsAt,
          endsAt,
          auctionDurationMinutes: Math.round((endsAt - startsAt) / 60_000),
          acquisitionDetails: {
            create: {
              assetsIncluded: plan.acquisitionDetails.assetsIncluded,
              assetsExcluded: plan.acquisitionDetails.assetsExcluded,
              sellerOwnershipRights: plan.acquisitionDetails.sellerOwnershipRights,
              licenseInformation: plan.acquisitionDetails.licenseInformation,
              sourceCodeAvailability: plan.acquisitionDetails.sourceCodeAvailability,
              demoUrl: plan.acquisitionDetails.demoUrl,
              technicalDocumentationUrl: plan.acquisitionDetails.technicalDocumentationUrl,
              businessModel: plan.acquisitionDetails.businessModel,
              marketResearch: plan.acquisitionDetails.marketResearch,
              transferConditions:
                'Practice bids use simulated amounts. No sale, payment or transfer takes place.',
              sellerDeclarationAcceptedAt: now,
              startingPricePaise: target.startingPricePaise,
              currentBidPaise: target.startingPricePaise,
              reservePricePaise: target.startingPricePaise,
              reservePricePublic: false,
              minimumBidIncrementPaise: 500_000n,
              reserveMet: false,
              bidSequence: 0n,
              extensionCount: 0,
            },
          },
        },
      });
    }
    return plans.map(({ target, alreadyConverted, endsAt }) => ({
      startup: target.name,
      mode: alreadyConverted
        ? 'already LIVE_NOW'
        : apply
          ? 'converted to LIVE_NOW'
          : 'ready to convert',
      startingPricePaise: target.startingPricePaise.toString(),
      ...(endsAt && { endsAt: endsAt.toISOString() }),
    }));
  });
  console.log(JSON.stringify({ mode: apply ? 'applied' : 'dry-run', campaigns: result }, null, 2));
} catch (error) {
  console.error('Demo auction conversion stopped:', error.message);
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}

function campaignDescription(name) {
  return name === 'QuietDesk'
    ? 'Manage bookings and room availability for independent coworking studios.'
    : 'Give greenhouse teams one place to plan irrigation and review field readings.';
}
