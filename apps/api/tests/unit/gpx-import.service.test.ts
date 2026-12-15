import { describe, it, expect, vi } from 'vitest';
import { GpxImportService } from '../../src/services/gpx-import.service.js';
import type {
  ImportWrites,
  PuzzleRepository,
  PuzzleRow,
} from '../../src/repositories/puzzle.repository.js';
import type { ParsedCache } from '../../src/services/gpx-parser.service.js';

const OPTIONAL_MODES = {
  gcCodeMode: 'optional',
  difficultyMode: 'optional',
  terrainMode: 'optional',
  coordsMode: 'optional',
  hintMode: 'optional',
  spoilerMode: 'optional',
};

function existing(overrides: Partial<PuzzleRow>): PuzzleRow {
  return {
    id: 'p-1',
    title: 'Old title',
    gcCode: 'GC1',
    lat: 45,
    lon: 5,
    finalStatus: 'none',
    status: 'solved',
    ...overrides,
  } as PuzzleRow;
}

function makeRepo(
  puzzles: PuzzleRow[] = [],
  modes: object | null = OPTIONAL_MODES,
) {
  return {
    findTemplateModes: vi.fn().mockResolvedValue(modes),
    findAllByCollection: vi.fn().mockResolvedValue(puzzles),
    findNextSortOrder: vi.fn().mockResolvedValue(5),
    applyImport: vi.fn().mockResolvedValue(undefined),
  } as unknown as PuzzleRepository & { applyImport: ReturnType<typeof vi.fn> };
}

const writesOf = (repo: ReturnType<typeof makeRepo>): ImportWrites =>
  repo.applyImport.mock.calls[0]![0];

const cache = (overrides: Partial<ParsedCache> = {}): ParsedCache => ({
  title: 'Mystery #1',
  gcCode: 'GC1',
  difficulty: 3,
  terrain: 2,
  hint: 'Under the bench',
  lat: 45,
  lon: 5,
  publishedKnown: false,
  ...overrides,
});

describe('GpxImportService.import', () => {
  it('reports skipped waypoints without touching the repository when there are no caches', async () => {
    const repo = makeRepo();
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [],
      skippedWaypoints: 4,
    });

    expect(report).toMatchObject({
      created: 0,
      updated: 0,
      skippedWaypoints: 4,
    });
    expect(repo.applyImport).not.toHaveBeenCalled();
  });

  it('creates new caches after the current sort order', async () => {
    const repo = makeRepo();
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache(), cache({ title: 'Mystery #2', gcCode: 'GC2' })],
      skippedWaypoints: 0,
    });

    expect(report).toMatchObject({ created: 2, updated: 0 });
    expect(writesOf(repo).create).toEqual([
      expect.objectContaining({
        collectionId: 'col-1',
        sortOrder: 5,
        gcCode: 'GC1',
        hint: 'Under the bench',
      }),
      expect.objectContaining({ sortOrder: 6, gcCode: 'GC2' }),
    ]);
  });

  it('leaves out ratings not on a 0.5 step or out of 1..5 and reports them', async () => {
    const repo = makeRepo();
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [
        cache({ difficulty: 2.3, terrain: 6 }),
        cache({ gcCode: 'GC2', difficulty: 4.5, terrain: 1 }),
      ],
      skippedWaypoints: 0,
    });

    const [first, second] = writesOf(repo).create;
    expect(first).not.toHaveProperty('difficulty');
    expect(first).not.toHaveProperty('terrain');
    expect(second).toMatchObject({ difficulty: 4.5, terrain: 1 });
    expect(report.blocking).toBe(false);
    expect(report.items[0]!.problems).toEqual([
      {
        code: 'INVALID_VALUE',
        blocking: false,
        message: 'Invalid values left out: difficulty, terrain',
      },
    ]);
    expect(report.items[1]!.problems).toEqual([]);
  });

  it('refreshes a puzzle matched by GC code without touching its status or finals', async () => {
    const repo = makeRepo([existing({})]);
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache({ title: 'New title', lat: 45.0001 })],
      skippedWaypoints: 0,
    });

    expect(report).toMatchObject({ created: 0, updated: 1 });
    expect(writesOf(repo).update).toEqual([
      {
        id: 'p-1',
        data: expect.objectContaining({
          title: 'New title',
          difficulty: 3,
          terrain: 2,
          hint: 'Under the bench',
          lat: 45.0001,
          lon: 5,
          // The position moved: queued for geocoding again
          geoStatus: 'pending',
        }),
      },
    ]);
    expect(writesOf(repo).update[0]!.data).not.toHaveProperty('status');
    expect(writesOf(repo).update[0]!.data).not.toHaveProperty('finalStatus');
    expect(writesOf(repo).finals).toEqual([]);
  });

  it('does not queue geocoding again when the position did not move', async () => {
    const repo = makeRepo([existing({})]);
    await new GpxImportService(repo).import('col-1', {
      caches: [cache()],
      skippedWaypoints: 0,
    });

    expect(writesOf(repo).update[0]!.data).not.toHaveProperty('geoStatus');
  });

  it('queues new caches with a position for geocoding', async () => {
    const repo = makeRepo();
    await new GpxImportService(repo).import('col-1', {
      caches: [cache()],
      skippedWaypoints: 0,
    });

    expect(writesOf(repo).create[0]).toMatchObject({ geoStatus: 'pending' });
  });

  it('matches a cache without GC code by title', async () => {
    const repo = makeRepo([
      existing({ id: 'lab', gcCode: null, title: 'Lab' }),
    ]);
    await new GpxImportService(repo).import('col-1', {
      caches: [cache({ title: 'Lab', gcCode: undefined })],
      skippedWaypoints: 0,
    });

    expect(writesOf(repo).update[0]!.id).toBe('lab');
  });

  it('does not apply a far position move from a file without published/corrected distinction', async () => {
    const repo = makeRepo([existing({})]);
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache({ lat: 45.01 })],
      skippedWaypoints: 0,
    });

    expect(report.positionsNotApplied).toEqual(['Mystery #1']);
    expect(writesOf(repo).update[0]!.data).not.toHaveProperty('lat');
  });

  it('applies a far move when the file gives the published position explicitly', async () => {
    const repo = makeRepo([existing({})]);
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache({ lat: 45.01, publishedKnown: true })],
      skippedWaypoints: 0,
    });

    expect(report.positionsNotApplied).toEqual([]);
    expect(writesOf(repo).update[0]!.data).toMatchObject({ lat: 45.01 });
  });

  it('stores a corrected position as validated finals on a new puzzle', async () => {
    const repo = makeRepo();
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [
        cache({ publishedKnown: true, corrected: { lat: 45.1, lon: 5.1 } }),
      ],
      skippedWaypoints: 0,
    });

    expect(report.finalsSet).toBe(1);
    expect(writesOf(repo).create[0]).toMatchObject({
      finalLat: 45.1,
      finalLon: 5.1,
      finalStatus: 'validated',
    });
  });

  it('sets finals on an existing puzzle only when none are pending or validated', async () => {
    const repo = makeRepo([
      existing({ id: 'free', gcCode: 'GC1' }),
      existing({ id: 'busy', gcCode: 'GC2', finalStatus: 'pending' }),
    ]);
    const corrected = { lat: 45.1, lon: 5.1 };
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [
        cache({ gcCode: 'GC1', publishedKnown: true, corrected }),
        cache({
          gcCode: 'GC2',
          title: 'Busy',
          publishedKnown: true,
          corrected,
        }),
      ],
      skippedWaypoints: 0,
    });

    expect(report).toMatchObject({ finalsSet: 1, finalsSkipped: ['Busy'] });
    expect(writesOf(repo).finals).toEqual([
      {
        id: 'free',
        data: expect.objectContaining({
          finalStatus: 'validated',
          finalLat: 45.1,
        }),
      },
    ]);
  });

  it('ignores corrected positions when the template disables coordinates', async () => {
    const repo = makeRepo([], {
      ...OPTIONAL_MODES,
      gcCodeMode: 'disabled',
      coordsMode: 'disabled',
    });
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [
        cache({ publishedKnown: true, corrected: { lat: 45.1, lon: 5.1 } }),
      ],
      skippedWaypoints: 0,
    });

    expect(report.finalsSet).toBe(0);
    expect(report.ignoredFields).toEqual(['gcCode', 'coords']);
    expect(writesOf(repo).create[0]).not.toHaveProperty('finalLat');
  });

  it('refuses caches with a GC code and no position', async () => {
    const repo = makeRepo();
    await expect(
      new GpxImportService(repo).import('col-1', {
        caches: [cache({ lat: undefined, lon: undefined })],
        skippedWaypoints: 0,
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('Mystery #1'),
    });
    expect(repo.applyImport).not.toHaveBeenCalled();
  });

  it('throws 404 when the collection does not exist', async () => {
    const repo = makeRepo([], null);
    await expect(
      new GpxImportService(repo).import('col-1', {
        caches: [cache()],
        skippedWaypoints: 0,
      }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('imports a GC code repeated in the file once and reports the repeats', async () => {
    const repo = makeRepo();
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache(), cache({ title: 'Copy' })],
      skippedWaypoints: 0,
    });

    expect(report.created).toBe(1);
    expect(report.items[1]).toMatchObject({
      title: 'Copy',
      action: 'skip',
      problems: [{ code: 'DUPLICATE_IN_FILE', blocking: false }],
    });
    expect(writesOf(repo).create).toHaveLength(1);
  });

  it('writes nothing for a puzzle the file does not change', async () => {
    const repo = makeRepo([
      existing({
        title: 'Mystery #1',
        difficulty: 3,
        terrain: 2,
        hint: 'Under the bench',
      }),
    ]);
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache()],
      skippedWaypoints: 0,
    });

    expect(report).toMatchObject({ updated: 0, unchanged: 1 });
    expect(report.items[0]).toMatchObject({ action: 'unchanged', changes: [] });
    expect(repo.applyImport).not.toHaveBeenCalled();
  });

  it('lists the changed fields of an update, position included', async () => {
    const repo = makeRepo([existing({ title: 'Mystery #1', difficulty: 2 })]);
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache({ hint: undefined, terrain: undefined, lat: 45.0002 })],
      skippedWaypoints: 0,
    });

    expect(report.items[0]!.changes).toEqual([
      { field: 'difficulty', from: 2, to: 3 },
      { field: 'position', from: '45, 5', to: '45.0002, 5' },
    ]);
  });

  it('reports a doubtful move as a problem without applying it', async () => {
    const repo = makeRepo([existing({ title: 'Mystery #1' })]);
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache({ lat: 45.01 })],
      skippedWaypoints: 0,
    });

    expect(report.items[0]!.problems).toEqual([
      expect.objectContaining({ code: 'POSITION_MOVED', blocking: false }),
    ]);
    expect(report.items[0]!.changes.map((c) => c.field)).not.toContain(
      'position',
    );
  });

  it('analyzes without writing on a dry run, blocking problems included', async () => {
    const repo = makeRepo();
    const service = new GpxImportService(repo);
    const caches = [
      cache(),
      cache({
        title: 'No position',
        gcCode: 'GC9',
        lat: undefined,
        lon: undefined,
      }),
    ];

    const report = await service.import(
      'col-1',
      { caches, skippedWaypoints: 0 },
      { dryRun: true },
    );

    expect(report.blocking).toBe(true);
    expect(report.items[1]).toMatchObject({
      action: 'skip',
      problems: [{ code: 'GC_WITHOUT_POSITION', blocking: true }],
    });
    expect(repo.applyImport).not.toHaveBeenCalled();

    await expect(
      service.import('col-1', { caches, skippedWaypoints: 0 }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: 'Coordinates are required when a GC code is set: No position',
    });
    expect(repo.applyImport).not.toHaveBeenCalled();
  });

  it('reports Adventure Labs as skipped, never imported', async () => {
    const repo = makeRepo();
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache()],
      skippedWaypoints: 0,
      adventureLabs: ['Lab of the town'],
    });

    expect(report.items[0]).toMatchObject({
      title: 'Lab of the town',
      action: 'skip',
      problems: [{ code: 'ADVENTURE_LAB', blocking: false }],
    });
    expect(report).toMatchObject({ created: 1, blocking: false });
    expect(writesOf(repo).create).toHaveLength(1);
  });

  it('keeps quiet when a moved position is the final coordinates already confirmed', async () => {
    const repo = makeRepo([
      existing({
        title: 'Mystery #1',
        finalStatus: 'validated',
        finalLat: 45.01,
        finalLon: 5,
      }),
    ]);
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache({ lat: 45.010001 })],
      skippedWaypoints: 0,
    });

    expect(report.items[0]!.problems).toEqual([]);
    expect(report.positionsNotApplied).toEqual([]);
    expect(report.items[0]!.changes.map((c) => c.field)).not.toContain(
      'position',
    );
  });

  it('still reports a move that differs from pending or distant final coordinates', async () => {
    const repo = makeRepo([
      existing({
        id: 'p',
        title: 'Pending',
        gcCode: 'GC1',
        finalStatus: 'pending',
        finalLat: 45.01,
        finalLon: 5,
      }),
      existing({
        id: 'f',
        title: 'Far',
        gcCode: 'GC2',
        finalStatus: 'validated',
        finalLat: 45.02,
        finalLon: 5,
      }),
    ]);
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [
        cache({ title: 'Pending', gcCode: 'GC1', lat: 45.01 }),
        cache({ title: 'Far', gcCode: 'GC2', lat: 45.01 }),
      ],
      skippedWaypoints: 0,
    });

    expect(report.positionsNotApplied).toEqual(['Pending', 'Far']);
  });

  it('reports a title repeated among caches without GC code as a duplicate', async () => {
    const repo = makeRepo();
    const report = await new GpxImportService(repo).import('col-1', {
      caches: [
        cache({ title: 'Same', gcCode: undefined }),
        cache({ title: 'Same', gcCode: undefined }),
        cache({ title: 'Same', gcCode: 'GC9' }),
      ],
      skippedWaypoints: 0,
    });

    expect(report.items[1]!.problems[0]).toMatchObject({
      code: 'DUPLICATE_IN_FILE',
      blocking: false,
    });
    expect(report.items[2]!.problems).toEqual([]);
    expect(writesOf(repo).create).toHaveLength(2);
  });

  it('does not block an update on a required field the stored puzzle keeps', async () => {
    const repo = makeRepo([existing({ difficulty: 2 } as Partial<PuzzleRow>)], {
      ...OPTIONAL_MODES,
      difficultyMode: 'required',
    });

    const report = await new GpxImportService(repo).import('col-1', {
      caches: [cache({ difficulty: undefined })],
      skippedWaypoints: 0,
    });

    expect(report).toMatchObject({ blocking: false, updated: 1 });
  });

  it('accepts a GC code without position on update when the position is stored, not on create', async () => {
    const repo = makeRepo([existing({})]);
    const noPosition = { lat: undefined, lon: undefined };

    const report = await new GpxImportService(repo).import(
      'col-1',
      {
        caches: [cache(noPosition), cache({ ...noPosition, gcCode: 'GC2' })],
        skippedWaypoints: 0,
      },
      { dryRun: true },
    );

    expect(report.items[0]!.problems).toEqual([]);
    expect(report.items[1]!.problems[0]!.code).toBe('GC_WITHOUT_POSITION');
    expect(report.blocking).toBe(true);
  });
});
