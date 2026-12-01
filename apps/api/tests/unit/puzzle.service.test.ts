import { describe, expect, it, vi } from 'vitest';
import { PuzzleService } from '../../src/services/puzzle.service.js';
import type {
  PuzzleRepository,
  PuzzleRow,
} from '../../src/repositories/puzzle.repository.js';

// ── Fixtures ──────────────────────────────────────────────────────────────────

const collectionId = 'col-uuid-1';
const puzzleId = 'puz-uuid-1';
const userId = 'user-uuid-1';
const otherId = 'user-uuid-2';

const allFlags = {
  indexMode: 'optional',
  gcCodeMode: 'optional',
  difficultyMode: 'optional',
  terrainMode: 'optional',
  coordsMode: 'optional',
  hintMode: 'optional',
  spoilerMode: 'optional',
  customField1Label: 'Field 1',
  customField1Mode: 'optional',
  customField2Label: null,
  customField2Mode: 'disabled',
};

function makePuzzle(overrides: Partial<PuzzleRow> = {}): PuzzleRow {
  return {
    id: puzzleId,
    collectionId,
    sortOrder: 0,
    title: 'Test Puzzle',
    status: 'open',
    workers: [],
    checkerUrl: null,
    gcCode: 'GC12345',
    difficulty: 3,
    terrain: 2,
    lat: 48,
    lon: 2,
    hint: 'Look up',
    spoiler: 'Under the rock',
    customFields: { field1: 'val' },
    updatedAt: new Date('2025-01-01'),
    collection: { templateSnapshot: allFlags },
    ...overrides,
  };
}

// ── Mock factory ──────────────────────────────────────────────────────────────

function makeRepo(overrides: Partial<PuzzleRepository> = {}): PuzzleRepository {
  return {
    findAllByCollection: vi.fn().mockResolvedValue([makePuzzle()]),
    findById: vi.fn().mockResolvedValue(null),
    findTemplateModes: vi.fn().mockResolvedValue(allFlags),
    findNextSortOrder: vi.fn().mockResolvedValue(0),
    create: vi.fn().mockResolvedValue(makePuzzle()),
    update: vi.fn().mockResolvedValue(makePuzzle()),
    delete: vi.fn().mockResolvedValue(undefined),
    reorder: vi.fn().mockResolvedValue(undefined),
    addWorker: vi.fn().mockResolvedValue(undefined),
    removeWorker: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as PuzzleRepository;
}

// ── PuzzleService.list ────────────────────────────────────────────────────────

describe('PuzzleService.list', () => {
  it('returns filtered puzzles from the repository', async () => {
    const service = new PuzzleService(makeRepo());
    const result = await service.list(collectionId);

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe(puzzleId);
    expect(result[0].gcCode).toBe('GC12345');
  });

  it('omits fields disabled in the template snapshot', async () => {
    const puzzle = makePuzzle({
      collection: {
        templateSnapshot: {
          ...allFlags,
          gcCodeMode: 'disabled',
          hintMode: 'disabled',
        },
      },
    });
    const repo = makeRepo({
      findAllByCollection: vi.fn().mockResolvedValue([puzzle]),
    });
    const service = new PuzzleService(repo);

    const [result] = await service.list(collectionId);

    expect(result.gcCode).toBeUndefined();
    expect(result.hint).toBeUndefined();
    expect(result.difficulty).toBeDefined();
  });

  it('returns lat/lon when coordinates are enabled and omits them when disabled', async () => {
    const enabled = new PuzzleService(makeRepo());
    const [withCoords] = await enabled.list(collectionId);
    expect(withCoords).toMatchObject({ lat: 48, lon: 2 });

    const puzzle = makePuzzle({
      collection: { templateSnapshot: { ...allFlags, coordsMode: 'disabled' } },
    });
    const disabled = new PuzzleService(
      makeRepo({ findAllByCollection: vi.fn().mockResolvedValue([puzzle]) }),
    );
    const [withoutCoords] = await disabled.list(collectionId);
    expect(withoutCoords.lat).toBeUndefined();
    expect(withoutCoords.lon).toBeUndefined();
  });
});

// ── PuzzleService.getById ─────────────────────────────────────────────────────

describe('PuzzleService.getById', () => {
  it('returns the filtered puzzle when found', async () => {
    const puzzle = makePuzzle();
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    const result = await service.getById(collectionId, puzzleId);

    expect(result.id).toBe(puzzleId);
    expect(result.gcCode).toBe('GC12345');
  });

  it('throws 404 when the puzzle does not exist', async () => {
    const service = new PuzzleService(makeRepo());

    await expect(
      service.getById(collectionId, 'unknown'),
    ).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

// ── PuzzleService.create ──────────────────────────────────────────────────────

describe('PuzzleService.create', () => {
  it('creates a puzzle with auto-assigned sortOrder', async () => {
    const repo = makeRepo({ findNextSortOrder: vi.fn().mockResolvedValue(5) });
    const service = new PuzzleService(repo);

    await service.create(collectionId, { title: 'New Puzzle' });

    expect(repo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collectionId,
        sortOrder: 5,
        title: 'New Puzzle',
      }),
    );
  });

  it('stores coordinates text as lat/lon', async () => {
    const repo = makeRepo();
    const service = new PuzzleService(repo);

    await service.create(collectionId, {
      title: 'Cache',
      coords: 'N 48° 51.500 E 002° 21.000',
    });

    const data = vi.mocked(repo.create).mock.calls[0]![0];
    expect(data).toMatchObject({ lat: 48.858333, lon: 2.35 });
    expect(data).not.toHaveProperty('coords');
  });

  it('ignores blank coordinates on create', async () => {
    const repo = makeRepo();
    const service = new PuzzleService(repo);

    await service.create(collectionId, { title: 'Cache', coords: '  ' });

    expect(vi.mocked(repo.create).mock.calls[0]![0]).not.toHaveProperty('lat');
  });

  it('enforces the template field modes on create', async () => {
    const repo = makeRepo({
      findTemplateModes: vi.fn().mockResolvedValue({
        ...allFlags,
        hintMode: 'required',
        spoilerMode: 'disabled',
      }),
    });
    const service = new PuzzleService(repo);

    await expect(
      service.create(collectionId, { title: 'Cache', spoiler: 'x' }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringMatching(
        /disabled by the template: spoiler.*required by the template: hint/,
      ),
    });
    expect(repo.create).not.toHaveBeenCalled();
  });

  it('throws 404 when the collection does not exist', async () => {
    const repo = makeRepo({
      findTemplateModes: vi.fn().mockResolvedValue(null),
    });
    const service = new PuzzleService(repo);

    await expect(
      service.create(collectionId, { title: 'Cache' }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('throws 400 for a GC code without a position', async () => {
    const service = new PuzzleService(makeRepo());

    await expect(
      service.create(collectionId, { title: 'Cache', gcCode: 'GC123' }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('throws 400 for invalid coordinates', async () => {
    const service = new PuzzleService(makeRepo());

    await expect(
      service.create(collectionId, {
        title: 'Cache',
        coords: 'near the bridge',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

// ── PuzzleService.update ──────────────────────────────────────────────────────

describe('PuzzleService.update', () => {
  it('throws 404 when the puzzle does not exist', async () => {
    const service = new PuzzleService(makeRepo());

    await expect(
      service.update(collectionId, 'unknown', { title: 'x' }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('allows a valid forward status transition', async () => {
    const puzzle = makePuzzle({ status: 'open' });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    await service.update(collectionId, puzzleId, { status: 'in_progress' });

    expect(repo.update).toHaveBeenCalledWith(
      puzzleId,
      expect.objectContaining({ status: 'in_progress' }),
    );
  });

  it('throws 422 for an invalid status transition', async () => {
    const puzzle = makePuzzle({ status: 'open' });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    await expect(
      service.update(collectionId, puzzleId, { status: 'solved' }),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('throws 422 for a backward status transition', async () => {
    const puzzle = makePuzzle({ status: 'in_progress' });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    await expect(
      service.update(collectionId, puzzleId, { status: 'open' }),
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('converts coordinates text to lat/lon on update', async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(makePuzzle()),
    });
    const service = new PuzzleService(repo);

    await service.update(collectionId, puzzleId, { coords: '45.5, 6.25' });

    expect(repo.update).toHaveBeenCalledWith(
      puzzleId,
      expect.objectContaining({
        lat: 45.5,
        lon: 6.25,
        geoStatus: 'pending',
        geoAttempts: 0,
        geoCity: null,
      }),
    );
  });

  it('clears the position when coords is null or blank', async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(makePuzzle({ gcCode: null })),
    });
    const service = new PuzzleService(repo);

    await service.update(collectionId, puzzleId, { coords: null });
    await service.update(collectionId, puzzleId, { coords: '' });

    const cleared = expect.objectContaining({
      lat: null,
      lon: null,
      geoStatus: 'none',
      geoCity: null,
    });
    expect(repo.update).toHaveBeenNthCalledWith(1, puzzleId, cleared);
    expect(repo.update).toHaveBeenNthCalledWith(2, puzzleId, cleared);
  });

  it('leaves the position untouched when coords is absent', async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(makePuzzle()),
    });
    const service = new PuzzleService(repo);

    await service.update(collectionId, puzzleId, { title: 'Renamed' });

    expect(repo.update).toHaveBeenCalledWith(puzzleId, { title: 'Renamed' });
  });

  it('requires a position when a GC code is set', async () => {
    const noPosition = makePuzzle({ gcCode: null, lat: null, lon: null });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(noPosition) });
    const service = new PuzzleService(repo);

    await expect(
      service.update(collectionId, puzzleId, { gcCode: 'GC123' }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await service.update(collectionId, puzzleId, {
      gcCode: 'GC123',
      coords: '48.5, 2.5',
    });
    expect(repo.update).toHaveBeenCalledTimes(1);
  });

  it('refuses to clear the position of a geocache', async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(makePuzzle()),
    });
    const service = new PuzzleService(repo);

    await expect(
      service.update(collectionId, puzzleId, { coords: null }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('still allows other edits on a geocache saved without a position', async () => {
    const legacy = makePuzzle({ lat: null, lon: null, status: 'open' });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(legacy) });
    const service = new PuzzleService(repo);

    await service.update(collectionId, puzzleId, { status: 'in_progress' });

    expect(repo.update).toHaveBeenCalled();
  });

  it('enforces the template field modes on the written fields of an update', async () => {
    const puzzle = makePuzzle({
      collection: {
        templateSnapshot: {
          ...allFlags,
          hintMode: 'required',
          terrainMode: 'disabled',
        },
      },
    });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    await expect(
      service.update(collectionId, puzzleId, { terrain: 2 }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      service.update(collectionId, puzzleId, { hint: '' }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await service.update(collectionId, puzzleId, { title: 'x', terrain: null });
    expect(repo.update).toHaveBeenCalledTimes(1);
  });

  it('throws 400 for invalid coordinates on update', async () => {
    const repo = makeRepo({
      findById: vi.fn().mockResolvedValue(makePuzzle()),
    });
    const service = new PuzzleService(repo);

    await expect(
      service.update(collectionId, puzzleId, { coords: '200, 2' }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});

// ── PuzzleService.delete ──────────────────────────────────────────────────────

describe('PuzzleService.delete', () => {
  it('throws 404 when the puzzle does not exist', async () => {
    const service = new PuzzleService(makeRepo());

    await expect(service.delete(collectionId, 'unknown')).rejects.toMatchObject(
      {
        statusCode: 404,
      },
    );
  });

  it('calls repo.delete when the puzzle exists', async () => {
    const puzzle = makePuzzle();
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    await service.delete(collectionId, puzzleId);

    expect(repo.delete).toHaveBeenCalledWith(puzzleId);
  });
});

// ── PuzzleService.reorder ─────────────────────────────────────────────────────

describe('PuzzleService.reorder', () => {
  it('delegates to repo.reorder with the correct arguments', async () => {
    const repo = makeRepo();
    const service = new PuzzleService(repo);
    const items = [{ id: puzzleId, sortOrder: 2 }];

    await service.reorder(collectionId, items);

    expect(repo.reorder).toHaveBeenCalledWith(collectionId, items);
  });
});

// ── PuzzleService.claim ───────────────────────────────────────────────────────

describe('PuzzleService.claim', () => {
  it('adds the user as a worker (non-exclusive)', async () => {
    const puzzle = makePuzzle({ workers: [] });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    await service.claim(collectionId, puzzleId, userId);

    expect(repo.addWorker).toHaveBeenCalledWith(puzzleId, userId);
  });

  it('allows multiple users to claim the same puzzle', async () => {
    const puzzle = makePuzzle({
      workers: [{ user: { id: otherId, username: 'bob' } }],
    });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    await service.claim(collectionId, puzzleId, userId);

    expect(repo.addWorker).toHaveBeenCalledWith(puzzleId, userId);
  });

  it('throws 404 when the puzzle does not exist', async () => {
    const service = new PuzzleService(makeRepo());

    await expect(
      service.claim(collectionId, 'unknown', userId),
    ).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

// ── PuzzleService.unclaim ─────────────────────────────────────────────────────

describe('PuzzleService.unclaim', () => {
  it('removes the user from workers', async () => {
    const puzzle = makePuzzle({
      workers: [{ user: { id: userId, username: 'alice' } }],
    });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    await service.unclaim(collectionId, puzzleId, userId);

    expect(repo.removeWorker).toHaveBeenCalledWith(puzzleId, userId);
  });

  it('allows any user to unclaim (no ownership check)', async () => {
    const puzzle = makePuzzle({
      workers: [{ user: { id: otherId, username: 'bob' } }],
    });
    const repo = makeRepo({ findById: vi.fn().mockResolvedValue(puzzle) });
    const service = new PuzzleService(repo);

    await service.unclaim(collectionId, puzzleId, userId);

    expect(repo.removeWorker).toHaveBeenCalledWith(puzzleId, userId);
  });

  it('throws 404 when the puzzle does not exist', async () => {
    const service = new PuzzleService(makeRepo());

    await expect(
      service.unclaim(collectionId, 'unknown', userId),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
