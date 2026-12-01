import { describe, it, expect, vi } from 'vitest';
import { GpxImportService } from '../../src/services/gpx-import.service.js';
import type { PuzzleRepository } from '../../src/repositories/puzzle.repository.js';
import type { ParsedWaypoint } from '../../src/services/gpx-parser.service.js';

const OPTIONAL_MODES = {
  gcCodeMode: 'optional',
  difficultyMode: 'optional',
  terrainMode: 'optional',
  coordsMode: 'optional',
  hintMode: 'optional',
  spoilerMode: 'optional',
};

function makeRepo(): PuzzleRepository {
  return {
    findTemplateModes: vi.fn().mockResolvedValue(OPTIONAL_MODES),
    findNextSortOrder: vi.fn().mockResolvedValue(5),
    createMany: vi
      .fn()
      .mockImplementation((data: unknown[]) => Promise.resolve(data.length)),
  } as unknown as PuzzleRepository;
}

const WAYPOINT: ParsedWaypoint = {
  title: 'Mystery #1',
  gcCode: 'GC12345',
  difficulty: 3,
  terrain: 2,
  lat: 48.85,
  lon: 2.35,
  hint: 'Under the bench',
  sortOrder: 0,
};

describe('GpxImportService.import', () => {
  it('returns 0 without touching the repository when there are no waypoints', async () => {
    const repo = makeRepo();
    const service = new GpxImportService(repo);

    await expect(service.import('col-1', [])).resolves.toEqual({
      created: 0,
      ignoredFields: [],
    });
    expect(repo.findNextSortOrder).not.toHaveBeenCalled();
    expect(repo.createMany).not.toHaveBeenCalled();
  });

  it('creates puzzles with consecutive sort orders after the current maximum', async () => {
    const repo = makeRepo();
    const service = new GpxImportService(repo);

    const count = await service.import('col-1', [
      WAYPOINT,
      { ...WAYPOINT, title: 'Mystery #2', gcCode: 'GC67890' },
    ]);

    expect(count).toEqual({ created: 2, ignoredFields: [] });
    expect(repo.createMany).toHaveBeenCalledWith([
      expect.objectContaining({
        collectionId: 'col-1',
        sortOrder: 5,
        gcCode: 'GC12345',
      }),
      expect.objectContaining({
        collectionId: 'col-1',
        sortOrder: 6,
        gcCode: 'GC67890',
      }),
    ]);
  });

  it('refuses waypoints with a GC code and no position', async () => {
    const repo = makeRepo();
    const service = new GpxImportService(repo);
    const noPosition = { ...WAYPOINT, lat: undefined, lon: undefined };

    await expect(service.import('col-1', [noPosition])).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('Mystery #1'),
    });
    expect(repo.createMany).not.toHaveBeenCalled();
  });

  it('drops fields disabled by the template and reports them', async () => {
    const repo = makeRepo();
    vi.mocked(repo.findTemplateModes).mockResolvedValue({
      ...OPTIONAL_MODES,
      hintMode: 'disabled',
    });
    const service = new GpxImportService(repo);

    const result = await service.import('col-1', [WAYPOINT]);

    expect(result.ignoredFields).toEqual(['hint']);
    expect(vi.mocked(repo.createMany).mock.calls[0]![0][0]).not.toHaveProperty(
      'hint',
      'Under the bench',
    );
  });

  it('throws 404 when the collection does not exist', async () => {
    const repo = makeRepo();
    vi.mocked(repo.findTemplateModes).mockResolvedValue(null);
    const service = new GpxImportService(repo);

    await expect(service.import('col-1', [WAYPOINT])).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
