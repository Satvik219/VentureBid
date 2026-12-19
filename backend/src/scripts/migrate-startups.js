import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createDatabase } from '../config/infrastructure.js';
import {
  conflicts,
  counts,
  insertSelection,
  MigrationError,
  readChunks,
  readRows,
  readSelection,
  resolveUsers,
  rowKey,
  tables,
} from './startup-migration-data.js';

const repository = fileURLToPath(new URL('../../../', import.meta.url));
const uuid = z.uuid();
const idList = z
  .array(uuid)
  .max(200)
  .refine((items) => new Set(items).size === items.length);
const manifestSchema = z.strictObject({
  startups: idList.refine((items) => items.length > 0),
  campaigns: idList,
  documents: idList,
  verifiedUsers: z.record(uuid, uuid),
  demoFounder: z.strictObject({ sourceId: uuid, targetId: uuid }).optional(),
  demoImportDate: z.iso.datetime().optional(),
});
const transaction = { isolationLevel: 'RepeatableRead', timeout: 90_000 };
const scalar = (value) => (typeof value === 'bigint' ? value.toString() : value);
const canonical = (value) =>
  JSON.stringify(value, (_, item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      return Object.fromEntries(
        Object.keys(item)
          .sort()
          .map((key) => [key, item[key]]),
      );
    }
    return scalar(item);
  });
const hash = (value) => createHash('sha256').update(canonical(value)).digest('hex');
const show = (value) => console.log(JSON.stringify(value, (_, item) => scalar(item), 2));

function databaseIdentity(url, local) {
  const parsed = new URL(url);
  const project =
    parsed.hostname.match(/^db\.([a-z0-9]+)\.supabase\.co$/i)?.[1] ??
    (parsed.hostname.endsWith('.pooler.supabase.com')
      ? decodeURIComponent(parsed.username).match(/\.([a-z0-9]+)$/i)?.[1]
      : null);
  const database = decodeURIComponent(parsed.pathname.slice(1));
  if (project && database && (!parsed.port || parsed.port === '5432'))
    return hash(['supabase', project, database]);
  if (local && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname) && database) {
    return hash(['loopback', parsed.port || '5432', database]);
  }
  throw new MigrationError(
    'Use a Supabase direct or session-pooler URL, or a loopback URL for a local rehearsal.',
  );
}

async function readOnly(db, work) {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    return work(tx);
  }, transaction);
}

async function ledgerExists(db) {
  const [row] = await db.$queryRaw`
    SELECT to_regclass('venturebid_migration.startup_batches') IS NOT NULL AS present
  `;
  return row.present;
}

async function ledgerEntry(db, batch) {
  if (!(await ledgerExists(db))) return null;
  const [row] = await db.$queryRaw`
    SELECT target_id, inventory FROM venturebid_migration.startup_batches WHERE batch = ${batch}
  `;
  return row;
}

const inventory = (rows) =>
  Object.fromEntries(
    Object.entries(rows).map(([model, items]) => [
      model,
      Object.fromEntries(items.map((row) => [rowKey(model, row), hash(row)])),
    ]),
  );

function mediaSummary(image) {
  const secureUrl = image.secureUrl ? URL.parse(image.secureUrl) : null;
  return {
    id: image.id,
    startupId: image.startupId,
    kind: image.kind,
    publicId: image.publicId,
    delivery:
      secureUrl?.hostname === 'res.cloudinary.com'
        ? 'Cloudinary stored URL'
        : image.publicId.startsWith('demo-local/')
          ? 'bundled demo fallback'
          : 'Cloudinary URL derived by app',
  };
}

async function mediaStatus(images) {
  return Promise.all(
    images.map(async (image) => {
      const info = mediaSummary(image);
      const url = image.secureUrl ? URL.parse(image.secureUrl) : null;
      if (
        url?.protocol !== 'https:' ||
        url.hostname !== 'res.cloudinary.com' ||
        url.username ||
        url.password
      ) {
        return { ...info, verified: false };
      }
      try {
        const result = await fetch(url, {
          method: 'HEAD',
          redirect: 'error',
          signal: AbortSignal.timeout(10_000),
        });
        return {
          ...info,
          verified: result.ok && Boolean(result.headers.get('content-type')?.startsWith('image/')),
          http: result.status,
        };
      } catch {
        return { ...info, verified: false };
      }
    }),
  );
}

async function audit(source, target, destination, manifest) {
  const { sourceCounts, selection } = await readOnly(source, async (tx) => ({
    sourceCounts: await counts(tx),
    selection: await readSelection(tx, manifest),
  }));
  const inspection = await readOnly(target, async (tx) => ({
    targetCounts: await counts(tx),
    owners: await resolveUsers(tx, selection, manifest),
    collisions: await conflicts(tx, selection.rows),
  }));
  const { rows } = selection;
  const blockers = rows.startupDocument
    .filter((row) => row.deletedAt || row.processingToken || row.status === 'PROCESSING')
    .map(({ id }) => ({ documentId: id, reason: 'Deleted or in-flight document' }));
  const names = new Set();
  for (const { id, name } of rows.startup) {
    const normalized = name.trim().toLowerCase();
    if (names.has(normalized))
      blockers.push({ startupId: id, reason: 'Duplicate name in the selected source records' });
    names.add(normalized);
  }
  const principals = inspection.owners.principals;
  const approval = hash({
    destination,
    manifest,
    rows,
    owners: principals.map(({ sourceId, targetId }) => [sourceId, targetId]),
  });
  return { selection, inspection, blockers, approval, sourceCounts };
}

function review(auditResult) {
  const { rows } = auditResult.selection;
  const { sourceCounts, approval, blockers, inspection } = auditResult;
  show({
    approval,
    sourceCounts,
    productionCounts: inspection.targetCounts,
    selected: Object.fromEntries(
      Object.entries(rows).map(([model, items]) => [model, items.map((row) => rowKey(model, row))]),
    ),
    startups: rows.startup.map(({ id, name, isDemo, status, visibility, ownerId }) => ({
      id,
      name,
      isDemo,
      status,
      visibility,
      ownerId,
    })),
    campaigns: rows.campaign.map(
      ({ id, startupId, title, type, status, sellingMode, endsAt, offersCloseAt }) => ({
        id,
        startupId,
        title,
        type,
        status,
        sellingMode,
        endsAt,
        offersCloseAt,
      }),
    ),
    documents: rows.startupDocument.map(({ id, startupId, name, status, visibility }) => ({
      id,
      startupId,
      name,
      status,
      visibility,
    })),
    images: rows.startupImage.map(mediaSummary),
    publicVisibility: 'The deployed production API hides isDemo records.',
    accountMappings: inspection.owners.principals,
    idAndUniqueKeyConflicts: inspection.collisions,
    blockers,
  });
}

async function checksum(path) {
  const digest = createHash('sha256');
  for await (const chunk of createReadStream(path)) digest.update(chunk);
  return digest.digest('hex');
}

function runTool(program, args, env = process.env) {
  return new Promise((resolveRun, reject) => {
    const child = spawn(program, args, { env, stdio: 'ignore', windowsHide: true });
    child.once('error', () =>
      reject(
        new MigrationError(
          'Backup tool could not launch. Install matching PostgreSQL client tools.',
        ),
      ),
    );
    child.once('close', (code) => {
      if (code === 0) resolveRun();
      else
        reject(
          new MigrationError(
            'A backup tool failed. Check tool versions and backup permissions without printing passwords.',
          ),
        );
    });
  });
}

async function backup(url, destination, dockerBackup, local) {
  const folder = await mkdtemp(join(tmpdir(), 'venturebid-prod-backup-'));
  const root = await realpath(repository);
  const pathInRepo = relative(root, await realpath(folder));
  if (!isAbsolute(pathInRepo) && !pathInRepo.startsWith('..'))
    throw new MigrationError('Backup storage must be outside the repository.');
  const dump = join(folder, 'production-public.dump');
  const receipt = join(folder, 'receipt.json');
  const endpoint = new URL(url);
  const env = {
    ...process.env,
    PGHOST: endpoint.hostname.replace(/^\[|\]$/g, ''),
    PGPORT: endpoint.port || '5432',
    PGDATABASE: decodeURIComponent(endpoint.pathname.slice(1)),
    PGUSER: decodeURIComponent(endpoint.username),
    PGPASSWORD: decodeURIComponent(endpoint.password),
    PGSSLMODE:
      endpoint.searchParams.get('sslmode') ||
      (endpoint.hostname.endsWith('supabase.co') || endpoint.hostname.endsWith('supabase.com')
        ? 'require'
        : 'prefer'),
    ...(endpoint.searchParams.has('sslrootcert')
      ? { PGSSLROOTCERT: endpoint.searchParams.get('sslrootcert') }
      : {}),
  };
  const argumentsFor = (path) => [
    '--format=custom',
    '--schema=public',
    '--no-password',
    '--file',
    path,
  ];
  if (dockerBackup) {
    if (env.PGSSLROOTCERT && endpoint.searchParams.has('sslrootcert')) {
      throw new MigrationError(
        'Use native PostgreSQL tools when the connection specifies a local SSL certificate file.',
      );
    }
    if (local) env.PGHOST = 'host.docker.internal';
    const mounted = '/backup/production-public.dump';
    const runner = ['run', '--rm', '--mount', 'type=bind,source=' + folder + ',target=/backup'];
    const forward = ['PGHOST', 'PGPORT', 'PGDATABASE', 'PGUSER', 'PGPASSWORD', 'PGSSLMODE'].flatMap(
      (name) => ['--env', name],
    );
    await runTool(
      'docker',
      [...runner, ...forward, 'postgres:17', 'pg_dump', ...argumentsFor(mounted)],
      env,
    );
    await runTool('docker', [...runner, 'postgres:17', 'pg_restore', '--list', mounted]);
  } else {
    await runTool(process.env.MIGRATION_PG_DUMP || 'pg_dump', argumentsFor(dump), env);
    await runTool(process.env.MIGRATION_PG_RESTORE || 'pg_restore', ['--list', dump]);
  }
  await writeFile(
    receipt,
    canonical({ destination, sha256: await checksum(dump), created: new Date().toISOString() }),
    {
      mode: 0o600,
      flag: 'wx',
    },
  );
  show({ backup: dump, receipt });
}

async function checkBackup(file, destination) {
  if (!file) throw new MigrationError('Apply requires a verified production backup receipt.');
  const receipt = JSON.parse(await readFile(file, 'utf8'));
  const age = Date.now() - Date.parse(receipt.created);
  if (
    !(age >= 0 && age < 24 * 60 * 60 * 1000) ||
    receipt.destination !== destination ||
    receipt.sha256 !== (await checksum(join(dirname(file), 'production-public.dump')))
  ) {
    throw new MigrationError('The production backup is stale, modified or for another database.');
  }
  return receipt.sha256;
}

async function verify(db, entry) {
  const actual = {};
  for (const [model, [key]] of Object.entries(tables)) {
    const ids = Object.keys(entry.inventory[model]);
    actual[model] = await readRows(db, model, {
      [key]: {
        in: ids.map((id) => (model === 'acquisitionOfferRevision' ? id.split(':')[0] : id)),
      },
    });
  }
  actual.documentChunk = await readChunks(db, Object.keys(entry.inventory.startupDocument));
  const observed = inventory(actual);
  return {
    differences: Object.keys(observed).filter(
      (model) => hash(observed[model]) !== hash(entry.inventory[model]),
    ),
    startups: actual.startup.map(({ id, name, isDemo }) => ({ id, name, isDemo })),
    images: actual.startupImage,
  };
}

async function apply(target, prepared, destination, approval, backupDigest) {
  const { rows } = prepared.selection;
  return target.$transaction(
    async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`;
      await tx.$executeRaw`LOCK TABLE public.startups IN SHARE ROW EXCLUSIVE MODE`;
      const prior = await ledgerEntry(tx, approval);
      if (prior) return { prior, alreadyCommitted: true };
      const { principals, mapping } = await resolveUsers(tx, prepared.selection, prepared.manifest);
      if (
        hash(principals) !== hash(prepared.inspection.owners.principals) ||
        principals.some((user) => !user.targetId) ||
        (await conflicts(tx, rows)).length ||
        prepared.blockers.length
      ) {
        throw new MigrationError(
          'Missing account mapping, stale mapping, conflicting records or blocked documents. No records were written.',
        );
      }
      await tx.$executeRaw`CREATE SCHEMA IF NOT EXISTS venturebid_migration`;
      await tx.$executeRaw`
      CREATE TABLE IF NOT EXISTS venturebid_migration.startup_batches (
        batch text PRIMARY KEY, target_id text NOT NULL, backup_sha256 text NOT NULL,
        inventory jsonb NOT NULL, committed_at timestamptz NOT NULL DEFAULT clock_timestamp()
      )
    `;
      const inserted = await insertSelection(tx, rows, mapping);
      await tx.$executeRaw`SET CONSTRAINTS ALL IMMEDIATE`;
      const entry = { target_id: destination, inventory: inventory(inserted) };
      const result = await verify(tx, entry);
      if (result.differences.length)
        throw new MigrationError('Read-back differs for ' + result.differences.join(', '));
      await tx.$executeRaw`
      INSERT INTO venturebid_migration.startup_batches (batch, target_id, backup_sha256, inventory)
      VALUES (${approval}, ${destination}, ${backupDigest}, ${canonical(entry.inventory)}::jsonb)
    `;
      return { prior: entry, alreadyCommitted: false };
    },
    { timeout: 90_000 },
  );
}

async function verifyCommitted(target, destination, batch, alreadyCommitted) {
  const result = await readOnly(target, async (tx) => {
    const entry = await ledgerEntry(tx, batch);
    if (!entry || entry.target_id !== destination)
      throw new MigrationError('This target lacks the approved migration ledger entry.');
    return verify(tx, entry);
  });
  const images = await mediaStatus(result.images);
  show({
    committedBatch: batch,
    alreadyCommitted,
    startups: result.startups,
    differences: result.differences,
    images,
  });
  if (result.differences.length) process.exitCode = 1;
}

async function main() {
  const {
    positionals: [mode],
    values,
  } = parseArgs({
    allowPositionals: true,
    options: {
      manifest: { type: 'string' },
      receipt: { type: 'string' },
      approval: { type: 'string' },
      'target-env-file': { type: 'string' },
      'target-key': { type: 'string' },
      'docker-backup': { type: 'boolean' },
      'local-fixture': { type: 'boolean' },
    },
  });
  if (!['inventory', 'plan', 'backup', 'apply', 'verify'].includes(mode)) {
    throw new MigrationError('Choose inventory, plan, backup, apply or verify.');
  }
  const localSettings = parseEnv(
    await readFile(resolve(repository, 'backend/.env'), 'utf8').catch(() => ''),
  );
  const sourceUrl =
    process.env.MIGRATION_SOURCE_DATABASE_URL ||
    localSettings.DIRECT_DATABASE_URL ||
    localSettings.DATABASE_URL;
  const targetUrl = values['target-env-file']
    ? parseEnv(await readFile(values['target-env-file'], 'utf8'))[
        values['target-key'] || 'PRODUCTION_DATABASE_URL'
      ]
    : process.env.PRODUCTION_DATABASE_URL || localSettings.PRODUCTION_DATABASE_URL;
  const local = values['local-fixture'];
  if (!sourceUrl) throw new MigrationError('The development database connection is missing.');
  if (mode !== 'inventory' && !targetUrl)
    throw new MigrationError('PRODUCTION_DATABASE_URL is missing.');
  if (
    local &&
    [sourceUrl, targetUrl]
      .filter(Boolean)
      .some((url) => !['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname))
  )
    throw new MigrationError('Fixture mode accepts loopback connections only.');
  const origin = databaseIdentity(sourceUrl, local);
  const destination = targetUrl && databaseIdentity(targetUrl, local);
  if (origin === destination)
    throw new MigrationError(
      'The development and production connections identify the same database.',
    );
  const source = createDatabase(sourceUrl);
  const target = targetUrl ? createDatabase(targetUrl) : null;
  try {
    if (mode === 'inventory') {
      const [development, production] = await Promise.all([
        readOnly(source, counts),
        target && readOnly(target, counts),
      ]);
      show({ development, production, targetConfigured: Boolean(target) });
      return;
    }
    if (mode === 'backup')
      return await backup(targetUrl, destination, values['docker-backup'], local);
    if (['apply', 'verify'].includes(mode) && !/^[a-f0-9]{64}$/.test(values.approval ?? '')) {
      throw new MigrationError('Supply the exact approved plan fingerprint via --approval.');
    }
    if (mode === 'verify') return await verifyCommitted(target, destination, values.approval, true);
    const alreadyCommitted =
      mode === 'apply' && (await readOnly(target, (tx) => ledgerEntry(tx, values.approval)));
    if (alreadyCommitted) return await verifyCommitted(target, destination, values.approval, true);
    if (!values.manifest)
      throw new MigrationError('Supply an explicit JSON allowlist via --manifest.');
    const manifest = manifestSchema.parse(JSON.parse(await readFile(values.manifest, 'utf8')));
    const prepared = { ...(await audit(source, target, destination, manifest)), manifest };
    if (mode === 'plan') return review(prepared);
    if (prepared.approval !== values.approval)
      throw new MigrationError('The reviewed plan has changed. Generate and review a new plan.');
    const backupDigest = await checkBackup(values.receipt, destination);
    const result = await apply(target, prepared, destination, values.approval, backupDigest);
    await verifyCommitted(target, destination, values.approval, result.alreadyCommitted);
  } finally {
    await Promise.all([source.$disconnect(), target?.$disconnect()]);
  }
}

main().catch((error) => {
  // Provider and database errors can contain URLs or values. Emit only owned diagnostics.
  const message =
    error instanceof z.ZodError
      ? 'Invalid migration manifest.'
      : error instanceof MigrationError
        ? error.message
        : 'Migration command failed. Check database permissions, schema and local files.';
  console.error(message);
  process.exitCode = 1;
});
