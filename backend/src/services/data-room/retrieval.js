// Startup aur current document ACL SQL ranking se pehle apply hoti hai.
import { Prisma } from '@prisma/client';
import { authorizedChunksSql } from './permissions.js';

const vectorLiteral = (vector) => '[' + vector.join(',') + ']';
const commonWords = new Set(
  'a an and are as at be by can did do does for from how i in is it of on or our that the their this to was we what when where which who will with would'.split(
    ' ',
  ),
);

function keywordQuery(question) {
  const words = question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter((word) => !commonWords.has(word)))].slice(0, 24).join(' OR ');
}

export async function retrieveRankings(
  database,
  {
    startupId,
    userId,
    includeDemos,
    approvedDemoIds,
    question,
    vector,
    model,
    dimension,
    limit,
    documentIds,
  },
) {
  return database.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET LOCAL search_path TO public, extensions`;
      const from = Prisma.sql`
      FROM document_chunks c
      JOIN startup_documents d ON d.id=c.document_id
      JOIN startups s ON s.id=d.startup_id
      LEFT JOIN data_room_access gr ON gr.startup_id=s.id AND gr.user_id=${userId}::uuid AND gr.status='APPROVED'
      WHERE ${authorizedChunksSql(startupId, userId, includeDemos, approvedDemoIds)}
      AND c.embedding_model=${model} AND c.embedding_dimension=${dimension}
      ${documentIds?.length ? Prisma.sql`AND d.id IN (${Prisma.join(documentIds.map((id) => Prisma.sql`${id}::uuid`))})` : Prisma.empty}
    `;
      const fields = Prisma.sql`c.id AS "chunkId", d.id AS "documentId", d.name AS "documentName", d.type AS "documentType", c.page_number AS "pageNumber", c.content`;
      const query = keywordQuery(question);
      const term = Prisma.sql`websearch_to_tsquery('simple',${query})`;
      // Filtered exact ranking se private ya cross-startup rows candidate list me nahi aati.
      const semantic = vector
        ? await tx.$queryRaw`
      SELECT ${fields} ${from} ORDER BY c.embedding <=> CAST(${vectorLiteral(vector)} AS vector),c.id LIMIT ${limit}
    `
        : [];
      const keyword = query
        ? await tx.$queryRaw`
      SELECT ${fields} ${from} AND c.search_document @@ ${term}
      ORDER BY ts_rank_cd(c.search_document,${term}) DESC,c.id LIMIT ${limit}
    `
        : [];
      return { semantic, keyword };
    },
    { isolationLevel: 'RepeatableRead' },
  );
}

export function fuseRankings(rankings, constant) {
  const merged = new Map();
  // RRF har list rank r ka 1/(k+r) jodta hai. Exact term aur meaning dono agree karein to score badhta hai.
  for (const list of rankings) {
    list.forEach((chunk, index) => {
      const existing = merged.get(chunk.chunkId);
      merged.set(chunk.chunkId, {
        ...chunk,
        score: (existing?.score ?? 0) + 1 / (constant + index + 1),
      });
    });
  }
  return [...merged.values()].sort(
    (a, b) => b.score - a.score || a.chunkId.localeCompare(b.chunkId),
  );
}
