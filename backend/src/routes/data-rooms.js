// Bearer authentication har route se pehle hoti hai. Multipart sirf PDF input aur chaar metadata fields accept karta hai.
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AppError } from '../utils/app-error.js';
import { validateBody } from '../middleware/validate.js';

const documentTypes = [
  'PITCH_DECK',
  'BUSINESS_PLAN',
  'FINANCIAL_REPORT',
  'FINANCIAL_PROJECTION',
  'MARKET_RESEARCH',
  'TECHNICAL_DOCUMENTATION',
  'ARCHITECTURE',
  'PRODUCT_ROADMAP',
  'DEPLOYMENT_GUIDE',
  'SOFTWARE_LICENSE',
  'OWNERSHIP_DECLARATION',
  'TERM_SHEET',
];
const uploadSchema = z
  .strictObject({
    type: z.enum(documentTypes),
    visibility: z.enum(['OWNER_ONLY', 'PUBLIC_APPROVED', 'AUTHORIZED_PARTICIPANTS']),
    allowAi: z.enum(['true', 'false']).transform((value) => value === 'true'),
    restrictedUserId: z.uuid().optional(),
  })
  .refine(
    (input) =>
      input.type === 'TERM_SHEET'
        ? input.visibility === 'AUTHORIZED_PARTICIPANTS' && Boolean(input.restrictedUserId)
        : !input.restrictedUserId,
    {
      message: 'Private term sheets require a single approved participant.',
      path: ['restrictedUserId'],
    },
  );
const decision = z.strictObject({ status: z.enum(['APPROVED', 'REJECTED', 'REVOKED']) });
const question = z.strictObject({ question: z.string().trim().min(4).max(1500) });

export function dataRoomRoutes({ dataRoom, chat, protect, mutationLimit, chatLimit, maxBytes }) {
  const router = Router();
  const receive = multer({
    storage: multer.memoryStorage(),
    limits: { files: 1, fields: 4, parts: 6, fileSize: maxBytes, fieldSize: 200 },
  }).single('file');
  for (const key of ['startupId', 'documentId', 'requestId']) {
    router.param(key, (_req, _res, next, id) =>
      z.uuid().safeParse(id).success
        ? next()
        : next(new AppError(404, 'NOT_FOUND', 'Resource not found.')),
    );
  }
  router.get('/startups/:startupId/data-room', protect, async (req, res) =>
    res.json(await dataRoom.readRoom(req.params.startupId, req.userId)),
  );
  router.get('/startups/:startupId/documents', protect, async (req, res) => {
    const { documents } = await dataRoom.readRoom(req.params.startupId, req.userId);
    res.json({ documents });
  });
  router.post('/startups/:startupId/access-requests', protect, mutationLimit, async (req, res) => {
    res.status(201).json({ access: await dataRoom.request(req.params.startupId, req.userId) });
  });
  router.get('/startups/:startupId/access-requests', protect, async (req, res) => {
    res.json({ requests: await dataRoom.requests(req.params.startupId, req.userId) });
  });
  router.patch(
    '/access-requests/:requestId',
    protect,
    mutationLimit,
    validateBody(decision),
    async (req, res) => {
      res.json({
        access: await dataRoom.decide(req.params.requestId, req.userId, req.body.status),
      });
    },
  );
  router.post(
    '/startups/:startupId/documents',
    protect,
    mutationLimit,
    async (req, _res, next) => {
      await dataRoom.authorizeUpload(req.params.startupId, req.userId);
      next();
    },
    receive,
    validateBody(uploadSchema),
    async (req, res) => {
      res
        .status(201)
        .json({
          document: await dataRoom.upload(req.params.startupId, req.userId, req.file, req.body),
        });
    },
  );
  router.get('/documents/:documentId/status', protect, async (req, res) =>
    res.json({ document: await dataRoom.status(req.params.documentId, req.userId) }),
  );
  router.get('/documents/:documentId/access', protect, async (req, res) => {
    const { name, buffer } = await dataRoom.access(req.params.documentId, req.userId);
    res
      .attachment(name)
      .type('application/pdf')
      .set('Content-Security-Policy', "sandbox; default-src 'none'")
      .send(buffer);
  });
  router.delete('/documents/:documentId', protect, mutationLimit, async (req, res) => {
    await dataRoom.remove(req.params.documentId, req.userId);
    res.sendStatus(204);
  });
  router.post(
    '/startups/:startupId/chat',
    protect,
    chatLimit,
    validateBody(question),
    async (req, res) => {
      res.json(await chat.ask(req.params.startupId, req.userId, req.body.question));
    },
  );
  router.get('/startups/:startupId/chat/history', protect, async (req, res) => {
    res.json({ messages: await chat.history(req.params.startupId, req.userId) });
  });
  return router;
}
