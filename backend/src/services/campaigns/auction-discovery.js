// Explicit filters PostgreSQL me apply hote hain. Browser ko public auction fields hi milte hain.
import { AppError } from '../../utils/app-error.js';
import { demoVisibility } from '../startups/public-demo.js';

const finished = ['CLOSED', 'SELECTED', 'NO_DEAL', 'CANCELLED'];
const startupSelect = {
  id: true,
  name: true,
  tagline: true,
  industry: true,
  stage: true,
  isDemo: true,
  images: {
    select: { id: true, kind: true, position: true, publicId: true },
    orderBy: { position: 'asc' },
  },
};
const roomStartup = {
  ...startupSelect,
  problem: true,
  solution: true,
  businessModel: true,
  techStack: true,
  founderInfo: true,
  description: true,
  owner: { select: { name: true, headline: true, avatarUrl: true } },
};
const auctionSelect = {
  id: true,
  startupId: true,
  title: true,
  description: true,
  sellingMode: true,
  status: true,
  startsAt: true,
  endsAt: true,
  updatedAt: true,
  version: true,
  auctionDurationMinutes: true,
  startup: { select: startupSelect },
  acquisitionDetails: {
    select: {
      startingPricePaise: true,
      currentBidPaise: true,
      minimumBidIncrementPaise: true,
      highestBidderId: true,
      reservePricePaise: true,
      reservePricePublic: true,
      reserveMet: true,
      bidSequence: true,
      extensionCount: true,
      maxExtensions: true,
    },
  },
};

function priceRange(minimum, maximum) {
  return { ...(minimum && { gte: BigInt(minimum) }), ...(maximum && { lte: BigInt(maximum) }) };
}

export function createAuctionDiscovery(
  database,
  storage,
  presence,
  includeDemos,
  approvedDemoIds = [],
) {
  const base = {
    type: 'ACQUISITION',
    sellingMode: { in: ['LIVE_NOW', 'SCHEDULED_AUCTION'] },
    startup: {
      status: 'PUBLISHED',
      visibility: 'PUBLIC',
      ...demoVisibility(includeDemos, approvedDemoIds),
    },
  };
  function view(row, now) {
    const { acquisitionDetails: details, startup, ...auction } = row;
    const leading = Boolean(details.highestBidderId);
    const amount = details.currentBidPaise;
    return {
      ...auction,
      isDemoPreview: !includeDemos && startup.isDemo,
      startup: {
        ...startup,
        images: startup.images.map(({ publicId, ...media }) => ({
          ...media,
          url: storage.url(publicId),
        })),
      },
      serverTime: now.toISOString(),
      participants: presence.count(row.id),
      startsAt: row.startsAt,
      durationMinutes:
        row.auctionDurationMinutes ?? Math.round((row.endsAt - row.startsAt) / 60_000),
      startingPricePaise: details.startingPricePaise.toString(),
      currentBidPaise: leading ? amount.toString() : null,
      minimumNextBidPaise: (leading
        ? amount + details.minimumBidIncrementPaise
        : details.startingPricePaise
      ).toString(),
      bidCount: Number(details.bidSequence),
      reserveMet: details.reserveMet,
      reservePricePaise: details.reservePricePublic ? details.reservePricePaise.toString() : null,
      extensionCount: details.extensionCount,
      maxExtensions: details.maxExtensions,
      outcome:
        row.status === 'CANCELLED'
          ? 'CANCELLED'
          : row.status === 'SELECTED'
            ? 'PROSPECTIVE_BUYER_SELECTED'
            : finished.includes(row.status)
              ? leading
                ? 'RESERVE_NOT_MET'
                : 'NO_BIDS'
              : null,
    };
  }

  async function addResultAliases(client, rows, auctions) {
    const winners = new Map(
      rows
        .filter((row) => row.status === 'SELECTED')
        .map((row) => [row.id, row.acquisitionDetails.highestBidderId]),
    );
    if (!winners.size) return auctions;
    const history = await client.acquisitionBid.groupBy({
      by: ['campaignId', 'bidderId'],
      where: { campaignId: { in: [...winners.keys()] } },
      _min: { sequence: true },
      orderBy: [{ campaignId: 'asc' }, { _min: { sequence: 'asc' } }],
    });
    const positions = new Map();
    const aliases = new Map();
    for (const { campaignId, bidderId } of history) {
      const position = (positions.get(campaignId) ?? 0) + 1;
      positions.set(campaignId, position);
      if (winners.get(campaignId) === bidderId) aliases.set(campaignId, `Bidder ${position}`);
    }
    return auctions.map((item) =>
      aliases.has(item.id) ? { ...item, prospectiveBuyer: aliases.get(item.id) } : item,
    );
  }

  async function get(id) {
    const row = await database.campaign.findFirst({
      where: {
        ...base,
        id,
        visibility: 'PUBLIC',
        status: { not: 'DRAFT' },
      },
      select: { ...auctionSelect, startup: { select: roomStartup } },
    });
    if (!row) throw new AppError(404, 'AUCTION_NOT_FOUND', 'Auction not found.');
    const [clock] = await database.$queryRaw`SELECT clock_timestamp() AS now`;
    const [auction] = await addResultAliases(database, [row], [view(row, clock.now)]);
    return auction;
  }
  async function list(section, query) {
    return database.$transaction(
      async (tx) => {
        const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
        const now = clock.now;
        const stage = {
          live: {
            visibility: 'PUBLIC',
            status: 'ACTIVE',
            startsAt: { lte: now },
            endsAt: { gt: now },
          },
          upcoming: { visibility: 'PUBLIC', status: 'SCHEDULED', startsAt: { gt: now } },
          closed: { visibility: 'PUBLIC', status: { in: finished } },
        }[section];
        const words = query.q?.split(/\s+/).filter(Boolean).slice(0, 12) ?? [];
        const where = {
          ...base,
          ...stage,
          ...(query.status && { AND: [{ status: query.status }] }),
          ...(query.recent && { createdAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } }),
          ...(query.endingSoon && {
            AND: [
              { status: 'ACTIVE', endsAt: { gt: now, lte: new Date(now.getTime() + 86_400_000) } },
              ...(query.status ? [{ status: query.status }] : []),
            ],
          }),
          startup: {
            ...base.startup,
            ...(query.industry && { industry: query.industry }),
            ...(query.stage && { stage: query.stage }),
            AND: words.map((word) => ({
              OR: ['name', 'tagline', 'description'].map((field) => ({
                [field]: { contains: word, mode: 'insensitive' },
              })),
            })),
          },
          acquisitionDetails: {
            startingPricePaise: priceRange(query.startMin, query.startMax),
            ...((query.bidMin || query.bidMax) && {
              highestBidderId: { not: null },
              currentBidPaise: priceRange(query.bidMin, query.bidMax),
            }),
          },
        };
        const order = {
          price: { acquisitionDetails: { startingPricePaise: 'asc' } },
          bid: { acquisitionDetails: { currentBidPaise: 'desc' } },
          recent: { createdAt: 'desc' },
          time:
            section === 'closed'
              ? { updatedAt: 'desc' }
              : section === 'upcoming'
                ? { startsAt: 'asc' }
                : { endsAt: 'asc' },
        }[query.sort];
        const total = await tx.campaign.count({ where });
        const rows = await tx.campaign.findMany({
          where,
          select: auctionSelect,
          orderBy: [order, { id: 'asc' }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        });
        return {
          auctions: await addResultAliases(
            tx,
            rows,
            rows.map((row) => view(row, now)),
          ),
          total,
          page: query.page,
          limit: query.limit,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  return { list, get };
}
