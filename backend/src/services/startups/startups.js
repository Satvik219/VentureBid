// Founder ka draft private rehta hai. Public feed me sirf valid published
// profile aati hai, aur archive se listing feed aur public URL dono se hat jaati hai.
import { AppError } from '../../utils/app-error.js';
import { publishStartupSchema } from '../../validators/startups.js';
import { loadOwnedStartup, lockOwnedStartup, requireEditable } from './startup-ownership.js';
import { ownerSelect, startupView } from './startup-views.js';

function validatePublication(row) {
  const result = publishStartupSchema.safeParse(row);
  if (result.success) return;
  throw new AppError(
    422,
    'STARTUP_INCOMPLETE',
    'Complete the required public listing fields.',
    result.error.issues.map(({ path }) => ({
      field: path[0],
      message:
        path[0] === 'visibility'
          ? 'Choose Public before publishing.'
          : 'Complete this field before publishing.',
    })),
  );
}

async function requireNoOpenCampaign(tx, startupId) {
  const open = await tx.campaign.findFirst({
    where: { startupId, status: { in: ['ACTIVE', 'SCHEDULED'] } },
    select: { id: true },
  });
  if (open)
    throw new AppError(
      409,
      'STARTUP_HAS_OPEN_CAMPAIGN',
      'Close or cancel the open campaign first.',
    );
}

export function createStartupService(database, storage) {
  const view = (row) => startupView(row, storage);

  async function listOwned(ownerId, { page, limit }) {
    const where = { ownerId };
    const [rows, buckets] = await database.$transaction(
      [
        database.startup.findMany({
          where,
          select: ownerSelect,
          orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
        }),
        database.startup.groupBy({ by: ['status'], where, _count: { _all: true } }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const counts = { DRAFT: 0, PUBLISHED: 0, ARCHIVED: 0 };
    for (const bucket of buckets) counts[bucket.status] = bucket._count._all;
    return {
      startups: rows.map(view),
      counts,
      page,
      limit,
      total: Object.values(counts).reduce((a, b) => a + b, 0),
    };
  }

  return {
    listOwned,
    async getOwned(id, ownerId) {
      return view(await loadOwnedStartup(database, id, ownerId));
    },
    async create(ownerId, data) {
      return view(
        await database.startup.create({ data: { ...data, ownerId }, select: ownerSelect }),
      );
    },
    async edit(id, ownerId, fields) {
      return database.$transaction(async (tx) => {
        const row = await lockOwnedStartup(tx, id, ownerId);
        requireEditable(row);
        const next = { ...row, ...fields };
        const data = { ...fields };
        if (row.status === 'PUBLISHED' && next.visibility === 'PRIVATE') {
          await requireNoOpenCampaign(tx, id);
          // Visibility private karne par listing atomically public feed se hat jaati hai.
          data.status = 'DRAFT';
          data.publishedAt = null;
        } else if (row.status === 'PUBLISHED') {
          validatePublication(next);
        }
        return view(await tx.startup.update({ where: { id }, data, select: ownerSelect }));
      });
    },
    async publish(id, ownerId) {
      return database.$transaction(async (tx) => {
        const row = await lockOwnedStartup(tx, id, ownerId);
        requireEditable(row);
        if (row.status === 'PUBLISHED') return view(row);
        validatePublication(row);
        return view(
          await tx.startup.update({
            where: { id },
            data: { status: 'PUBLISHED', publishedAt: new Date() },
            select: ownerSelect,
          }),
        );
      });
    },
    async archive(id, ownerId) {
      return database.$transaction(async (tx) => {
        const row = await lockOwnedStartup(tx, id, ownerId);
        if (row.status === 'ARCHIVED') return view(row);
        if (row.status !== 'PUBLISHED') {
          throw new AppError(
            409,
            'STARTUP_NOT_PUBLISHED',
            'Only published listings can be archived.',
          );
        }
        await requireNoOpenCampaign(tx, id);
        return view(
          await tx.startup.update({
            where: { id },
            data: { status: 'ARCHIVED', archivedAt: new Date() },
            select: ownerSelect,
          }),
        );
      });
    },
  };
}
