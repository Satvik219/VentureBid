// Node API entry point config validate karta hai, clients banata hai aur
// Express start karta hai. Shutdown par pehle HTTP drain hota hai, phir clients close hote hain.
import { loadEnv } from './config/env.js';
import { createApiRedis, createDatabase } from './config/infrastructure.js';
import { createApp } from './app.js';
import { createServer } from 'node:http';
import { createSessionService } from './services/auth/sessions.js';
import { createTokenService } from './services/auth/tokens.js';
import { createCampaignSocketServer } from './services/campaigns/realtime.js';
import { createAuctionPresence } from './services/campaigns/auction-presence.js';
import { Queue } from 'bullmq';
import { enqueueDocument, documentQueueName } from './services/data-room/jobs.js';

const env = loadEnv();
const database = createDatabase(env.DATABASE_URL);
const redis = createApiRedis(env.REDIS_URL);
const queue = new Queue(documentQueueName, { connection: redis });
const auctionPresence = createAuctionPresence();
queue.on('error', () => console.error('Document queue unavailable'));
const app = createApp({
  env,
  database,
  redis,
  auctionPresence,
  enqueueDocuments: (name, id) => enqueueDocument(queue, name, id),
});
const server = createServer(app);
const realtime = createCampaignSocketServer(server, {
  sessions: createSessionService(database, createTokenService(env)),
  database,
  origins: env.CLIENT_ORIGINS,
  redis,
  presence: auctionPresence,
  includeDemos: env.NODE_ENV !== 'production',
});
let closing = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    if (closing) return;
    closing = true;
    const deadline = setTimeout(() => server.closeAllConnections(), 12_000);
    deadline.unref();
    void (async () => {
      try {
        await realtime.close();
        await queue.close();
        redis.disconnect();
        await database.$disconnect();
      } catch {
        process.exitCode = 1;
      } finally {
        clearTimeout(deadline);
      }
    })();
  });
}

try {
  await realtime.ready;
} catch (error) {
  if (!closing) throw error;
}
if (!closing) {
  server.listen(env.PORT, env.HOST, () => {
    console.log(`VentureBid API listening on http://${env.HOST}:${env.PORT}`);
  });
}
