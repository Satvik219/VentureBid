// Har negotiation campaign row se serialize hoti hai. Revision aur outbox same
// transaction me commit hote hain, taaki retries duplicate history na banayein.
import { createHash, randomUUID } from 'node:crypto';
import { validatePdf } from '../data-room/pdf.js';
import { AppError } from '../../utils/app-error.js';
import { runIdempotent } from './idempotency.js';

const OPEN = 'OPEN_MARKETPLACE';
const negotiable = ['PENDING', 'COUNTERED'];
const buyerSelect = {
  id: true,
  name: true,
  avatarUrl: true,
  headline: true,
  bio: true,
  experience: true,
  skills: true,
  portfolioLinks: true,
};
const offerInclude = { buyer: { select: buyerSelect }, history: { orderBy: { revision: 'asc' } } };
const notFound = () =>
  new AppError(404, 'ACQUISITION_OFFER_NOT_FOUND', 'Acquisition offer not found.');
const conflict = (code, message) => new AppError(409, code, message);
const money = (value) => (value == null ? null : value.toString());

async function offerTransaction(database, operation) {
  // Pool pressure aur transient lock failure par same durable key se safely retry hota hai.
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await database.$transaction(operation, { maxWait: 15_000, timeout: 15_000 });
    } catch (error) {
      const retryable =
        ['P2034', 'P2028', '40001', '40P01', '57014'].includes(error.code) ||
        ['40001', '40P01', '57014'].includes(error.meta?.code) ||
        error.message === 'timeout exceeded when trying to connect';
      if (!retryable) throw error;
      if (attempt >= 3)
        throw new AppError(503, 'OFFER_WRITE_BUSY', 'Try the same offer action again in a moment.');
      await new Promise((resolve) => setTimeout(resolve, 40 * attempt));
    }
  }
}

function offerView({ documentKey, documentSize, documentName, history, ...offer }, campaign, now) {
  return {
    ...offer,
    amountPaise: money(offer.amountPaise),
    isExpired: Boolean(
      negotiable.includes(offer.status) && offer.expiresAt && offer.expiresAt <= now,
    ),
    document: documentKey ? { name: documentName, size: documentSize } : null,
    history: history.map((entry) => ({
      ...entry,
      amountPaise: money(entry.amountPaise),
      previousAmountPaise: money(entry.previousAmountPaise),
      actorType:
        entry.actorId == null
          ? 'SYSTEM'
          : entry.actorId === campaign.founderId
            ? 'FOUNDER'
            : 'BUYER',
    })),
  };
}

async function lockMarketplace(tx, campaignId, includeDemos = true) {
  const [row] =
    await tx.$queryRaw`SELECT id FROM campaigns WHERE id = ${campaignId}::uuid FOR UPDATE`;
  if (!row) throw notFound();
  const campaign = await tx.campaign.findUnique({
    where: { id: campaignId },
    include: { startup: { select: { isDemo: true, status: true, visibility: true } } },
  });
  if (campaign.sellingMode !== OPEN || (!includeDemos && campaign.startup.isDemo)) throw notFound();
  const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
  return { campaign, now: clock.now };
}

function offerEvent(campaign, offer, action, actorId) {
  const both = ['ACCEPTED', 'EXPIRED'].includes(action);
  const recipient = actorId === campaign.founderId ? offer.buyerId : campaign.founderId;
  return {
    type: `acquisition-offer:${action.toLowerCase()}`,
    aggregateId: campaign.id,
    dedupeKey: `offer:${offer.id}:${offer.revision}`,
    payload: {
      offerId: offer.id,
      revision: offer.revision,
      actorType: actorId == null ? 'SYSTEM' : actorId === campaign.founderId ? 'FOUNDER' : 'BUYER',
      notificationUserIds: both
        ? [campaign.founderId, offer.buyerId]
        : [actorId ? recipient : offer.buyerId],
    },
  };
}

function revisionData(offer, action, actorId, previous) {
  return {
    offerId: offer.id,
    revision: offer.revision,
    actorId,
    action,
    previousAmountPaise: previous?.amountPaise,
    previousTerms: previous?.terms,
    amountPaise: offer.amountPaise,
    terms: offer.terms,
    expiresAt: offer.expiresAt,
  };
}

async function recordChange(tx, campaign, offer, action, actorId, previous) {
  await tx.acquisitionOfferRevision.create({
    data: revisionData(offer, action, actorId, previous),
  });
  await tx.outboxEvent.create({ data: offerEvent(campaign, offer, action, actorId) });
}

async function changeOffer(tx, campaign, offer, action, userId, changes) {
  const updated = await tx.acquisitionOffer.update({
    where: { id: offer.id },
    data: { ...changes, revision: { increment: 1 } },
  });
  await recordChange(tx, campaign, updated, action, userId, offer);
  return updated;
}

export async function rejectRemainingOffers(tx, campaign, actorId) {
  const where = { campaignId: campaign.id, status: { in: negotiable } };
  const offers = await tx.acquisitionOffer.findMany({
    where,
  });
  if (!offers.length) return;
  await tx.acquisitionOffer.updateMany({
    where,
    data: { status: 'REJECTED', revision: { increment: 1 } },
  });
  const updated = offers.map((offer) => ({ ...offer, revision: offer.revision + 1 }));
  await tx.acquisitionOfferRevision.createMany({
    data: updated.map((offer, index) => revisionData(offer, 'REJECTED', actorId, offers[index])),
  });
  await tx.outboxEvent.createMany({
    data: updated.map((offer) => offerEvent(campaign, offer, 'REJECTED', actorId)),
  });
}

function assertCanSubmit(campaign, userId, now) {
  if (
    campaign.visibility !== 'PUBLIC' ||
    campaign.startup.status !== 'PUBLISHED' ||
    campaign.startup.visibility !== 'PUBLIC' ||
    campaign.status !== 'ACTIVE' ||
    (campaign.offersCloseAt && campaign.offersCloseAt <= now)
  )
    throw conflict('OFFERS_CLOSED', 'This listing is closed to new offers.');
  if (campaign.founderId === userId)
    throw new AppError(403, 'SELF_OFFER', 'Founders cannot make an offer on their own startup.');
}

function proposalTerms(input, campaign, now, proposerIsFounder) {
  const amountPaise = BigInt(input.amountPaise);
  if (!proposerIsFounder && campaign.minimumOfferPaise && amountPaise < campaign.minimumOfferPaise)
    throw new AppError(422, 'OFFER_BELOW_MINIMUM', 'The offer is below the seller’s minimum.');
  if (input.expiresAt && input.expiresAt <= now)
    throw new AppError(422, 'INVALID_OFFER_EXPIRY', 'The offer expiration must be in the future.');
  return { amountPaise, terms: input.terms, expiresAt: input.expiresAt ?? null };
}

const jsonTerms = (input) => JSON.parse(JSON.stringify(input));
const participant = (offer, campaign, userId) =>
  [offer.buyerId, campaign.founderId].includes(userId);

export function createMarketplaceOfferService(database, storage, includeDemos = true) {
  async function readOffer(offerId, userId, include = offerInclude) {
    const offer = await database.acquisitionOffer.findUnique({
      where: { id: offerId },
      include: {
        ...include,
        campaign: { include: { startup: { select: { isDemo: true } } } },
      },
    });
    if (
      !offer ||
      !participant(offer, offer.campaign, userId) ||
      (!includeDemos && offer.campaign.startup.isDemo)
    )
      throw notFound();
    return offer;
  }

  async function submission({ campaignId, userId, input, key, file }) {
    let document;
    let documentHash;
    if (file) {
      const campaign = await database.campaign.findUnique({
        where: { id: campaignId },
        include: { startup: { select: { isDemo: true } } },
      });
      if (
        !campaign ||
        campaign.sellingMode !== OPEN ||
        campaign.visibility !== 'PUBLIC' ||
        campaign.founderId === userId ||
        (!includeDemos && campaign.startup.isDemo)
      )
        throw notFound();
      const documentName =
        file.originalname.replace(/[^a-z0-9._ -]/gi, '_').slice(-180) || 'Proposal.pdf';
      documentHash = createHash('sha256').update(file.buffer).digest('hex');
      const documentKey = `venturebid/private-offers/${campaignId}/${randomUUID()}.pdf`;
      // Cloudinary upload DB lock lene se pehle hota hai. DB rollback par unlinked file cleanup hoti hai.
      await validatePdf(file.buffer, 75);
      await storage.upload(file.buffer, documentKey);
      document = { documentKey, documentName, documentSize: file.buffer.length };
    }
    try {
      return await offerTransaction(database, async (tx) => {
        const { campaign, now } = await lockMarketplace(tx, campaignId, includeDemos);
        if (campaign.visibility !== 'PUBLIC') throw notFound();
        return runIdempotent(
          tx,
          {
            userId,
            campaignId,
            key,
            scope: 'acquisition-offer-submit',
            successStatus: 201,
            payload: {
              campaignId,
              input: jsonTerms(input),
              documentHash: documentHash ?? null,
              documentName: document?.documentName ?? null,
            },
          },
          async () => {
            assertCanSubmit(campaign, userId, now);
            const proposal = proposalTerms(input, campaign, now, false);
            const pending = await tx.acquisitionOffer.findFirst({
              where: { campaignId, buyerId: userId, status: { in: negotiable } },
            });
            if (pending) {
              if (!pending.expiresAt || pending.expiresAt > now)
                throw conflict(
                  'OFFER_ALREADY_OPEN',
                  'Revise or withdraw your current offer first.',
                );
              await changeOffer(tx, campaign, pending, 'EXPIRED', null, { status: 'EXPIRED' });
            }
            const created = await tx.acquisitionOffer.create({
              data: {
                campaignId,
                buyerId: userId,
                proposerId: userId,
                ...proposal,
                reason: input.reason,
                ...document,
                history: {
                  create: { ...proposal, action: 'SUBMITTED', revision: 1, actorId: userId },
                },
              },
              include: offerInclude,
            });
            await tx.outboxEvent.create({
              data: offerEvent(campaign, created, 'SUBMITTED', userId),
            });
            return { offer: offerView(created, campaign, now) };
          },
        );
      });
    } finally {
      if (document) {
        // Commit uncertain ho to pehle DB reference check karo. Existing PDF ko kabhi delete mat karo.
        try {
          const persisted = await database.acquisitionOffer.findFirst({
            where: { documentKey: document.documentKey },
          });
          if (!persisted) await storage.remove(document.documentKey);
        } catch {
          console.error('Offer attachment cleanup deferred');
        }
      }
    }
  }

  return {
    submit: submission,
    async list(campaignId, userId) {
      const campaign = await database.campaign.findUnique({
        where: { id: campaignId },
        include: { startup: { select: { isDemo: true } } },
      });
      if (
        !campaign ||
        campaign.sellingMode !== OPEN ||
        (!includeDemos && campaign.startup.isDemo) ||
        (campaign.visibility !== 'PUBLIC' && campaign.founderId !== userId)
      )
        throw notFound();
      const offers = await database.acquisitionOffer.findMany({
        where: { campaignId, ...(campaign.founderId !== userId && { buyerId: userId }) },
        include: offerInclude,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      });
      return offers.map((offer) => offerView(offer, campaign, new Date()));
    },
    async dashboard(userId) {
      const publicDemoFilter = includeDemos ? {} : { startup: { isDemo: false } };
      const [listings, offers] = await Promise.all([
        database.campaign.findMany({
          where: { founderId: userId, sellingMode: OPEN, ...publicDemoFilter },
          select: { id: true, title: true, status: true },
          orderBy: { updatedAt: 'desc' },
        }),
        database.acquisitionOffer.findMany({
          where: { buyerId: userId, campaign: publicDemoFilter },
          select: { id: true, status: true, campaign: { select: { id: true, title: true } } },
          orderBy: { updatedAt: 'desc' },
        }),
      ]);
      return { listings, offers };
    },
    async get(offerId, userId) {
      const { campaign, ...offer } = await readOffer(offerId, userId);
      return offerView(offer, campaign, new Date());
    },
    async document(offerId, userId) {
      const offer = await readOffer(offerId, userId, {});
      if (!offer.documentKey) throw notFound();
      const buffer = await storage.read(offer.documentKey, offer.documentSize);
      await readOffer(offerId, userId, {});
      return { buffer, name: offer.documentName };
    },
    async act({ offerId, userId, action, input, key }) {
      const existing = await readOffer(offerId, userId, {});
      return offerTransaction(database, async (tx) => {
        const { campaign, now } = await lockMarketplace(tx, existing.campaignId, includeDemos);
        return runIdempotent(
          tx,
          {
            userId,
            campaignId: campaign.id,
            key,
            scope: `acquisition-offer-${action}`,
            payload: { offerId, input: jsonTerms(input) },
          },
          async () => {
            // Campaign lock har mutation pehle leti hai. Yahan offer lock acceptance aur expiry ko serialize karta hai.
            await tx.$queryRaw`SELECT id FROM acquisition_offers WHERE id = ${offerId}::uuid FOR UPDATE`;
            const offer = await tx.acquisitionOffer.findUnique({ where: { id: offerId } });
            if (!offer || !participant(offer, campaign, userId)) throw notFound();
            if (
              campaign.status !== 'ACTIVE' ||
              !negotiable.includes(offer.status) ||
              (offer.expiresAt && offer.expiresAt <= now)
            )
              throw conflict('OFFER_NOT_OPEN', 'This offer is no longer open.');
            if (input.revision !== offer.revision)
              throw conflict(
                'OFFER_REVISION_CHANGED',
                'Refresh to review the latest negotiation terms.',
              );
            const isBuyer = userId === offer.buyerId;
            const buyerAction = ['revise', 'withdraw'].includes(action);
            if ((buyerAction && !isBuyer) || (!buyerAction && userId === offer.proposerId))
              throw new AppError(
                403,
                'OFFER_ACTION_FORBIDDEN',
                'You cannot take this action on the current terms.',
              );
            if (action === 'revise' && offer.proposerId !== userId)
              throw conflict('COUNTER_RESPONSE_REQUIRED', 'Respond to the current counteroffer.');
            if (action === 'counter' && !campaign.negotiationAllowed)
              throw conflict(
                'NEGOTIATION_DISABLED',
                'Counteroffers are disabled for this listing.',
              );

            const status = {
              revise: offer.status,
              withdraw: 'WITHDRAWN',
              counter: 'COUNTERED',
              accept: 'ACCEPTED',
              reject: 'REJECTED',
            }[action];
            const change = { status };
            if (['counter', 'revise'].includes(action))
              Object.assign(change, proposalTerms(input, campaign, now, !isBuyer), {
                proposerId: userId,
              });
            const historyAction = {
              revise: 'REVISED',
              withdraw: 'WITHDRAWN',
              counter: 'COUNTERED',
              accept: 'ACCEPTED',
              reject: 'REJECTED',
            }[action];
            await changeOffer(tx, campaign, offer, historyAction, userId, change);
            if (action === 'accept') {
              const finalized = await tx.campaign.update({
                where: { id: campaign.id },
                data: { acceptedOfferId: offer.id, status: 'SELECTED', version: { increment: 1 } },
              });
              await rejectRemainingOffers(tx, campaign, null);
              await tx.outboxEvent.create({
                data: {
                  type: 'campaign:closed',
                  aggregateId: campaign.id,
                  payload: {
                    campaignId: campaign.id,
                    status: 'SELECTED',
                    version: finalized.version,
                  },
                },
              });
            }
            const updated = await tx.acquisitionOffer.findUnique({
              where: { id: offerId },
              include: offerInclude,
            });
            return { offer: offerView(updated, campaign, now) };
          },
        );
      });
    },
  };
}

export async function expireAcquisitionOffers(database) {
  const due = await database.$queryRaw`
    SELECT id, campaign_id FROM acquisition_offers
    WHERE status IN ('PENDING', 'COUNTERED') AND expires_at <= clock_timestamp()
    ORDER BY expires_at LIMIT 100
  `;
  for (const row of due) {
    await database.$transaction(async (tx) => {
      const locked =
        await tx.$queryRaw`SELECT id FROM campaigns WHERE id = ${row.campaign_id}::uuid FOR UPDATE`;
      if (!locked.length) return;
      const campaign = await tx.campaign.findUnique({ where: { id: row.campaign_id } });
      const offer = await tx.acquisitionOffer.findUnique({ where: { id: row.id } });
      const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
      if (offer?.expiresAt && offer.expiresAt <= clock.now && negotiable.includes(offer.status))
        await changeOffer(tx, campaign, offer, 'EXPIRED', null, { status: 'EXPIRED' });
    });
  }
}
