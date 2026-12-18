// Owner ID hamesha verified session se aati hai. Row lock status changes aur
// media slot updates ko serialize karta hai, taaki concurrent writes rules na todein.
import { AppError } from '../../utils/app-error.js';
import { ownerSelect } from './startup-views.js';

export const missingStartup = () => new AppError(404, 'STARTUP_NOT_FOUND', 'Startup not found.');

export async function loadOwnedStartup(db, id, ownerId) {
  const startup = await db.startup.findFirst({ where: { id, ownerId }, select: ownerSelect });
  if (!startup) throw missingStartup();
  return startup;
}

export async function lockOwnedStartup(tx, id, ownerId) {
  const [row] = await tx.$queryRaw`
    SELECT id FROM startups WHERE id = ${id}::uuid AND owner_id = ${ownerId}::uuid FOR UPDATE
  `;
  if (!row) throw missingStartup();
  return loadOwnedStartup(tx, id, ownerId);
}

export function requireEditable(startup) {
  if (startup.status === 'ARCHIVED') {
    throw new AppError(409, 'STARTUP_ARCHIVED', 'Archived listings are read-only.');
  }
}
