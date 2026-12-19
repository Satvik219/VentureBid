import { Prisma } from '@prisma/client';

export class MigrationError extends Error {}

const fields = (names) => Object.fromEntries(names.split(/\s+/).map((name) => [name, true]));
export const tables = {
  startup: [
    'id',
    fields(
      'id ownerId name tagline industry stage problem solution description businessModel targetCustomers techStack founderInfo teamSize traction revenue demoUrl websiteUrl status visibility isDemo publishedAt archivedAt createdAt updatedAt',
    ),
  ],
  startupImage: ['id', fields('id startupId kind position publicId secureUrl')],
  campaign: [
    'id',
    fields(
      'id startupId founderId type title description startsAt endsAt status visibility offerVisibility version selectedProposalId sellingMode auctionDurationMinutes offersCloseAt expectedPricePaise minimumOfferPaise expectedPricePublic minimumOfferPublic negotiationAllowed marketplaceTerms acceptedOfferId createdAt updatedAt',
    ),
  ],
  fundingCampaignDetails: [
    'campaignId',
    fields('campaignId targetPaise minimumPaise maxEquityBps purpose investorRequirements'),
  ],
  partnershipCampaignDetails: [
    'campaignId',
    fields(
      'campaignId requiredSkills desiredExperience responsibilities weeklyHours capitalContributionPaise minOwnershipBps maxOwnershipBps locationPreference',
    ),
  ],
  acquisitionCampaignDetails: [
    'campaignId',
    fields(
      'campaignId assetsIncluded assetsExcluded sellerOwnershipRights licenseInformation sourceCodeAvailability demoUrl technicalDocumentationUrl businessModel marketResearch transferConditions sellerDeclarationAcceptedAt startingPricePaise reservePricePaise reservePricePublic minimumBidIncrementPaise currentBidPaise highestBidderId winnerId reserveMet bidSequence extensionCount maxExtensions',
    ),
  ],
  fundingProposal: [
    'id',
    fields(
      'id campaignId investorId investmentPaise equityBps mentorship industryConnections marketingSupport operationalSupport conditions termSheetKey status revision createdAt updatedAt',
    ),
  ],
  partnershipProposal: [
    'id',
    fields(
      'id campaignId candidateId skills experience responsibilities weeklyHours locationPreference capitalContributionPaise requestedOwnershipBps motivation portfolioLinks supportingDocumentKey status revision createdAt updatedAt',
    ),
  ],
  proposalRevision: [
    'id',
    fields(
      'id fundingProposalId partnershipProposalId revision previousTerms updatedTerms createdAt',
    ),
  ],
  acquisitionOffer: [
    'id',
    fields(
      'id campaignId buyerId proposerId status revision amountPaise terms reason expiresAt documentKey documentSize documentName createdAt updatedAt',
    ),
  ],
  acquisitionOfferRevision: [
    'offerId',
    fields(
      'offerId revision actorId action previousAmountPaise previousTerms amountPaise terms expiresAt createdAt',
    ),
  ],
  acquisitionBid: [
    'id',
    fields('id campaignId bidderId sequence registrationOrder amountPaise source createdAt'),
  ],
  proxyBid: [
    'id',
    fields(
      'id campaignId bidderId maximumPaise incrementPaise registrationOrder active priorityAt createdAt updatedAt',
    ),
  ],
  startupDocument: [
    'id',
    fields(
      'id startupId uploaderId restrictedUserId name type visibility status allowAi storageKey contentHash byteSize processingToken errorCode createdAt updatedAt deletedAt',
    ),
  ],
};

export const identityFields = { id: true, name: true, email: true, googleSubject: true };
const userFields = [
  'ownerId',
  'founderId',
  'investorId',
  'candidateId',
  'buyerId',
  'proposerId',
  'actorId',
  'bidderId',
  'highestBidderId',
  'winnerId',
  'uploaderId',
  'restrictedUserId',
];
const inList = (ids) => ({ in: ids });
const ids = (rows) => rows.map(({ id }) => id);

export function readRows(db, model, where) {
  const [key, select] = tables[model];
  const orderBy =
    model === 'acquisitionOfferRevision'
      ? [{ [key]: 'asc' }, { revision: 'asc' }]
      : { [key]: 'asc' };
  return db[model].findMany({ where, select, orderBy });
}

export function readChunks(db, documentIds) {
  if (!documentIds.length) return [];
  return db.$queryRaw`
    SELECT id, document_id AS "documentId", page_number AS "pageNumber", chunk_index AS "chunkIndex",
           content, embedding_model AS "embeddingModel", embedding_dimension AS "embeddingDimension",
           embedding::text AS embedding
    FROM public.document_chunks
    WHERE document_id IN (${Prisma.join(documentIds.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY id
  `;
}

export async function readSelection(db, manifest) {
  const rows = {};
  rows.startup = await readRows(db, 'startup', { id: inList(manifest.startups) });
  rows.startupImage = await readRows(db, 'startupImage', { startupId: inList(ids(rows.startup)) });
  rows.campaign = await readRows(db, 'campaign', {
    id: inList(manifest.campaigns),
    startupId: inList(ids(rows.startup)),
  });
  rows.startupDocument = await readRows(db, 'startupDocument', {
    id: inList(manifest.documents),
    startupId: inList(ids(rows.startup)),
  });
  for (const [request, actual] of [
    [manifest.startups, rows.startup],
    [manifest.campaigns, rows.campaign],
    [manifest.documents, rows.startupDocument],
  ]) {
    if (request.length !== actual.length)
      throw new MigrationError('An allowlisted ID is missing or outside the selected startups.');
  }
  if (manifest.demoImportDate) {
    const expiration = new Date(manifest.demoImportDate);
    expiration.setUTCFullYear(expiration.getUTCFullYear() + 2);
    const demoIds = new Set(rows.startup.filter(({ isDemo }) => isDemo).map(({ id }) => id));
    rows.campaign = rows.campaign.map((campaign) => {
      if (!demoIds.has(campaign.startupId) || !['ACTIVE', 'SCHEDULED'].includes(campaign.status))
        return campaign;
      if (campaign.startsAt >= expiration)
        throw new MigrationError('The demo deadline precedes a scheduled start.');
      if (campaign.sellingMode === 'OPEN_MARKETPLACE')
        return { ...campaign, offersCloseAt: expiration };
      if (campaign.type !== 'ACQUISITION') return { ...campaign, endsAt: expiration };
      const auctionDurationMinutes = Math.ceil((expiration - campaign.startsAt) / 60_000);
      if (auctionDurationMinutes > 1_100_000)
        throw new MigrationError('The renewed demo auction exceeds the supported duration.');
      return { ...campaign, endsAt: expiration, auctionDurationMinutes };
    });
  }
  const campaignWhere = { campaignId: inList(ids(rows.campaign)) };
  for (const model of [
    'fundingCampaignDetails',
    'partnershipCampaignDetails',
    'acquisitionCampaignDetails',
    'fundingProposal',
    'partnershipProposal',
    'acquisitionOffer',
    'acquisitionBid',
    'proxyBid',
  ]) {
    rows[model] = await readRows(db, model, campaignWhere);
  }
  rows.proposalRevision = await readRows(db, 'proposalRevision', {
    OR: [
      { fundingProposalId: inList(ids(rows.fundingProposal)) },
      { partnershipProposalId: inList(ids(rows.partnershipProposal)) },
    ],
  });
  rows.acquisitionOfferRevision = await readRows(db, 'acquisitionOfferRevision', {
    offerId: inList(ids(rows.acquisitionOffer)),
  });
  rows.documentChunk = await readChunks(db, ids(rows.startupDocument));
  const references = new Map();
  for (const [model, records] of Object.entries(rows)) {
    for (const row of records) {
      for (const key of userFields.filter((name) => row[name])) {
        const roles = references.get(row[key]) ?? [];
        roles.push({ model, id: row[tables[model][0]], field: key });
        references.set(row[key], roles);
      }
    }
  }
  const users = await db.user.findMany({
    where: { id: inList([...references.keys()]) },
    select: identityFields,
    orderBy: { id: 'asc' },
  });
  if (users.length !== references.size)
    throw new MigrationError('A source relationship references a missing user.');
  return { rows, users, references };
}

export async function counts(db) {
  const result = { user: await db.user.count() };
  for (const model of [...Object.keys(tables), 'documentChunk'])
    result[model] = await db[model].count();
  return result;
}

export async function resolveUsers(db, { rows, users, references }, manifest) {
  const principals = [];
  const mapping = new Map();
  for (const source of users) {
    const nominated =
      manifest.demoFounder?.sourceId === source.id ? manifest.demoFounder.targetId : null;
    if (nominated) {
      const roles = references.get(source.id);
      const seed =
        source.googleSubject === 'local-marketplace-demo' && source.email.endsWith('.invalid');
      const demoOnly = rows.startup.every((row) => row.isDemo && row.ownerId === source.id);
      const founderRoles = roles.every(({ field }) =>
        ['ownerId', 'founderId', 'uploaderId'].includes(field),
      );
      const target = await db.user.findUnique({ where: { id: nominated }, select: identityFields });
      const verified = /^\d{10,}$/.test(target?.googleSubject ?? '');
      const existing =
        target && (await db.startup.count({ where: { ownerId: target.id, isDemo: false } }));
      const match = seed && demoOnly && founderRoles && verified && existing === 0;
      if (match) mapping.set(source.id, target.id);
      principals.push({
        sourceId: source.id,
        name: source.name,
        targetId: match ? target.id : null,
        targetName: target?.name ?? null,
        candidateIds: target ? [target.id] : [],
        method: match
          ? 'dedicated Google-linked demo founder nominated for approval'
          : 'unresolved dedicated demo founder',
        roles,
      });
      continue;
    }
    const manual = manifest.verifiedUsers[source.id];
    const googleSubject = /^\d{10,}$/.test(source.googleSubject ?? '')
      ? source.googleSubject
      : null;
    const matches = await db.user.findMany({
      where: {
        OR: [
          { id: { in: manual ? [manual] : [] } },
          { email: { equals: source.email, mode: 'insensitive' } },
          ...(googleSubject ? [{ googleSubject }] : []),
        ],
      },
      select: identityFields,
    });
    const google = googleSubject
      ? matches.find((user) => user.googleSubject === googleSubject)
      : null;
    const reviewed = manual ? matches.find((user) => user.id === manual) : null;
    const conflictingGoogle =
      reviewed &&
      /^\d{10,}$/.test(reviewed.googleSubject ?? '') &&
      googleSubject &&
      reviewed.googleSubject !== googleSubject;
    const sameEmail = reviewed && reviewed.email.toLowerCase() === source.email.toLowerCase();
    const match = manual
      ? !conflictingGoogle && (google ? google.id === manual && google : sameEmail && reviewed)
      : google;
    if (match) mapping.set(source.id, match.id);
    principals.push({
      sourceId: source.id,
      name: source.name,
      targetId: match?.id ?? null,
      method: match
        ? google
          ? 'verified Google subject'
          : 'operator-verified account with matching email'
        : 'unresolved',
      candidateIds: matches.map(({ id }) => id).sort(),
      roles: references.get(source.id),
    });
  }
  if (new Set(mapping.values()).size !== mapping.size) {
    throw new MigrationError(
      'Distinct source users cannot be assigned to the same production account.',
    );
  }
  return { principals, mapping };
}

export async function conflicts(db, rows) {
  const collisions = [];
  for (const [model, records] of Object.entries(rows)) {
    if (!records.length) continue;
    const [key = 'id'] = tables[model] ?? [];
    const existing = await db[model].findMany({
      where: { [key]: inList(records.map((row) => row[key])) },
      select: { [key]: true },
    });
    if (existing.length)
      collisions.push({ model, key, values: [...new Set(existing.map((row) => row[key]))].sort() });
  }
  for (const { name, id } of rows.startup) {
    const peers = await db.$queryRaw`
      SELECT id FROM public.startups
      WHERE lower(btrim(name)) = lower(btrim(${name})) AND id <> ${id}::uuid
      ORDER BY id
    `;
    if (peers.length) collisions.push({ model: 'startup', key: 'name', name, values: ids(peers) });
  }
  if (rows.startupImage.length) {
    const images = await db.startupImage.findMany({
      where: { publicId: inList(rows.startupImage.map(({ publicId }) => publicId)) },
      select: { id: true },
    });
    if (images.length)
      collisions.push({ model: 'startupImage', key: 'publicId', values: ids(images) });
  }
  if (rows.startupDocument.length) {
    const documents = await db.startupDocument.findMany({
      where: { storageKey: inList(rows.startupDocument.map(({ storageKey }) => storageKey)) },
      select: { id: true },
    });
    if (documents.length)
      collisions.push({ model: 'startupDocument', key: 'storageKey', values: ids(documents) });
  }
  return collisions;
}

export async function insertSelection(db, rows, mapping) {
  const bids = [...rows.acquisitionBid, ...rows.proxyBid];
  const sourcePriorities = [
    ...new Set(bids.map(({ registrationOrder }) => registrationOrder)),
  ].sort((left, right) => (left < right ? -1 : Number(left > right)));
  const priorities = new Map();
  for (const order of sourcePriorities) {
    const [next] =
      await db.$queryRaw`SELECT nextval('public.acquisition_bid_priority_seq') AS priority`;
    priorities.set(order, next.priority);
  }
  const inserted = {};
  for (const model of Object.keys(tables)) {
    inserted[model] = rows[model].map((row) => {
      const data = { ...row };
      for (const key of userFields) {
        if (row[key]) data[key] = mapping.get(row[key]);
      }
      if (row.registrationOrder !== undefined)
        data.registrationOrder = priorities.get(row.registrationOrder);
      return data;
    });
    const data = inserted[model].map((row) => {
      if (model === 'campaign' && row.acceptedOfferId)
        return { ...row, acceptedOfferId: null, status: 'CLOSED' };
      if (model === 'proposalRevision' && row.previousTerms === null)
        return { ...row, previousTerms: Prisma.DbNull };
      return row;
    });
    if (data.length) await db[model].createMany({ data });
  }
  // This completes the accepted-offer FK cycle only on campaigns inserted above.
  for (const row of inserted.campaign.filter(({ acceptedOfferId }) => acceptedOfferId)) {
    await db.campaign.update({
      where: { id: row.id },
      data: { acceptedOfferId: row.acceptedOfferId, status: row.status, updatedAt: row.updatedAt },
    });
  }
  for (const row of rows.documentChunk) {
    await db.$executeRaw`
      INSERT INTO public.document_chunks
        (id, document_id, page_number, chunk_index, content, embedding_model, embedding_dimension, embedding)
      VALUES
        (${row.id}::uuid, ${row.documentId}::uuid, ${row.pageNumber}, ${row.chunkIndex}, ${row.content},
         ${row.embeddingModel}, ${row.embeddingDimension}, ${row.embedding}::vector)
    `;
  }
  return { ...inserted, documentChunk: rows.documentChunk };
}

export const rowKey = (model, row) =>
  model === 'acquisitionOfferRevision'
    ? row.offerId + ':' + row.revision
    : row[tables[model]?.[0] ?? 'id'];
