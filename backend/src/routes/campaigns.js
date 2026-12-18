// Campaign endpoints HTTP mutations ko protect, validate aur service layer se
// route karte hain. Public listing private offer terms ko service se filter karwati hai.
import { Router } from 'express';
import multer from 'multer';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../utils/app-error.js';
import {
  campaignIdSchema,
  campaignListSchema,
  createCampaignSchema,
  editCampaignSchema,
  fundingProposalSchema,
  idempotencyKeySchema,
  partnershipProposalSchema,
  proposalIdSchema,
  manualBidSchema,
  proxyBidSchema,
  acquisitionModeSchema,
  acquisitionOfferSchema,
  acquisitionOfferRevisionSchema,
  acquisitionOfferDecisionSchema,
} from '../validators/campaigns.js';

function parse(schema, value) {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new AppError(
    400,
    'VALIDATION_ERROR',
    'Check the submitted values.',
    parsed.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
  );
}

const requireKey = (request) => {
  const result = idempotencyKeySchema.safeParse(request.get('Idempotency-Key'));
  if (!result.success)
    throw new AppError(
      400,
      'IDEMPOTENCY_KEY_REQUIRED',
      'Send an Idempotency-Key for this request.',
    );
  return result.data;
};

export function campaignRoutes({
  campaigns,
  proposals,
  acquisitions,
  marketplace,
  database,
  protect,
  optionalProtect,
  mutationLimit,
}) {
  const router = Router();
  router.use(
    [
      '/campaigns/:campaignId/acquisition-offers',
      '/acquisition-offers',
      '/me/acquisition-offers',
      '/me/campaign-notifications',
    ],
    (_request, response, next) => {
      response.set('Cache-Control', 'private, no-store');
      next();
    },
  );
  const uploadOffer = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024, files: 1, fields: 1, fieldSize: 32_768 },
  }).single('document');
  const receiveOffer = (request, response, next) =>
    uploadOffer(request, response, (error) => {
      if (!(error instanceof multer.MulterError)) return next(error);
      const large = error.code === 'LIMIT_FILE_SIZE';
      next(
        new AppError(
          large ? 413 : 400,
          'INVALID_OFFER_UPLOAD',
          large ? 'The proposal PDF must be 10 MB or smaller.' : 'Upload one proposal PDF.',
        ),
      );
    });
  const campaignId = (request) => parse(campaignIdSchema, request.params.campaignId);
  const offerId = (request) => parse(campaignIdSchema, request.params.offerId);
  router.post(
    '/startups/:startupId/acquisition-campaigns',
    protect,
    mutationLimit,
    async (request, response) => {
      const input = parse(acquisitionModeSchema, request.body);
      const startupId = parse(campaignIdSchema, request.params.startupId);
      const campaign = await campaigns.create(startupId, request.userId, {
        ...input,
        type: 'ACQUISITION',
      });
      response.status(201).json({ campaign });
    },
  );
  router.get('/campaigns/:campaignId/selling-mode', optionalProtect, async (request, response) => {
    const campaign = await campaigns.get(campaignId(request), request.userId);
    if (campaign.type !== 'ACQUISITION')
      throw new AppError(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found.');
    response.json({ campaign });
  });
  router.patch(
    '/campaigns/:campaignId/selling-mode',
    protect,
    mutationLimit,
    async (request, response) => {
      const result = await campaigns.editMode(
        campaignId(request),
        request.userId,
        requireKey(request),
        parse(acquisitionModeSchema, request.body),
      );
      response.status(result.status).json(result.body);
    },
  );
  router.get('/campaigns/:campaignId/acquisition-offers', protect, async (request, response) => {
    response.json({ offers: await marketplace.list(campaignId(request), request.userId) });
  });
  router.post(
    '/campaigns/:campaignId/acquisition-offers',
    protect,
    mutationLimit,
    receiveOffer,
    async (request, response) => {
      let body = request.body;
      if (request.is('multipart/form-data')) {
        try {
          body = JSON.parse(body.offer);
        } catch {
          throw new AppError(400, 'VALIDATION_ERROR', 'Provide the offer details as JSON.');
        }
      }
      const result = await marketplace.submit({
        campaignId: campaignId(request),
        userId: request.userId,
        key: requireKey(request),
        input: parse(acquisitionOfferSchema, body),
        file: request.file,
      });
      response.status(result.status).json(result.body);
    },
  );
  router.get('/acquisition-offers/:offerId', protect, async (request, response) => {
    response.json({ offer: await marketplace.get(offerId(request), request.userId) });
  });
  router.get('/acquisition-offers/:offerId/document', protect, async (request, response) => {
    const { buffer, name } = await marketplace.document(offerId(request), request.userId);
    response
      .set('Cache-Control', 'private, no-store')
      .attachment(name)
      .type('application/pdf')
      .send(buffer);
  });
  const act = (action, schema) => async (request, response) => {
    const result = await marketplace.act({
      offerId: offerId(request),
      userId: request.userId,
      action,
      key: requireKey(request),
      input: parse(schema, request.body),
    });
    response.status(result.status).json(result.body);
  };
  router.patch(
    '/acquisition-offers/:offerId',
    protect,
    mutationLimit,
    act('revise', acquisitionOfferRevisionSchema),
  );
  router.post(
    '/acquisition-offers/:offerId/counter',
    protect,
    mutationLimit,
    act('counter', acquisitionOfferRevisionSchema),
  );
  for (const action of ['accept', 'reject', 'withdraw'])
    router.post(
      `/acquisition-offers/:offerId/${action}`,
      protect,
      mutationLimit,
      act(action, acquisitionOfferDecisionSchema),
    );
  router.get('/me/acquisition-offers', protect, async (request, response) => {
    response.json(await marketplace.dashboard(request.userId));
  });
  router.get('/me/campaign-notifications', protect, async (request, response) => {
    const notifications = await database.notification.findMany({
      where: { userId: request.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: { id: true, campaignId: true, type: true, payload: true, createdAt: true },
    });
    response.json({ notifications });
  });
  router.get('/campaigns/:campaignId/auction-reminder', protect, async (request, response) => {
    const id = campaignId(request);
    await campaigns.get(id, request.userId);
    const reminder = await database.auctionReminder.findUnique({
      where: { campaignId_userId: { campaignId: id, userId: request.userId } },
    });
    response.json({ subscribed: Boolean(reminder) });
  });
  router.put(
    '/campaigns/:campaignId/auction-reminder',
    protect,
    mutationLimit,
    async (request, response) => {
      const id = campaignId(request);
      const campaign = await campaigns.get(id, request.userId);
      if (campaign.sellingMode !== 'SCHEDULED_AUCTION' || campaign.status !== 'SCHEDULED')
        throw new AppError(
          409,
          'AUCTION_NOT_SCHEDULED',
          'Reminders are available for upcoming auctions.',
        );
      const membership = { campaignId: id, userId: request.userId };
      await database.auctionReminder.createMany({ data: membership, skipDuplicates: true });
      response.json({ subscribed: true });
    },
  );
  router.get('/campaigns', optionalProtect, async (request, response) => {
    const query = parse(campaignListSchema, request.query);
    response.json(await campaigns.list(query, request.userId));
  });
  router.post(
    '/startups/:startupId/campaigns',
    protect,
    mutationLimit,
    validateBody(createCampaignSchema),
    async (request, response) => {
      if (!campaignIdSchema.safeParse(request.params.startupId).success)
        throw new AppError(404, 'STARTUP_NOT_FOUND', 'Startup not found.');
      response.status(201).json({
        campaign: await campaigns.create(request.params.startupId, request.userId, request.body),
      });
    },
  );
  router.get('/campaigns/:campaignId', optionalProtect, async (request, response) => {
    const campaignId = parse(campaignIdSchema, request.params.campaignId);
    response.json({ campaign: await campaigns.get(campaignId, request.userId) });
  });
  router.patch(
    '/campaigns/:campaignId',
    protect,
    mutationLimit,
    validateBody(editCampaignSchema),
    async (request, response) => {
      response.json({
        campaign: await campaigns.edit(
          parse(campaignIdSchema, request.params.campaignId),
          request.userId,
          request.body,
        ),
      });
    },
  );
  router.post(
    '/campaigns/:campaignId/publish',
    protect,
    mutationLimit,
    async (request, response) => {
      response.json({
        campaign: await campaigns.publish(
          parse(campaignIdSchema, request.params.campaignId),
          request.userId,
        ),
      });
    },
  );
  router.post(
    '/campaigns/:campaignId/cancel',
    protect,
    mutationLimit,
    async (request, response) => {
      response.json({
        campaign: await campaigns.cancel(
          parse(campaignIdSchema, request.params.campaignId),
          request.userId,
        ),
      });
    },
  );
  router.post(
    '/campaigns/:campaignId/no-deal',
    protect,
    mutationLimit,
    async (request, response) => {
      response.json({
        campaign: await campaigns.noDeal(
          parse(campaignIdSchema, request.params.campaignId),
          request.userId,
        ),
      });
    },
  );
  router.get(
    '/campaigns/:campaignId/funding-proposals',
    optionalProtect,
    async (request, response) => {
      const campaign = await campaigns.get(
        parse(campaignIdSchema, request.params.campaignId),
        request.userId,
      );
      if (campaign.type !== 'FUNDING')
        throw new AppError(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found.');
      response.json({ proposals: await campaigns.listProposals(campaign.id, request.userId) });
    },
  );
  router.post(
    '/campaigns/:campaignId/funding-proposals',
    protect,
    mutationLimit,
    validateBody(fundingProposalSchema),
    async (request, response) => {
      const result = await proposals.submitFunding({
        campaignId: parse(campaignIdSchema, request.params.campaignId),
        userId: request.userId,
        key: requireKey(request),
        input: request.body,
      });
      response.status(result.status).json(result.body);
    },
  );
  router.get(
    '/campaigns/:campaignId/partnership-proposals',
    optionalProtect,
    async (request, response) => {
      const campaign = await campaigns.get(
        parse(campaignIdSchema, request.params.campaignId),
        request.userId,
      );
      if (campaign.type !== 'PARTNERSHIP')
        throw new AppError(404, 'CAMPAIGN_NOT_FOUND', 'Campaign not found.');
      response.json({ proposals: await campaigns.listProposals(campaign.id, request.userId) });
    },
  );
  router.post(
    '/campaigns/:campaignId/partnership-proposals',
    protect,
    mutationLimit,
    validateBody(partnershipProposalSchema),
    async (request, response) => {
      const result = await proposals.submitPartnership({
        campaignId: parse(campaignIdSchema, request.params.campaignId),
        userId: request.userId,
        key: requireKey(request),
        input: request.body,
      });
      response.status(result.status).json(result.body);
    },
  );
  router.get('/campaigns/:campaignId/bids', optionalProtect, async (request, response) => {
    response.json(
      await acquisitions.listBids({
        campaignId: parse(campaignIdSchema, request.params.campaignId),
        userId: request.userId,
      }),
    );
  });
  router.post(
    '/campaigns/:campaignId/bids',
    protect,
    mutationLimit,
    validateBody(manualBidSchema),
    async (request, response) => {
      const result = await acquisitions.submitBid({
        campaignId: parse(campaignIdSchema, request.params.campaignId),
        userId: request.userId,
        key: requireKey(request),
        amountPaise: request.body.amountPaise,
      });
      response.status(result.status).json(result.body);
    },
  );
  router.get('/campaigns/:campaignId/proxy-bid', protect, async (request, response) => {
    response.json(
      await acquisitions.getProxy({
        campaignId: parse(campaignIdSchema, request.params.campaignId),
        userId: request.userId,
      }),
    );
  });
  router.put(
    '/campaigns/:campaignId/proxy-bid',
    protect,
    mutationLimit,
    validateBody(proxyBidSchema),
    async (request, response) => {
      const result = await acquisitions.setProxy({
        campaignId: parse(campaignIdSchema, request.params.campaignId),
        userId: request.userId,
        key: requireKey(request),
        maximumPaise: request.body.maximumPaise,
        incrementPaise: request.body.incrementPaise,
      });
      response.status(result.status).json(result.body);
    },
  );
  router.delete(
    '/campaigns/:campaignId/proxy-bid',
    protect,
    mutationLimit,
    async (request, response) => {
      const result = await acquisitions.cancelProxy({
        campaignId: parse(campaignIdSchema, request.params.campaignId),
        userId: request.userId,
        key: requireKey(request),
      });
      response.status(result.status).json(result.body);
    },
  );
  router.patch(
    '/funding-proposals/:proposalId',
    protect,
    mutationLimit,
    validateBody(fundingProposalSchema),
    async (request, response) => {
      const result = await proposals.reviseFunding({
        proposalId: parse(proposalIdSchema, request.params.proposalId),
        userId: request.userId,
        key: requireKey(request),
        input: request.body,
      });
      response.status(result.status).json(result.body);
    },
  );
  router.post(
    '/funding-proposals/:proposalId/select',
    protect,
    mutationLimit,
    async (request, response) => {
      response.json(
        await proposals.selectFunding({
          proposalId: parse(proposalIdSchema, request.params.proposalId),
          userId: request.userId,
        }),
      );
    },
  );
  router.patch(
    '/partnership-proposals/:proposalId',
    protect,
    mutationLimit,
    validateBody(partnershipProposalSchema),
    async (request, response) => {
      const result = await proposals.revisePartnership({
        proposalId: parse(proposalIdSchema, request.params.proposalId),
        userId: request.userId,
        key: requireKey(request),
        input: request.body,
      });
      response.status(result.status).json(result.body);
    },
  );
  router.post(
    '/partnership-proposals/:proposalId/select',
    protect,
    mutationLimit,
    async (request, response) => {
      response.json(
        await proposals.selectPartnership({
          proposalId: parse(proposalIdSchema, request.params.proposalId),
          userId: request.userId,
        }),
      );
    },
  );
  return router;
}
