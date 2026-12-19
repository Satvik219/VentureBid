// User search input Prisma parameters se PostgreSQL tak jaata hai. Weighted
// keyword index public listings par hi banta hai aur sort ties ID se stable rehte hain.
import { Prisma } from '@prisma/client';
import { AppError } from '../../utils/app-error.js';
import { cardSelect, detailSelect, startupView } from './startup-views.js';
import { demoVisibility } from './public-demo.js';

export function createStartupDiscovery(
  database,
  storage,
  includeDemos,
  gemini,
  approvedDemoIds = [],
) {
  const visible = {
    status: 'PUBLISHED',
    visibility: 'PUBLIC',
    ...demoVisibility(includeDemos, approvedDemoIds),
  };
  const view = (row) => ({
    ...startupView(row, storage),
    isDemoPreview: !includeDemos && row.isDemo,
    ...(!includeDemos && row.isDemo && { demoDataRoomEnabled: true }),
  });

  return {
    async list({
      q,
      industry,
      stage,
      campaign,
      sort,
      recent,
      page,
      limit,
      ending,
      sellingMode,
      campaignStatus,
      fundingMin,
      fundingMax,
      priceMin,
      priceMax,
      semantic,
    }) {
      const term = Prisma.sql`websearch_to_tsquery('simple', ${q})`;
      const constraints = [
        Prisma.sql`c.startup_id = startups.id AND c.visibility = 'PUBLIC'`,
        ...(campaign ? [Prisma.sql`c.type = ${campaign}::"CampaignType"`] : []),
        ...(campaignStatus
          ? [Prisma.sql`c.status = ${campaignStatus}::"CampaignStatus"`]
          : [
              Prisma.sql`(c.status IN ('SCHEDULED', 'ACTIVE') OR (startups.is_demo AND c.status = 'CLOSED'))`,
            ]),
        ...(sellingMode
          ? [Prisma.sql`c.selling_mode = ${sellingMode}::"AcquisitionSellingMode"`]
          : []),
        ...(ending
          ? [
              Prisma.sql`c.status = 'ACTIVE' AND c.ends_at > CURRENT_TIMESTAMP AND c.ends_at <= CURRENT_TIMESTAMP + interval '24 hours'`,
            ]
          : []),
        ...(fundingMin ? [Prisma.sql`f.target_paise >= ${BigInt(fundingMin)}`] : []),
        ...(fundingMax ? [Prisma.sql`f.target_paise <= ${BigInt(fundingMax)}`] : []),
        ...(priceMin || priceMax ? [Prisma.sql`c.type = 'ACQUISITION'`] : []),
        ...(priceMin
          ? [
              Prisma.sql`COALESCE(a.starting_price_paise, CASE WHEN c.expected_price_public THEN c.expected_price_paise END) >= ${BigInt(priceMin)}`,
            ]
          : []),
        ...(priceMax
          ? [
              Prisma.sql`COALESCE(a.starting_price_paise, CASE WHEN c.expected_price_public THEN c.expected_price_paise END) <= ${BigInt(priceMax)}`,
            ]
          : []),
      ];
      const campaignScope = Prisma.sql`
        FROM campaigns c LEFT JOIN funding_campaign_details f ON f.campaign_id = c.id
        LEFT JOIN acquisition_campaign_details a ON a.campaign_id = c.id
        WHERE ${Prisma.join(constraints, ' AND ')}
      `;
      const filterCampaign = Boolean(
        campaign ||
        ending ||
        sellingMode ||
        campaignStatus ||
        fundingMin ||
        fundingMax ||
        priceMin ||
        priceMax,
      );
      const filters = [
        Prisma.sql`status = 'PUBLISHED' AND visibility = 'PUBLIC'`,
        ...(!includeDemos
          ? [
              approvedDemoIds.length
                ? Prisma.sql`(NOT is_demo OR startups.id IN (${Prisma.join(approvedDemoIds.map((id) => Prisma.sql`${id}::uuid`))}))`
                : Prisma.sql`NOT is_demo`,
            ]
          : []),
        ...(industry ? [Prisma.sql`industry = ${industry}`] : []),
        ...(stage ? [Prisma.sql`stage = ${stage}::"StartupStage"`] : []),
        ...(filterCampaign ? [Prisma.sql`EXISTS (SELECT 1 ${campaignScope})`] : []),
        ...(recent ? [Prisma.sql`published_at >= CURRENT_TIMESTAMP - INTERVAL '30 days'`] : []),
      ];
      const baseWhere = Prisma.join(filters, ' AND ');
      const semanticSearch =
        semantic && q && gemini?.configured
          ? await prepareSemantic({ database, gemini, q, term, baseWhere })
          : null;
      const where = Prisma.join(
        [
          ...filters,
          ...(q
            ? [
                semanticSearch
                  ? Prisma.sql`(search_document @@ ${term} OR semantic_vector.embedding IS NOT NULL)`
                  : Prisma.sql`search_document @@ ${term}`,
              ]
            : []),
        ],
        ' AND ',
      );
      const join = semanticSearch
        ? Prisma.sql`LEFT JOIN startup_search_embeddings semantic_vector ON semantic_vector.startup_id=startups.id
          AND semantic_vector.model=${gemini.embeddingModel} AND semantic_vector.dimension=${gemini.dimension}
          AND semantic_vector.fingerprint=${publicFingerprint}`
        : Prisma.empty;
      const order =
        sort === 'name'
          ? Prisma.sql`lower(name), id`
          : semanticSearch
            ? Prisma.sql`COALESCE(semantic_vector.embedding <=> CAST(${semanticSearch} AS vector), 2)
                - CASE WHEN search_document @@ ${term} THEN 0.35 ELSE 0 END, startups.published_at DESC, startups.id`
            : sort === 'relevance' && q
              ? Prisma.sql`ts_rank(search_document, ${term}) DESC, published_at DESC, id`
              : Prisma.sql`published_at DESC, id`;

      return database.$transaction(
        async (tx) => {
          const offset = (page - 1) * limit;
          if (semanticSearch) await tx.$executeRaw`SET LOCAL search_path TO public, extensions`;
          const [count] =
            await tx.$queryRaw`SELECT count(*)::int AS total FROM startups ${join} WHERE ${where}`;
          const ids = await tx.$queryRaw`
          SELECT startups.id, ${filterCampaign ? Prisma.sql`(SELECT c.id ${campaignScope} ORDER BY c.starts_at DESC, c.id LIMIT 1)` : Prisma.sql`NULL::uuid`} AS campaign_id
          FROM startups ${join} WHERE ${where} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}
        `;
          const rows = await tx.startup.findMany({
            where: { ...visible, id: { in: ids.map(({ id }) => id) } },
            select: cardSelect,
          });
          const byId = new Map(rows.map((row) => [row.id, view(row)]));
          if (filterCampaign && ids.length) {
            const matching = await tx.campaign.findMany({
              where: { id: { in: ids.map(({ campaign_id }) => campaign_id).filter(Boolean) } },
              select: cardSelect.campaigns.select,
            });
            const byCampaign = new Map(matching.map((item) => [item.id, item]));
            for (const entry of ids) {
              const row = rows.find(({ id }) => id === entry.id);
              const selected = byCampaign.get(entry.campaign_id);
              if (row && selected) byId.set(entry.id, view({ ...row, campaigns: [selected] }));
            }
          }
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
      return view(row);
    },
  };
}

const publicContent = Prisma.sql`concat_ws(' ', startups.name, startups.tagline, startups.industry, startups.stage::text,
  startups.problem, startups.solution, startups.description, startups.business_model, array_to_string(startups.tech_stack, ' '))`;
const publicFingerprint = Prisma.sql`md5(${publicContent})`;

async function prepareSemantic({ database, gemini, q, term, baseWhere }) {
  try {
    const pending = await database.$queryRaw`
      SELECT startups.id, ${publicFingerprint} AS fingerprint, ${publicContent} AS content
      FROM startups
      LEFT JOIN startup_search_embeddings cached ON cached.startup_id=startups.id
        AND cached.model=${gemini.embeddingModel} AND cached.dimension=${gemini.dimension}
        AND cached.fingerprint=${publicFingerprint}
      WHERE ${baseWhere} AND cached.startup_id IS NULL
      ORDER BY (startups.search_document @@ ${term}) DESC, startups.published_at DESC, startups.id LIMIT 20
    `;
    // Public text badle tabhi vectors refresh hote hain. Access aur filters final query me dobara check hote hain.
    const vector = await gemini.embedQuery(q);
    if (pending.length) {
      const embeddings = await gemini.embedDocuments(pending.map(({ content }) => content));
      await database.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL search_path TO public, extensions`;
        for (const [index, row] of pending.entries()) {
          await tx.$executeRaw`
            INSERT INTO startup_search_embeddings(startup_id, model, dimension, fingerprint, embedding)
            SELECT startups.id, ${gemini.embeddingModel}, ${gemini.dimension}, ${row.fingerprint},
              CAST(${`[${embeddings[index].join(',')}]`} AS vector)
            FROM startups WHERE id=${row.id}::uuid AND status='PUBLISHED' AND visibility='PUBLIC'
              AND ${publicFingerprint}=${row.fingerprint}
            ON CONFLICT (startup_id) DO UPDATE SET model=EXCLUDED.model, dimension=EXCLUDED.dimension,
              fingerprint=EXCLUDED.fingerprint, embedding=EXCLUDED.embedding
          `;
        }
      });
    }
    return `[${vector.join(',')}]`;
  } catch (error) {
    console.warn('Startup semantic search falling back to keywords', {
      code: error.code ?? error.name,
    });
    return null;
  }
}
