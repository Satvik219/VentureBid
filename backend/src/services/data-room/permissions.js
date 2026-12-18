// Permission DB rows se har request par banti hai; cached grant ya client role par bharosa nahi karte.
import { Prisma } from '@prisma/client';
import { AppError } from '../../utils/app-error.js';

const publicStartup = { status: 'PUBLISHED', visibility: 'PUBLIC' };
export const missingDocument = () => new AppError(404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
export const grantFor = (userId) => ({ some: { userId, status: 'APPROVED' } });

export function roomWhere(startupId, userId, includeDemos) {
  return {
    id: startupId,
    ...(!includeDemos && { isDemo: false }),
    OR: [{ ownerId: userId }, publicStartup, { dataRoomAccess: grantFor(userId) }],
  };
}

export async function getRoom(database, startupId, userId, includeDemos) {
  const room = await database.startup.findFirst({
    where: roomWhere(startupId, userId, includeDemos),
    select: { id: true, ownerId: true, status: true, visibility: true, isDemo: true },
  });
  if (!room) throw new AppError(404, 'DATA_ROOM_NOT_FOUND', 'Startup data room not found.');
  return room;
}

export function authorizedDocumentWhere(userId, includeDemos) {
  const grant = grantFor(userId);
  return {
    deletedAt: null,
    ...(!includeDemos && { startup: { isDemo: false } }),
    OR: [
      { startup: { ownerId: userId } },
      {
        type: { not: 'TERM_SHEET' },
        visibility: 'PUBLIC_APPROVED',
        startup: { OR: [publicStartup, { dataRoomAccess: grant }] },
      },
      {
        visibility: 'AUTHORIZED_PARTICIPANTS',
        startup: { dataRoomAccess: grant },
        OR: [{ type: { not: 'TERM_SHEET' } }, { restrictedUserId: userId }],
      },
    ],
  };
}

export function authorizedChunksSql(startupId, userId, includeDemos) {
  // Dono retrieval branches yehi predicate use karti hain. Term sheet recipient aur grant dono chahiye.
  return Prisma.sql`
    d.startup_id = ${startupId}::uuid AND d.deleted_at IS NULL AND d.status = 'READY'
    AND d.allow_ai AND (${includeDemos} OR NOT s.is_demo)
    AND (
      s.owner_id = ${userId}::uuid OR (
        d.visibility = 'PUBLIC_APPROVED' AND d.type <> 'TERM_SHEET'
        AND ((s.status = 'PUBLISHED' AND s.visibility = 'PUBLIC') OR gr.id IS NOT NULL)
      ) OR (
        d.visibility = 'AUTHORIZED_PARTICIPANTS' AND gr.id IS NOT NULL
        AND (d.type <> 'TERM_SHEET' OR d.restricted_user_id = ${userId}::uuid)
      )
    )
  `;
}
