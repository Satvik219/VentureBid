// Express app request pipeline compose karta hai. Server real dependencies
// inject karta hai aur tests adapters de sakte hain. Route errors JSON handler tak jaate hain.
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { API_PREFIX, CSRF_HEADER } from './constants/security.js';
import { createAuthController } from './controllers/auth.js';
import { createUserController } from './controllers/users.js';
import { authenticate } from './middleware/authenticate.js';
import { browserSecurity } from './middleware/browser-security.js';
import { handleError, notFound } from './middleware/errors.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { userRoutes } from './routes/users.js';
import { createAccountService } from './services/auth/accounts.js';
import { createGoogleVerifier } from './services/auth/google.js';
import { createSessionService } from './services/auth/sessions.js';
import { createTokenService } from './services/auth/tokens.js';
import { createAvatarStorage } from './services/profile/cloudinary.js';
import { createProfileService } from './services/profile/profiles.js';

const MINUTE_MS = 60_000;

export function createApp({
  env,
  database,
  redis,
  rateLimitRedis = redis,
  verifyGoogle,
  storage,
  checks,
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  const browser = browserSecurity(env.CLIENT_ORIGINS);
  const sessions = createSessionService(database, createTokenService(env));
  const accounts = createAccountService(
    database,
    sessions,
    verifyGoogle ?? createGoogleVerifier(env.GOOGLE_CLIENT_ID),
  );
  const profiles = createProfileService(database, storage ?? createAvatarStorage(env));
  const protect = authenticate(sessions);
  const limiter = (prefix, minutes, limit) =>
    createRateLimiter(rateLimitRedis, prefix, MINUTE_MS * minutes, limit);

  app.use(
    helmet(),
    cors({
      origin: browser.corsOrigin,
      credentials: true,
      methods: ['GET', 'POST', 'PATCH'],
      allowedHeaders: ['Authorization', 'Content-Type', CSRF_HEADER],
    }),
  );
  app.use(
    API_PREFIX,
    healthRoutes(
      checks ?? {
        postgres: () => database.$queryRaw`SELECT 1`,
        redis: () => redis.ping(),
      },
    ),
  );
  app.use(
    API_PREFIX,
    (_request, response, next) => {
      response.set('Cache-Control', 'no-store');
      next();
    },
    express.json({ limit: '32kb' }),
    cookieParser(),
  );
  app.use(
    `${API_PREFIX}/auth`,
    authRoutes(createAuthController(env, accounts, sessions, profiles), {
      protect,
      browserOnly: browser.requireTrustedBrowser,
      credentialsLimit: limiter('credentials', 15, 30),
      refreshLimit: limiter('refresh', 5, 90),
    }),
  );
  app.use(
    `${API_PREFIX}/users`,
    userRoutes(createUserController(profiles), {
      protect,
      avatarLimit: limiter('avatar', 15, 15),
    }),
  );
  app.use(notFound, handleError);
  return app;
}
