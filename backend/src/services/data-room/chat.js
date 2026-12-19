// Chat answer se pehle aur response return se pehle ACL dobara check hoti hai.
import { AppError } from '../../utils/app-error.js';
import { authorizedDocumentWhere, getRoom } from './permissions.js';
import { outputSchema } from './gemini.js';
import { fuseRankings, retrieveRankings } from './retrieval.js';

const insufficient = () => ({
  answer: 'The available documents do not establish an answer to this question.',
  evidenceStatus: 'insufficient_evidence',
  citations: [],
  limitations: ['More relevant documentation may be needed.'],
  suggestedQuestions: [],
});

const normalize = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const citationFor = (chunk, quote) => ({
  chunkId: chunk.chunkId,
  documentId: chunk.documentId,
  documentName: chunk.documentName,
  documentType: chunk.documentType,
  pageNumber: chunk.pageNumber,
  quote,
});

function sourcePreview(evidence) {
  const pages = new Map();
  for (const chunk of evidence) {
    const page = `${chunk.documentId}:${chunk.pageNumber}`;
    if (pages.has(page)) continue;
    const quote =
      chunk.content.trim().match(/^.{1,320}(?=\s|$)/su)?.[0] ?? chunk.content.trim().slice(0, 320);
    if (quote) pages.set(page, citationFor(chunk, quote));
    if (pages.size === 3) break;
  }
  return {
    answer: pages.size
      ? 'A generated answer is unavailable. These excerpts are from the documents you can access.'
      : 'A generated answer is unavailable, and the documents returned no matching excerpts.',
    evidenceStatus: 'sources_only',
    citations: [...pages.values()],
    limitations: [],
    suggestedQuestions: [],
  };
}

const accessChanged = () =>
  new AppError(
    409,
    'DOCUMENT_ACCESS_CHANGED',
    'Document access changed. Ask again to use the current sources.',
  );
const units = { thousand: 3, lakh: 5, million: 6, crore: 7, billion: 9 };
const numbers = (text) =>
  [
    ...text.matchAll(
      /(?<![\p{L}\d])([-−+]?)\b(\d[\d,]*(?:\.\d+)?)(?:\s+(thousand|lakh|million|crore|billion)s?)?\b/giu,
    ),
  ].map(([, sign, value, unit]) => {
    const [whole, fraction = ''] = value.replaceAll(',', '').split('.');
    const digits = (whole + fraction).replace(/^0+/, '');
    const significant = digits.replace(/0+$/, '');
    const exponent =
      (units[unit?.toLowerCase()] ?? 0) - fraction.length + digits.length - significant.length;
    return significant
      ? (sign === '-' || sign === '−' ? '-' : '') + significant + 'e' + exponent
      : '0';
  });
export function resolveAnswer(raw, evidence) {
  const result = outputSchema.safeParse(raw);
  if (!result.success)
    throw new AppError(
      502,
      'INVALID_AI_RESPONSE',
      'The AI response could not be validated. Please retry.',
    );
  if (result.data.evidenceStatus === 'insufficient_evidence') return insufficient();
  const byChunk = new Map(evidence.map((chunk) => [chunk.chunkId, chunk]));
  const citations = [];
  for (const { chunkId, quote } of result.data.citations) {
    const actual = byChunk.get(chunkId);
    // ID aur exact excerpt verify hote hain. Quote match apne aap claim ka proof nahi hai.
    if (!actual || !normalize(actual.content).includes(normalize(quote))) return insufficient();
    if (!citations.some((item) => item.chunkId === chunkId)) {
      citations.push(citationFor(actual, quote));
    }
  }
  const citedNumbers = new Set(citations.flatMap(({ quote }) => numbers(quote)));
  if (!citations.length || numbers(result.data.answer).some((value) => !citedNumbers.has(value)))
    return insufficient();
  return { ...result.data, citations };
}

export function createStartupChat({ database, gemini, env }) {
  const includeDemos = env.NODE_ENV !== 'production';
  const approvedDemoIds = env.PUBLIC_DEMO_STARTUP_IDS ?? [];
  const room = (startupId, userId, db = database) =>
    getRoom(db, startupId, userId, includeDemos, approvedDemoIds);
  const allowedIds = async (startupId, userId, ids, db = database) => {
    if (!ids.length) return new Set();
    const docs = await db.startupDocument.findMany({
      where: {
        ...authorizedDocumentWhere(userId, includeDemos, approvedDemoIds),
        startupId,
        id: { in: ids },
        status: 'READY',
        allowAi: true,
      },
      select: { id: true },
    });
    return new Set(docs.map(({ id }) => id));
  };
  async function history(startupId, userId) {
    await room(startupId, userId);
    const items = await database.dataRoomChat.findMany({
      where: { startupId, userId },
      orderBy: { createdAt: 'desc' },
      take: 12,
    });
    const ids = [...new Set(items.flatMap(({ contextDocumentIds }) => contextDocumentIds))];
    const allowed = await allowedIds(startupId, userId, ids);
    return items
      .filter((item) => item.contextDocumentIds.every((id) => allowed.has(id)))
      .reverse()
      .map(({ id, question, result, createdAt }) => ({ id, question, createdAt, ...result }));
  }
  return {
    history,
    async ask(startupId, userId, question, documentIds) {
      await room(startupId, userId);
      if (!gemini.configured)
        throw new AppError(503, 'GEMINI_UNAVAILABLE', 'Document AI is not configured.');
      const available = await database.startupDocument.count({
        where: {
          ...authorizedDocumentWhere(userId, includeDemos, approvedDemoIds),
          startupId,
          status: 'READY',
          allowAi: true,
          ...(documentIds && { id: { in: documentIds } }),
        },
      });
      let answer = insufficient();
      let contextDocumentIds = [];
      if (available) {
        const recent = documentIds ? [] : await history(startupId, userId);
        let vector;
        try {
          vector = await gemini.embedQuery(question);
        } catch (error) {
          if (error.code !== 'GEMINI_UNAVAILABLE') throw error;
        }
        const { semantic, keyword } = await retrieveRankings(database, {
          startupId,
          userId,
          includeDemos,
          approvedDemoIds,
          question,
          vector,
          model: gemini.embeddingModel,
          dimension: gemini.dimension,
          limit: 18,
          documentIds,
        });
        const combined = fuseRankings([semantic, keyword], env.RAG_RRF_CONSTANT);
        const candidates = combined.slice(0, 6);
        const ids = [...new Set(candidates.map(({ documentId }) => documentId))];
        const allowed = await allowedIds(startupId, userId, ids);
        const evidence = candidates.filter((item) => allowed.has(item.documentId));
        if (evidence.length) {
          contextDocumentIds = [...new Set(evidence.map(({ documentId }) => documentId))];
          // Prior answers ko dobara prompt me daalne se stale claims aa sakte hain; sirf recent questions.
          try {
            const generated = await gemini.answer(
              question,
              recent.slice(-4).map((item) => item.question),
              evidence,
              async () => {
                const current = await allowedIds(startupId, userId, contextDocumentIds);
                if (current.size !== contextDocumentIds.length) throw accessChanged();
              },
            );
            answer = resolveAnswer(generated, evidence);
            if (
              answer.evidenceStatus === 'insufficient_evidence' &&
              generated.evidenceStatus !== 'insufficient_evidence'
            )
              answer = sourcePreview(evidence);
          } catch (error) {
            // Provider fail ho to exact excerpts hi dikhte hain. Final ACL check inhe bhi cover karti hai.
            if (!['GEMINI_UNAVAILABLE', 'INVALID_AI_RESPONSE'].includes(error.code)) throw error;
            answer = sourcePreview(evidence);
          }
        } else if (!vector) answer = sourcePreview([]);
      }
      const result = await database.$transaction(async (tx) => {
        // Revocation aur delete isi startup lock par serialize hote hain.
        await tx.$queryRaw`SELECT id FROM startups WHERE id=${startupId}::uuid FOR SHARE`;
        await room(startupId, userId, tx);
        const current = await allowedIds(startupId, userId, contextDocumentIds, tx);
        if (current.size !== contextDocumentIds.length) throw accessChanged();
        return tx.dataRoomChat.create({
          data: { startupId, userId, question, result: answer, contextDocumentIds },
        });
      });
      return { id: result.id, question, createdAt: result.createdAt, ...answer };
    },
  };
}
