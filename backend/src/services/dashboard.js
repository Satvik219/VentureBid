// Dashboard ke records owner/participant ID se scope hote hain, public campaign access se nahi.
const campaignSummary = {
  id: true,
  title: true,
  type: true,
  sellingMode: true,
  status: true,
  startupId: true,
};
const startupSummary = { id: true, name: true, status: true, industry: true };
const orderBy = { updatedAt: 'desc' };
const pageLimit = 40;

export function createDashboard(database, marketplace) {
  const campaigns = (userId, where = {}) =>
    database.campaign.findMany({
      where: { founderId: userId, ...where },
      select: campaignSummary,
      orderBy,
      take: pageLimit,
    });
  const bidWhere = (userId) => ({ bidderId: userId });
  const visibleAuction = { status: { in: ['ACTIVE', 'SCHEDULED'] }, visibility: 'PUBLIC' };
  return {
    startups: (userId) =>
      database.startup.findMany({
        where: { ownerId: userId },
        select: startupSummary,
        orderBy,
        take: pageLimit,
      }),
    campaigns,
    async proposals(userId) {
      const [funding, partnerships] = await Promise.all([
        database.fundingProposal.findMany({
          where: { investorId: userId },
          select: {
            id: true,
            status: true,
            revision: true,
            investmentPaise: true,
            equityBps: true,
            campaign: { select: campaignSummary },
          },
          orderBy,
          take: pageLimit,
        }),
        database.partnershipProposal.findMany({
          where: { candidateId: userId },
          select: {
            id: true,
            status: true,
            revision: true,
            weeklyHours: true,
            requestedOwnershipBps: true,
            campaign: { select: campaignSummary },
          },
          orderBy,
          take: pageLimit,
        }),
      ]);
      return {
        funding: funding.map(({ investmentPaise, ...row }) => ({
          ...row,
          investmentPaise: investmentPaise.toString(),
        })),
        partnerships,
      };
    },
    async bids(userId) {
      const rows = await database.acquisitionBid.findMany({
        where: bidWhere(userId),
        orderBy: { createdAt: 'desc' },
        take: pageLimit,
        select: {
          id: true,
          amountPaise: true,
          source: true,
          createdAt: true,
          campaign: { select: campaignSummary },
        },
      });
      return rows.map(({ amountPaise, ...row }) => ({
        ...row,
        amountPaise: amountPaise.toString(),
      }));
    },
    async activeAuctions(userId) {
      return database.campaign.findMany({
        where: {
          ...visibleAuction,
          sellingMode: { in: ['LIVE_NOW', 'SCHEDULED_AUCTION'] },
          OR: [
            { founderId: userId },
            { acquisitionBids: { some: bidWhere(userId) } },
            { acquisitionDetails: { proxyBids: { some: { ...bidWhere(userId), active: true } } } },
          ],
        },
        select: campaignSummary,
        orderBy,
        take: pageLimit,
      });
    },
    async proxyBids(userId) {
      const rows = await database.proxyBid.findMany({
        where: { ...bidWhere(userId), active: true },
        orderBy,
        take: pageLimit,
        select: {
          id: true,
          active: true,
          maximumPaise: true,
          incrementPaise: true,
          campaign: {
            select: {
              highestBidderId: true,
              currentBidPaise: true,
              campaign: { select: campaignSummary },
            },
          },
        },
      });
      return rows.map(({ maximumPaise, incrementPaise, campaign, ...row }) => ({
        ...row,
        maximumPaise: maximumPaise.toString(),
        incrementPaise: incrementPaise?.toString() ?? null,
        isLeading: campaign.highestBidderId === userId,
        limitReached: currentLimit(maximumPaise, campaign.currentBidPaise),
        campaign: campaign.campaign,
      }));
    },
    acquisitionOffers: (userId) => marketplace.dashboard(userId),
    selectedDeals: (userId) =>
      database.campaign.findMany({
        where: {
          status: 'SELECTED',
          OR: [
            { founderId: userId },
            { fundingProposals: { some: { investorId: userId, status: 'SELECTED' } } },
            { partnershipProposals: { some: { candidateId: userId, status: 'SELECTED' } } },
            { acquisitionDetails: { winnerId: userId } },
            { acceptedOffer: { buyerId: userId } },
          ],
        },
        select: campaignSummary,
        orderBy,
        take: pageLimit,
      }),
    async overview(userId) {
      const founder = { founderId: userId };
      const [
        startups,
        activeCampaigns,
        fundingReceived,
        partnershipReceived,
        offersReceived,
        activeBids,
        proxySettings,
        selectedCampaigns,
        saved,
        accessRequests,
        documents,
        myAccess,
      ] = await Promise.all([
        database.startup.count({ where: { ownerId: userId } }),
        database.campaign.count({ where: { ...founder, status: 'ACTIVE' } }),
        database.fundingProposal.count({ where: { campaign: founder } }),
        database.partnershipProposal.count({ where: { campaign: founder } }),
        database.acquisitionOffer.count({ where: { campaign: founder } }),
        database.acquisitionBid.count({
          where: { ...bidWhere(userId), campaign: { status: 'ACTIVE' } },
        }),
        database.proxyBid.count({
          where: {
            ...bidWhere(userId),
            active: true,
            campaign: { campaign: { status: 'ACTIVE' } },
          },
        }),
        database.campaign.count({ where: { ...founder, status: 'SELECTED' } }),
        database.watchlistItem.count({ where: { userId } }),
        database.dataRoomAccess.findMany({
          where: { startup: { ownerId: userId } },
          orderBy,
          take: 20,
          select: {
            id: true,
            status: true,
            user: { select: { name: true } },
            startup: { select: startupSummary },
          },
        }),
        database.startupDocument.findMany({
          where: { startup: { ownerId: userId }, deletedAt: null },
          orderBy,
          take: 20,
          select: { id: true, name: true, status: true, startup: { select: startupSummary } },
        }),
        database.dataRoomAccess.findMany({
          where: { userId },
          orderBy,
          take: 20,
          select: { id: true, status: true, startup: { select: startupSummary } },
        }),
      ]);
      return {
        counts: {
          startups,
          activeCampaigns,
          fundingReceived,
          partnershipReceived,
          offersReceived,
          activeBids,
          proxySettings,
          selectedCampaigns,
          saved,
        },
        accessRequests,
        documents,
        myAccess,
      };
    },
  };
}

const currentLimit = (maximum, bid) => bid != null && maximum <= bid;
