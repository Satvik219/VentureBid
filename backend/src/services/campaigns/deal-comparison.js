// Valuation sirf integer paise aur basis points se calculate hoti hai. LLM ko selection authority nahi hai.
import { AppError } from '../../utils/app-error.js';

export function impliedValuation(investmentPaise, equityBps) {
  if (!Number.isInteger(equityBps) || equityBps <= 0 || equityBps > 10_000)
    throw new AppError(422, 'INVALID_EQUITY', 'Enter equity greater than zero and at most 100%.');
  const amount = BigInt(investmentPaise);
  const equity = BigInt(equityBps);
  const post = (amount * 10_000n + equity / 2n) / equity;
  return {
    postMoneyPaise: post.toString(),
    preMoneyPaise: (post - amount).toString(),
    existingOwnershipBps: 10_000 - equityBps,
  };
}

export async function compareProposals({
  database,
  chat,
  includeDemos,
  campaignId,
  founderId,
  proposalIds,
  question,
}) {
  const campaign = await database.campaign.findFirst({
    where: {
      id: campaignId,
      founderId,
      type: { in: ['FUNDING', 'PARTNERSHIP'] },
      ...(!includeDemos && { startup: { isDemo: false } }),
    },
    select: { type: true, startupId: true, createdAt: true },
  });
  if (!campaign) throw new AppError(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found.');
  const funding = campaign.type === 'FUNDING';
  const profile = {
    select: { id: true, name: true, headline: true, portfolioLinks: true, experience: true },
  };
  const ids = [...new Set(proposalIds)];
  const where = { campaignId, id: { in: ids } };
  const include = { revisions: { orderBy: { revision: 'desc' } } };
  const rows = funding
    ? await database.fundingProposal.findMany({ where, include: { ...include, investor: profile } })
    : await database.partnershipProposal.findMany({
        where,
        include: { ...include, candidate: profile },
      });
  if (ids.length !== proposalIds.length || rows.length !== ids.length)
    throw new AppError(
      404,
      'PROPOSALS_NOT_FOUND',
      'Select distinct proposals belonging to this campaign.',
    );
  const documents = funding
    ? await database.startupDocument.findMany({
        where: {
          startupId: campaign.startupId,
          type: 'TERM_SHEET',
          deletedAt: null,
          restrictedUserId: { in: rows.map((row) => row.investorId) },
        },
        select: {
          id: true,
          name: true,
          restrictedUserId: true,
          status: true,
          allowAi: true,
          createdAt: true,
        },
      })
    : [];
  const relevant = new Set();
  const proposals = ids.map((id) => {
    const row = rows.find((item) => item.id === id);
    const { termSheetKey: _term, supportingDocumentKey: _document, ...terms } = row;
    if (!funding)
      return {
        ...terms,
        capitalContributionPaise: row.capitalContributionPaise?.toString() ?? null,
      };
    const associated = documents.filter(
      (doc) =>
        doc.restrictedUserId === row.investorId &&
        (row.termSheetKey ? doc.id === row.termSheetKey : doc.createdAt >= campaign.createdAt),
    );
    for (const doc of associated) relevant.add(doc.id);
    return {
      ...terms,
      investmentPaise: row.investmentPaise.toString(),
      valuation: row.equityBps > 0 ? impliedValuation(row.investmentPaise, row.equityBps) : null,
      documents: associated.map(({ id: documentId, name, status }) => ({
        id: documentId,
        name,
        status,
      })),
    };
  });
  let comparison = null;
  if (funding && question) {
    const documentIds = documents
      .filter((doc) => relevant.has(doc.id) && doc.status === 'READY' && doc.allowAi)
      .map(({ id }) => id);
    if (documentIds.length) {
      comparison = await chat.ask(
        campaign.startupId,
        founderId,
        `Compare the selected term sheets for these questions. Identify conditions, obligations, restrictions, and missing information. Do not recommend a deal or give legal or financial advice. ${question}`,
        documentIds,
      );
    }
  }
  return { proposals, comparison };
}
