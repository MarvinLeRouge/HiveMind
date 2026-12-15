import bcrypt from 'bcryptjs';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { FastifyInstance } from 'fastify';
import { createPrismaClient } from '../../src/lib/prisma-client.js';
import { buildApp } from '../../src/app.js';
import { NoopMailerService } from '../../src/services/mailer.service.js';
import { GeocodingWorker } from '../../src/services/geocoding-worker.js';
import { PuzzleRepository } from '../../src/repositories/puzzle.repository.js';
import type { NominatimClient } from '../../src/lib/nominatim.js';

const prisma = createPrismaClient();

let app: FastifyInstance;
let userToken: string;
let otherToken: string;
let userId: string;
let otherUserId: string;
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
  await prisma.verificationToken.deleteMany();
  await prisma.user.deleteMany({ where: { isAdmin: false } });

  ({ token: userToken, userId } = await registerVerifyAndLogin(
    'user1',
    'user1@example.com',
  ));
  ({ token: otherToken, userId: otherUserId } = await registerVerifyAndLogin(
    'user2',
    'user2@example.com',
  ));
});

// ── Helpers ───────────────────────────────────────────────────────────────────

async function registerVerifyAndLogin(
  username: string,
  email: string,
  password = 'Password123!',
): Promise<{ token: string; userId: string }> {
  const regRes = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: { username, email, password },
  });
  const userId = regRes.json().user.id as string;
  await prisma.user.update({
    where: { id: userId },
    data: { emailVerified: true },
  });
  const loginRes = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, password },
  });
  return { token: loginRes.json().accessToken as string, userId };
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

async function createPuzzle(
  token: string,
  collectionId: string,
  title = 'My Puzzle',
) {
  const res = await app.inject({
    method: 'POST',
    url: `/collections/${collectionId}/puzzles`,
    headers: { authorization: `Bearer ${token}` },
    payload: { title },
  });
  return res;
}

// ── POST /collections/:id/puzzles ─────────────────────────────────────────────

describe('POST /collections/:id/puzzles', () => {
  it('creates a puzzle and returns 201', async () => {
    const collectionId = await createCollection(userToken);
    const res = await createPuzzle(userToken, collectionId);

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.title).toBe('My Puzzle');
    expect(body.status).toBe('open');
    expect(body.sortOrder).toBe(0);
  });

  it('stores coordinates text as lat/lon and returns them', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/collections',
      headers: { authorization: `Bearer ${userToken}` },
      payload: {
        name: 'Geo Collection',
        templateId: 'system-template-geocaching',
      },
    });
    const collectionId = res.json().id;

    const created = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { title: 'Cache', coords: 'N 48° 51.500 E 002° 21.000' },
    });
    expect(created.statusCode).toBe(201);
    expect(created.json()).toMatchObject({ lat: 48.858333, lon: 2.35 });
    expect(created.json()).not.toHaveProperty('coords');

    const cleared = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/${created.json().id}`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { coords: null },
    });
    expect(cleared.json()).toMatchObject({ lat: null, lon: null });
  });

  it('returns 400 for invalid coordinates', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { title: 'Cache', coords: 'near the bridge' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().message).toMatch(/Invalid coordinates/);
  });

  it('accepts ratings by steps of 0.5 and returns 400 otherwise', async () => {
    const collectionId = await createCollection(userToken);
    const post = (difficulty: number) =>
      app.inject({
        method: 'POST',
        url: `/collections/${collectionId}/puzzles`,
        headers: { authorization: `Bearer ${userToken}` },
        payload: { title: `Cache ${difficulty}`, difficulty, terrain: 1.5 },
      });

    const ok = await post(2.5);
    expect(ok.statusCode).toBe(201);
    expect(ok.json()).toMatchObject({ difficulty: 2.5, terrain: 1.5 });
    expect((await post(2.3)).statusCode).toBe(400);
  });

  it('auto-increments sortOrder for subsequent puzzles', async () => {
    const collectionId = await createCollection(userToken);
    await createPuzzle(userToken, collectionId, 'Puzzle A');
    const res = await createPuzzle(userToken, collectionId, 'Puzzle B');

    expect(res.json().sortOrder).toBe(1);
  });

  it('returns 403 for a non-owner (unauthenticated member)', async () => {
    const collectionId = await createCollection(userToken);
    const res = await createPuzzle(otherToken, collectionId);
    expect(res.statusCode).toBe(403);
  });

  it('returns 400 for missing title', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: {},
    });
    expect(res.statusCode).toBe(400);
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles`,
      payload: { title: 'x' },
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── GET /collections/:id/puzzles ──────────────────────────────────────────────

describe('GET /collections/:id/puzzles', () => {
  it('returns the list of puzzles for a member', async () => {
    const collectionId = await createCollection(userToken);
    await createPuzzle(userToken, collectionId, 'P1');
    await createPuzzle(userToken, collectionId, 'P2');

    const res = await app.inject({
      method: 'GET',
      url: `/collections/${collectionId}/puzzles`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveLength(2);
  });

  it('returns 403 for a non-member', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'GET',
      url: `/collections/${collectionId}/puzzles`,
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'GET',
      url: `/collections/${collectionId}/puzzles`,
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── GET /collections/:id/puzzles/:pid ─────────────────────────────────────────

describe('GET /collections/:id/puzzles/:pid', () => {
  it('returns the puzzle for a member', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'GET',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().id).toBe(puzzleId);
  });

  it('returns 404 for an unknown puzzle', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'GET',
      url: `/collections/${collectionId}/puzzles/00000000-0000-0000-0000-000000000000`,
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'GET',
      url: `/collections/${collectionId}/puzzles/00000000-0000-0000-0000-000000000000`,
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── PATCH /collections/:id/puzzles/:pid ───────────────────────────────────────

describe('PATCH /collections/:id/puzzles/:pid', () => {
  it('updates a puzzle and returns 200', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { title: 'Updated Title' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().title).toBe('Updated Title');
  });

  it('allows a valid forward status transition', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { status: 'in_progress' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('in_progress');
  });

  it('returns 422 for an invalid status transition', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { status: 'verified' },
    });

    expect(res.statusCode).toBe(422);
  });

  it('returns 400 for a rating not on a 0.5 step', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { terrain: 4.2 },
    });

    expect(res.statusCode).toBe(400);
  });

  it('keeps an off-step rating stored before the 0.5 rule when another field is edited', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;
    await prisma.puzzle.update({
      where: { id: puzzleId },
      data: { difficulty: 2.3 },
    });

    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { title: 'Renamed' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ title: 'Renamed', difficulty: 2.3 });
  });

  it('returns 400 for an empty body', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: {},
    });

    expect(res.statusCode).toBe(400);
  });

  it('returns 403 for a non-member', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${otherToken}` },
      payload: { title: 'x' },
    });

    expect(res.statusCode).toBe(403);
  });

  it('returns 404 for an unknown puzzle', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/00000000-0000-0000-0000-000000000000`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { title: 'x' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/00000000-0000-0000-0000-000000000000`,
      payload: { title: 'x' },
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── DELETE /collections/:id/puzzles/:pid ──────────────────────────────────────

describe('DELETE /collections/:id/puzzles/:pid', () => {
  it('deletes a puzzle and returns 204', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'DELETE',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    expect(res.statusCode).toBe(204);

    const puzzle = await prisma.puzzle.findUnique({ where: { id: puzzleId } });
    expect(puzzle).toBeNull();
  });

  it('returns 403 for a non-owner', async () => {
    const collectionId = await createCollection(userToken);
    // Add user2 as member
    await prisma.collectionMember.create({
      data: { collectionId, userId: otherUserId, role: 'member' },
    });
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'DELETE',
      url: `/collections/${collectionId}/puzzles/${puzzleId}`,
      headers: { authorization: `Bearer ${otherToken}` },
    });

    expect(res.statusCode).toBe(403);
  });

  it('returns 404 for an unknown puzzle', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'DELETE',
      url: `/collections/${collectionId}/puzzles/00000000-0000-0000-0000-000000000000`,
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(res.statusCode).toBe(404);
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'DELETE',
      url: `/collections/${collectionId}/puzzles/00000000-0000-0000-0000-000000000000`,
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── PATCH /collections/:id/puzzles/reorder ────────────────────────────────────

describe('PATCH /collections/:id/puzzles/reorder', () => {
  it('reorders puzzles and returns 204', async () => {
    const collectionId = await createCollection(userToken);
    const p1 = (await createPuzzle(userToken, collectionId, 'P1')).json()
      .id as string;
    const p2 = (await createPuzzle(userToken, collectionId, 'P2')).json()
      .id as string;

    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/reorder`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: {
        puzzles: [
          { id: p1, sortOrder: 10 },
          { id: p2, sortOrder: 5 },
        ],
      },
    });

    expect(res.statusCode).toBe(204);

    const puzzles = await prisma.puzzle.findMany({
      where: { collectionId },
      orderBy: { sortOrder: 'asc' },
    });
    expect(puzzles[0].id).toBe(p2);
    expect(puzzles[1].id).toBe(p1);
  });

  it('returns 403 for a non-owner', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/reorder`,
      headers: { authorization: `Bearer ${otherToken}` },
      payload: {
        puzzles: [{ id: '00000000-0000-0000-0000-000000000000', sortOrder: 0 }],
      },
    });
    expect(res.statusCode).toBe(403);
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const res = await app.inject({
      method: 'PATCH',
      url: `/collections/${collectionId}/puzzles/reorder`,
      payload: {
        puzzles: [{ id: '00000000-0000-0000-0000-000000000000', sortOrder: 0 }],
      },
    });
    expect(res.statusCode).toBe(401);
  });
});

// ── POST /collections/:id/puzzles/:pid/claim ──────────────────────────────────

describe('POST /collections/:id/puzzles/:pid/claim', () => {
  it('adds the user to workers and returns 204', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    expect(res.statusCode).toBe(204);

    const worker = await prisma.puzzleWorker.findUnique({
      where: { puzzleId_userId: { puzzleId, userId } },
    });
    expect(worker).not.toBeNull();
  });

  it('is idempotent when called twice by the same user', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    expect(res.statusCode).toBe(204);
    const count = await prisma.puzzleWorker.count({ where: { puzzleId } });
    expect(count).toBe(1);
  });

  it('allows multiple users to claim the same puzzle', async () => {
    const collectionId = await createCollection(userToken);
    await prisma.collectionMember.create({
      data: { collectionId, userId: otherUserId, role: 'member' },
    });
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${userToken}` },
    });
    await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${otherToken}` },
    });

    const count = await prisma.puzzleWorker.count({ where: { puzzleId } });
    expect(count).toBe(2);
  });

  it('returns 403 for a non-member', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${otherToken}` },
    });

    expect(res.statusCode).toBe(403);
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
    });

    expect(res.statusCode).toBe(401);
  });
});

// ── DELETE /collections/:id/puzzles/:pid/claim ────────────────────────────────

describe('DELETE /collections/:id/puzzles/:pid/claim', () => {
  it('removes the user from workers and returns 204', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    expect(res.statusCode).toBe(204);

    const worker = await prisma.puzzleWorker.findUnique({
      where: { puzzleId_userId: { puzzleId, userId } },
    });
    expect(worker).toBeNull();
  });

  it('any member can unclaim independently (non-exclusive)', async () => {
    const collectionId = await createCollection(userToken);
    await prisma.collectionMember.create({
      data: { collectionId, userId: otherUserId, role: 'member' },
    });
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    // user1 claims
    await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${userToken}` },
    });

    // user2 removes themselves (no-op — not in workers)
    const res = await app.inject({
      method: 'DELETE',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
      headers: { authorization: `Bearer ${otherToken}` },
    });

    expect(res.statusCode).toBe(204);
    // user1 is still a worker
    const count = await prisma.puzzleWorker.count({ where: { puzzleId } });
    expect(count).toBe(1);
  });

  it('returns 401 without token', async () => {
    const collectionId = await createCollection(userToken);
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;

    const res = await app.inject({
      method: 'DELETE',
      url: `/collections/${collectionId}/puzzles/${puzzleId}/claim`,
    });

    expect(res.statusCode).toBe(401);
  });
});

// ── Final coordinates ─────────────────────────────────────────────────────────

describe('final coordinates', () => {
  async function setup() {
    const res = await app.inject({
      method: 'POST',
      url: '/collections',
      headers: { authorization: `Bearer ${userToken}` },
      payload: { name: 'Finals', templateId: 'system-template-geocaching' },
    });
    const collectionId = res.json().id as string;
    await prisma.collectionMember.create({
      data: { collectionId, userId: otherUserId, role: 'member' },
    });
    const puzzleId = (await createPuzzle(userToken, collectionId)).json()
      .id as string;
    const url = `/collections/${collectionId}/puzzles/${puzzleId}/final`;
    return { collectionId, puzzleId, url };
  }

  const call = (
    method: 'POST' | 'PUT' | 'DELETE',
    url: string,
    token: string,
    payload?: object,
  ) =>
    app.inject({
      method,
      url,
      headers: { authorization: `Bearer ${token}` },
      ...(payload && { payload }),
    });

  it('runs the proposal, lock, validation flow', async () => {
    const { url } = await setup();

    const proposed = await call('POST', `${url}/proposal`, otherToken, {
      coords: '48.5, 2.5',
    });
    expect(proposed.statusCode).toBe(200);
    expect(proposed.json().final).toMatchObject({
      lat: 48.5,
      lon: 2.5,
      status: 'pending',
      proposedBy: { id: otherUserId },
    });

    const locked = await call('POST', `${url}/proposal`, userToken, {
      coords: '49, 3',
    });
    expect(locked.statusCode).toBe(409);
    expect(locked.json().message).toMatch(/pending owner validation/);

    const byMember = await call('POST', `${url}/validate`, otherToken);
    expect(byMember.statusCode).toBe(403);

    const validated = await call('POST', `${url}/validate`, userToken);
    expect(validated.statusCode).toBe(200);
    expect(validated.json().final).toMatchObject({
      status: 'validated',
      lat: 48.5,
    });
    expect(validated.json().final.validatedAt).toEqual(expect.any(String));
  });

  it('lets the owner reject a proposal so another member can propose', async () => {
    const { url } = await setup();
    await call('POST', `${url}/proposal`, otherToken, { coords: '48.5, 2.5' });

    const rejected = await call('DELETE', `${url}/proposal`, userToken);
    expect(rejected.statusCode).toBe(200);
    expect(rejected.json().final).toMatchObject({ status: 'none', lat: null });

    const again = await call('POST', `${url}/proposal`, otherToken, {
      coords: '49, 3',
    });
    expect(again.json().final.status).toBe('pending');
  });

  it('lets the owner set and clear final coordinates directly', async () => {
    const { url } = await setup();

    const set = await call('PUT', url, userToken, {
      coords: 'N 48° 51.500 E 002° 21.000',
    });
    expect(set.json().final).toMatchObject({
      status: 'validated',
      lat: 48.858333,
    });

    const byMember = await call('PUT', url, otherToken, { coords: '49, 3' });
    expect(byMember.statusCode).toBe(403);

    const cleared = await call('PUT', url, userToken, { coords: null });
    expect(cleared.json().final).toMatchObject({ status: 'none', lat: null });
  });

  it('returns 400 for invalid coordinates and 404 for an unknown puzzle', async () => {
    const { collectionId, url } = await setup();

    const invalid = await call('POST', `${url}/proposal`, otherToken, {
      coords: 'nowhere',
    });
    expect(invalid.statusCode).toBe(400);

    const unknown = await call(
      'POST',
      `/collections/${collectionId}/puzzles/00000000-0000-0000-0000-000000000000/final/proposal`,
      otherToken,
      { coords: '48, 2' },
    );
    expect(unknown.statusCode).toBe(404);
  });

  it('returns 401 without token', async () => {
    const { url } = await setup();
    const res = await app.inject({ method: 'POST', url: `${url}/validate` });
    expect(res.statusCode).toBe(401);
  });
});

// ── Reverse geocoding ─────────────────────────────────────────────────────────

describe('reverse geocoding', () => {
  async function geoPuzzle() {
    const res = await app.inject({
      method: 'POST',
      url: '/collections',
      headers: { authorization: `Bearer ${userToken}` },
      payload: { name: 'Geo', templateId: 'system-template-geocaching' },
    });
    const collectionId = res.json().id as string;
    const created = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles`,
      headers: { authorization: `Bearer ${userToken}` },
      payload: { title: 'Cache', coords: '48.96, 2.88' },
    });
    return { collectionId, puzzle: created.json() };
  }

  it('queues a new position and lets the worker store its address', async () => {
    const { collectionId, puzzle } = await geoPuzzle();
    expect(puzzle.geo).toMatchObject({ status: 'pending', city: null });

    const worker = new GeocodingWorker(
      new PuzzleRepository(prisma),
      {
        reverse: vi.fn().mockResolvedValue({
          geoAddress: null,
          geoPostcode: '77100',
          geoCity: 'Meaux',
          geoDepartment: 'Seine-et-Marne',
          geoDepartmentCode: '77',
          geoRegion: 'Île-de-France',
          geoCountry: 'France',
          geoCountryCode: 'FR',
        }),
      } as unknown as NominatimClient,
      { warn: vi.fn() },
    );
    // Other test files may have left pending puzzles: drain until this one is done
    for (let i = 0; i < 100; i++) {
      const row = await prisma.puzzle.findUnique({ where: { id: puzzle.id } });
      if (row!.geoStatus !== 'pending') break;
      await worker.processNext();
    }

    const res = await app.inject({
      method: 'GET',
      url: `/collections/${collectionId}/puzzles/${puzzle.id}`,
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(res.json().geo).toMatchObject({
      status: 'done',
      city: 'Meaux',
      departmentCode: '77',
      countryCode: 'FR',
    });
  });

  it('lets the owner queue a puzzle again, and refuses members and puzzles without position', async () => {
    const { collectionId, puzzle } = await geoPuzzle();
    await prisma.puzzle.update({
      where: { id: puzzle.id },
      data: { geoStatus: 'failed', geoAttempts: 3 },
    });
    await prisma.collectionMember.create({
      data: { collectionId, userId: otherUserId, role: 'member' },
    });
    const url = `/collections/${collectionId}/puzzles/${puzzle.id}/geocode`;

    const byMember = await app.inject({
      method: 'POST',
      url,
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(byMember.statusCode).toBe(403);

    const retried = await app.inject({
      method: 'POST',
      url,
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(retried.statusCode).toBe(200);
    expect(retried.json().geo.status).toBe('pending');

    const noPosition = (await createPuzzle(userToken, collectionId)).json();
    const refused = await app.inject({
      method: 'POST',
      url: `/collections/${collectionId}/puzzles/${noPosition.id}/geocode`,
      headers: { authorization: `Bearer ${userToken}` },
    });
    expect(refused.statusCode).toBe(400);
  });
});
