// User search input Prisma parameters se PostgreSQL tak jaata hai. Weighted
// keyword index public listings par hi banta hai aur sort ties ID se stable rehte hain.
import { Prisma } from '@prisma/client';
import { AppError } from '../../utils/app-error.js';
import { cardSelect, detailSelect, startupView } from './startup-views.js';

export function createStartupDiscovery(database, storage, includeDemos) {
  const visible = {
    status: 'PUBLISHED',
    visibility: 'PUBLIC',
    ...(!includeDemos && { isDemo: false }),
  };

  return {
    async list({ q, industry, stage, campaign, sort, recent, page, limit }) {
      const term = Prisma.sql`websearch_to_tsquery('simple', ${q})`;
      const filters = [
        Prisma.sql`status = 'PUBLISHED' AND visibility = 'PUBLIC'`,
        ...(!includeDemos ? [Prisma.sql`NOT is_demo`] : []),
        ...(q ? [Prisma.sql`search_document @@ ${term}`] : []),
        ...(industry ? [Prisma.sql`industry = ${industry}`] : []),
        ...(stage ? [Prisma.sql`stage = ${stage}::"StartupStage"`] : []),
        ...(campaign
          ? [
              Prisma.sql`EXISTS (SELECT 1 FROM campaigns c WHERE c.startup_id = startups.id AND c.type = ${campaign}::"CampaignType" AND (c.status IN ('SCHEDULED', 'ACTIVE') OR (startups.is_demo AND c.status = 'CLOSED')) AND c.visibility = 'PUBLIC')`,
            ]
          : []),
        ...(recent ? [Prisma.sql`published_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'`] : []),
      ];
      const where = Prisma.join(filters, ' AND ');
      const order =
        sort === 'name'
          ? Prisma.sql`lower(name), id`
          : sort === 'relevance' && q
            ? Prisma.sql`ts_rank(search_document, ${term}) DESC, published_at DESC, id`
            : Prisma.sql`published_at DESC, id`;

      return database.$transaction(
        async (tx) => {
          const offset = (page - 1) * limit;
          const [count] =
            await tx.$queryRaw`SELECT count(*)::int AS total FROM startups WHERE ${where}`;
          const ids = await tx.$queryRaw`
          SELECT id FROM startups WHERE ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}
        `;
          const rows = await tx.startup.findMany({
            where: { ...visible, id: { in: ids.map(({ id }) => id) } },
            select: cardSelect,
          });
          const byId = new Map(rows.map((row) => [row.id, startupView(row, storage)]));
          return {
            startups: ids.map(({ id }) => byId.get(id)).filter(Boolean),
            page,
            limit,
            total: count.total,
          };
        },
        { isolationLevel: 'RepeatableRead' },
      );
    },
    async get(id) {
      const row = await database.startup.findFirst({
        where: { id, ...visible },
        select: detailSelect,
      });
      if (!row) throw new AppError(404, 'STARTUP_NOT_FOUND', 'Startup not found.');
      return startupView(row, storage);
    },
  };
}
