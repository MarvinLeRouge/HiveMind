import bcrypt from 'bcryptjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createPrismaClient } from '../../src/lib/prisma-client.js';
import { buildApp } from '../../src/app.js';
import { NoopMailerService } from '../../src/services/mailer.service.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURE_CSV = readFileSync(
  join(__dirname, '../fixtures/sample.csv'),
  'utf-8',
);

const prisma = createPrismaClient();

let app: FastifyInstance;
let userToken: string;
let otherToken: string;
let systemTemplateId: string;

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeAll(async () => {
  app = await buildApp({ mailer: new NoopMailerService() });
  await app.ready();

  const bcryptHash = await bcrypt.hash('change_me_admin', 1);
  await prisma.user.update({
    where: { email: process.env['SEED_ADMIN_EMAIL'] ?? 'admin@HiveMind.local' },
    data: { passwordHash: bcryptHash },
  });

  const sysTemplate = await prisma.template.findFirst({
    // A fixed template: an unordered lookup returned Generic or Geocaching depending
    // on row order, and imports depend on the template field modes
    where: { id: 'system-template-geocaching' },
  });
  systemTemplateId = sysTemplate!.id;
});

afterAll(async () => {
  await app.close();
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.collection.deleteMany({});
  await prisma.template.deleteMany({ where: { isSystem: false } });
  await prisma.refreshToken.deleteMany();
  await prisma.verificationToken.deleteMany();
  await prisma.user.deleteMany({ where: { isAdmin: false } });

  userToken = await registerVerifyAndLogin('user1', 'user1@example.com');
  otherToken = await registerVerifyAndLogin('user2', 'user2@example.com');
});

// ── Helpers ───────────────────────────────────────────────────────────────────

async function registerVerifyAndLogin(
  username: string,
  email: string,
  password = 'Password123!',
): Promise<string> {
  const regRes = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { username, email, password },
  });
  await prisma.user.update({
    where: { id: regRes.json().user.id as string },
    data: { emailVerified: true },
  });
  const loginRes = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password },
  });
  return loginRes.json().accessToken as string;
}

async function createCollection(token: string) {
  const res = await app.inject({
    method: 'POST',
    url: '/collections',
    headers: { authorization: `Bearer ${token}` },
    payload: { name: 'Test Collection', templateId: systemTemplateId },
  });
  return res.json().id as string;
}

function makeMultipartBody(
  parts: { name: string; value: string; filename?: string }[],
  boundary: string,
): string {
  const body = parts
    .map((p) => {
      const disposition = p.filename
        ? `Content-Disposition: form-data; name="${p.name}"; filename="${p.filename}"\r\nContent-Type: text/plain`
        : `Content-Disposition: form-data; name="${p.name}"`;
      return `--${boundary}\r\n${disposition}\r\n\r\n${p.value}`;
    })
    .join('\r\n');
  return `${body}\r\n--${boundary}--\r\n`;
}

// ── POST /collections/:id/import/csv/preview ──────────────────────────────────

describe('POST /collections/:id/import/csv/preview', () => {
  it('returns columns and up to 3 sample rows', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/csv/preview`,
      headers: {
        authorization: `Bearer ${userToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody(
        [{ name: 'file', value: FIXTURE_CSV, filename: 'sample.csv' }],
        boundary,
      ),
    });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.columns).toEqual([
      'title',
      'gcCode',
      'difficulty',
      'terrain',
      'coords',
      'hint',
    ]);
    expect(body.rows).toHaveLength(3);
    expect(body.rows[0].title).toBe('Mystery Cache 1');
  });

  it('returns 403 for a non-owner', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/csv/preview`,
      headers: {
        authorization: `Bearer ${otherToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody(
        [{ name: 'file', value: FIXTURE_CSV, filename: 'sample.csv' }],
        boundary,
      ),
    });

    expect(res.statusCode).toBe(403);
  });

  it('returns 400 for a non-CSV MIME type', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';
    const body = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="data.pdf"',
      'Content-Type: application/pdf',
      '',
      'not csv content',
      `--${boundary}--`,
    ].join('\r\n');

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/csv/preview`,
      headers: {
        authorization: `Bearer ${userToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('CSV');
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/csv/preview`,
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: makeMultipartBody(
        [{ name: 'file', value: FIXTURE_CSV, filename: 'sample.csv' }],
        boundary,
      ),
    });

    expect(res.statusCode).toBe(401);
  });
});

// ── POST /collections/:id/import/csv ──────────────────────────────────────────

describe('POST /collections/:id/import/csv', () => {
  const IDENTITY_MAPPING = JSON.stringify({
    title: 'title',
    gcCode: 'gcCode',
    difficulty: 'difficulty',
    terrain: 'terrain',
    coords: 'coords',
    hint: 'hint',
  });

  function postCsv(
    collectionId: string,
    mapping: string,
    { csv = FIXTURE_CSV, query = '', token = userToken } = {},
  ) {
    const boundary = 'testboundary';
    return app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/csv${query}`,
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody(
        [
          { name: 'file', value: csv, filename: 'sample.csv' },
          { name: 'mapping', value: mapping },
        ],
        boundary,
      ),
    });
  }

  it('imports puzzles from a valid CSV and returns 201 with the report', async () => {
    const collectionId = await createCollection(userToken);

    const res = await postCsv(collectionId, IDENTITY_MAPPING);

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      created: 3,
      updated: 0,
      blocking: false,
    });
    expect(res.json().items).toHaveLength(3);

    const puzzles = await prisma.puzzle.findMany({
      where: { collectionId },
      orderBy: { sortOrder: 'asc' },
    });
    expect(puzzles).toHaveLength(3);
    expect(puzzles[0].title).toBe('Mystery Cache 1');
    expect(puzzles[0].gcCode).toBe('GC12345');
    expect(puzzles[0].difficulty).toBe(2);
    expect(puzzles[0].terrain).toBe(1.5);
    expect(puzzles[0]).toMatchObject({ lat: 48.850293, lon: 2.349241 });
    expect(puzzles[0].hint).toBe('Under the bridge');
    expect(puzzles[2].title).toBe('Plain Puzzle');
    expect(puzzles[2].gcCode).toBeNull();
  });

  it('analyzes with dryRun=true (200) without writing anything', async () => {
    const collectionId = await createCollection(userToken);

    const res = await postCsv(collectionId, IDENTITY_MAPPING, {
      query: '?dryRun=true',
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().items.map((i: { action: string }) => i.action)).toEqual([
      'create',
      'create',
      'create',
    ]);
    expect(await prisma.puzzle.count({ where: { collectionId } })).toBe(0);
  });

  it('updates the puzzles of a second import instead of duplicating them', async () => {
    const collectionId = await createCollection(userToken);
    await postCsv(collectionId, IDENTITY_MAPPING);

    const csv = `title,gcCode,difficulty,hint
Mystery Cache 1,gc12345,4,
Plain Puzzle,,,New hint`;
    const res = await postCsv(
      collectionId,
      JSON.stringify({
        title: 'title',
        gcCode: 'gcCode',
        difficulty: 'difficulty',
        hint: 'hint',
      }),
      { csv },
    );

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ created: 0, updated: 2 });
    const puzzles = await prisma.puzzle.findMany({
      where: { collectionId },
      orderBy: { sortOrder: 'asc' },
    });
    expect(puzzles).toHaveLength(3);
    // The empty hint cell keeps the stored hint
    expect(puzzles[0]).toMatchObject({
      difficulty: 4,
      hint: 'Under the bridge',
    });
    expect(puzzles[2].hint).toBe('New hint');
  });

  it('never matches a puzzle of another collection', async () => {
    const other = await createCollection(otherToken);
    await postCsv(other, IDENTITY_MAPPING, { token: otherToken });
    const collectionId = await createCollection(userToken);

    const res = await postCsv(collectionId, IDENTITY_MAPPING, {
      csv: `title,gcCode,difficulty,terrain,coords,hint
Changed,GC12345,5,5,48.85 2.35,changed
Plain Puzzle,,,,,changed`,
    });

    expect(res.json()).toMatchObject({ created: 2, updated: 0 });
    const untouched = await prisma.puzzle.findMany({
      where: { collectionId: other },
      orderBy: { sortOrder: 'asc' },
    });
    expect(untouched[0]).toMatchObject({
      title: 'Mystery Cache 1',
      difficulty: 2,
      hint: 'Under the bridge',
    });
    expect(untouched[2]!.hint).toBeNull();
  });

  it('returns 400 when the mapping targets an unknown field', async () => {
    const collectionId = await createCollection(userToken);

    const res = await postCsv(
      collectionId,
      JSON.stringify({ title: 'title', hint: 'notAField' }),
    );

    expect(res.statusCode).toBe(400);
    expect(await prisma.puzzle.count({ where: { collectionId } })).toBe(0);
  });

  it('returns 400 when the mapping names a column absent from the file', async () => {
    const collectionId = await createCollection(userToken);

    const res = await postCsv(
      collectionId,
      JSON.stringify({ title: 'title', missing: 'hint' }),
    );

    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('missing');
  });

  it('returns 400 for a mapping that is not valid JSON', async () => {
    const collectionId = await createCollection(userToken);

    const res = await postCsv(collectionId, '{nope');

    expect(res.statusCode).toBe(400);
  });

  it('returns 400 when mapping has no title field', async () => {
    const collectionId = await createCollection(userToken);

    const res = await postCsv(
      collectionId,
      JSON.stringify({ gcCode: 'gcCode' }),
    );

    expect(res.statusCode).toBe(400);
  });

  it('returns 400 when a blocking problem refuses the import', async () => {
    const collectionId = await createCollection(userToken);

    const res = await postCsv(
      collectionId,
      JSON.stringify({ title: 'title', gcCode: 'gcCode' }),
      { csv: 'title,gcCode\nNo position,GC999' },
    );

    expect(res.statusCode).toBe(400);
    expect(await prisma.puzzle.count({ where: { collectionId } })).toBe(0);
  });

  it('returns 403 for a non-owner', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/csv`,
      headers: {
        authorization: `Bearer ${otherToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody(
        [
          { name: 'file', value: FIXTURE_CSV, filename: 'sample.csv' },
          { name: 'mapping', value: IDENTITY_MAPPING },
        ],
        boundary,
      ),
    });

    expect(res.statusCode).toBe(403);
  });

  it('returns 400 for a non-CSV MIME type', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';
    const body = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="data.pdf"',
      'Content-Type: application/pdf',
      '',
      'not csv content',
      `--${boundary}--`,
    ].join('\r\n');

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/csv`,
      headers: {
        authorization: `Bearer ${userToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('CSV');
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/csv`,
      headers: { 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: makeMultipartBody(
        [
          { name: 'file', value: FIXTURE_CSV, filename: 'sample.csv' },
          { name: 'mapping', value: IDENTITY_MAPPING },
        ],
        boundary,
      ),
    });

    expect(res.statusCode).toBe(401);
  });
});
