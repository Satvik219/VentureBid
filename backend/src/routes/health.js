// Health process ki liveness batata hai. Readiness Prisma aur Redis ko
// independently ping karti hai; dependency failure par 503 return hota hai.
import { Router } from 'express';

export function healthRoutes(checks) {
  const router = Router();
  router.get('/health', (_request, response) => response.json({ status: 'ok' }));
  router.get('/ready', async (_request, response) => {
    const results = await Promise.allSettled([
      Promise.resolve().then(checks.postgres),
      Promise.resolve().then(checks.redis),
    ]);
    const status = (index) => (results[index].status === 'fulfilled' ? 'up' : 'down');
    const ready = results.every((result) => result.status === 'fulfilled');
    response.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'unavailable',
      dependencies: { postgres: status(0), redis: status(1) },
    });
  });
  return router;
}
