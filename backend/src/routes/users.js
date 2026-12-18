import { Router } from 'express';
import multer from 'multer';
import { MAX_AVATAR_BYTES } from '../constants/security.js';
import { validateBody } from '../middleware/validate.js';
import { profileSchema } from '../validators/profile.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 0 },
});

export function userRoutes(controller, { protect, avatarLimit }) {
  const router = Router();
  router.use('/me', protect);
  router.get('/me', controller.me);
  router.patch('/me', validateBody(profileSchema), controller.update);
  router.post('/me/avatar', avatarLimit, upload.single('avatar'), controller.avatar);
  return router;
}
