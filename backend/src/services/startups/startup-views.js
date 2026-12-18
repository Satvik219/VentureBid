// Public response ko explicit select se limit karte hain. Isse owner IDs,
// storage keys aur draft-only fields galti se directory response me nahi aate.
export const imageSelect = {
  id: true,
  kind: true,
  position: true,
  publicId: true,
  secureUrl: true,
};

const images = {
  orderBy: [{ kind: 'asc' }, { position: 'asc' }],
  select: imageSelect,
};

const campaignPreview = {
  where: {
    visibility: 'PUBLIC',
    status: { in: ['ACTIVE', 'SCHEDULED', 'CLOSED', 'SELECTED', 'NO_DEAL'] },
  },
  orderBy: { startsAt: 'desc' },
  take: 1,
  select: {
    id: true,
    type: true,
    title: true,
    status: true,
    sellingMode: true,
    startsAt: true,
    endsAt: true,
    offersCloseAt: true,
    expectedPricePaise: true,
    minimumOfferPaise: true,
    expectedPricePublic: true,
    minimumOfferPublic: true,
    fundingDetails: { select: { targetPaise: true } },
    acquisitionDetails: {
      select: { startingPricePaise: true, currentBidPaise: true, highestBidderId: true },
    },
  },
};

export const cardSelect = {
  id: true,
  name: true,
  tagline: true,
  industry: true,
  stage: true,
  publishedAt: true,
  isDemo: true,
  campaigns: campaignPreview,
  images: {
    ...images,
    where: {
      OR: [
        { kind: { in: ['LOGO', 'COVER'] } },
        { kind: 'SCREENSHOT', position: 0, startup: { isDemo: true } },
      ],
    },
  },
};

export const detailSelect = {
  ...cardSelect,
  images,
  problem: true,
  solution: true,
  description: true,
  businessModel: true,
  targetCustomers: true,
  techStack: true,
  founderInfo: true,
  teamSize: true,
  traction: true,
  revenue: true,
  demoUrl: true,
  websiteUrl: true,
};

export const ownerSelect = { ...detailSelect, status: true, visibility: true, updatedAt: true };

export function startupView({ images, campaigns, ...startup }, storage) {
  const campaign = campaigns?.[0];
  return {
    ...startup,
    campaign: campaign
      ? {
          id: campaign.id,
          type: campaign.type,
          title: campaign.title,
          status: campaign.status,
          sellingMode: campaign.sellingMode,
          startsAt: campaign.startsAt,
          endsAt: campaign.endsAt,
          offersCloseAt: campaign.offersCloseAt,
          expectedPricePaise: campaign.expectedPricePublic
            ? (campaign.expectedPricePaise?.toString() ?? null)
            : null,
          minimumOfferPaise: campaign.minimumOfferPublic
            ? (campaign.minimumOfferPaise?.toString() ?? null)
            : null,
          currentBidPaise: campaign.acquisitionDetails?.currentBidPaise?.toString() ?? null,
          hasHighestBid: Boolean(campaign.acquisitionDetails?.highestBidderId),
          amountPaise:
            (
              campaign.fundingDetails?.targetPaise ??
              campaign.acquisitionDetails?.startingPricePaise
            )?.toString() ?? null,
        }
      : null,
    images: images.map(({ publicId, secureUrl: _secureUrl, ...image }) => ({
      ...image,
      url: storage.url(publicId),
    })),
  };
}
