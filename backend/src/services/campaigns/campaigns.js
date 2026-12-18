// Campaign lifecycle PostgreSQL me authoritative rehta hai. Mutations short
// transactions me campaign row lock leti hain; transient failure par poora kaam rollback hota hai.
import { AppError } from '../../utils/app-error.js';

const campaignInclude = { fundingDetails: true, partnershipDetails: true, startup: { select: { id: true, name: true, tagline: true, industry: true, stage: true } } };
const ownerError = () => new AppError(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found.');
const jsonPaise = (value) => (value == null ? null : value.toString());
const campaignView = (campaign) => ({
  ...campaign,
  fundingDetails: campaign.fundingDetails && {
    ...campaign.fundingDetails,
    targetPaise: jsonPaise(campaign.fundingDetails.targetPaise),
    minimumPaise: jsonPaise(campaign.fundingDetails.minimumPaise),
  },
  partnershipDetails: campaign.partnershipDetails && {
    ...campaign.partnershipDetails,
    capitalContributionPaise: jsonPaise(campaign.partnershipDetails.capitalContributionPaise),
  },
});

export function createCampaignService(database) {
  async function lockCampaign(tx, campaignId) {
    const [row] = await tx.$queryRaw`
      SELECT id FROM campaigns WHERE id = ${campaignId}::uuid FOR UPDATE
    `;
    if (!row) throw ownerError();
    // Lock ke baad clock read karte hain, taaki deadline validation stale na ho.
    const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
    return { campaign: await tx.campaign.findUnique({ where: { id: campaignId } }), now: clock.now };
  }

  async function ownedCampaign(tx, campaignId, userId) {
    const { campaign } = await lockCampaign(tx, campaignId);
    if (campaign.founderId !== userId) throw ownerError();
    return campaign;
  }

  return {
    async list({ type, status, startupId, page, limit }, userId) {
      const where = {
        ...(type && { type }),
        ...(startupId && { startupId }),
        ...(status && { status }),
        ...(userId ? { OR: [{ visibility: 'PUBLIC' }, { founderId: userId }] } : { visibility: 'PUBLIC' }),
        ...(!status && { status: { in: ['SCHEDULED', 'ACTIVE', 'CLOSED', 'SELECTED'] } }),
      };
      const [rows, total] = await database.$transaction([
        database.campaign.findMany({ where, include: campaignInclude, orderBy: [{ startsAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
        database.campaign.count({ where }),
      ]);
      const campaigns = await Promise.all(rows.map(async (campaign) => {
        const activeProposalCount = campaign.type === 'FUNDING'
          ? await database.fundingProposal.count({ where: { campaignId: campaign.id, status: { in: ['ACTIVE', 'SELECTED'] } } })
          : await database.partnershipProposal.count({ where: { campaignId: campaign.id, status: { in: ['ACTIVE', 'SELECTED'] } } });
        return { ...campaignView(campaign), activeProposalCount };
      }));
      return { campaigns, total, page, limit };
    },

    async get(campaignId, userId) {
      const campaign = await database.campaign.findUnique({ where: { id: campaignId }, include: campaignInclude });
      if (!campaign || (campaign.visibility !== 'PUBLIC' && campaign.founderId !== userId)) throw ownerError();
      const isFounder = campaign.founderId === userId;
      const proposalWhere = campaign.type === 'FUNDING' ? { campaignId, status: { in: ['ACTIVE', 'SELECTED'] } } : { campaignId, status: { in: ['ACTIVE', 'SELECTED'] } };
      const count = campaign.type === 'FUNDING'
        ? await database.fundingProposal.count({ where: proposalWhere })
        : await database.partnershipProposal.count({ where: proposalWhere });
      const result = campaignView(campaign);
      result.activeProposalCount = count;
      result.isFounder = isFounder;
      if (campaign.offerVisibility === 'PUBLIC_TERMS') result.publicOffers = await this.listProposals(campaignId, userId);
      return result;
    },

    async create(startupId, founderId, input) {
      try {
        return await database.$transaction(async (tx) => {
          const [startup] = await tx.$queryRaw`
            SELECT id, owner_id, status FROM startups WHERE id = ${startupId}::uuid FOR UPDATE
          `;
          if (!startup || startup.owner_id !== founderId) throw new AppError(404, 'STARTUP_NOT_FOUND', 'Startup not found.');
          if (startup.status !== 'PUBLISHED') throw new AppError(409, 'STARTUP_NOT_PUBLISHED', 'Publish the startup before creating a campaign.');
          if (input.endsAt <= input.startsAt) throw new AppError(400, 'INVALID_CAMPAIGN_WINDOW', 'End time must be after the start time.');
          const campaign = await tx.campaign.create({
            data: {
              startupId, founderId, type: input.type, title: input.title, description: input.description,
              startsAt: input.startsAt, endsAt: input.endsAt, visibility: input.visibility,
              offerVisibility: input.offerVisibility, status: 'DRAFT',
              ...(input.type === 'FUNDING'
                ? { fundingDetails: { create: { ...input.details, targetPaise: BigInt(input.details.targetPaise), minimumPaise: BigInt(input.details.minimumPaise) } } }
                : { partnershipDetails: { create: { ...input.details, capitalContributionPaise: input.details.capitalContributionPaise == null ? null : BigInt(input.details.capitalContributionPaise) } } }),
            }, include: campaignInclude,
          });
          return campaignView(campaign);
        });
      } catch (error) {
        if (error.code === 'P2002') throw new AppError(409, 'ACTIVE_CAMPAIGN_EXISTS', 'This startup already has a scheduled or active campaign.');
        throw error;
      }
    },

    async edit(campaignId, userId, input) {
      return database.$transaction(async (tx) => {
        const campaign = await ownedCampaign(tx, campaignId, userId);
        if (!['DRAFT', 'SCHEDULED'].includes(campaign.status)) throw new AppError(409, 'CAMPAIGN_NOT_EDITABLE', 'This campaign can no longer be edited.');
        const hasProposal = campaign.type === 'FUNDING'
          ? await tx.fundingProposal.count({ where: { campaignId } })
          : await tx.partnershipProposal.count({ where: { campaignId } });
        if (hasProposal) throw new AppError(409, 'PROPOSALS_ALREADY_RECEIVED', 'Campaign terms are locked after a proposal is submitted.');
        if (input.endsAt && input.startsAt && input.endsAt <= input.startsAt) throw new AppError(400, 'INVALID_CAMPAIGN_WINDOW', 'End time must be after the start time.');
        const { details, ...fields } = input;
        if (details && campaign.type === 'FUNDING') {
          await tx.fundingCampaignDetails.update({ where: { campaignId }, data: { ...details, ...(details.targetPaise && { targetPaise: BigInt(details.targetPaise) }), ...(details.minimumPaise && { minimumPaise: BigInt(details.minimumPaise) }) } });
        }
        if (details && campaign.type === 'PARTNERSHIP') {
          await tx.partnershipCampaignDetails.update({ where: { campaignId }, data: { ...details, ...(details.capitalContributionPaise !== undefined && { capitalContributionPaise: details.capitalContributionPaise == null ? null : BigInt(details.capitalContributionPaise) }) } });
        }
        const updated = await tx.campaign.update({ where: { id: campaignId }, data: { ...fields, version: { increment: 1 } }, include: campaignInclude });
        return campaignView(updated);
      });
    },

    async publish(campaignId, userId) {
      try {
        return await database.$transaction(async (tx) => {
          const campaign = await ownedCampaign(tx, campaignId, userId);
          if (campaign.status !== 'DRAFT') throw new AppError(409, 'INVALID_CAMPAIGN_TRANSITION', 'Only a draft campaign can be published.');
          const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
          if (campaign.endsAt <= clock.now) throw new AppError(409, 'CAMPAIGN_DEADLINE_PASSED', 'Choose an end time in the future.');
          const status = campaign.startsAt > clock.now ? 'SCHEDULED' : 'ACTIVE';
          const updated = await tx.campaign.update({ where: { id: campaignId }, data: { status, visibility: 'PUBLIC', version: { increment: 1 } }, include: campaignInclude });
          await tx.outboxEvent.create({ data: { type: status === 'ACTIVE' ? 'campaign:activated' : 'campaign:scheduled', aggregateId: campaignId, payload: { campaignId, version: updated.version, status } } });
          return campaignView(updated);
        });
      } catch (error) {
        if (error.code === 'P2002' || error.code === 'P2034') throw new AppError(409, 'ACTIVE_CAMPAIGN_EXISTS', 'This startup already has a scheduled or active campaign.');
        throw error;
      }
    },

    async cancel(campaignId, userId) {
      return database.$transaction(async (tx) => {
        const campaign = await ownedCampaign(tx, campaignId, userId);
        if (!['DRAFT', 'SCHEDULED', 'ACTIVE'].includes(campaign.status)) throw new AppError(409, 'INVALID_CAMPAIGN_TRANSITION', 'This campaign cannot be cancelled.');
        const updated = await tx.campaign.update({ where: { id: campaignId }, data: { status: 'CANCELLED', version: { increment: 1 } }, include: campaignInclude });
        await tx.outboxEvent.create({ data: { type: 'campaign:closed', aggregateId: campaignId, payload: { campaignId, version: updated.version, status: 'CANCELLED' } } });
        return campaignView(updated);
      });
    },

    async noDeal(campaignId, userId) {
      return database.$transaction(async (tx) => {
        const campaign = await ownedCampaign(tx, campaignId, userId);
        if (campaign.status !== 'CLOSED') throw new AppError(409, 'INVALID_CAMPAIGN_TRANSITION', 'Only a closed campaign can be marked as no deal.');
        const updated = await tx.campaign.update({ where: { id: campaignId }, data: { status: 'NO_DEAL', version: { increment: 1 } }, include: campaignInclude });
        await tx.outboxEvent.create({ data: { type: 'campaign:closed', aggregateId: campaignId, payload: { campaignId, version: updated.version, status: 'NO_DEAL' } } });
        return campaignView(updated);
      });
    },

    async listProposals(campaignId, userId) {
      const campaign = await database.campaign.findUnique({ where: { id: campaignId } });
      if (!campaign || (campaign.visibility !== 'PUBLIC' && campaign.founderId !== userId)) throw ownerError();
      const isFounder = campaign.founderId === userId;
      const model = campaign.type === 'FUNDING' ? database.fundingProposal : database.partnershipProposal;
      const where = { campaignId, status: { in: ['ACTIVE', 'SELECTED'] } };
      const rows = await model.findMany({ where, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: { revisions: { orderBy: { revision: 'asc' } } } });
      return rows.filter((proposal) => isFounder || proposal.investorId === userId || proposal.candidateId === userId || campaign.offerVisibility === 'PUBLIC_TERMS')
        .map((proposal) => {
          const own = proposal.investorId === userId || proposal.candidateId === userId;
          const termsPrivate = !isFounder && !own && campaign.offerVisibility !== 'PUBLIC_TERMS';
          if (termsPrivate) return { id: proposal.id, status: proposal.status, revision: proposal.revision, isOwn: own };
          const { revisions, ...terms } = proposal;
          const safeTerms = { ...terms, ...(terms.investmentPaise != null && { investmentPaise: terms.investmentPaise.toString() }), ...(terms.capitalContributionPaise != null && { capitalContributionPaise: terms.capitalContributionPaise.toString() }) };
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
        if (!['ACTIVE', 'SCHEDULED'].includes(campaign.status) || campaign.endsAt > now) return null;
        const updated = await tx.campaign.update({ where: { id: campaignId }, data: { status: 'CLOSED', version: { increment: 1 } } });
        await tx.outboxEvent.create({ data: { type: 'campaign:closed', aggregateId: campaignId, payload: { campaignId, version: updated.version, status: updated.status } } });
        return updated;
      });
    },
  };
}
