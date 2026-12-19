// Auction ki har write me pehle campaign row lock hoti hai; isi order se competing bids serial hote hain.
// Bid, proxy result, deadline, version, idempotency aur outbox ek ACID transaction me commit hote hain.
import { AppError } from '../../utils/app-error.js';
import { runIdempotent } from './idempotency.js';
import { auctionAudience } from './auction-audience.js';

const WINDOW_MS = 30_000;
const EXTENSION_MS = 60_000;
const MAX_RETRIES = 3;
const notFound = () => new AppError(404, 'CAMPAIGN_NOT_FOUND', 'Acquisition auction not found.');
const conflict = (code, message) => new AppError(409, code, message);
const paise = (value) => value.toString();
const min = (left, right) => (left < right ? left : right);
const max = (...values) => values.reduce((winner, value) => (value > winner ? value : winner));

async function retryTransaction(operation) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      const code = error.code ?? error.meta?.code;
      const retryable = ['P2034', '40001', '40P01'].includes(code);
      if (!retryable || attempt >= MAX_RETRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 20));
    }
  }
}

async function nextRegistrationOrder(tx) {
  const [row] =
    await tx.$queryRaw`SELECT nextval('acquisition_bid_priority_seq') AS registration_order`;
  return row.registration_order;
}

async function lockAuction(tx, campaignId) {
  const [campaign] = await tx.$queryRaw`
      SELECT c.*, s.status AS startup_status, s.visibility AS startup_visibility, s.is_demo
      FROM campaigns c JOIN startups s ON s.id = c.startup_id WHERE c.id = ${campaignId}::uuid FOR UPDATE OF c
    `;
  if (!campaign || campaign.type !== 'ACQUISITION' || campaign.selling_mode === 'OPEN_MARKETPLACE')
    throw notFound();
  const [details] =
    await tx.$queryRaw`SELECT * FROM acquisition_campaign_details WHERE campaign_id = ${campaignId}::uuid FOR UPDATE`;
  if (!details) throw notFound();
  // DB clock lock ke baad read hoti hai; waiting request purani deadline par bid accept nahi kar sakti.
  const [clock] = await tx.$queryRaw`SELECT clock_timestamp() AS now`;
  return { campaign, details, now: clock.now };
}

function assertCanParticipate({ campaign, now, userId }) {
  if (campaign.founder_id === userId)
    throw new AppError(403, 'SELLER_CANNOT_BID', 'Sellers cannot bid on their own auction.');
  if (
    campaign.visibility !== 'PUBLIC' ||
    campaign.startup_status !== 'PUBLISHED' ||
    campaign.startup_visibility !== 'PUBLIC'
  )
    throw notFound();
  if (campaign.status !== 'ACTIVE' || campaign.starts_at > now || campaign.ends_at <= now) {
    throw conflict('AUCTION_NOT_OPEN', 'This auction is not accepting bids.');
  }
}

function contendersFor({ proxies, details, manual, standingPriority }) {
  const byBidder = new Map();
  const add = (bidderId, maximumPaise, registrationOrder, source, incrementPaise = null) => {
    const current = byBidder.get(bidderId);
    if (!current) {
      byBidder.set(bidderId, {
        bidderId,
        maximumPaise,
        registrationOrder,
        source,
        incrementPaise,
        manual: source === 'MANUAL',
      });
      return;
    }
    if (maximumPaise > current.maximumPaise) current.maximumPaise = maximumPaise;
    if (registrationOrder < current.registrationOrder)
      current.registrationOrder = registrationOrder;
    if (source === 'MANUAL') current.manual = true;
    if (source === 'PROXY') current.source = 'PROXY';
  };

  for (const proxy of proxies)
    add(
      proxy.bidder_id,
      proxy.maximum_paise,
      proxy.registration_order,
      'PROXY',
      proxy.increment_paise,
    );
  if (details.highest_bidder_id)
    add(details.highest_bidder_id, details.current_bid_paise, standingPriority, 'STANDING');
  if (manual) add(manual.bidderId, manual.amountPaise, manual.registrationOrder, 'MANUAL');
  return [...byBidder.values()].sort((left, right) => {
    if (left.maximumPaise !== right.maximumPaise)
      return left.maximumPaise > right.maximumPaise ? -1 : 1;
    if (left.registrationOrder !== right.registrationOrder)
      return left.registrationOrder < right.registrationOrder ? -1 : 1;
    return left.bidderId.localeCompare(right.bidderId);
  });
}

async function resolveCurrent(tx, { campaign, details, manual }) {
  const proxies = await tx.$queryRaw`
    SELECT bidder_id, maximum_paise, increment_paise, registration_order FROM proxy_bids
    WHERE campaign_id = ${campaign.id}::uuid AND active = TRUE
    ORDER BY maximum_paise DESC, registration_order ASC, bidder_id ASC
  `;
  let standingPriority = 0n;
  if (details.highest_bidder_id) {
    const [firstBid] = await tx.$queryRaw`
      SELECT registration_order FROM acquisition_bids WHERE campaign_id = ${campaign.id}::uuid
        AND bidder_id = ${details.highest_bidder_id}::uuid ORDER BY sequence ASC LIMIT 1
    `;
    standingPriority = firstBid?.registration_order ?? 0n;
  }
  const contenders = contendersFor({ proxies, details, manual, standingPriority });
  // Naya leader public minimum paar kare. Private limit ya increment room ko nahi milta.
  const eligible = contenders.filter(
    (bidder) =>
      bidder.bidderId === details.highest_bidder_id || bidder.maximumPaise >= nextAmount(details),
  );
  if (!eligible.length) return null;
  const leader = eligible[0];
  const runnerUp = contenders.find((bidder) => bidder.bidderId !== leader.bidderId);
  const current = details.current_bid_paise;
  const start = details.starting_price_paise;
  const reserveFloor =
    leader.maximumPaise >= details.reserve_price_paise ? details.reserve_price_paise : 0n;
  const increment = leader.incrementPaise ?? details.minimum_bid_increment_paise;
  let amount;
  if (runnerUp) {
    const competitive = runnerUp.maximumPaise + increment;
    const manualFloor = leader.manual ? manual.amountPaise : 0n;
    const floor = leader.bidderId === details.highest_bidder_id ? current : nextAmount(details);
    amount = min(leader.maximumPaise, max(floor, competitive, start, reserveFloor, manualFloor));
  } else if (leader.manual) {
    amount = max(current, manual.amountPaise, start, reserveFloor);
  } else {
    // Reserve seller ka minimum acceptable amount hai; isse neeche deal force nahi hoti.
    // Proxy cap reserve tak pahunchti hai toh seller ka minimum meet karne ke liye
    // utna public bid lagta hai; cap se zyada kabhi nahi jaata.
    amount = max(current, start, reserveFloor);
  }
  return { leader, amount, hasCompetition: contenders.length > 1 };
}

async function recordBid(
  tx,
  details,
  { campaignId, bidderId, amountPaise, registrationOrder, source },
) {
  const sequence = details.bid_sequence + 1n;
  await tx.acquisitionBid.create({
    data: { campaignId, bidderId, sequence, amountPaise, registrationOrder, source },
  });
  return { ...details, bid_sequence: sequence };
}

function nextAmount(details) {
  const bidderId = details.highest_bidder_id ?? details.highestBidderId;
  const currentBid = details.current_bid_paise ?? details.currentBidPaise;
  const increment = details.minimum_bid_increment_paise ?? details.minimumBidIncrementPaise;
  return bidderId
    ? currentBid + increment
    : (details.starting_price_paise ?? details.startingPricePaise);
}

async function publishBidState(
  tx,
  {
    campaign,
    details,
    leader,
    amount,
    now,
    manualBidderId,
    manualAmountPaise,
    manualRegistrationOrder,
  },
) {
  let nextDetails = details;
  const changed =
    amount > details.current_bid_paise || leader.bidderId !== details.highest_bidder_id;
  if (!changed) return { details, campaignVersion: campaign.version, extended: false };

  if (manualBidderId) {
    nextDetails = await recordBid(tx, nextDetails, {
      campaignId: campaign.id,
      bidderId: manualBidderId,
      amountPaise: manualAmountPaise,
      registrationOrder: manualRegistrationOrder,
      source: 'MANUAL',
    });
  } else {
    nextDetails = await recordBid(tx, nextDetails, {
      campaignId: campaign.id,
      bidderId: leader.bidderId,
      amountPaise: amount,
      registrationOrder: leader.registrationOrder,
      source: 'PROXY',
    });
  }

  // Manual attempt ke baad opposing proxy zaroori ho toh sirf final competitive public price record hota hai.
  if (manualBidderId && amount > manualAmountPaise) {
    nextDetails = await recordBid(tx, nextDetails, {
      campaignId: campaign.id,
      bidderId: leader.bidderId,
      amountPaise: amount,
      registrationOrder: leader.registrationOrder,
      source: 'PROXY',
    });
  }

  let endAt = campaign.ends_at;
  let extensionCount = details.extension_count;
  const remaining = endAt.getTime() - now.getTime();
  const extended =
    remaining > 0 && remaining <= WINDOW_MS && extensionCount < details.max_extensions;
  if (extended) {
    // Last 30 seconds ki valid bid ko 60 seconds dete hain, taaki last-second timing unfair na ho.
    // Deadline DB time se banti hai; browser clock close decision nahi kar sakti.
    const proposedEnd = new Date(now.getTime() + EXTENSION_MS);
    if (proposedEnd > endAt) endAt = proposedEnd;
    extensionCount += 1;
  }

  const reserveMet = details.reserve_met || amount >= details.reserve_price_paise;
  nextDetails = await tx.acquisitionCampaignDetails.update({
    where: { campaignId: campaign.id },
    data: {
      currentBidPaise: amount,
      highestBidderId: leader.bidderId,
      reserveMet,
      bidSequence: nextDetails.bid_sequence,
      extensionCount,
    },
  });
  const updatedCampaign = await tx.campaign.update({
    where: { id: campaign.id },
    data: { ...(endAt > campaign.ends_at && { endsAt: endAt }), version: { increment: 1 } },
  });
  const notificationUserIds = [
    campaign.founder_id,
    ...(details.highest_bidder_id && details.highest_bidder_id !== leader.bidderId
      ? [details.highest_bidder_id]
      : []),
  ];
  const payload = {
    campaignId: campaign.id,
    version: updatedCampaign.version,
    status: updatedCampaign.status,
    currentBidPaise: paise(amount),
    minimumNextBidPaise: paise(amount + details.minimum_bid_increment_paise),
    reserveMet,
    endsAt: endAt.toISOString(),
    extensionCount,
    extended,
    notificationUserIds,
  };
  const events = [
    {
      type: 'acquisition:bid-accepted',
      dedupeKey: `acquisition-bid:${campaign.id}:${updatedCampaign.version}`,
    },
    {
      type: 'campaign:updated',
      dedupeKey: `campaign-updated:${campaign.id}:${updatedCampaign.version}`,
    },
    ...(extended
      ? [
          {
            type: 'acquisition:extended',
            dedupeKey: `acquisition-extended:${campaign.id}:${updatedCampaign.version}`,
          },
        ]
      : []),
  ];
  await tx.outboxEvent.createMany({
    data: events.map(({ type, dedupeKey }) => ({
      type,
      dedupeKey,
      aggregateId: campaign.id,
      availableAt: now,
      payload,
    })),
    skipDuplicates: true,
  });
  const automatic = !manualBidderId || amount > manualAmountPaise;
  const outbid = new Set(
    [details.highest_bidder_id, manualBidderId].filter((id) => id && id !== leader.bidderId),
  );
  const reachedLimits = await tx.proxyBid.findMany({
    where: {
      campaignId: campaign.id,
      active: true,
      maximumPaise: { lte: amount, gt: details.current_bid_paise },
    },
    select: { bidderId: true },
  });
  const capped = new Set(reachedLimits.map(({ bidderId }) => bidderId));
  if (automatic && amount === leader.maximumPaise) capped.add(leader.bidderId);
  const privateEvents = [
    ...[...outbid].map((id) => ['auction:outbid', id]),
    ...(automatic ? [['auction:automatic-bid', leader.bidderId]] : []),
    ...[...capped].map((id) => ['auction:limit-reached', id]),
    ...(extended ? [['auction:extended', campaign.founder_id]] : []),
    ...(!details.reserve_met && reserveMet ? [['auction:reserve-met', campaign.founder_id]] : []),
  ];
  if (privateEvents.length)
    await tx.outboxEvent.createMany({
      data: privateEvents.map(([type, userId]) => ({
        type,
        aggregateId: campaign.id,
        availableAt: now,
        dedupeKey: `${type}:${campaign.id}:${updatedCampaign.version}:${userId}`,
        payload: { notificationUserIds: [userId], version: updatedCampaign.version },
      })),
      skipDuplicates: true,
    });
  return { details: nextDetails, campaignVersion: updatedCampaign.version, extended, endAt };
}

export function createAcquisitionService(database, includeDemos = true, approvedDemoIds = []) {
  async function transactionFor(campaignId, operation) {
    return retryTransaction(() =>
      database.$transaction(async (tx) => {
        const locked = await lockAuction(tx, campaignId);
        if (!includeDemos && locked.campaign.is_demo) throw notFound();
        return operation(tx, locked);
      }),
    );
  }

  async function submitBid({ campaignId, userId, key, amountPaise }) {
    const amount = BigInt(amountPaise);
    const scope = `campaign:${campaignId}:acquisition:bid:create`;
    return transactionFor(campaignId, async (tx, { campaign, details, now }) => {
      return runIdempotent(
        tx,
        { userId, campaignId, scope, key, payload: { amountPaise }, successStatus: 201 },
        async () => {
          assertCanParticipate({ campaign, now, userId });
          const floor = nextAmount(details);
          if (amount < floor)
            throw new AppError(422, 'BID_BELOW_MINIMUM', `Enter at least ${paise(floor)} paise.`);
          const manualRegistrationOrder = await nextRegistrationOrder(tx);
          const resolved = await resolveCurrent(tx, {
            campaign,
            details,
            manual: {
              bidderId: userId,
              amountPaise: amount,
              registrationOrder: manualRegistrationOrder,
            },
          });
          const state = await publishBidState(tx, {
            campaign,
            details,
            ...resolved,
            now,
            manualBidderId: userId,
            manualAmountPaise: amount,
            manualRegistrationOrder,
          });
          return {
            accepted: true,
            amountPaise: paise(amount),
            currentBidPaise: paise(state.details.currentBidPaise),
            minimumNextBidPaise: paise(
              state.details.currentBidPaise + state.details.minimumBidIncrementPaise,
            ),
            reserveMet: state.details.reserveMet,
            endsAt: state.endAt?.toISOString() ?? campaign.ends_at.toISOString(),
            version: state.campaignVersion,
            extended: state.extended,
          };
        },
      );
    });
  }

  async function setProxy({ campaignId, userId, key, maximumPaise, incrementPaise }) {
    const maximum = BigInt(maximumPaise);
    const increment = incrementPaise == null ? null : BigInt(incrementPaise);
    const scope = `campaign:${campaignId}:acquisition:proxy:update`;
    return transactionFor(campaignId, async (tx, { campaign, details, now }) =>
      runIdempotent(
        tx,
        {
          userId,
          campaignId,
          scope,
          key,
          payload: { maximumPaise, ...(incrementPaise !== undefined && { incrementPaise }) },
          successStatus: 200,
        },
        async () => {
          assertCanParticipate({ campaign, now, userId });
          if (increment !== null && increment < details.minimum_bid_increment_paise)
            throw new AppError(
              422,
              'PROXY_INCREMENT_TOO_LOW',
              'Automatic increment must meet the auction minimum.',
            );
          const minimumAllowed =
            details.highest_bidder_id === userId ? details.current_bid_paise : nextAmount(details);
          if (maximum < minimumAllowed)
            throw new AppError(
              422,
              'PROXY_MAXIMUM_TOO_LOW',
              `Proxy maximum must be at least ${paise(minimumAllowed)} paise.`,
            );
          const existing = await tx.proxyBid.findUnique({
            where: { campaignId_bidderId: { campaignId, bidderId: userId } },
          });
          const registrationOrder = existing?.active
            ? existing.registrationOrder
            : await nextRegistrationOrder(tx);
          const nextProxy = existing
            ? await tx.proxyBid.update({
                where: { id: existing.id },
                data: {
                  maximumPaise: maximum,
                  ...(increment !== null && { incrementPaise: increment }),
                  registrationOrder,
                  active: true,
                  ...(!existing.active && { priorityAt: now }),
                },
              })
            : await tx.proxyBid.create({
                data: {
                  campaignId,
                  bidderId: userId,
                  maximumPaise: maximum,
                  incrementPaise: increment,
                  registrationOrder,
                  priorityAt: now,
                },
              });
          const resolved = await resolveCurrent(tx, { campaign, details });
          let state = {
            details,
            campaignVersion: campaign.version,
            extended: false,
            endAt: campaign.ends_at,
          };
          const changesPublicState =
            resolved &&
            (resolved.amount > details.current_bid_paise ||
              ((resolved.hasCompetition || nextProxy.incrementPaise !== null) &&
                !details.highest_bidder_id) ||
              (details.highest_bidder_id &&
                resolved.leader.bidderId !== details.highest_bidder_id));
          if (changesPublicState) {
            state = await publishBidState(tx, { campaign, details, ...resolved, now });
          }
          const currentBid = state.details.currentBidPaise ?? state.details.current_bid_paise;
          const minimumIncrement =
            state.details.minimumBidIncrementPaise ?? state.details.minimum_bid_increment_paise;
          const reserveMet = state.details.reserveMet ?? state.details.reserve_met;
          return {
            proxyBid: proxyView(
              nextProxy,
              state.details.highestBidderId ?? state.details.highest_bidder_id,
              userId,
              currentBid,
            ),
            currentBidPaise: paise(currentBid),
            minimumNextBidPaise: paise(currentBid + minimumIncrement),
            reserveMet,
            endsAt: state.endAt.toISOString(),
            version: state.campaignVersion,
            extended: state.extended,
          };
        },
      ),
    );
  }

  async function cancelProxy({ campaignId, userId, key }) {
    const scope = `campaign:${campaignId}:acquisition:proxy:cancel`;
    return transactionFor(campaignId, async (tx, { campaign, details, now }) =>
      runIdempotent(
        tx,
        {
          userId,
          campaignId,
          scope,
          key,
          payload: { action: 'cancel-proxy' },
          successStatus: 200,
        },
        async () => {
          if (campaign.founder_id === userId)
            throw new AppError(
              403,
              'SELLER_CANNOT_BID',
              'Sellers cannot manage bids on their own auction.',
            );
          const proxy = await tx.proxyBid.findUnique({
            where: { campaignId_bidderId: { campaignId, bidderId: userId } },
          });
          if (!proxy?.active)
            return { proxyBid: null, currentBidPaise: paise(details.current_bid_paise) };
          await tx.proxyBid.update({ where: { id: proxy.id }, data: { active: false } });
          // Accepted public bid standing rehti hai; proxy cancel karna history/current leader ko reverse nahi karta.
          return {
            proxyBid: { active: false },
            currentBidPaise: paise(details.current_bid_paise),
            cancelledAt: now.toISOString(),
          };
        },
      ),
    );
  }

  async function getProxy({ campaignId, userId }) {
    const { campaign, details } = await lockForRead(campaignId);
    if (campaign.founder_id === userId)
      return { proxyBid: null, minimumNextBidPaise: paise(nextAmount(details)) };
    if (
      campaign.status === 'DRAFT' ||
      campaign.visibility !== 'PUBLIC' ||
      campaign.startup_status !== 'PUBLISHED' ||
      campaign.startup_visibility !== 'PUBLIC'
    ) {
      const participation = await database.acquisitionBid.findFirst({
        where: { campaignId, bidderId: userId },
      });
      const proxyParticipation = await database.proxyBid.findFirst({
        where: { campaignId, bidderId: userId },
      });
      if (!participation && !proxyParticipation) throw notFound();
    }
    const proxy = await database.proxyBid.findUnique({
      where: { campaignId_bidderId: { campaignId, bidderId: userId } },
    });
    return {
      proxyBid: proxy?.active
        ? proxyView(proxy, details.highestBidderId, userId, details.currentBidPaise)
        : null,
      isLeading: details.highestBidderId === userId,
      minimumNextBidPaise: paise(nextAmount(details)),
    };
  }

  async function lockForRead(campaignId, client = database, allowPublicDemoHistory = false) {
    const [campaign] = await client.$queryRaw`
        SELECT c.*, s.status AS startup_status, s.visibility AS startup_visibility, s.is_demo
        FROM campaigns c JOIN startups s ON s.id = c.startup_id WHERE c.id = ${campaignId}::uuid
      `;
    const details = await client.acquisitionCampaignDetails.findUnique({ where: { campaignId } });
    const publicDemoHistory =
      allowPublicDemoHistory &&
      campaign?.is_demo &&
      approvedDemoIds.includes(campaign.startup_id) &&
      campaign.status !== 'DRAFT' &&
      campaign.visibility === 'PUBLIC' &&
      campaign.startup_status === 'PUBLISHED' &&
      campaign.startup_visibility === 'PUBLIC';
    if (
      !campaign ||
      (!includeDemos && campaign.is_demo && !publicDemoHistory) ||
      campaign.type !== 'ACQUISITION' ||
      campaign.selling_mode === 'OPEN_MARKETPLACE' ||
      !details
    )
      throw notFound();
    return { campaign, details };
  }

  async function listBids({ campaignId, userId }) {
    return database.$transaction(
      async (tx) => {
        const { campaign, details } = await lockForRead(campaignId, tx, true);
        if (
          (campaign.status === 'DRAFT' ||
            campaign.visibility !== 'PUBLIC' ||
            campaign.startup_status !== 'PUBLISHED' ||
            campaign.startup_visibility !== 'PUBLIC') &&
          campaign.founder_id !== userId
        ) {
          if (!userId) throw notFound();
          const participation = await tx.acquisitionBid.findFirst({
            where: { campaignId, bidderId: userId },
          });
          const proxyParticipation = await tx.proxyBid.findFirst({
            where: { campaignId, bidderId: userId },
          });
          if (!participation && !proxyParticipation) throw notFound();
        }
        const rows = await tx.acquisitionBid.findMany({
          where: { campaignId },
          orderBy: { sequence: 'asc' },
          select: {
            sequence: true,
            bidderId: true,
            amountPaise: true,
            source: true,
            createdAt: true,
          },
        });
        const aliases = new Map();
        for (const row of rows)
          if (!aliases.has(row.bidderId)) aliases.set(row.bidderId, `Bidder ${aliases.size + 1}`);
        const leadingSequence = rows.findLast(
          (row) => row.bidderId === details.highestBidderId,
        )?.sequence;
        return {
          bids: rows.map((row) => ({
            sequence: row.sequence.toString(),
            bidder: aliases.get(row.bidderId),
            amountPaise: paise(row.amountPaise),
            source: row.source,
            createdAt: row.createdAt,
            isLeading: row.sequence === leadingSequence,
          })),
          currentBidPaise: paise(details.currentBidPaise),
          minimumNextBidPaise: paise(nextAmount(details)),
          reserveMet: details.reserveMet,
          version: campaign.version,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async function closeExpired(campaignId) {
    return transactionFor(campaignId, async (tx, { campaign, details, now }) => {
      if (!['ACTIVE', 'SCHEDULED'].includes(campaign.status) || campaign.ends_at > now) return null;
      const hasWinner = Boolean(details.highest_bidder_id && details.reserve_met);
      const status = hasWinner ? 'SELECTED' : 'NO_DEAL';
      const updatedDetails = await tx.acquisitionCampaignDetails.update({
        where: { campaignId },
        data: { winnerId: hasWinner ? details.highest_bidder_id : null },
      });
      const updatedCampaign = await tx.campaign.update({
        where: { id: campaignId },
        data: { status, selectedProposalId: null, version: { increment: 1 } },
      });
      const payload = {
        campaignId,
        status,
        version: updatedCampaign.version,
        currentBidPaise: paise(updatedDetails.currentBidPaise),
        reserveMet: updatedDetails.reserveMet,
        result: hasWinner ? 'PROSPECTIVE_BUYER_SELECTED' : 'NO_DEAL',
        notificationUserIds: [campaign.founder_id, ...(hasWinner ? [updatedDetails.winnerId] : [])],
      };
      const audience = (await auctionAudience(tx, campaignId)).filter(
        (userId) => !payload.notificationUserIds.includes(userId),
      );
      await tx.outboxEvent.createMany({
        data: [
          {
            type: 'acquisition:result',
            dedupeKey: `acquisition-result:${campaignId}`,
            aggregateId: campaignId,
            payload,
          },
          {
            type: 'campaign:closed',
            dedupeKey: `campaign-closed:${campaignId}`,
            aggregateId: campaignId,
            payload,
          },
          ...(audience.length
            ? [
                {
                  type: 'auction:finished',
                  dedupeKey: `auction-finished:${campaignId}`,
                  aggregateId: campaignId,
                  payload: { version: updatedCampaign.version, notificationUserIds: audience },
                },
              ]
            : []),
        ],
        skipDuplicates: true,
      });
      return payload;
    });
  }

  return { submitBid, setProxy, cancelProxy, getProxy, listBids, closeExpired };
}

function proxyView(proxy, highestBidderId, userId, currentBidPaise) {
  return {
    active: proxy.active,
    maximumPaise: paise(proxy.maximumPaise),
    ...(proxy.incrementPaise !== null &&
      proxy.incrementPaise !== undefined && {
        incrementPaise: paise(proxy.incrementPaise),
        isLeading: highestBidderId === userId,
        limitReached: proxy.maximumPaise <= currentBidPaise,
      }),
  };
}
