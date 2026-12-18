// Campaign endpoints HTTP mutations ko protect, validate aur service layer se
// route karte hain. Public listing private offer terms ko service se filter karwati hai.
import { Router } from 'express';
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
  protect,
  optionalProtect,
  mutationLimit,
}) {
  const router = Router();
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
      response
        .status(201)
        .json({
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
