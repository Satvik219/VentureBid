import { Router } from 'express';
import { validateBody } from '../middleware/validate.js';
import { googleSchema, loginSchema, registerSchema } from '../validators/auth.js';

export function authRoutes(controller, { protect, browserOnly, credentialsLimit, refreshLimit }) {
  const router = Router();
  router.post(
    '/register',
    browserOnly,
    credentialsLimit,
    validateBody(registerSchema),
    controller.register,
  );
  router.post('/login', browserOnly, credentialsLimit, validateBody(loginSchema), controller.login);
  router.post(
    '/google',
    browserOnly,
    credentialsLimit,
    validateBody(googleSchema),
    controller.google,
  );
  router.post('/refresh', browserOnly, refreshLimit, controller.refresh);
  router.post('/logout', browserOnly, controller.logout);
  router.get('/me', protect, controller.me);
  return router;
}
