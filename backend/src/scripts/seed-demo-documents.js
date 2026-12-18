import { createHash, randomUUID } from 'node:crypto';
import { Queue } from 'bullmq';
import { loadEnv } from '../config/env.js';
import { createApiRedis, createDatabase } from '../config/infrastructure.js';
import { createPrivateDocumentStorage } from '../services/data-room/private-documents.js';
import { documentQueueName, enqueueDocument, dataRoomJobs } from '../services/data-room/jobs.js';
import { demoCatalog } from '../services/demo/catalog.js';
import { samplePdf } from '../services/demo/sample-pdf.js';

const env = loadEnv();
if (env.NODE_ENV === 'production' || !env.CLOUDINARY_CLOUD_NAME)
  throw new Error('Demo PDFs require configured private storage in development or test.');
const database = createDatabase(env.DATABASE_URL);
const redis = createApiRedis(env.REDIS_URL);
const queue = new Queue(documentQueueName, { connection: redis });
const storage = createPrivateDocumentStorage(env);
const ownerEmail = 'marketplace-demo@venturebid.example.invalid';
// Extra practice notes seed catalog ke public terms ko explain karte hain. Purane briefs ka hash unchanged hai.
const practiceNotes = {
  parcelnest: [
    'The prototype supports dispatch boards, stop assignment, and pickup confirmations. Live traffic routing and proof-of-delivery photos are planned features.',
    'Proposed use of funding: INR 350000 for route planning, INR 200000 for store onboarding, and INR 100000 for usability testing.',
    'A pilot would measure on-time pickups and the number of manual dispatch changes.',
  ],
  studiorelay: [
    'The prototype supports revision tracking, feedback threads, and named approval steps. Automated design-file comparison is planned.',
    'The practice partner would lead client onboarding, design the review handoff process, and collect feedback from independent studios.',
    'The partnership example assumes six hours per week. Client data and design files would remain under the studio’s control.',
  ],
  trailledger: [
    'The prototype includes a mapped inspection board, repair scheduling, and trail segment records. Offline map packs are planned.',
    'The simulated auction covers the fictional prototype and deployment notes. Customer data and third-party service accounts are excluded.',
    'A pilot would measure inspection completion and the time from a reported issue to a scheduled repair.',
  ],
  shelfsignal: [
    'The prototype tracks shelf stock, customer holds, and pickup reservations. Automatic supplier ordering is planned.',
    'The simulated auction covers the fictional inventory prototype and deployment notes. Customer data and third-party service accounts are excluded.',
    'A pilot would measure reservation accuracy and the number of shelf discrepancies found during a stock count.',
  ],
};
let seeded = 0;

try {
  for (const entry of demoCatalog) {
    const startup = await database.startup.findFirst({
      where: {
        name: entry.name,
        isDemo: true,
        owner: { email: ownerEmail, googleSubject: 'local-marketplace-demo', passwordHash: null },
      },
      select: { id: true, ownerId: true },
    });
    if (!startup) throw new Error('Run the demo startup seed first.');
    const document = samplePdf([
      [
        entry.name + ' | Fictional due diligence brief',
        'VentureBid demonstration. No real company or investment is represented.',
        'Problem: ' + entry.problem,
        'Product: ' + entry.solution,
        'Business model: ' + entry.businessModel,
        'Customers: ' + entry.customers,
        ...(practiceNotes[entry.slug]?.slice(0, 1) ?? []),
      ],
      [
        'Technology: ' + entry.techStack.join(', ') + '.',
        'Historical results: no verified revenue or customer counts are provided for this demo.',
        entry.type === 'FUNDING'
          ? 'Illustrative funding target: INR ' +
            entry.terms +
            '. This is a goal, not revenue or funds raised.'
          : entry.type === 'ACQUISITION'
            ? 'Illustrative starting price: INR ' + entry.terms + '. No asset transfer is offered.'
            : 'Illustrative partnership role: ' +
              entry.terms +
              '. No employment or equity is offered.',
        'Risk: the documented workflows and business assumptions have not been independently verified.',
        ...(practiceNotes[entry.slug]?.slice(1) ?? []),
      ],
    ]);
    const contentHash = createHash('sha256').update(document).digest('hex');
    const existing = await database.startupDocument.findUnique({
      where: { startupId_contentHash: { startupId: startup.id, contentHash } },
      select: { id: true, status: true },
    });
    if (existing) {
      if (existing.status === 'PENDING')
        await enqueueDocument(queue, dataRoomJobs.ingest, existing.id);
      continue;
    }
    const id = randomUUID();
    const storageKey = 'venturebid/documents/' + startup.id + '/' + id + '.pdf';
    try {
      await storage.upload(document, storageKey);
      // Store ka read path bhi check hota hai; public Cloudinary PDF URL create nahi karte.
      if (!(await storage.read(storageKey, document.length)).equals(document))
        throw new Error('Private PDF read verification failed.');
      await database.startupDocument.create({
        data: {
          id,
          startupId: startup.id,
          uploaderId: startup.ownerId,
          name: entry.name + ' - Fictional Due Diligence.pdf',
          type: 'BUSINESS_PLAN',
          visibility: 'PUBLIC_APPROVED',
          allowAi: true,
          storageKey,
          contentHash,
          byteSize: document.length,
        },
      });
      seeded++;
      await enqueueDocument(queue, dataRoomJobs.ingest, id);
    } catch (error) {
      if (!(await database.startupDocument.findUnique({ where: { id }, select: { id: true } })))
        await storage.remove(storageKey).catch(() => {});
      throw error;
    }
  }
  console.log('Private storage verified for ' + seeded + ' new synthetic demo PDFs.');
} catch (error) {
  console.error('Demo document seed stopped.', error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await queue.close();
  redis.disconnect();
  await database.$disconnect();
}
