// Proposal writes serialize on campaign row and commit with idempotency plus outbox.
// Row lock race conditions rokta hai; Idempotency-Key retry me same mutation replay karta hai.
import { AppError } from '../../utils/app-error.js';
import { authorizedDocumentWhere } from '../data-room/permissions.js';
import { runIdempotent } from './idempotency.js';

const notFound = () => new AppError(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found.');
const conflict = (code, message) => new AppError(409, code, message);
const toJsonTerms = (terms) =>
  Object.fromEntries(
    Object.entries(terms).map(([key, value]) => [
      key,
      typeof value === 'bigint' ? value.toString() : value,
    ]),
  );

async function requireTermSheet(tx, id, startupId, userId) {
  if (!id) return;
  const document = await tx.startupDocument.findFirst({
    where: {
      ...authorizedDocumentWhere(userId, true),
      id,
      startupId,
      type: 'TERM_SHEET',
      restrictedUserId: userId,
    },
    select: { id: true },
  });
  if (!document)
    throw new AppError(404, 'TERM_SHEET_NOT_FOUND', 'The selected term sheet is unavailable.');
}

export function createProposalService(database, includeDemos = true) {
  async function lockCampaign(tx, campaignId) {
    const [campaign] = await tx.$queryRaw`
        SELECT c.*, s.status AS startup_status, s.visibility AS startup_visibility, s.is_demo
        FROM campaigns c JOIN startups s ON s.id = c.startup_id WHERE c.id = ${campaignId}::uuid FOR UPDATE OF c
      `;
    if (!campaign || (!includeDemos && campaign.is_demo)) throw notFound();
    const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
    return { campaign, now: clock.now };
  }

  async function submit({ campaignId, userId, key, type, input }) {
    const scope = `campaign:${campaignId}:${type.toLowerCase()}-proposal:create`;
    try {
      return await database.$transaction(async (tx) => {
        const { campaign, now } = await lockCampaign(tx, campaignId);
        return runIdempotent(
          tx,
          { userId, campaignId, scope, key, payload: input, successStatus: 201 },
          async () => {
            if (
              campaign.type !== type ||
              campaign.visibility !== 'PUBLIC' ||
              campaign.startup_status !== 'PUBLISHED' ||
              campaign.startup_visibility !== 'PUBLIC'
            )
              throw notFound();
            if (campaign.founder_id === userId)
              throw new AppError(
                403,
                'FOUNDER_CANNOT_PROPOSE',
                'Founders cannot submit proposals to their own campaign.',
              );
            if (campaign.status !== 'ACTIVE' || campaign.starts_at > now || campaign.ends_at <= now)
              throw conflict(
                'CAMPAIGN_NOT_ACCEPTING_PROPOSALS',
                'This campaign is not accepting proposals.',
              );
            if (type === 'FUNDING') {
              await requireTermSheet(tx, input.termSheetId, campaign.startup_id, userId);
              const details = await tx.fundingCampaignDetails.findUnique({ where: { campaignId } });
              if (
                !details ||
                BigInt(input.investmentPaise) < details.minimumPaise ||
                input.equityBps > details.maxEquityBps
              ) {
                throw new AppError(
                  422,
                  'PROPOSAL_OUTSIDE_REQUIREMENTS',
                  'Meet the minimum investment and maximum equity requirements.',
                );
              }
              const proposal = await tx.fundingProposal.create({
                data: {
                  campaignId,
                  investorId: userId,
                  investmentPaise: BigInt(input.investmentPaise),
                  equityBps: input.equityBps,
                  mentorship: input.mentorship,
                  industryConnections: input.industryConnections,
                  marketingSupport: input.marketingSupport,
                  operationalSupport: input.operationalSupport,
                  conditions: input.conditions,
                  termSheetKey: input.termSheetId,
                },
              });
              await tx.proposalRevision.create({
                data: {
                  fundingProposalId: proposal.id,
                  revision: 1,
                  updatedTerms: toJsonTerms(proposal),
                },
              });
              const updatedCampaign = await tx.campaign.update({
                where: { id: campaignId },
                data: { version: { increment: 1 } },
              });
              await tx.outboxEvent.create({
                data: {
                  type: 'funding:proposal-received',
                  aggregateId: campaignId,
                  payload: {
                    campaignId,
                    proposalId: proposal.id,
                    version: updatedCampaign.version,
                  },
                },
              });
              return { proposal };
            }
            const details = await tx.partnershipCampaignDetails.findUnique({
              where: { campaignId },
            });
            const requested = input.requestedOwnershipBps;
            if (
              !details ||
              (details.minOwnershipBps != null && requested < details.minOwnershipBps) ||
              (details.maxOwnershipBps != null && requested > details.maxOwnershipBps)
            ) {
              throw new AppError(
                422,
                'PROPOSAL_OUTSIDE_REQUIREMENTS',
                'Requested ownership is outside the founder’s stated range.',
              );
            }
            const proposal = await tx.partnershipProposal.create({
              data: {
                campaignId,
                candidateId: userId,
                ...input,
                capitalContributionPaise:
                  input.capitalContributionPaise == null
                    ? null
                    : BigInt(input.capitalContributionPaise),
              },
            });
            await tx.proposalRevision.create({
              data: {
                partnershipProposalId: proposal.id,
                revision: 1,
                updatedTerms: toJsonTerms(proposal),
              },
            });
            const updatedCampaign = await tx.campaign.update({
              where: { id: campaignId },
              data: { version: { increment: 1 } },
            });
            await tx.outboxEvent.create({
              data: {
                type: 'partnership:proposal-received',
                aggregateId: campaignId,
                payload: { campaignId, proposalId: proposal.id, version: updatedCampaign.version },
              },
            });
            return { proposal };
          },
        );
      });
    } catch (error) {
      if (error.code === 'P2002')
        throw conflict(
          'PROPOSAL_ALREADY_EXISTS',
          'You already have a proposal in this campaign. Revise that proposal instead.',
        );
      throw error;
    }
  }

  async function revise({ proposalId, userId, key, type, input }) {
    const table = type === 'FUNDING' ? 'funding_proposals' : 'partnership_proposals';
    const ownerColumn = type === 'FUNDING' ? 'investor_id' : 'candidate_id';
    const model = type === 'FUNDING' ? 'fundingProposal' : 'partnershipProposal';
    const scope = `campaign:${proposalId}:${type.toLowerCase()}-proposal:revise`;
    const [lookup] = await database.$queryRawUnsafe(
      `SELECT campaign_id FROM ${table} WHERE id = $1::uuid`,
      proposalId,
    );
    if (!lookup) throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
    const campaignId = lookup.campaign_id;
    return database.$transaction(async (tx) => {
      const { campaign, now } = await lockCampaign(tx, campaignId);
      if (campaign.type !== type)
        throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
      const [row] = await tx.$queryRawUnsafe(
        `SELECT * FROM ${table} WHERE id = $1::uuid FOR UPDATE`,
        proposalId,
      );
      if (!row || row[ownerColumn] !== userId)
        throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
      return runIdempotent(
        tx,
        { userId, campaignId, scope, key, payload: { proposalId, input } },
        async () => {
          if (campaign.status !== 'ACTIVE' || campaign.ends_at <= now || row.status !== 'ACTIVE')
            throw conflict('PROPOSAL_CLOSED', 'This proposal can no longer be revised.');
          if (campaign.startup_status !== 'PUBLISHED' || campaign.startup_visibility !== 'PUBLIC')
            throw notFound();
          const previous = await tx[model].findUnique({ where: { id: proposalId } });
          const { termSheetId, ...termsInput } = input;
          const data =
            type === 'FUNDING'
              ? {
                  ...termsInput,
                  investmentPaise: BigInt(input.investmentPaise),
                  ...(termSheetId !== undefined && { termSheetKey: termSheetId }),
                }
              : {
                  ...input,
                  capitalContributionPaise:
                    input.capitalContributionPaise == null
                      ? null
                      : BigInt(input.capitalContributionPaise),
                };
          if (type === 'FUNDING') {
            await requireTermSheet(tx, termSheetId, campaign.startup_id, userId);
            const terms = await tx.fundingCampaignDetails.findUnique({ where: { campaignId } });
            if (data.investmentPaise < terms.minimumPaise || data.equityBps > terms.maxEquityBps)
              throw new AppError(
                422,
                'PROPOSAL_OUTSIDE_REQUIREMENTS',
                'Meet the campaign requirements.',
              );
          } else {
            const terms = await tx.partnershipCampaignDetails.findUnique({ where: { campaignId } });
            if (
              (terms.minOwnershipBps != null &&
                data.requestedOwnershipBps < terms.minOwnershipBps) ||
              (terms.maxOwnershipBps != null && data.requestedOwnershipBps > terms.maxOwnershipBps)
            )
              throw new AppError(
                422,
                'PROPOSAL_OUTSIDE_REQUIREMENTS',
                'Requested ownership is outside the campaign range.',
              );
          }
          const updated = await tx[model].update({
            where: { id: proposalId },
            data: { ...data, revision: { increment: 1 } },
          });
          const currentRevision = updated.revision;
          await tx.proposalRevision.create({
            data: {
              ...(type === 'FUNDING'
                ? { fundingProposalId: proposalId }
                : { partnershipProposalId: proposalId }),
              revision: currentRevision,
              previousTerms: toJsonTerms(previous),
              updatedTerms: toJsonTerms(updated),
            },
          });
          const updatedCampaign = await tx.campaign.update({
            where: { id: campaignId },
            data: { version: { increment: 1 } },
          });
          await tx.outboxEvent.create({
            data: {
              type: `${type.toLowerCase()}:proposal-revised`,
              aggregateId: campaignId,
              payload: {
                campaignId,
                proposalId,
                revision: currentRevision,
                version: updatedCampaign.version,
              },
            },
          });
          return { proposal: updated };
        },
      );
    });
  }

  async function select({ proposalId, userId, type }) {
    const table = type === 'FUNDING' ? 'funding_proposals' : 'partnership_proposals';
    const model = type === 'FUNDING' ? 'fundingProposal' : 'partnershipProposal';
    const [lookup] = await database.$queryRawUnsafe(
      `SELECT campaign_id FROM ${table} WHERE id = $1::uuid`,
      proposalId,
    );
    if (!lookup) throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
    const campaignId = lookup.campaign_id;
    return database.$transaction(async (tx) => {
      const { campaign } = await lockCampaign(tx, campaignId);
      if (campaign.founder_id !== userId)
        throw new AppError(404, 'PROPOSAL_NOT_FOUND', 'Proposal not found.');
      if (campaign.type !== type || campaign.status !== 'CLOSED')
        throw conflict(
          'CAMPAIGN_NOT_CLOSED',
          'Only a closed campaign can have a selected proposal.',
        );
      // Campaign lock ke andar selection atomic hai; do founder requests ek hi winning row commit nahi kar sakti.
      const [proposal] = await tx.$queryRawUnsafe(
        `SELECT id, status FROM ${table} WHERE id = $1::uuid AND campaign_id = $2::uuid FOR UPDATE`,
        proposalId,
        campaignId,
      );
      if (!proposal || proposal.status !== 'ACTIVE')
        throw conflict('PROPOSAL_NOT_SELECTABLE', 'Choose an active proposal.');
      const recipient = type === 'FUNDING' ? 'investorId' : 'candidateId';
      const remaining = await tx[model].findMany({
        where: { campaignId, status: 'ACTIVE', id: { not: proposalId } },
        select: { [recipient]: true },
      });
      await tx[model].updateMany({
        where: { campaignId, status: 'ACTIVE' },
        data: { status: 'WITHDRAWN' },
      });
      const selected = await tx[model].update({
        where: { id: proposalId },
        data: { status: 'SELECTED' },
      });
      const updatedCampaign = await tx.campaign.update({
        where: { id: campaignId },
        data: { status: 'SELECTED', selectedProposalId: proposalId, version: { increment: 1 } },
      });
      const notificationUserId = type === 'FUNDING' ? selected.investorId : selected.candidateId;
      await tx.outboxEvent.create({
        data: {
          type: 'campaign:selected',
          aggregateId: campaignId,
          payload: { campaignId, notificationUserId, version: updatedCampaign.version },
        },
      });
      await tx.notification.create({
        data: {
          userId: notificationUserId,
          campaignId,
          type: 'proposal:selected',
          dedupeKey: `selection:${campaignId}`,
          payload: { campaignId, proposalId },
        },
      });
      if (remaining.length)
        await tx.outboxEvent.create({
          data: {
            type: `${type.toLowerCase()}:not-selected`,
            aggregateId: campaignId,
            dedupeKey: `proposal-not-selected:${campaignId}`,
            payload: { notificationUserIds: remaining.map((row) => row[recipient]) },
          },
        });
      return { campaignId, status: 'SELECTED', selectedProposalId: proposalId, binding: false };
    });
  }

  return {
    submitFunding: (input) => submit({ ...input, type: 'FUNDING' }),
    submitPartnership: (input) => submit({ ...input, type: 'PARTNERSHIP' }),
    reviseFunding: (input) => revise({ ...input, type: 'FUNDING' }),
    revisePartnership: (input) => revise({ ...input, type: 'PARTNERSHIP' }),
    selectFunding: (input) => select({ ...input, type: 'FUNDING' }),
    selectPartnership: (input) => select({ ...input, type: 'PARTNERSHIP' }),
  };
}
