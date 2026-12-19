// Socket.IO sirf authenticated users ko rooms me join karta hai. Database change
// commit hone ke baad worker Redis pub/sub se yahan event bhejta hai.
import { Server } from 'socket.io';

const offerAliases = {
  'acquisition-offer:submitted': 'acquisition:offer-received',
  'acquisition-offer:countered': 'acquisition:counteroffer-received',
  'acquisition-offer:revised': 'acquisition:offer-updated',
  'acquisition-offer:withdrawn': 'acquisition:offer-updated',
  'acquisition-offer:accepted': 'acquisition:offer-accepted',
  'acquisition-offer:rejected': 'acquisition:offer-rejected',
  'acquisition-offer:expired': 'acquisition:offer-expired',
};

export function createCampaignSocketServer(
  httpServer,
  { sessions, database, origins, redis, presence, includeDemos = true },
) {
  const io = new Server(httpServer, {
    cors: { origin: origins, credentials: true, methods: ['GET', 'POST'] },
    allowRequest(request, callback) {
      const origin = request.headers.origin;
      callback(null, !origin || origins.includes(origin));
    },
  });
  const subscriber = redis.duplicate({ enableOfflineQueue: true, maxRetriesPerRequest: null });
  presence?.bind(io);
  const announcePresence = (campaignId, type) =>
    io
      .to(`campaign:${campaignId}`)
      .emit(type, { campaignId, count: presence?.count(campaignId) ?? 0 });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.accessToken;
      socket.data.userId = await sessions.authenticate(token);
      next();
    } catch {
      next(new Error('Authentication required'));
    }
  });

  io.on('connection', (socket) => {
    const userId = socket.data.userId;
    void socket.join(`user:${userId}`);
    socket.on(
      'campaign:join',
      async ({ campaignId, trackPresence = true } = {}, acknowledge = () => {}) => {
        try {
          if (!/^[0-9a-f-]{36}$/i.test(campaignId ?? '')) return acknowledge({ ok: false });
          const [campaign] = await database.$queryRaw`
          SELECT c.id, c.visibility, c.status, c.founder_id, c.type, c.selling_mode,
            s.status AS startup_status, s.visibility AS startup_visibility, s.is_demo,
            EXISTS(SELECT 1 FROM funding_proposals p WHERE p.campaign_id = c.id AND p.investor_id = ${userId}::uuid)
            OR EXISTS(SELECT 1 FROM partnership_proposals p WHERE p.campaign_id = c.id AND p.candidate_id = ${userId}::uuid)
            OR EXISTS(SELECT 1 FROM acquisition_bids b WHERE b.campaign_id = c.id AND b.bidder_id = ${userId}::uuid)
            OR EXISTS(SELECT 1 FROM proxy_bids b WHERE b.campaign_id = c.id AND b.bidder_id = ${userId}::uuid) AS participant
          FROM campaigns c JOIN startups s ON s.id = c.startup_id WHERE c.id = ${campaignId}::uuid
        `;
          if (
            !campaign ||
            (!includeDemos && campaign.is_demo) ||
            ((campaign.visibility !== 'PUBLIC' ||
              campaign.status === 'DRAFT' ||
              campaign.startup_status !== 'PUBLISHED' ||
              campaign.startup_visibility !== 'PUBLIC') &&
              campaign.founder_id !== userId &&
              !campaign.participant)
          ) {
            return acknowledge({ ok: false });
          }
          await socket.join(`campaign:${campaignId}`);
          if (
            trackPresence &&
            presence &&
            campaign.type === 'ACQUISITION' &&
            campaign.selling_mode !== 'OPEN_MARKETPLACE' &&
            campaign.visibility === 'PUBLIC'
          ) {
            const before = presence.count(campaignId);
            await socket.join(`auction-presence:${campaignId}`);
            if (presence.count(campaignId) !== before)
              announcePresence(campaignId, 'auction:participant-joined');
          }
          acknowledge({ ok: true });
        } catch {
          acknowledge({ ok: false });
        }
      },
    );
    socket.on('campaign:leave', async ({ campaignId } = {}) => {
      if (!/^[0-9a-f-]{36}$/i.test(campaignId ?? '')) return;
      await socket.leave(`campaign:${campaignId}`);
      const before = presence?.count(campaignId);
      await socket.leave(`auction-presence:${campaignId}`);
      if (presence?.count(campaignId) !== before)
        announcePresence(campaignId, 'auction:participant-left');
    });
    const leaving = [];
    socket.on('disconnecting', () => {
      for (const room of socket.rooms)
        if (room.startsWith('auction-presence:')) leaving.push(room.split(':')[1]);
    });
    socket.on('disconnect', () => {
      for (const campaignId of leaving) announcePresence(campaignId, 'auction:participant-left');
    });
  });

  subscriber.on('message', (channel, raw) => {
    if (channel !== 'venturebid:campaign-events') return;
    try {
      const event = JSON.parse(raw);
      if (
        event.private ||
        event.type === 'notification:new' ||
        event.type.startsWith('acquisition-offer:')
      ) {
        if (event.userId) {
          const room = io.to(`user:${event.userId}`);
          const payload = {
            campaignId: event.campaignId,
            offerId: event.offerId,
            revision: event.revision,
            actorType: event.actorType,
            startsAt: event.startsAt,
            version: event.version,
          };
          room.emit(event.type, payload);
          if (offerAliases[event.type]) room.emit(offerAliases[event.type], payload);
        }
        return;
      }
      const safeEvent = {
        campaignId: event.campaignId,
        version: event.version,
        status: event.status,
        activeProposalCount: event.activeProposalCount,
        currentBidPaise: event.currentBidPaise,
        minimumNextBidPaise: event.minimumNextBidPaise,
        reserveMet: event.reserveMet,
        endsAt: event.endsAt,
        extensionCount: event.extensionCount,
        result: event.result,
      };
      io.to(`campaign:${event.campaignId}`).emit(event.type, safeEvent);
      if (event.userId) io.to(`user:${event.userId}`).emit(event.type, safeEvent);
      const alias =
        event.sellingMode === 'OPEN_MARKETPLACE'
          ? event.type === 'campaign:closed'
            ? 'acquisition:listing-closed'
            : null
          : event.sellingMode &&
            {
              'campaign:scheduled': 'auction:scheduled',
              'campaign:activated': 'auction:activated',
            }[event.type];
      if (alias) io.to(`campaign:${event.campaignId}`).emit(alias, safeEvent);
      const auctionEvents =
        {
          'acquisition:bid-accepted': [
            'auction:bid-accepted',
            'auction:highest-bid-updated',
            'auction:reserve-status-updated',
          ],
          'acquisition:extended': ['auction:extended'],
          'acquisition:result': ['auction:closed', 'auction:result'],
        }[event.type] ?? [];
      for (const type of auctionEvents) io.to(`campaign:${event.campaignId}`).emit(type, safeEvent);
    } catch {
      console.error('Campaign realtime event could not be decoded');
    }
  });
  subscriber.on('error', () => console.error('Campaign event subscriber unavailable'));
  const ready = subscriber.subscribe('venturebid:campaign-events');

  return {
    io,
    ready,
    async close() {
      await new Promise((resolve) => io.close(resolve));
      subscriber.disconnect();
    },
  };
}
