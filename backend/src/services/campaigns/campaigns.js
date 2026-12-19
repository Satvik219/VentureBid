// Campaign lifecycle PostgreSQL me authoritative rehta hai. Mutations short
// transactions me campaign row lock leti hain; transient failure par poora kaam rollback hota hai.
import { AppError } from '../../utils/app-error.js';
import { runIdempotent } from './idempotency.js';
import { rejectRemainingOffers } from './marketplace-offers.js';
import { lockOwnedStartup } from '../startups/startup-ownership.js';
import { demoVisibility } from '../startups/public-demo.js';

const publicStartup = { status: 'PUBLISHED', visibility: 'PUBLIC' };

const campaignInclude = {
  fundingDetails: true,
  partnershipDetails: true,
  acquisitionDetails: true,
  startup: {
    select: {
      id: true,
      name: true,
      tagline: true,
      industry: true,
      stage: true,
      isDemo: true,
      status: true,
      visibility: true,
      images: {
        orderBy: [{ kind: 'asc' }, { position: 'asc' }],
        select: { id: true, kind: true, position: true, publicId: true },
      },
    },
  },
};
const ownerError = () => new AppError(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found.');
const jsonPaise = (value) => (value == null ? null : value.toString());
const privateOfferMode = 'OPEN_MARKETPLACE';
const auctionEnd = (start, minutes) => new Date(start.getTime() + minutes * 60_000);

function modeConfiguration(input, now) {
  const open = input.sellingMode === privateOfferMode;
  const startsAt = input.startsAt ?? now;
  if ((input.startsAt && startsAt <= now) || (input.offersCloseAt && input.offersCloseAt <= now))
    throw new AppError(400, 'INVALID_CAMPAIGN_WINDOW', 'Choose a date and time in the future.');
  const { ownershipDeclarationAccepted: _declaration, ...details } = input.details;
  const startingPricePaise = open ? null : BigInt(details.startingPricePaise);
  return {
    fields: {
      title: input.title,
      description: input.description,
      sellingMode: input.sellingMode,
      startsAt,
      endsAt: open ? null : auctionEnd(startsAt, input.durationMinutes),
      auctionDurationMinutes: open ? null : input.durationMinutes,
      offersCloseAt: input.offersCloseAt ?? null,
      expectedPricePaise: input.expectedPricePaise ? BigInt(input.expectedPricePaise) : null,
      minimumOfferPaise: input.minimumOfferPaise ? BigInt(input.minimumOfferPaise) : null,
      expectedPricePublic: input.expectedPricePublic ?? false,
      minimumOfferPublic: input.minimumOfferPublic ?? false,
      negotiationAllowed: input.negotiationAllowed ?? true,
      marketplaceTerms: input.marketplaceTerms ?? '',
      offerVisibility: 'PRIVATE',
    },
    details: {
      ...details,
      startingPricePaise,
      reservePricePaise: open ? null : BigInt(details.reservePricePaise),
      reservePricePublic: details.reservePricePublic ?? false,
      currentBidPaise: startingPricePaise,
      minimumBidIncrementPaise: open ? null : BigInt(details.minimumBidIncrementPaise),
      maxExtensions: input.antiSniping ? 10 : 0,
      sellerDeclarationAcceptedAt: now,
    },
  };
}

const campaignView = (campaign, userId, storage) => {
  const {
    acquisitionDetails,
    expectedPricePaise,
    minimumOfferPaise,
    acceptedOfferId,
    ...safeCampaign
  } = campaign;
  const isFounder = userId === campaign.founderId;
  const marketplace = campaign.sellingMode === privateOfferMode;
  const acquisition = campaign.type === 'ACQUISITION';
  return {
    ...safeCampaign,
    ...(acquisition && {
      listingStatus: campaign.status,
      auctionStatus: marketplace ? null : campaign.status,
      scheduledStartAt: campaign.sellingMode === 'SCHEDULED_AUCTION' ? campaign.startsAt : null,
    }),
    expectedPricePaise:
      isFounder || campaign.expectedPricePublic ? jsonPaise(expectedPricePaise) : null,
    minimumOfferPaise:
      isFounder || campaign.minimumOfferPublic ? jsonPaise(minimumOfferPaise) : null,
    ...(isFounder && { acceptedOfferId }),
    startup: safeCampaign.startup && {
      id: safeCampaign.startup.id,
      name: safeCampaign.startup.name,
      tagline: safeCampaign.startup.tagline,
      industry: safeCampaign.startup.industry,
      stage: safeCampaign.startup.stage,
      isDemo: safeCampaign.startup.isDemo,
      images: (safeCampaign.startup.images ?? []).map(({ publicId, ...image }) => ({
        ...image,
        url: storage?.url(publicId) ?? null,
      })),
    },
    fundingDetails: campaign.fundingDetails && {
      ...campaign.fundingDetails,
      targetPaise: jsonPaise(campaign.fundingDetails.targetPaise),
      minimumPaise: jsonPaise(campaign.fundingDetails.minimumPaise),
    },
    partnershipDetails: campaign.partnershipDetails && {
      ...campaign.partnershipDetails,
      capitalContributionPaise: jsonPaise(campaign.partnershipDetails.capitalContributionPaise),
    },
    acquisitionDetails:
      acquisitionDetails &&
      (() => {
        const {
          reservePricePaise,
          highestBidderId,
          winnerId,
          sellerDeclarationAcceptedAt: _declarationAt,
          bidSequence: _bidSequence,
          ...details
        } = acquisitionDetails;
        return {
          ...details,
          startingPricePaise: jsonPaise(details.startingPricePaise),
          currentBidPaise: jsonPaise(details.currentBidPaise),
          minimumBidIncrementPaise: jsonPaise(details.minimumBidIncrementPaise),
          reservePricePaise:
            userId === campaign.founderId || details.reservePricePublic
              ? jsonPaise(reservePricePaise)
              : null,
          hasHighestBid: Boolean(highestBidderId),
          hasWinner: Boolean(winnerId),
        };
      })(),
  };
};

export function createCampaignService(
  database,
  storage,
  includeDemos = true,
  approvedDemoIds = [],
) {
  const demoFilter = demoVisibility(includeDemos, approvedDemoIds);
  async function lockCampaign(tx, campaignId) {
    const [row] = await tx.$queryRaw`
      SELECT id FROM campaigns WHERE id = ${campaignId}::uuid FOR UPDATE
    `;
    if (!row) throw ownerError();
    // Lock ke baad clock read karte hain, taaki deadline validation stale na ho.
    const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
    return {
      campaign: await tx.campaign.findUnique({ where: { id: campaignId } }),
      now: clock.now,
    };
  }

  async function ownedCampaign(tx, campaignId, userId) {
    const { campaign } = await lockCampaign(tx, campaignId);
    if (campaign.founderId !== userId) throw ownerError();
    if (!includeDemos) {
      const startup = await tx.startup.findUnique({
        where: { id: campaign.startupId },
        select: { isDemo: true },
      });
      if (startup.isDemo) throw ownerError();
    }
    return campaign;
  }

  return {
    async list({ type, status, startupId, sellingMode, page, limit }, userId) {
      const publicCampaign = {
        visibility: 'PUBLIC',
        status: { not: 'DRAFT' },
        startup: publicStartup,
      };
      const where = {
        startup: demoFilter,
        ...(type && { type }),
        ...(sellingMode && { sellingMode }),
        ...(startupId && { startupId }),
        ...(status && { status }),
        OR: userId ? [publicCampaign, { founderId: userId }] : [publicCampaign],
        ...(!status && {
          status: { in: ['SCHEDULED', 'ACTIVE', 'CLOSED', 'SELECTED', 'NO_DEAL'] },
        }),
      };
      const [rows, total] = await database.$transaction([
        database.campaign.findMany({
          where,
          include: campaignInclude,
          orderBy: [{ startsAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        database.campaign.count({ where }),
      ]);
      const campaigns = await Promise.all(
        rows.map(async (campaign) => {
          const activeProposalCount =
            campaign.type === 'FUNDING'
              ? await database.fundingProposal.count({
                  where: { campaignId: campaign.id, status: { in: ['ACTIVE', 'SELECTED'] } },
                })
              : campaign.type === 'PARTNERSHIP'
                ? await database.partnershipProposal.count({
                    where: { campaignId: campaign.id, status: { in: ['ACTIVE', 'SELECTED'] } },
                  })
                : campaign.sellingMode === privateOfferMode
                  ? 0
                  : await database.acquisitionBid.count({ where: { campaignId: campaign.id } });
          return {
            ...campaignView(campaign, userId, storage),
            activeProposalCount,
            isDemoPreview: !includeDemos && campaign.startup.isDemo,
          };
        }),
      );
      return { campaigns, total, page, limit };
    },

    async get(campaignId, userId) {
      const campaign = await database.campaign.findUnique({
        where: { id: campaignId },
        include: campaignInclude,
      });
      if (
        !campaign ||
        (!includeDemos &&
          campaign.startup.isDemo &&
          (!approvedDemoIds.includes(campaign.startupId) ||
            campaign.visibility !== 'PUBLIC' ||
            campaign.status === 'DRAFT' ||
            campaign.startup.status !== 'PUBLISHED' ||
            campaign.startup.visibility !== 'PUBLIC')) ||
        ((campaign.visibility !== 'PUBLIC' ||
          campaign.status === 'DRAFT' ||
          campaign.startup.status !== 'PUBLISHED' ||
          campaign.startup.visibility !== 'PUBLIC') &&
          campaign.founderId !== userId)
      )
        throw ownerError();
      const [clock] = await database.$queryRaw`SELECT clock_timestamp() AS now`;
      const isFounder = campaign.founderId === userId;
      const proposalWhere = { campaignId, status: { in: ['ACTIVE', 'SELECTED'] } };
      const count =
        campaign.type === 'FUNDING'
          ? await database.fundingProposal.count({ where: proposalWhere })
          : campaign.type === 'PARTNERSHIP'
            ? await database.partnershipProposal.count({ where: proposalWhere })
            : campaign.sellingMode === privateOfferMode
              ? 0
              : await database.acquisitionBid.count({ where: { campaignId } });
      const result = campaignView(campaign, userId, storage);
      result.activeProposalCount = count;
      result.isFounder = isFounder;
      result.isDemoPreview = !includeDemos && campaign.startup.isDemo;
      if (result.isDemoPreview) result.demoDataRoomEnabled = true;
      result.serverTime = clock.now.toISOString();
      if (!result.isDemoPreview && campaign.offerVisibility === 'PUBLIC_TERMS')
        result.publicOffers = await this.listProposals(campaignId, userId);
      return result;
    },

    async create(startupId, founderId, input) {
      try {
        return await database.$transaction(async (tx) => {
          const [startup] = await tx.$queryRaw`
            SELECT id, owner_id, status, stage, is_demo FROM startups WHERE id = ${startupId}::uuid FOR UPDATE
          `;
          if (!startup || startup.owner_id !== founderId || (!includeDemos && startup.is_demo))
            throw new AppError(404, 'STARTUP_NOT_FOUND', 'Startup not found.');
          if (startup.status !== 'PUBLISHED')
            throw new AppError(
              409,
              'STARTUP_NOT_PUBLISHED',
              'Publish the startup before creating a campaign.',
            );
          if (input.type === 'ACQUISITION' && (!startup.stage || startup.stage === 'IDEA'))
            throw new AppError(
              409,
              'ASSET_NOT_TRANSFERABLE',
              'Only an existing product or software asset can be listed for acquisition.',
            );
          if (!input.sellingMode && input.endsAt <= input.startsAt)
            throw new AppError(
              400,
              'INVALID_CAMPAIGN_WINDOW',
              'End time must be after the start time.',
            );
          const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
          if (input.sellingMode) {
            const config = modeConfiguration(input, clock.now);
            const draft = await tx.campaign.create({
              data: {
                startupId,
                founderId,
                type: 'ACQUISITION',
                ...config.fields,
                acquisitionDetails: { create: config.details },
              },
              include: campaignInclude,
            });
            return campaignView(draft, founderId, storage);
          }
          const details = input.details;
          const { ownershipDeclarationAccepted: _accepted, ...acquisitionInput } = details;
          const campaign = await tx.campaign.create({
            data: {
              startupId,
              founderId,
              type: input.type,
              title: input.title,
              description: input.description,
              startsAt: input.startsAt,
              endsAt: input.endsAt,
              visibility: 'PRIVATE',
              offerVisibility: input.offerVisibility,
              status: 'DRAFT',
              ...(input.type === 'FUNDING'
                ? {
                    fundingDetails: {
                      create: {
                        ...input.details,
                        targetPaise: BigInt(input.details.targetPaise),
                        minimumPaise: BigInt(input.details.minimumPaise),
                      },
                    },
                  }
                : input.type === 'PARTNERSHIP'
                  ? {
                      partnershipDetails: {
                        create: {
                          ...input.details,
                          capitalContributionPaise:
                            input.details.capitalContributionPaise == null
                              ? null
                              : BigInt(input.details.capitalContributionPaise),
                        },
                      },
                    }
                  : {
                      acquisitionDetails: {
                        create: {
                          ...acquisitionInput,
                          startingPricePaise: BigInt(details.startingPricePaise),
                          reservePricePaise: BigInt(details.reservePricePaise),
                          minimumBidIncrementPaise: BigInt(details.minimumBidIncrementPaise),
                          currentBidPaise: BigInt(details.startingPricePaise),
                          sellerDeclarationAcceptedAt: clock.now,
                        },
                      },
                    }),
            },
            include: campaignInclude,
          });
          return campaignView(campaign, founderId, storage);
        });
      } catch (error) {
        if (error.code === 'P2002')
          throw new AppError(
            409,
            'ACTIVE_CAMPAIGN_EXISTS',
            'This startup already has a scheduled or active campaign.',
          );
        throw error;
      }
    },

    async editMode(campaignId, userId, key, input) {
      return database.$transaction(async (tx) => {
        const campaign = await ownedCampaign(tx, campaignId, userId);
        if (campaign.type !== 'ACQUISITION') throw ownerError();
        return runIdempotent(
          tx,
          {
            userId,
            campaignId,
            key,
            scope: 'acquisition-mode',
            payload: { campaignId, input: JSON.parse(JSON.stringify(input)) },
          },
          async () => {
            if (campaign.status !== 'DRAFT')
              throw new AppError(
                409,
                'SELLING_MODE_LOCKED',
                'Selling mode can only change on a draft.',
              );
            const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
            const config = modeConfiguration(input, clock.now);
            const draft = await tx.campaign.update({
              where: { id: campaignId },
              data: {
                ...config.fields,
                version: { increment: 1 },
                acquisitionDetails: { update: config.details },
              },
              include: campaignInclude,
            });
            return { campaign: campaignView(draft, userId, storage) };
          },
        );
      });
    },

    async edit(campaignId, userId, input) {
      return database.$transaction(async (tx) => {
        const campaign = await ownedCampaign(tx, campaignId, userId);
        if (campaign.auctionDurationMinutes || campaign.sellingMode === privateOfferMode)
          throw new AppError(
            409,
            'USE_SELLING_MODE_EDITOR',
            'Use the acquisition selling-mode editor.',
          );
        if (
          campaign.type === 'ACQUISITION'
            ? campaign.status !== 'DRAFT'
            : !['DRAFT', 'SCHEDULED'].includes(campaign.status)
        )
          throw new AppError(
            409,
            'CAMPAIGN_NOT_EDITABLE',
            'This campaign can no longer be edited.',
          );
        const hasProposal =
          campaign.type === 'FUNDING'
            ? await tx.fundingProposal.count({ where: { campaignId } })
            : await tx.partnershipProposal.count({ where: { campaignId } });
        if (hasProposal)
          throw new AppError(
            409,
            'PROPOSALS_ALREADY_RECEIVED',
            'Campaign terms are locked after a proposal is submitted.',
          );
        const updatedStartsAt = input.startsAt ?? campaign.startsAt;
        const updatedEndsAt = input.endsAt ?? campaign.endsAt;
        if (updatedEndsAt <= updatedStartsAt)
          throw new AppError(
            400,
            'INVALID_CAMPAIGN_WINDOW',
            'End time must be after the start time.',
          );
        const { details, ...fields } = input;
        if (details && campaign.type === 'FUNDING') {
          await tx.fundingCampaignDetails.update({
            where: { campaignId },
            data: {
              ...details,
              ...(details.targetPaise && { targetPaise: BigInt(details.targetPaise) }),
              ...(details.minimumPaise && { minimumPaise: BigInt(details.minimumPaise) }),
            },
          });
        }
        if (details && campaign.type === 'PARTNERSHIP') {
          await tx.partnershipCampaignDetails.update({
            where: { campaignId },
            data: {
              ...details,
              ...(details.capitalContributionPaise !== undefined && {
                capitalContributionPaise:
                  details.capitalContributionPaise == null
                    ? null
                    : BigInt(details.capitalContributionPaise),
              }),
            },
          });
        }
        if (details && campaign.type === 'ACQUISITION') {
          const current = await tx.acquisitionCampaignDetails.findUnique({ where: { campaignId } });
          const startingPrice = BigInt(details.startingPricePaise ?? current.startingPricePaise);
          const reservePrice = BigInt(details.reservePricePaise ?? current.reservePricePaise);
          if (reservePrice < startingPrice)
            throw new AppError(
              400,
              'INVALID_RESERVE_PRICE',
              'Reserve price must be at least the starting price.',
            );
          const data = { ...details };
          for (const key of [
            'startingPricePaise',
            'reservePricePaise',
            'minimumBidIncrementPaise',
          ]) {
            if (data[key] !== undefined) data[key] = BigInt(data[key]);
          }
          if (data.startingPricePaise !== undefined) data.currentBidPaise = data.startingPricePaise;
          await tx.acquisitionCampaignDetails.update({ where: { campaignId }, data });
        }
        const updated = await tx.campaign.update({
          where: { id: campaignId },
          data: { ...fields, version: { increment: 1 } },
          include: campaignInclude,
        });
        return campaignView(updated, userId, storage);
      });
    },

    async publish(campaignId, userId) {
      try {
        return await database.$transaction(async (tx) => {
          const campaign = await ownedCampaign(tx, campaignId, userId);
          if (campaign.status !== 'DRAFT')
            throw new AppError(
              409,
              'INVALID_CAMPAIGN_TRANSITION',
              'Only a draft campaign can be published.',
            );
          // Startup lock se publish aur archive/visibility changes ek saath pass nahi ho sakte.
          const startup = await lockOwnedStartup(tx, campaign.startupId, userId);
          if (startup.status !== 'PUBLISHED' || startup.visibility !== 'PUBLIC')
            throw new AppError(
              409,
              'STARTUP_NOT_PUBLISHED',
              'Publish the startup before publishing a campaign.',
            );
          const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
          const open = campaign.sellingMode === privateOfferMode;
          const immediate = campaign.sellingMode === 'LIVE_NOW' && campaign.auctionDurationMinutes;
          const window =
            immediate || open
              ? {
                  startsAt: clock.now,
                  endsAt: open ? null : auctionEnd(clock.now, campaign.auctionDurationMinutes),
                }
              : {};
          if (
            (!immediate && !open && campaign.endsAt <= clock.now) ||
            (open && campaign.offersCloseAt && campaign.offersCloseAt <= clock.now) ||
            (campaign.sellingMode === 'SCHEDULED_AUCTION' &&
              campaign.auctionDurationMinutes &&
              campaign.startsAt <= clock.now)
          )
            throw new AppError(
              409,
              'CAMPAIGN_DEADLINE_PASSED',
              'Choose a future auction window or offer deadline.',
            );
          const status =
            !immediate && !open && campaign.startsAt > clock.now ? 'SCHEDULED' : 'ACTIVE';
          const updated = await tx.campaign.update({
            where: { id: campaignId },
            data: { ...window, status, visibility: 'PUBLIC', version: { increment: 1 } },
            include: campaignInclude,
          });
          await tx.outboxEvent.create({
            data: {
              type: status === 'ACTIVE' ? 'campaign:activated' : 'campaign:scheduled',
              aggregateId: campaignId,
              payload: { campaignId, version: updated.version, status },
            },
          });
          return campaignView(updated, userId, storage);
        });
      } catch (error) {
        if (error.code === 'P2002' || error.code === 'P2034')
          throw new AppError(
            409,
            'ACTIVE_CAMPAIGN_EXISTS',
            'This startup already has a scheduled or active campaign.',
          );
        throw error;
      }
    },

    async cancel(campaignId, userId) {
      return database.$transaction(async (tx) => {
        const campaign = await ownedCampaign(tx, campaignId, userId);
        if (campaign.type === 'ACQUISITION') {
          const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
          const bidCount = await tx.acquisitionBid.count({ where: { campaignId } });
          if (
            bidCount ||
            !['DRAFT', 'SCHEDULED'].includes(campaign.status) ||
            (campaign.status === 'SCHEDULED' && campaign.startsAt <= clock.now)
          ) {
            throw new AppError(
              409,
              'AUCTION_CANNOT_BE_CANCELLED',
              'An acquisition auction can only be cancelled before it starts and before it receives bids.',
            );
          }
        }
        if (!['DRAFT', 'SCHEDULED', 'ACTIVE'].includes(campaign.status))
          throw new AppError(
            409,
            'INVALID_CAMPAIGN_TRANSITION',
            'This campaign cannot be cancelled.',
          );
        const updated = await tx.campaign.update({
          where: { id: campaignId },
          data: { status: 'CANCELLED', version: { increment: 1 } },
          include: campaignInclude,
        });
        await tx.outboxEvent.create({
          data: {
            type: 'campaign:closed',
            aggregateId: campaignId,
            payload: { campaignId, version: updated.version, status: 'CANCELLED' },
          },
        });
        return campaignView(updated, userId, storage);
      });
    },

    async noDeal(campaignId, userId) {
      return database.$transaction(async (tx) => {
        const campaign = await ownedCampaign(tx, campaignId, userId);
        const open = campaign.sellingMode === privateOfferMode;
        if (campaign.type === 'ACQUISITION' && !open)
          throw new AppError(
            409,
            'AUCTION_RESULT_AUTOMATIC',
            'Acquisition auctions are closed automatically after their deadline.',
          );
        if (campaign.status !== (open ? 'ACTIVE' : 'CLOSED'))
          throw new AppError(
            409,
            'INVALID_CAMPAIGN_TRANSITION',
            open
              ? 'Only an active marketplace listing can be closed.'
              : 'Only a closed campaign can be marked as no deal.',
          );
        const updated = await tx.campaign.update({
          where: { id: campaignId },
          data: { status: 'NO_DEAL', version: { increment: 1 } },
          include: campaignInclude,
        });
        if (open) await rejectRemainingOffers(tx, campaign, userId);
        await tx.outboxEvent.create({
          data: {
            type: 'campaign:closed',
            aggregateId: campaignId,
            payload: { campaignId, version: updated.version, status: 'NO_DEAL' },
          },
        });
        return campaignView(updated, userId, storage);
      });
    },

    async listProposals(campaignId, userId) {
      const campaign = await database.campaign.findUnique({
        where: { id: campaignId },
        include: { startup: { select: { isDemo: true } } },
      });
      if (!campaign || (campaign.visibility !== 'PUBLIC' && campaign.founderId !== userId))
        throw ownerError();
      if (!includeDemos && campaign.startup.isDemo) throw ownerError();
      const isFounder = campaign.founderId === userId;
      const model =
        campaign.type === 'FUNDING' ? database.fundingProposal : database.partnershipProposal;
      const where = { campaignId, status: { in: ['ACTIVE', 'SELECTED'] } };
      const rows = await model.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: { revisions: { orderBy: { revision: 'asc' } } },
      });
      return rows
        .filter(
          (proposal) =>
            isFounder ||
            proposal.investorId === userId ||
            proposal.candidateId === userId ||
            campaign.offerVisibility === 'PUBLIC_TERMS',
        )
        .map((proposal) => {
          const own = proposal.investorId === userId || proposal.candidateId === userId;
          const termsPrivate = !isFounder && !own && campaign.offerVisibility !== 'PUBLIC_TERMS';
          if (termsPrivate)
            return {
              id: proposal.id,
              status: proposal.status,
              revision: proposal.revision,
              isOwn: own,
            };
          const { revisions, ...terms } = proposal;
          const safeTerms = {
            ...terms,
            ...(terms.investmentPaise != null && {
              investmentPaise: terms.investmentPaise.toString(),
            }),
            ...(terms.capitalContributionPaise != null && {
              capitalContributionPaise: terms.capitalContributionPaise.toString(),
            }),
          };
          if ((isFounder || own) && /^[0-9a-f-]{36}$/i.test(safeTerms.termSheetKey ?? ''))
            safeTerms.termSheetId = safeTerms.termSheetKey;
          delete safeTerms.termSheetKey;
          delete safeTerms.supportingDocumentKey;
          if (!isFounder && !own) {
            delete safeTerms.investorId;
            delete safeTerms.candidateId;
          }
          return { ...safeTerms, isOwn: own, ...(isFounder || own ? { revisions } : {}) };
        });
    },

    async closeExpired(campaignId) {
      return database.$transaction(async (tx) => {
        const { campaign, now } = await lockCampaign(tx, campaignId);
        if (campaign.type === 'ACQUISITION') return null;
        if (!['ACTIVE', 'SCHEDULED'].includes(campaign.status) || campaign.endsAt > now)
          return null;
        const updated = await tx.campaign.update({
          where: { id: campaignId },
          data: { status: 'CLOSED', version: { increment: 1 } },
        });
        await tx.outboxEvent.create({
          data: {
            type: 'campaign:closed',
            aggregateId: campaignId,
            payload: { campaignId, version: updated.version, status: updated.status },
          },
        });
        return updated;
      });
    },
  };
}
