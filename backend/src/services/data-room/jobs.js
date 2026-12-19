// BullMQ ka job ID document se stable banta hai. Reconciliation Redis outage me pending work recover karti hai.
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { readPdfPages, splitPages } from './pdf.js';

export const dataRoomJobs = {
  ingest: 'document-ingest',
  remove: 'document-delete',
  sweep: 'data-room-reconcile',
};
export const documentQueueName = 'venturebid-documents';
const BATCH_SIZE = 12;
const MAX_CHUNKS = 400;
const STALE_MS = 10 * 60_000;

export function enqueueDocument(queue, name, id) {
  return queue.add(
    name,
    { id },
    {
      jobId: name + '-' + id,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: true,
      removeOnFail: true,
    },
  );
}

export function createDataRoomJobs({
  database,
  queue,
  storage,
  gemini,
  env,
  notifyConnected = async () => {},
}) {
  async function notify(tx, document, status) {
    const key = 'document:' + document.id + ':' + status;
    await tx.notification.upsert({
      where: { dedupeKey: key },
      update: {},
      create: {
        dedupeKey: key,
        userId: document.uploaderId,
        type: 'DOCUMENT_' + status,
        payload: { documentId: document.id, startupId: document.startupId, status },
      },
    });
  }

  async function ingest(job) {
    const id = job.data.id;
    const processingToken = randomUUID();
    const acquired = await database.startupDocument.updateMany({
      where: {
        id,
        deletedAt: null,
        allowAi: true,
        OR: [
          { status: 'PENDING' },
          { status: 'PROCESSING', updatedAt: { lt: new Date(Date.now() - STALE_MS) } },
        ],
      },
      data: { status: 'PROCESSING', processingToken, errorCode: null },
    });
    if (!acquired.count) return;
    const document = await database.startupDocument.findFirst({
      where: { id, processingToken, deletedAt: null },
    });
    if (!document) return;
    const processingWhere = { id, processingToken, deletedAt: null, allowAi: true };
    try {
      const bytes = await storage.read(document.storageKey, document.byteSize);
      const pages = await readPdfPages(bytes, env.DOCUMENT_MAX_PAGES);
      const chunks = splitPages(pages, env.RAG_CHUNK_SIZE, env.RAG_CHUNK_OVERLAP);
      if (chunks.length > MAX_CHUNKS)
        throw Object.assign(new Error('Document has too much extracted text'), {
          code: 'PDF_CHUNK_LIMIT',
        });
      const rows = [];
      for (let offset = 0; offset < chunks.length; offset += BATCH_SIZE) {
        const active = await database.startupDocument.updateMany({
          where: processingWhere,
          data: { updatedAt: new Date() },
        });
        if (!active.count) return;
        const batch = chunks.slice(offset, offset + BATCH_SIZE);
        const vectors = await gemini.embedDocuments(batch.map(({ content }) => content));
        batch.forEach((chunk, index) =>
          rows.push({ ...chunk, embedding: '[' + vectors[index].join(',') + ']' }),
        );
      }

      const notified = await database.$transaction(async (tx) => {
        const status = rows.length ? 'READY' : 'NEEDS_OCR';
        const updated = await tx.startupDocument.updateMany({
          where: processingWhere,
          data: { status, processingToken: null },
        });
        if (!updated.count) return;
        await tx.documentChunk.deleteMany({ where: { documentId: id } });
        if (rows.length) {
          await tx.$executeRaw`SET LOCAL search_path TO public, extensions`;
          // Retry ka chunk set transaction me replace hota hai; duplicate page/index DB reject karta hai.
          const values = rows.map(
            ({ pageNumber, chunkIndex, content, embedding }) => Prisma.sql`(
            ${randomUUID()}::uuid,${id}::uuid,${pageNumber},${chunkIndex},${content},
            ${gemini.embeddingModel},${gemini.dimension},CAST(${embedding} AS vector)
          )`,
          );
          await tx.$executeRaw`
            INSERT INTO document_chunks(id,document_id,page_number,chunk_index,content,embedding_model,embedding_dimension,embedding)
            VALUES ${Prisma.join(values)}
          `;
        }
        await notify(tx, document, status);
        return true;
      });
      if (notified) await notifyConnected(document.uploaderId);
    } catch (error) {
      const publicCode = [
        'INVALID_PDF',
        'PDF_PAGE_LIMIT',
        'PDF_TEXT_LIMIT',
        'PDF_CHUNK_LIMIT',
        'GEMINI_UNAVAILABLE',
        'EMBEDDING_DIMENSION_MISMATCH',
      ].includes(error.code)
        ? error.code
        : 'DOCUMENT_PROCESSING_FAILED';
      const permanent = [
        'INVALID_PDF',
        'PDF_PAGE_LIMIT',
        'PDF_TEXT_LIMIT',
        'PDF_CHUNK_LIMIT',
        'EMBEDDING_DIMENSION_MISMATCH',
      ].includes(publicCode);
      const final = permanent || job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
      if (final)
        console.error('Document processing failed', {
          code: publicCode,
          reason: error.code ?? error.name,
        });
      const notified = await database.$transaction(async (tx) => {
        const updated = await tx.startupDocument.updateMany({
          where: processingWhere,
          data: {
            status: final ? 'FAILED' : 'PENDING',
            processingToken: null,
            errorCode: publicCode,
          },
        });
        if (final && updated.count) {
          await notify(tx, document, 'FAILED');
          return true;
        }
      });
      if (notified) await notifyConnected(document.uploaderId);
      if (!final) throw new Error(publicCode, { cause: error });
    }
  }

  async function remove(job) {
    const document = await database.startupDocument.findFirst({
      where: { id: job.data.id, deletedAt: { not: null } },
      select: { id: true, storageKey: true, startupId: true },
    });
    if (!document) return;
    if (!document.storageKey.startsWith('venturebid/documents/' + document.startupId + '/')) {
      throw new Error('Document storage namespace mismatch');
    }
    await storage.remove(document.storageKey);
    await database.startupDocument.deleteMany({
      where: { id: document.id, deletedAt: { not: null } },
    });
  }

  async function reconcile() {
    const cutoff = new Date(Date.now() - STALE_MS);
    const pending = await database.startupDocument.findMany({
      where: {
        OR: [
          { deletedAt: { not: null } },
          {
            deletedAt: null,
            allowAi: true,
            OR: [{ status: 'PENDING' }, { status: 'PROCESSING', updatedAt: { lt: cutoff } }],
          },
        ],
      },
      select: { id: true, deletedAt: true },
      orderBy: { updatedAt: 'asc' },
      take: 40,
    });
    for (const doc of pending)
      await enqueueDocument(
        queue,
        doc.deletedAt ? dataRoomJobs.remove : dataRoomJobs.ingest,
        doc.id,
      );
  }

  return {
    async run(job) {
      if (job.name === dataRoomJobs.ingest) return ingest(job);
      if (job.name === dataRoomJobs.remove) return remove(job);
      return reconcile();
    },
    async schedule({ reconcileOnStart = false } = {}) {
      await queue.upsertJobScheduler(
        dataRoomJobs.sweep,
        { every: 60_000 },
        { name: dataRoomJobs.sweep, opts: { removeOnComplete: true, removeOnFail: 10 } },
      );
      if (reconcileOnStart) {
        await queue.add(
          dataRoomJobs.sweep,
          {},
          {
            jobId: 'startup-' + dataRoomJobs.sweep,
            attempts: 3,
            backoff: { type: 'exponential', delay: 2_000 },
            removeOnComplete: true,
            removeOnFail: true,
          },
        );
      }
    },
  };
}
