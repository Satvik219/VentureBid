// Marketplace routes me public auction reads aur private dashboard writes alag scope me hain.
import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../utils/app-error.js';
import { createAuctionDiscovery } from '../services/campaigns/auction-discovery.js';
import { createDashboard } from '../services/dashboard.js';
import { compareProposals } from '../services/campaigns/deal-comparison.js';
import { startupIndustries, startupStages } from '../../../shared/startup-options.js';

const uuid = z.uuid();
const amount = z
  .string()
  .regex(/^\d{1,15}$/)
  .optional();
const flag = z
  .enum(['true', 'false'])
  .optional()
  .transform((value) => value === 'true');
const pagination = {
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(40).default(12),
};
const querySchema = z
  .strictObject({
    ...pagination,
    q: z.string().trim().max(100).optional(),
    industry: z.enum(Object.keys(startupIndustries)).optional(),
    stage: z.enum(Object.keys(startupStages)).optional(),
    status: z
      .enum(['ACTIVE', 'SCHEDULED', 'CLOSED', 'SELECTED', 'NO_DEAL', 'CANCELLED'])
      .optional(),
    sort: z.enum(['time', 'recent', 'price', 'bid']).default('time'),
    startMin: amount,
    startMax: amount,
    bidMin: amount,
    bidMax: amount,
    recent: flag,
    endingSoon: flag,
  })
  .refine(
    (q) =>
      [
        [q.startMin, q.startMax],
        [q.bidMin, q.bidMax],
      ].every(([min, max]) => !min || !max || Number(min) <= Number(max)),
    'Minimum price must be at most the maximum price.',
  );
const watchTarget = z.union([
  z.strictObject({ startupId: uuid }),
  z.strictObject({ campaignId: uuid }),
]);

function parse(schema, data) {
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new AppError(400, 'VALIDATION_ERROR', parsed.error.issues[0].message);
  return parsed.data;
}

export function marketplaceRoutes({
  database,
  storage,
  marketplace,
  chat,
  protect,
  presence,
  includeDemos,
  approvedDemoIds,
  comparisonLimit,
}) {
  const router = Router();
  const auctions = createAuctionDiscovery(
    database,
    storage,
    presence,
    includeDemos,
    approvedDemoIds,
  );
  const dashboard = createDashboard(database, marketplace);
  const visible = {
    status: 'PUBLISHED',
    visibility: 'PUBLIC',
    ...(!includeDemos && { isDemo: false }),
  };

  for (const section of ['live', 'upcoming', 'closed']) {
    router.get(`/auctions/${section}`, async (req, res) => {
      res.json(await auctions.list(section, parse(querySchema, req.query)));
    });
  }
  router.get('/auctions/:id', async (req, res) =>
    res.json({ auction: await auctions.get(parse(uuid, req.params.id)) }),
  );
  router.get('/auctions/:id/participants', async (req, res) => {
    const auction = await auctions.get(parse(uuid, req.params.id));
    res.json({ campaignId: auction.id, count: auction.participants });
  });
  router.get('/watchlist', protect, async (req, res) => {
    const items = await database.watchlistItem.findMany({
      where: {
        userId: req.userId,
        OR: [{ startup: visible }, { campaign: { visibility: 'PUBLIC', startup: visible } }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        startup: { select: { id: true, name: true, tagline: true } },
        campaign: {
          select: {
            id: true,
            title: true,
            type: true,
            status: true,
            sellingMode: true,
            startsAt: true,
            startup: { select: { id: true, name: true } },
          },
        },
      },
    });
    res.json({ items: items.map(({ userId: _owner, ...item }) => item) });
  });
  router.post('/watchlist', protect, async (req, res) => {
    const target = parse(watchTarget, req.body);
    const found = target.startupId
      ? await database.startup.findFirst({
          where: { ...visible, id: target.startupId },
          select: { id: true },
        })
      : await database.campaign.findFirst({
          where: { id: target.campaignId, visibility: 'PUBLIC', startup: visible },
          select: { id: true },
        });
    if (!found) throw new AppError(404, 'WATCHLIST_TARGET_NOT_FOUND', 'Opportunity not found.');
    const key = target.startupId
      ? { userId_startupId: { userId: req.userId, startupId: target.startupId } }
      : { userId_campaignId: { userId: req.userId, campaignId: target.campaignId } };
    await database.watchlistItem.createMany({
      data: { userId: req.userId, ...target },
      skipDuplicates: true,
    });
    const item = await database.watchlistItem.findUnique({
      where: key,
      select: { id: true, startupId: true, campaignId: true },
    });
    res.status(201).json({ item });
  });
  router.delete('/watchlist/:id', protect, async (req, res) => {
    await database.watchlistItem.deleteMany({
      where: { id: parse(uuid, req.params.id), userId: req.userId },
    });
    res.sendStatus(204);
  });
  const dashboardSections = {
    overview: 'overview',
    'my-startups': 'startups',
    'my-campaigns': 'campaigns',
    'my-proposals': 'proposals',
    'my-bids': 'bids',
    'my-active-auctions': 'activeAuctions',
    'my-proxy-bids': 'proxyBids',
    'my-acquisition-offers': 'acquisitionOffers',
    'selected-deals': 'selectedDeals',
  };
  for (const [path, method] of Object.entries(dashboardSections)) {
    router.get(`/dashboard/${path}`, protect, async (req, res) =>
      res.json({ data: await dashboard[method](req.userId) }),
    );
  }
  router.get('/notifications', protect, async (req, res) => {
    const { page, limit } = parse(z.strictObject(pagination), req.query);
    const where = { userId: req.userId };
    const [notifications, total, unread] = await database.$transaction([
      database.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      database.notification.count({ where }),
      database.notification.count({ where: { ...where, readAt: null } }),
    ]);
    res.json({ notifications, total, unread, page, limit });
  });
  router.patch('/notifications/read-all', protect, async (req, res) => {
    const { count } = await database.notification.updateMany({
      where: { userId: req.userId, readAt: null },
      data: { readAt: new Date() },
    });
    res.json({ updated: count });
  });
  router.patch('/notifications/:id/read', protect, async (req, res) => {
    const where = { id: parse(uuid, req.params.id), userId: req.userId };
    const notification = await database.notification.findFirst({ where, select: { readAt: true } });
    if (!notification) throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
    if (!notification.readAt)
      await database.notification.updateMany({
        where: { ...where, readAt: null },
        data: { readAt: new Date() },
      });
    res.sendStatus(204);
  });
  router.post('/campaigns/:id/compare-proposals', protect, comparisonLimit, async (req, res) => {
    const body = parse(
      z.strictObject({
        proposalIds: z.array(uuid).min(2).max(6),
        question: z.string().trim().min(4).max(1500).optional(),
      }),
      req.body,
    );
    res.json(
      await compareProposals({
        database,
        chat,
        includeDemos,
        campaignId: parse(uuid, req.params.id),
        founderId: req.userId,
        ...body,
      }),
    );
  });
  return router;
}
