// BullMQ scheduled jobs aur reconciliation campaign dates ko recover karte hain.
// Outbox row PostgreSQL transaction ke baad Redis aur Socket.IO event me forward hoti hai.
import { createAcquisitionService } from './acquisitions.js';
import { auctionAudience } from './auction-audience.js';
import { expireAcquisitionOffers } from './marketplace-offers.js';
const RECONCILE_JOB = 'reconcile-campaigns';
const OUTBOX_JOB = 'dispatch-campaign-outbox';
const OFFER_EXPIRY_JOB = 'expire-acquisition-offers';
const MINUTE_MS = 60_000;

export async function scheduleCampaignMaintenance(queue, { reconcileOnStart = false } = {}) {
  await queue.upsertJobScheduler(
    RECONCILE_JOB,
    { every: 15_000 },
    {
      name: RECONCILE_JOB,
      opts: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: 25,
        removeOnFail: 100,
      },
    },
  );
  await queue.upsertJobScheduler(
    OUTBOX_JOB,
    { every: 2_000 },
    {
      name: OUTBOX_JOB,
      opts: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: 25,
        removeOnFail: 100,
      },
    },
  );
  await queue.upsertJobScheduler(
    OFFER_EXPIRY_JOB,
    { every: 15_000 },
    {
      name: OFFER_EXPIRY_JOB,
      opts: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: 25,
        removeOnFail: 100,
      },
    },
  );
  if (reconcileOnStart) {
    await queue.addBulk(
      [RECONCILE_JOB, OFFER_EXPIRY_JOB, OUTBOX_JOB].map((name) => ({
        name,
        data: {},
        opts: {
          jobId: `startup-${name}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 2_000 },
          removeOnComplete: true,
          removeOnFail: true,
        },
      })),
    );
  }
}

async function transitionDueCampaigns(database, queue) {
  const acquisitions = createAcquisitionService(database);
  const due = await database.$queryRaw`
    SELECT id, version, status, type, starts_at, ends_at FROM campaigns
    WHERE (status = 'SCHEDULED' AND starts_at <= clock_timestamp())
       OR (status IN ('SCHEDULED', 'ACTIVE') AND ends_at <= clock_timestamp())
    ORDER BY ends_at ASC LIMIT 100
  `;
  for (const candidate of due) {
    // Acquisition expiry ko alag finalizer winner aur reserve ko transaction ke andar decide karta hai.
    if (candidate.type === 'ACQUISITION') await acquisitions.closeExpired(candidate.id);
    await database.$transaction(async (tx) => {
      const [campaign] =
        await tx.$queryRaw`SELECT * FROM campaigns WHERE id = ${candidate.id}::uuid FOR UPDATE`;
      if (!campaign) return;
      const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
      let nextStatus;
      if (campaign.type === 'ACQUISITION' && campaign.ends_at <= clock.now) return;
      if (['SCHEDULED', 'ACTIVE'].includes(campaign.status) && campaign.ends_at <= clock.now)
        nextStatus = 'CLOSED';
      else if (campaign.status === 'SCHEDULED' && campaign.starts_at <= clock.now)
        nextStatus = 'ACTIVE';
      if (!nextStatus) return;
      const updated = await tx.campaign.update({
        where: { id: campaign.id },
        data: { status: nextStatus, version: { increment: 1 } },
      });
      await tx.outboxEvent.create({
        data: {
          type:
            nextStatus === 'CLOSED'
              ? 'campaign:closed'
              : campaign.type === 'ACQUISITION'
                ? 'campaign:activated'
                : 'campaign:updated',
          dedupeKey: `lifecycle:${campaign.id}:${updated.version}`,
          aggregateId: campaign.id,
          payload: { campaignId: campaign.id, status: nextStatus, version: updated.version },
        },
      });
    });
    // Deterministic job IDs repeated reconciliation me duplicate activation/closure jobs rok dete hain.
    const activationDelay = Math.max(0, candidate.starts_at.getTime() - Date.now());
    const closureDelay = Math.max(0, candidate.ends_at.getTime() - Date.now());
    if (candidate.status === 'SCHEDULED')
      await queue.add(
        'activate-campaign',
        { campaignId: candidate.id },
        {
          jobId: `campaign-activate-${candidate.id}`,
          delay: activationDelay,
          attempts: 5,
          backoff: { type: 'exponential', delay: 2_000 },
          removeOnComplete: true,
        },
      );
    await queue.add(
      'close-campaign',
      { campaignId: candidate.id },
      {
        jobId: `campaign-close-${candidate.id}-${candidate.ends_at.getTime()}`,
        delay: closureDelay,
        attempts: 5,
        backoff: { type: 'exponential', delay: 2_000 },
        removeOnComplete: true,
      },
    );
  }

  const endingSoon = await database.$queryRaw`
    SELECT id, founder_id, ends_at, version, type FROM campaigns
    WHERE status = 'ACTIVE' AND ends_at > clock_timestamp()
      AND ends_at <= clock_timestamp() + interval '24 hours'
      AND NOT EXISTS (SELECT 1 FROM outbox_events WHERE dedupe_key = 'ending-soon:' || campaigns.id::text)
    ORDER BY ends_at LIMIT 100
  `;
  for (const campaign of endingSoon) {
    const recipients =
      campaign.type === 'ACQUISITION'
        ? [...new Set([campaign.founder_id, ...(await auctionAudience(database, campaign.id))])]
        : [campaign.founder_id];
    await database.outboxEvent.createMany({
      data: [
        {
          type: 'campaign:ending-soon',
          aggregateId: campaign.id,
          dedupeKey: `ending-soon:${campaign.id}`,
          payload: {
            campaignId: campaign.id,
            founderId: campaign.founder_id,
            notificationUserIds: recipients,
            version: campaign.version,
            endsAt: campaign.ends_at.toISOString(),
          },
        },
      ],
      skipDuplicates: true,
    });
  }
  await enqueueAuctionReminders(database);
}

async function enqueueAuctionReminders(database, campaignId = null) {
  const reminders = await database.$queryRaw`
    SELECT c.id, c.starts_at, recipients.user_id
    FROM campaigns c
    CROSS JOIN LATERAL (
      SELECT c.founder_id AS user_id
      UNION SELECT r.user_id FROM auction_reminders r WHERE r.campaign_id = c.id
    ) recipients
    WHERE c.status = 'SCHEDULED' AND c.selling_mode = 'SCHEDULED_AUCTION'
      AND (${campaignId}::uuid IS NULL OR c.id = ${campaignId}::uuid)
      AND c.starts_at > clock_timestamp() AND c.starts_at <= clock_timestamp() + interval '15 minutes'
      AND NOT EXISTS (
        SELECT 1 FROM outbox_events o
        WHERE o.dedupe_key = 'auction-reminder:' || c.id || ':' || recipients.user_id
      )
    ORDER BY c.starts_at LIMIT 100
  `;
  await database.outboxEvent.createMany({
    data: reminders.map(({ id, starts_at, user_id }) => ({
      type: 'auction:starting-soon',
      aggregateId: id,
      dedupeKey: `auction-reminder:${id}:${user_id}`,
      payload: { startsAt: starts_at.toISOString(), notificationUserIds: [user_id] },
    })),
    skipDuplicates: true,
  });
}

async function processDueJob(database, job) {
  const campaignId = job.data.campaignId;
  if (!campaignId) return;
  if (job.name === 'close-campaign') {
    const [campaign] =
      await database.$queryRaw`SELECT type, selling_mode FROM campaigns WHERE id = ${campaignId}::uuid`;
    if (campaign?.selling_mode === 'OPEN_MARKETPLACE') return;
    if (campaign?.type === 'ACQUISITION')
      return createAcquisitionService(database).closeExpired(campaignId);
  }
  await database.$transaction(async (tx) => {
    const [campaign] =
      await tx.$queryRaw`SELECT * FROM campaigns WHERE id = ${campaignId}::uuid FOR UPDATE`;
    if (!campaign) return;
    const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
    const nextStatus =
      job.name === 'close-campaign'
        ? ['ACTIVE', 'SCHEDULED'].includes(campaign.status) && campaign.ends_at <= clock.now
          ? 'CLOSED'
          : null
        : campaign.status === 'SCHEDULED' &&
            campaign.starts_at <= clock.now &&
            campaign.ends_at > clock.now
          ? 'ACTIVE'
          : null;
    if (!nextStatus) return;
    const updated = await tx.campaign.update({
      where: { id: campaignId },
      data: { status: nextStatus, version: { increment: 1 } },
    });
    await tx.outboxEvent.create({
      data: {
        type:
          nextStatus === 'CLOSED'
            ? 'campaign:closed'
            : campaign.type === 'ACQUISITION'
              ? 'campaign:activated'
              : 'campaign:updated',
        dedupeKey: `lifecycle:${campaignId}:${updated.version}`,
        aggregateId: campaignId,
        payload: { campaignId, status: nextStatus, version: updated.version },
      },
    });
  });
}

async function dispatchPrivateEvent(database, redis, event) {
  const { notificationUserIds, ...payload } = event.payload;
  for (const userId of new Set(notificationUserIds)) {
    await database.notification.createMany({
      data: {
        userId,
        campaignId: event.aggregate_id,
        type: event.type,
        dedupeKey: `outbox:${event.id}:${userId}`,
        payload,
      },
      skipDuplicates: true,
    });
    await redis.publish(
      'venturebid:campaign-events',
      JSON.stringify({
        type: event.type,
        userId,
        campaignId: event.aggregate_id,
        ...payload,
        private: true,
      }),
    );
  }
  await database.outboxEvent.update({ where: { id: event.id }, data: { processedAt: new Date() } });
}

async function claimOutboxEvent(database) {
  return database.$transaction(async (tx) => {
    const [event] = await tx.$queryRaw`
      SELECT id, type, aggregate_id, payload FROM outbox_events
      WHERE processed_at IS NULL AND available_at <= clock_timestamp()
      ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1
    `;
    if (!event) return null;
    await tx.$executeRaw`UPDATE outbox_events SET attempts = attempts + 1, available_at = clock_timestamp() + interval '2 minutes' WHERE id = ${event.id}::uuid`;
    return event;
  });
}

async function dispatchOutbox(database, redis, queue) {
  for (let index = 0; index < 50; index += 1) {
    const event = await claimOutboxEvent(database);
    if (!event) break;
    try {
      if (
        event.payload.notificationUserIds &&
        (event.type.startsWith('acquisition-offer:') ||
          event.type.startsWith('auction:') ||
          event.type.startsWith('data-room:') ||
          event.type.endsWith(':not-selected'))
      ) {
        await dispatchPrivateEvent(database, redis, event);
        continue;
      }
      const payload = event.payload;
      const campaignId = event.aggregate_id;
      let userId = payload.founderId;
      let activeProposalCount;
      let status = payload.status;
      const campaignInfo = await database.campaign.findUnique({
        where: { id: campaignId },
        select: {
          founderId: true,
          startsAt: true,
          endsAt: true,
          version: true,
          status: true,
          sellingMode: true,
        },
      });
      userId ??= campaignInfo?.founderId;
      userId = payload.notificationUserId ?? userId;
      if (event.type === 'campaign:scheduled' && campaignInfo) {
        await queue.add(
          'activate-campaign',
          { campaignId },
          {
            jobId: `campaign-activate-${campaignId}`,
            delay: Math.max(0, campaignInfo.startsAt.getTime() - Date.now()),
            attempts: 5,
            backoff: { type: 'exponential', delay: 2_000 },
            removeOnComplete: true,
          },
        );
        if (campaignInfo.sellingMode === 'SCHEDULED_AUCTION') {
          await queue.add(
            'auction-starting-soon',
            { campaignId },
            {
              jobId: `auction-starting-soon-${campaignId}`,
              delay: Math.max(0, campaignInfo.startsAt.getTime() - Date.now() - 15 * MINUTE_MS),
              attempts: 5,
              backoff: { type: 'exponential', delay: 2_000 },
              removeOnComplete: true,
            },
          );
        }
      }
      if (
        ['campaign:scheduled', 'campaign:activated'].includes(event.type) &&
        campaignInfo?.endsAt
      ) {
        await queue.add(
          'close-campaign',
          { campaignId },
          {
            jobId: `campaign-close-${campaignId}-${campaignInfo.endsAt.getTime()}`,
            delay: Math.max(0, campaignInfo.endsAt.getTime() - Date.now()),
            attempts: 5,
            backoff: { type: 'exponential', delay: 2_000 },
            removeOnComplete: true,
          },
        );
      }
      if (event.type === 'acquisition:bid-accepted' && payload.extended && campaignInfo) {
        await queue.add(
          'close-campaign',
          { campaignId },
          {
            jobId: `campaign-close-${campaignId}-${new Date(payload.endsAt).getTime()}`,
            delay: Math.max(0, new Date(payload.endsAt).getTime() - Date.now()),
            attempts: 5,
            backoff: { type: 'exponential', delay: 2_000 },
            removeOnComplete: true,
          },
        );
      }
      if (event.type.includes('funding:proposal')) {
        activeProposalCount = await database.fundingProposal.count({
          where: { campaignId, status: 'ACTIVE' },
        });
        const campaign = await database.campaign.findUnique({
          where: { id: campaignId },
          select: { founderId: true, version: true },
        });
        userId = campaign?.founderId;
        payload.version = campaign?.version ?? payload.version;
      } else if (event.type.includes('partnership:proposal')) {
        activeProposalCount = await database.partnershipProposal.count({
          where: { campaignId, status: 'ACTIVE' },
        });
        const campaign = await database.campaign.findUnique({
          where: { id: campaignId },
          select: { founderId: true, version: true },
        });
        userId = campaign?.founderId;
        payload.version = campaign?.version ?? payload.version;
      }
      const publicType = event.type
        .replace('funding:', 'funding:')
        .replace('partnership:', 'partnership:');
      payload.version = campaignInfo?.version ?? payload.version;
      status ??= campaignInfo?.status;
      await redis.publish(
        'venturebid:campaign-events',
        JSON.stringify({
          ...payload,
          campaignId,
          status,
          sellingMode: campaignInfo?.sellingMode,
          activeProposalCount,
          userId,
          type: publicType,
        }),
      );
      const subscribers =
        event.type === 'campaign:activated' && campaignInfo?.sellingMode === 'SCHEDULED_AUCTION'
          ? await database.auctionReminder.findMany({
              where: { campaignId },
              select: { userId: true },
            })
          : [];
      const notificationUserIds = [
        ...new Set(
          payload.notificationUserIds ??
            [payload.notificationUserId ?? userId, ...subscribers.map((row) => row.userId)].filter(
              Boolean,
            ),
        ),
      ];
      for (const recipientId of notificationUserIds) {
        const shouldNotify =
          !['campaign:updated', 'acquisition:extended'].includes(event.type) &&
          !(event.type === 'campaign:closed' && payload.result);
        if (shouldNotify && event.type !== 'campaign:selected') {
          await database.notification.createMany({
            data: [
              {
                userId: recipientId,
                campaignId,
                type: event.type,
                dedupeKey: `outbox:${event.id}:${recipientId}`,
                payload: {
                  campaignId,
                  ...(payload.proposalId && { proposalId: payload.proposalId }),
                  ...(payload.endsAt && { endsAt: payload.endsAt }),
                },
              },
            ],
            skipDuplicates: true,
          });
        }
        await redis.publish(
          'venturebid:campaign-events',
          JSON.stringify({
            type: 'notification:new',
            campaignId,
            userId: recipientId,
            version: payload.version,
            status,
          }),
        );
      }
      await database.outboxEvent.update({
        where: { id: event.id },
        data: { processedAt: new Date() },
      });
    } catch (error) {
      await database.outboxEvent.update({
        where: { id: event.id },
        data: { availableAt: new Date(Date.now() + MINUTE_MS), attempts: { increment: 1 } },
      });
      console.error('Campaign outbox event deferred', {
        id: event.id,
        type: event.type,
        error: error.code ?? error.name,
      });
      break;
    }
  }
}

export async function runCampaignJob(database, queue, redis, job) {
  if (job.name === RECONCILE_JOB) return transitionDueCampaigns(database, queue);
  if (job.name === OUTBOX_JOB) return dispatchOutbox(database, redis, queue);
  if (job.name === OFFER_EXPIRY_JOB) return expireAcquisitionOffers(database);
  if (job.name === 'auction-starting-soon')
    return enqueueAuctionReminders(database, job.data.campaignId);
  if (job.name === 'activate-campaign' || job.name === 'close-campaign')
    return processDueJob(database, job);
  throw new Error(`Unsupported campaign job: ${job.name}`);
}
