// BullMQ worker Redis se scheduled maintenance job leta hai aur PostgreSQL
// se expired sessions delete karta hai. Cascades tokens hataate hain. Retry me
// same delete safe hai aur active sessions query ke filter se protected hain.
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { loadEnv } from './config/env.js';
import { createDatabase } from './config/infrastructure.js';
import { runCampaignJob, scheduleCampaignMaintenance } from './services/campaigns/worker-jobs.js';
import { createDataRoomJobs, documentQueueName } from './services/data-room/jobs.js';
import { createGemini } from './services/data-room/gemini.js';
import { createPrivateDocumentStorage } from './services/data-room/private-documents.js';
import { notifyConnectedUser } from './services/notification-delivery.js';

const QUEUE_NAME = 'venturebid-maintenance';
const JOB_NAME = 'purge-expired-sessions';
const HOUR_MS = 60 * 60 * 1000;
const env = loadEnv();
const reconcileOnStart = process.env.VENTUREBID_RENDER_FREE === 'true';
const database = createDatabase(env.DATABASE_URL);
const connection = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const queue = new Queue(QUEUE_NAME, { connection });
// PDF parsing aur provider retries campaign deadlines ko delay nahi karte.
const documentQueue = new Queue(documentQueueName, { connection });
const documents = createDataRoomJobs({
  notifyConnected: (userId) => notifyConnectedUser(connection, userId),
  database,
  queue: documentQueue,
  storage: createPrivateDocumentStorage(env),
  gemini: createGemini(env),
  env,
});
const documentWorker = new Worker(documentQueueName, (job) => documents.run(job), {
  connection,
  concurrency: 1,
});
documentWorker.on('error', () => console.error('Document worker unavailable'));
documentWorker.on('failed', (job) => console.error('Document job failed', { name: job?.name }));
documentQueue.on('error', () => console.error('Document queue unavailable'));
const worker = new Worker(
  QUEUE_NAME,
  async (job) => {
    if (job.name === JOB_NAME) {
      const result = await database.authSession.deleteMany({
        where: { expiresAt: { lte: new Date() } },
      });
      return result.count;
    }
    return runCampaignJob(database, queue, connection, job);
  },
  { connection },
);

worker.on('failed', (job) => console.error('Maintenance job failed', { job: job?.name }));
worker.on('error', () => console.error('Maintenance worker error'));
queue.on('error', () => console.error('Maintenance queue error'));
connection.on('error', () => console.error('Maintenance Redis connection unavailable'));

let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await Promise.all([worker.close(), documentWorker.close()]);
  await Promise.all([queue.close(), documentQueue.close()]);
  connection.disconnect();
  await database.$disconnect();
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    close().catch(() => {
      process.exitCode = 1;
    });
  });
}

try {
  await queue.upsertJobScheduler(
    JOB_NAME,
    { every: HOUR_MS },
    {
      name: JOB_NAME,
      opts: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 20,
        removeOnFail: 50,
      },
    },
  );
  if (!closing) await scheduleCampaignMaintenance(queue, { reconcileOnStart });
  if (!closing) await documents.schedule({ reconcileOnStart });
  if (!closing) console.log('VentureBid maintenance worker started');
} catch {
  if (!closing) {
    console.error('Maintenance scheduler could not start');
    process.exitCode = 1;
    await close();
  }
}
