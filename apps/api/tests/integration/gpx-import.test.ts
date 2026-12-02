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
const FIXTURE_GPX = readFileSync(
  join(__dirname, '../fixtures/sample.gpx'),
  'utf-8',
);
const CGEO_GPX = readFileSync(join(__dirname, '../fixtures/cgeo.gpx'), 'utf-8');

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

function makeMultipartBody(content: string, boundary: string): string {
  return [
    `--${boundary}`,
    'Content-Disposition: form-data; name="file"; filename="import.gpx"',
    'Content-Type: application/xml',
    '',
    content,
    `--${boundary}--`,
  ].join('\r\n');
}

// ── POST /collections/:id/import/gpx ─────────────────────────────────────────

describe('POST /collections/:id/import/gpx', () => {
  it('drops fields disabled by the collection template and reports them', async () => {
    const template = await app.inject({
      method: 'POST',
      url: '/templates',
      headers: { authorization: `Bearer ${userToken}` },
      payload: {
        name: 'No hints',
        gcCodeMode: 'optional',
        hintMode: 'disabled',
      },
    });
    const collection = await app.inject({
      method: 'POST',
      url: '/collections',
      headers: { authorization: `Bearer ${userToken}` },
      payload: { name: 'No hints', templateId: template.json().id },
    });
    const collectionId = collection.json().id as string;
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/gpx`,
      headers: {
        authorization: `Bearer ${userToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody(CGEO_GPX, boundary),
    });

    expect(res.statusCode).toBe(201);
    expect(res.json().ignoredFields).toContain('hint');
    const puzzles = await prisma.puzzle.findMany({ where: { collectionId } });
    expect(puzzles.every((p) => p.hint === null)).toBe(true);
  });

  it('imports puzzles from a valid GPX file and returns 201', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/gpx`,
      headers: {
        authorization: `Bearer ${userToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody(FIXTURE_GPX, boundary),
    });

    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      created: 2,
      updated: 0,
      skippedWaypoints: 1,
      ignoredFields: [],
    });

    const puzzles = await prisma.puzzle.findMany({
      where: { collectionId },
      orderBy: { sortOrder: 'asc' },
    });
    expect(puzzles).toHaveLength(2);
    // No groundspeak:name in this fixture: the waypoint name is the title
    expect(puzzles[0].title).toBe('GC12345');
    expect(puzzles[0].gcCode).toBe('GC12345');
    expect(puzzles[0]).toMatchObject({ lat: 48.850293, lon: 2.349241 });
    expect(puzzles[0].difficulty).toBe(2);
    expect(puzzles[0].terrain).toBe(1.5);
    // The hint comes from encoded_hints, not from the listing summary
    expect(puzzles[0].hint).toBeNull();
    expect(puzzles[0].sortOrder).toBe(0);
  });

  it('imports a c:geo export with corrected positions as validated finals, then refreshes on re-import', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/collections',
      headers: { authorization: `Bearer ${userToken}` },
      payload: { name: 'c:geo', templateId: 'system-template-geocaching' },
    });
    const collectionId = res.json().id as string;
    const boundary = 'testboundary';
    const upload = () =>
      app.inject({
        method: 'POST',
        url: `/collections/${collectionId}/import/gpx`,
        headers: {
          authorization: `Bearer ${userToken}`,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        payload: makeMultipartBody(CGEO_GPX, boundary),
      });

    const first = await upload();
    expect(first.statusCode).toBe(201);
    expect(first.json()).toMatchObject({
      created: 2,
      skippedWaypoints: 3,
      finalsSet: 2,
    });
    const corrected = await prisma.puzzle.findFirst({
      where: { collectionId, gcCode: 'GCTEST3' },
    });
    expect(corrected).toMatchObject({
      title: 'Corrected mystery',
      lat: 45.25,
      lon: 5.85,
      finalLat: 45.3,
      finalLon: 5.9,
      finalStatus: 'validated',
      hint: 'Magnetic',
    });

    await prisma.puzzle.update({
      where: { id: corrected!.id },
      data: { status: 'in_progress', title: 'Renamed locally' },
    });
    const second = await upload();
    // Only the puzzle renamed locally changes; the other one is left untouched
    expect(second.json()).toMatchObject({
      created: 0,
      updated: 1,
      unchanged: 1,
      finalsSet: 0,
      finalsSkipped: ['Corrected mystery', 'Corrected, original waypoint only'],
      blocking: false,
    });
    expect(
      second
        .json()
        .items.find((i: { title: string }) => i.title === 'Corrected mystery'),
    ).toMatchObject({
      action: 'update',
      changes: [
        { field: 'title', from: 'Renamed locally', to: 'Corrected mystery' },
      ],
      final: 'kept',
      problems: [{ code: 'FINALS_KEPT', blocking: false }],
    });
    const refreshed = await prisma.puzzle.findUnique({
      where: { id: corrected!.id },
    });
    expect(refreshed).toMatchObject({
      title: 'Corrected mystery',
      status: 'in_progress',
      finalStatus: 'validated',
    });
    expect(await prisma.puzzle.count({ where: { collectionId } })).toBe(2);
  });

  it('appends to existing puzzles with correct sortOrder', async () => {
    const collectionId = await createCollection(userToken);

    // Create one puzzle first
    await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { title: 'Existing Puzzle' },
    });

    const boundary = 'testboundary';
    await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/gpx`,
      headers: {
        authorization: `Bearer ${userToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody(FIXTURE_GPX, boundary),
    });

    const puzzles = await prisma.puzzle.findMany({
      where: { collectionId },
      orderBy: { sortOrder: 'asc' },
    });
    expect(puzzles).toHaveLength(3);
    expect(puzzles[0].title).toBe('Existing Puzzle');
    expect(puzzles[0].sortOrder).toBe(0);
    expect(puzzles[1].sortOrder).toBe(1);
  });

  it('analyzes without writing with dryRun=true, then imports exactly what was reported', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/collections',
      headers: { authorization: `Bearer ${userToken}` },
      payload: { name: 'Dry run', templateId: 'system-template-geocaching' },
    });
    const collectionId = res.json().id as string;
    const boundary = 'testboundary';
    const upload = (query = '') =>
      app.inject({
        method: 'POST',
        url: `/collections/${collectionId}/import/gpx${query}`,
        headers: {
          authorization: `Bearer ${userToken}`,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        payload: makeMultipartBody(CGEO_GPX, boundary),
      });

    const analysis = await upload('?dryRun=true');
    expect(analysis.statusCode).toBe(200);
    expect(analysis.json()).toMatchObject({
      created: 2,
      finalsSet: 2,
      blocking: false,
    });
    // The Adventure Lab is reported as skipped, not imported
    expect(
      analysis
        .json()
        .items.map((i: { title: string; action: string }) => [
          i.title,
          i.action,
        ]),
    ).toEqual([
      ['007 Adventure lab', 'skip'],
      ['Corrected mystery', 'create'],
      ['Corrected, original waypoint only', 'create'],
    ]);
    expect(analysis.json().items[0].problems[0]).toMatchObject({
      code: 'ADVENTURE_LAB',
      blocking: false,
    });
    expect(await prisma.puzzle.count({ where: { collectionId } })).toBe(0);

    const imported = await upload();
    expect(imported.statusCode).toBe(201);
    expect(imported.json().items).toEqual(analysis.json().items);
    expect(await prisma.puzzle.count({ where: { collectionId } })).toBe(2);
  });

  it('reports blocking problems on a dry run and refuses the import with 400', async () => {
    const template = await app.inject({
      method: 'POST',
      url: '/templates',
      headers: { authorization: `Bearer ${userToken}` },
      payload: {
        name: 'Hint required',
        gcCodeMode: 'optional',
        hintMode: 'required',
      },
    });
    const collection = await app.inject({
      method: 'POST',
      url: '/collections',
      headers: { authorization: `Bearer ${userToken}` },
      payload: { name: 'Hint required', templateId: template.json().id },
    });
    const collectionId = collection.json().id as string;
    const boundary = 'testboundary';
    const upload = (query = '') =>
      app.inject({
        method: 'POST',
        url: `/collections/${collectionId}/import/gpx${query}`,
        headers: {
          authorization: `Bearer ${userToken}`,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        payload: makeMultipartBody(CGEO_GPX, boundary),
      });

    const analysis = await upload('?dryRun=true');
    expect(analysis.statusCode).toBe(200);
    expect(analysis.json().blocking).toBe(true);
    const blocked = analysis
      .json()
      .items.filter((i: { action: string }) => i.action === 'skip');
    expect(blocked.map((i: { title: string }) => i.title)).toEqual([
      '007 Adventure lab',
      'Corrected, original waypoint only',
    ]);
    expect(blocked[1].problems[0]).toMatchObject({
      code: 'MISSING_REQUIRED',
      blocking: true,
    });

    const refused = await upload();
    expect(refused.statusCode).toBe(400);
    expect(refused.json().message).toMatch(
      /Missing fields required by the template/,
    );
    expect(await prisma.puzzle.count({ where: { collectionId } })).toBe(0);
  });

  it('returns 400 for invalid XML content', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/gpx`,
      headers: {
        authorization: `Bearer ${userToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody('not valid gpx <<<', boundary),
    });

    expect(res.statusCode).toBe(400);
  });

  it('returns 403 for a non-owner', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/gpx`,
      headers: {
        authorization: `Bearer ${otherToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody(FIXTURE_GPX, boundary),
    });

    expect(res.statusCode).toBe(403);
  });

  it('returns 400 for a non-XML MIME type', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';
    const body = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="file"; filename="import.txt"',
      'Content-Type: text/plain',
      '',
      'not xml content',
      `--${boundary}--`,
    ].join('\r\n');

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/gpx`,
      headers: {
        authorization: `Bearer ${userToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: body,
    });

    expect(res.statusCode).toBe(400);
    expect(res.json().message).toContain('GPX');
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const boundary = 'testboundary';

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/import/gpx`,
      headers: {
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: makeMultipartBody(FIXTURE_GPX, boundary),
    });

    expect(res.statusCode).toBe(401);
  });
});
