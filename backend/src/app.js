// Express app request pipeline compose karta hai. Server real dependencies
// inject karta hai aur tests adapters de sakte hain. Route errors JSON handler tak jaate hain.
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { fileURLToPath } from 'node:url';
import { API_PREFIX, CSRF_HEADER } from './constants/security.js';
import { createAuthController } from './controllers/auth.js';
import { createUserController } from './controllers/users.js';
import { authenticate, authenticateOptional } from './middleware/authenticate.js';
import { browserSecurity } from './middleware/browser-security.js';
import { handleError, notFound } from './middleware/errors.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { authRoutes } from './routes/auth.js';
import { healthRoutes } from './routes/health.js';
import { userRoutes } from './routes/users.js';
import { startupRoutes } from './routes/startups.js';
import { campaignRoutes } from './routes/campaigns.js';
import { marketplaceRoutes } from './routes/marketplace.js';
import { createAuctionPresence } from './services/campaigns/auction-presence.js';
import { notifyConnectedUser } from './services/notification-delivery.js';
import { createAccountService } from './services/auth/accounts.js';
import { createGoogleVerifier } from './services/auth/google.js';
import { createPasswordResetService } from './services/auth/password-resets.js';
import { createSessionService } from './services/auth/sessions.js';
import { createTokenService } from './services/auth/tokens.js';
import { createEmailService } from './services/email/email-service.js';
import { createAvatarStorage, createStartupStorage } from './services/profile/cloudinary.js';
import { createProfileService } from './services/profile/profiles.js';
import { createStartupDiscovery } from './services/startups/startup-discovery.js';
import { createStartupImages } from './services/startups/startup-images.js';
import { createStartupService } from './services/startups/startups.js';
import { createCampaignService } from './services/campaigns/campaigns.js';
import { createProposalService } from './services/campaigns/proposals.js';
import { createAcquisitionService } from './services/campaigns/acquisitions.js';
import { createMarketplaceOfferService } from './services/campaigns/marketplace-offers.js';
import { demoArtwork } from './services/demo/artwork.js';
import { localDemoUrl, photoDemoCatalog } from './services/demo/catalog.js';
import { dataRoomRoutes } from './routes/data-rooms.js';
import { createStartupChat } from './services/data-room/chat.js';
import { createDataRoom } from './services/data-room/data-room.js';
import { createGemini } from './services/data-room/gemini.js';
import { createPrivateDocumentStorage } from './services/data-room/private-documents.js';

const MINUTE_MS = 60_000;

export function createApp({
  env,
  database,
  redis,
  rateLimitRedis = redis,
  verifyGoogle,
  storage,
  startupStorage = createStartupStorage(env),
  documentStorage = createPrivateDocumentStorage(env),
  auctionPresence = createAuctionPresence(),
  gemini = createGemini(env),
  enqueueDocuments = async () => {},
  checks,
}) {
  const app = express();
  const includeDemos = env.NODE_ENV !== 'production';
  const approvedDemoIds = env.PUBLIC_DEMO_STARTUP_IDS ?? [];
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  const browser = browserSecurity(env.CLIENT_ORIGINS);
  const sessions = createSessionService(database, createTokenService(env));
  const accounts = createAccountService(
    database,
    sessions,
    verifyGoogle ?? createGoogleVerifier(env.GOOGLE_CLIENT_ID),
  );
  const passwordResets = createPasswordResetService(
    database,
    redis,
    createEmailService(env),
    env.JWT_REFRESH_SECRET,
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
      methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', CSRF_HEADER],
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
    cookieParser(),
  );
  app.use(`${API_PREFIX}/startups`, express.json({ limit: '96kb' }));
  app.use(API_PREFIX, express.json({ limit: '32kb' }));
  if (includeDemos || approvedDemoIds.length)
    app.get(`${API_PREFIX}/demo-assets/:slug/:kind`, async (req, res, next) => {
      const publicId = `demo-local/${req.params.slug}/${req.params.kind}`;
      if (!localDemoUrl(publicId)) return next();
      if (!includeDemos) {
        const image = await database.startupImage.findFirst({
          where: {
            publicId,
            startup: {
              id: { in: approvedDemoIds },
              isDemo: true,
              status: 'PUBLISHED',
              visibility: 'PUBLIC',
            },
          },
          select: { id: true },
        });
        if (!image) return next();
      }
      res.set('Cross-Origin-Resource-Policy', 'cross-origin');
      const photo =
        req.params.kind === 'cover' &&
        photoDemoCatalog.find(({ slug }) => slug === req.params.slug)?.photoCover;
      if (photo) {
        return res.sendFile(
          fileURLToPath(new URL(`./services/demo/photos/${photo}`, import.meta.url)),
        );
      }
      const artwork = demoArtwork(req.params.slug, req.params.kind);
      if (!artwork) return next();
      res.type('image/svg+xml').send(artwork);
    });
  app.use(
    `${API_PREFIX}/auth`,
    authRoutes(createAuthController(env, accounts, sessions, profiles, passwordResets), {
      protect,
      browserOnly: browser.requireTrustedBrowser,
      credentialsLimit: limiter('credentials', 15, 30),
      refreshLimit: limiter('refresh', 5, 90),
      passwordResetRequestLimit: limiter('password-reset-request', 15, 5),
      passwordResetConfirmLimit: limiter('password-reset-confirm', 15, 10),
    }),
  );
  app.use(
    `${API_PREFIX}/users`,
    userRoutes(createUserController(profiles), {
      protect,
      avatarLimit: limiter('avatar', 15, 15),
    }),
  );
  app.use(
    `${API_PREFIX}/startups`,
    startupRoutes({
      discovery: createStartupDiscovery(
        database,
        startupStorage,
        includeDemos,
        gemini,
        approvedDemoIds,
      ),
      startups: createStartupService(database, startupStorage),
      images: createStartupImages(database, startupStorage, env.STARTUP_MAX_SCREENSHOTS),
      media: env,
      protect,
      imageLimit: limiter('startup-images', 15, 30),
      mutationLimit: limiter('startup-mutations', 15, 90),
    }),
  );
  const chat = createStartupChat({ database, gemini, env });
  const marketplace = createMarketplaceOfferService(database, documentStorage, includeDemos);
  app.use(
    API_PREFIX,
    dataRoomRoutes({
      dataRoom: createDataRoom({
        database,
        storage: documentStorage,
        enqueue: enqueueDocuments,
        notifyConnected: (userId) => notifyConnectedUser(redis, userId),
        env,
      }),
      chat,
      protect,
      maxBytes: env.DOCUMENT_MAX_BYTES ?? 10 * 1024 * 1024,
      mutationLimit: limiter('data-room-mutations', 15, 45),
      chatLimit: limiter('startup-chat', 1, 10),
    }),
  );
  app.use(
    API_PREFIX,
    campaignRoutes({
      campaigns: createCampaignService(database, startupStorage, includeDemos, approvedDemoIds),
      proposals: createProposalService(database, includeDemos),
      acquisitions: createAcquisitionService(database, includeDemos, approvedDemoIds),
      marketplace,
      database,
      protect,
      optionalProtect: authenticateOptional(sessions),
      mutationLimit: limiter('campaign-mutations', 15, 90),
    }),
  );
  app.use(
    API_PREFIX,
    marketplaceRoutes({
      database,
      storage: startupStorage,
      marketplace,
      chat,
      protect,
      presence: auctionPresence,
      includeDemos,
      approvedDemoIds,
      comparisonLimit: limiter('deal-comparison', 1, 10),
    }),
  );
  app.use(notFound, handleError);
  return app;
}
