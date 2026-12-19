// Owner row lock upload count aur ACL mutations ko serialize karta hai. Private keys response ka hissa nahi hain.
import { createHash, randomUUID } from 'node:crypto';
import { AppError } from '../../utils/app-error.js';
import { lockOwnedStartup, requireEditable } from '../startups/startup-ownership.js';
import { authorizedDocumentWhere, getRoom, missingDocument } from './permissions.js';
import { validatePdf } from './pdf.js';

const metadata = {
  id: true,
  startupId: true,
  name: true,
  type: true,
  visibility: true,
  status: true,
  allowAi: true,
  byteSize: true,
  createdAt: true,
  updatedAt: true,
  errorCode: true,
};
const accessSelect = {
  id: true,
  userId: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { name: true, email: true } },
};
const readOnlyDemo = () => new AppError(409, 'DEMO_READ_ONLY', 'This demo data room is read-only.');

export function createDataRoom({
  database,
  storage,
  enqueue,
  env,
  notifyConnected = async () => {},
}) {
  const includeDemos = env.NODE_ENV !== 'production';
  const approvedDemoIds = env.PUBLIC_DEMO_STARTUP_IDS ?? [];
  const docWhere = (userId) => authorizedDocumentWhere(userId, includeDemos, approvedDemoIds);
  const room = (startupId, userId, db = database) =>
    getRoom(db, startupId, userId, includeDemos, approvedDemoIds);
  async function getDoc(id, userId, select = metadata) {
    const document = await database.startupDocument.findFirst({
      where: { id, ...docWhere(userId) },
      select,
    });
    if (!document) throw missingDocument();
    return document;
  }

  async function enqueueSafely(name, id) {
    try {
      await enqueue(name, id);
    } catch {
      console.error('Data room job enqueue deferred to reconciliation', { name });
    }
  }

  return {
    async authorizeUpload(startupId, userId) {
      const startup = await room(startupId, userId);
      if (startup.ownerId !== userId)
        throw new AppError(404, 'DATA_ROOM_NOT_FOUND', 'Startup data room not found.');
      if (startup.isDemo) throw readOnlyDemo();
      requireEditable(startup);
    },
    async readRoom(startupId, userId) {
      const startup = await room(startupId, userId);
      const [documents, access] = await Promise.all([
        database.startupDocument.findMany({
          where: { startupId, ...docWhere(userId) },
          select: metadata,
          orderBy: { createdAt: 'desc' },
        }),
        database.dataRoomAccess.findUnique({
          where: { startupId_userId: { startupId, userId } },
          select: { id: true, status: true },
        }),
      ]);
      return { isOwner: startup.ownerId === userId, isDemo: startup.isDemo, access, documents };
    },
    async request(startupId, userId) {
      const startup = await room(startupId, userId);
      if (startup.isDemo) throw readOnlyDemo();
      if (startup.ownerId === userId)
        throw new AppError(409, 'OWNER_ACCESS', 'You already own this data room.');
      const access = await database.$transaction(async (tx) => {
        const entry = await tx.dataRoomAccess.upsert({
          where: { startupId_userId: { startupId, userId } },
          create: { startupId, userId },
          update: {},
          select: { id: true, status: true },
        });
        await tx.notification.createMany({
          data: {
            userId: startup.ownerId,
            type: 'data-room:access-requested',
            dedupeKey: `data-room-access:${entry.id}:requested`,
            payload: { startupId },
          },
          skipDuplicates: true,
        });
        return entry;
      });
      await notifyConnected(startup.ownerId);
      return access;
    },
    async requests(startupId, userId) {
      const startup = await room(startupId, userId);
      if (startup.ownerId !== userId)
        throw new AppError(404, 'DATA_ROOM_NOT_FOUND', 'Startup data room not found.');
      return database.dataRoomAccess.findMany({
        where: { startupId },
        select: accessSelect,
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    },
    async decide(requestId, userId, status) {
      const result = await database.$transaction(async (tx) => {
        const request = await tx.dataRoomAccess.findFirst({
          where: { id: requestId, startup: { ownerId: userId, isDemo: false } },
          select: { startupId: true, userId: true },
        });
        if (!request)
          throw new AppError(404, 'ACCESS_REQUEST_NOT_FOUND', 'Access request not found.');
        await lockOwnedStartup(tx, request.startupId, userId);
        const previous = status === 'REVOKED' ? 'APPROVED' : 'PENDING';
        const changed = await tx.dataRoomAccess.updateMany({
          where: { id: requestId, status: previous },
          data: { status },
        });
        if (!changed.count)
          throw new AppError(409, 'ACCESS_STATUS_CHANGED', 'This request has already changed.');
        await tx.notification.create({
          data: {
            userId: request.userId,
            type: `data-room:access-${status.toLowerCase()}`,
            dedupeKey: `data-room-access:${requestId}:${status}`,
            payload: { startupId: request.startupId },
          },
        });
        return {
          requestor: request.userId,
          access: await tx.dataRoomAccess.findUnique({
            where: { id: requestId },
            select: accessSelect,
          }),
        };
      });
      await notifyConnected(result.requestor);
      return result.access;
    },
    async upload(startupId, userId, file, input) {
      const startup = await room(startupId, userId);
      if (startup.ownerId !== userId)
        throw new AppError(404, 'DATA_ROOM_NOT_FOUND', 'Startup data room not found.');
      if (startup.isDemo) throw readOnlyDemo();
      requireEditable(startup);
      if (!file || file.mimetype !== 'application/pdf' || !/\.pdf$/i.test(file.originalname)) {
        throw new AppError(415, 'INVALID_PDF', 'Choose a PDF file.');
      }
      if (file.size > env.DOCUMENT_MAX_BYTES)
        throw new AppError(413, 'PDF_SIZE_LIMIT', 'This PDF exceeds the document size limit.');
      await validatePdf(file.buffer, env.DOCUMENT_MAX_PAGES);
      const restricted = input.restrictedUserId;
      const name = Array.from(file.originalname, (char) =>
        char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? ' ' : char,
      )
        .join('')
        .trim()
        .slice(0, 160);
      const contentHash = createHash('sha256').update(file.buffer).digest('hex');
      const id = randomUUID();
      const storageKey = 'venturebid/documents/' + startupId + '/' + id + '.pdf';
      try {
        await storage.upload(file.buffer, storageKey);
        const document = await database.$transaction(async (tx) => {
          requireEditable(await lockOwnedStartup(tx, startupId, userId));
          if (
            restricted &&
            !(await tx.dataRoomAccess.findFirst({
              where: { startupId, userId: restricted, status: 'APPROVED' },
              select: { id: true },
            }))
          ) {
            throw new AppError(
              400,
              'INVALID_TERM_SHEET_RECIPIENT',
              'Select a participant with approved access.',
            );
          }
          const count = await tx.startupDocument.count({ where: { startupId, deletedAt: null } });
          if (count >= env.DOCUMENT_MAX_COUNT)
            throw new AppError(
              409,
              'DOCUMENT_COUNT_LIMIT',
              'Remove a document before uploading another.',
            );
          return tx.startupDocument.create({
            data: {
              id,
              startupId,
              uploaderId: userId,
              name,
              type: input.type,
              visibility: input.visibility,
              allowAi: input.allowAi,
              restrictedUserId: restricted,
              storageKey,
              contentHash,
              byteSize: file.size,
            },
            select: metadata,
          });
        });
        if (document.allowAi) await enqueueSafely('document-ingest', document.id);
        return document;
      } catch (error) {
        try {
          if (!(await database.startupDocument.findUnique({ where: { id }, select: { id: true } })))
            await storage.remove(storageKey);
        } catch {
          console.error('Private document upload cleanup requires reconciliation');
        }
        if (error.code === 'P2002')
          throw new AppError(409, 'DUPLICATE_DOCUMENT', 'This PDF is already in this data room.');
        throw error;
      }
    },
    status: getDoc,
    async access(id, userId) {
      const document = await getDoc(id, userId, {
        id: true,
        name: true,
        storageKey: true,
        byteSize: true,
      });
      const buffer = await storage.read(document.storageKey, document.byteSize);
      // Download ke dauran revoke/delete hua ho to bytes user tak nahi jaate.
      await getDoc(id, userId, { id: true });
      return { name: document.name, buffer };
    },
    async remove(id, userId) {
      const document = await database.startupDocument.findFirst({
        where: { id, deletedAt: null, startup: { ownerId: userId, isDemo: false } },
        select: { startupId: true },
      });
      if (!document) throw missingDocument();
      await database.$transaction(async (tx) => {
        await lockOwnedStartup(tx, document.startupId, userId);
        const deleted = await tx.startupDocument.updateMany({
          where: { id, deletedAt: null },
          data: { deletedAt: new Date(), processingToken: null },
        });
        if (!deleted.count) throw missingDocument();
        await tx.documentChunk.deleteMany({ where: { documentId: id } });
        await tx.dataRoomChat.deleteMany({
          where: { startupId: document.startupId, contextDocumentIds: { has: id } },
        });
      });
      await enqueueSafely('document-delete', id);
    },
  };
}
