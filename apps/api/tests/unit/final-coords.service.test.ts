import { describe, expect, it, vi } from 'vitest';
import { FinalCoordsService } from '../../src/services/final-coords.service.js';
import type {
  PuzzleRepository,
  PuzzleRow,
} from '../../src/repositories/puzzle.repository.js';

const collectionId = 'col-1';
const puzzleId = 'pzl-1';

const modes = {
  indexMode: 'disabled',
  gcCodeMode: 'optional',
  difficultyMode: 'optional',
  terrainMode: 'optional',
  coordsMode: 'optional',
  hintMode: 'optional',
  spoilerMode: 'optional',
  customField1Label: null,
  customField1Mode: 'disabled',
  customField2Label: null,
  customField2Mode: 'disabled',
};

function makePuzzle(overrides: Partial<PuzzleRow> = {}): PuzzleRow {
  return {
    id: puzzleId,
    collectionId,
    sortOrder: 0,
    title: 'Cache',
    description: null,
    status: 'solved',
    checkerUrl: null,
    gcCode: 'GC1',
    difficulty: null,
    terrain: null,
    lat: 48,
    lon: 2,
    hint: null,
    spoiler: null,
    customFields: null,
    finalLat: null,
    finalLon: null,
    finalStatus: 'none',
    finalProposedById: null,
    finalProposedAt: null,
    finalValidatedAt: null,
    updatedAt: new Date('2026-01-01'),
    workers: [],
    finalProposedBy: null,
    collection: { templateSnapshot: modes },
    ...overrides,
  } as PuzzleRow;
}

function makeRepo(puzzle: PuzzleRow | null = makePuzzle(), written = 1) {
  return {
    findById: vi.fn().mockResolvedValue(puzzle),
    updateFinal: vi.fn().mockResolvedValue(written),
  } as unknown as PuzzleRepository & {
    findById: ReturnType<typeof vi.fn>;
    updateFinal: ReturnType<typeof vi.fn>;
  };
}

describe('FinalCoordsService.propose', () => {
  it('stores a pending proposal only if none exists, and returns the puzzle', async () => {
    const repo = makeRepo();
    const service = new FinalCoordsService(repo);

    const result = await service.propose(
      collectionId,
      puzzleId,
      'user-2',
      '48.5, 2.5',
    );

    expect(repo.updateFinal).toHaveBeenCalledWith(
      puzzleId,
      expect.objectContaining({
        finalLat: 48.5,
        finalLon: 2.5,
        finalStatus: 'pending',
        finalProposedById: 'user-2',
      }),
      'none',
    );
    expect(result.final).toMatchObject({ status: 'none' });
  });

  it('returns 409 when a proposal is already pending (concurrent or not)', async () => {
    const repo = makeRepo(makePuzzle({ finalStatus: 'pending' }), 0);
    const service = new FinalCoordsService(repo);

    await expect(
      service.propose(collectionId, puzzleId, 'user-3', '48.5, 2.5'),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('pending owner validation'),
    });
  });

  it('returns 409 once the coordinates are validated', async () => {
    const repo = makeRepo(makePuzzle({ finalStatus: 'validated' }), 0);
    const service = new FinalCoordsService(repo);

    await expect(
      service.propose(collectionId, puzzleId, 'user-3', '48.5, 2.5'),
    ).rejects.toMatchObject({
      statusCode: 409,
      message: expect.stringContaining('already validated'),
    });
  });

  it('returns 400 for invalid coordinates or coordinates disabled by the template', async () => {
    const service = new FinalCoordsService(makeRepo());
    await expect(
      service.propose(collectionId, puzzleId, 'user-2', 'near the bridge'),
    ).rejects.toMatchObject({ statusCode: 400 });

    const disabled = makePuzzle({
      collection: { templateSnapshot: { ...modes, coordsMode: 'disabled' } },
    });
    const service2 = new FinalCoordsService(makeRepo(disabled));
    await expect(
      service2.propose(collectionId, puzzleId, 'user-2', '48.5, 2.5'),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('returns 404 when the puzzle does not exist', async () => {
    const service = new FinalCoordsService(makeRepo(null));
    await expect(
      service.propose(collectionId, puzzleId, 'user-2', '48.5, 2.5'),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('FinalCoordsService.withdraw', () => {
  const pending = makePuzzle({
    finalStatus: 'pending',
    finalLat: 48.5,
    finalLon: 2.5,
    finalProposedById: 'user-2',
  });

  it('lets the proposer withdraw', async () => {
    const repo = makeRepo(pending);
    await new FinalCoordsService(repo).withdraw(
      collectionId,
      puzzleId,
      'user-2',
      false,
    );
    expect(repo.updateFinal).toHaveBeenCalledWith(
      puzzleId,
      expect.objectContaining({ finalStatus: 'none', finalLat: null }),
      'pending',
    );
  });

  it('lets the owner reject', async () => {
    const repo = makeRepo(pending);
    await new FinalCoordsService(repo).withdraw(
      collectionId,
      puzzleId,
      'owner',
      true,
    );
    expect(repo.updateFinal).toHaveBeenCalled();
  });

  it('refuses another member with 403', async () => {
    const repo = makeRepo(pending);
    await expect(
      new FinalCoordsService(repo).withdraw(
        collectionId,
        puzzleId,
        'user-3',
        false,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(repo.updateFinal).not.toHaveBeenCalled();
  });

  it('returns 409 when nothing is pending, before or during the write', async () => {
    await expect(
      new FinalCoordsService(makeRepo()).withdraw(
        collectionId,
        puzzleId,
        'owner',
        true,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
    await expect(
      new FinalCoordsService(makeRepo(pending, 0)).withdraw(
        collectionId,
        puzzleId,
        'owner',
        true,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('FinalCoordsService.validate', () => {
  it('validates a pending proposal and keeps who proposed it', async () => {
    const proposedAt = new Date('2026-02-01');
    const repo = makeRepo(
      makePuzzle({
        finalStatus: 'pending',
        finalLat: 48.5,
        finalLon: 2.5,
        finalProposedById: 'user-2',
        finalProposedAt: proposedAt,
      }),
    );

    await new FinalCoordsService(repo).validate(collectionId, puzzleId);

    expect(repo.updateFinal).toHaveBeenCalledWith(
      puzzleId,
      expect.objectContaining({
        finalStatus: 'validated',
        finalLat: 48.5,
        finalProposedById: 'user-2',
        finalProposedAt: proposedAt,
        finalValidatedAt: expect.any(Date),
      }),
      'pending',
    );
  });

  it('returns 409 when nothing is pending', async () => {
    await expect(
      new FinalCoordsService(makeRepo(makePuzzle(), 0)).validate(
        collectionId,
        puzzleId,
      ),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('FinalCoordsService.set', () => {
  it('sets validated coordinates directly, replacing any proposal', async () => {
    const repo = makeRepo(makePuzzle({ finalStatus: 'pending' }));

    await new FinalCoordsService(repo).set(collectionId, puzzleId, 'N 48 E 2');

    expect(repo.updateFinal).toHaveBeenCalledWith(puzzleId, {
      finalLat: 48,
      finalLon: 2,
      finalStatus: 'validated',
      finalProposedById: null,
      finalProposedAt: null,
      finalValidatedAt: expect.any(Date),
    });
  });

  it('clears the final coordinates with null or blank', async () => {
    const repo = makeRepo(makePuzzle({ finalStatus: 'validated' }));
    const service = new FinalCoordsService(repo);

    await service.set(collectionId, puzzleId, null);
    await service.set(collectionId, puzzleId, ' ');

    expect(repo.updateFinal).toHaveBeenNthCalledWith(
      1,
      puzzleId,
      expect.objectContaining({ finalStatus: 'none', finalLat: null }),
    );
    expect(repo.updateFinal).toHaveBeenCalledTimes(2);
  });
});
