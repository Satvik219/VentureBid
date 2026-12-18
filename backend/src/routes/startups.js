// Public aur owner routes alag hain, isliye private drafts ko public cache ya
// listing response me include karne ke liye caller ke flags par depend nahi karte.
import { Router } from 'express';
import multer from 'multer';
import { startupImageBytes } from '../../../shared/startup-options.js';
import { validateBody } from '../middleware/validate.js';
import { AppError } from '../utils/app-error.js';
import {
  createStartupSchema,
  editStartupSchema,
  imageKindSchema,
  startupIdSchema,
  startupPaginationSchema,
  startupSearchSchema,
} from '../validators/startups.js';

const receiveImage = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fields: 0, parts: 2, fileSize: startupImageBytes },
}).single('image');

function parse(schema, value) {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new AppError(
    400,
    'VALIDATION_ERROR',
    'Check the submitted values.',
    result.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
  );
}

export function startupRoutes({ discovery, startups, images, protect, imageLimit, mutationLimit }) {
  const router = Router();

  router.param('id', (_req, _res, next, id) => {
    if (!startupIdSchema.safeParse(id).success) {
      return next(new AppError(404, 'STARTUP_NOT_FOUND', 'Startup not found.'));
    }
    next();
  });

  router.get('/', async (req, res) =>
    res.json(await discovery.list(parse(startupSearchSchema, req.query))),
  );
  router.get('/mine', protect, async (req, res) => {
    res.json(await startups.listOwned(req.userId, parse(startupPaginationSchema, req.query)));
  });
  router.get('/:id/preview', protect, async (req, res) => {
    res.json({ startup: await startups.getOwned(req.params.id, req.userId) });
  });
  router.get('/:id', async (req, res) => res.json({ startup: await discovery.get(req.params.id) }));

  router.post('/', protect, mutationLimit, validateBody(createStartupSchema), async (req, res) => {
    res.status(201).json({ startup: await startups.create(req.userId, req.body) });
  });
  router.patch(
    '/:id',
    protect,
    mutationLimit,
    validateBody(editStartupSchema),
    async (req, res) => {
      res.json({ startup: await startups.edit(req.params.id, req.userId, req.body) });
    },
  );
  router.post('/:id/publish', protect, mutationLimit, async (req, res) => {
    res.json({ startup: await startups.publish(req.params.id, req.userId) });
  });
  router.post('/:id/archive', protect, mutationLimit, async (req, res) => {
    res.json({ startup: await startups.archive(req.params.id, req.userId) });
  });
  router.post(
    '/:id/images/:kind',
    protect,
    imageLimit,
    (req, res, next) => {
      req.imageKind = parse(imageKindSchema, req.params.kind.toUpperCase());
      receiveImage(req, res, (error) => {
        if (!error) return next();
        if (error.code === 'LIMIT_FILE_SIZE') {
          return next(new AppError(413, 'IMAGE_TOO_LARGE', 'Use an image no larger than 5 MB.'));
        }
        if (error instanceof multer.MulterError) {
          return next(new AppError(400, 'INVALID_UPLOAD', 'Upload one file in the image field.'));
        }
        next(error);
      });
    },
    async (req, res) => {
      res.json({
        startup: await images.upload(req.params.id, req.userId, req.imageKind, req.file?.buffer),
      });
    },
  );
  router.delete('/:id/images/:imageId', protect, mutationLimit, async (req, res) => {
    res.json({
      startup: await images.remove(
        req.params.id,
        req.userId,
        parse(startupIdSchema, req.params.imageId),
      ),
    });
  });
  return router;
}
