// Node API entry point config validate karta hai, clients banata hai aur
// Express start karta hai. Shutdown par pehle HTTP drain hota hai, phir clients close hote hain.
import { loadEnv } from './config/env.js';
import { createApiRedis, createDatabase } from './config/infrastructure.js';
import { createApp } from './app.js';

const env = loadEnv();
const database = createDatabase(env.DATABASE_URL);
const redis = createApiRedis(env.REDIS_URL);
const app = createApp({ env, database, redis });
const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`VentureBid API listening on http://${env.HOST}:${env.PORT}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    const deadline = setTimeout(() => server.closeAllConnections(), 12_000);
    deadline.unref();
    server.close(async (error) => {
      clearTimeout(deadline);
      redis.disconnect();
      try {
        await database.$disconnect();
      } finally {
        process.exitCode = error ? 1 : 0;
      }
    });
  });
}
