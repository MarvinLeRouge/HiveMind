import { describe, expect, it, vi } from 'vitest';
import {
  CsvImportService,
  MAX_CSV_ROWS,
} from '../../src/services/csv-import.service.js';
import type {
  ImportWrites,
  PuzzleRepository,
  PuzzleRow,
} from '../../src/repositories/puzzle.repository.js';

const collectionId = 'col-uuid-1';

const OPTIONAL_MODES = {
  gcCodeMode: 'optional',
  difficultyMode: 'optional',
  terrainMode: 'optional',
  coordsMode: 'optional',
  hintMode: 'optional',
  spoilerMode: 'optional',
};

const SIMPLE_CSV = `title,gcCode,difficulty,terrain,coords
Cache A,GC11111,2,1.5,48.5 2.5
Cache B,GC22222,3,2,48.6 2.6`;

const MAPPING = {
  title: 'title',
  gcCode: 'gcCode',
  difficulty: 'difficulty',
  terrain: 'terrain',
  coords: 'coords',
};

function makeRepo(
  puzzles: PuzzleRow[] = [],
  modes: object | null = OPTIONAL_MODES,
) {
  return {
    findTemplateModes: vi.fn().mockResolvedValue(modes),
    findAllByCollection: vi.fn().mockResolvedValue(puzzles),
    findNextSortOrder: vi.fn().mockResolvedValue(0),
    applyImport: vi.fn().mockResolvedValue(undefined),
  } as unknown as PuzzleRepository & { applyImport: ReturnType<typeof vi.fn> };
}

const writesOf = (repo: ReturnType<typeof makeRepo>): ImportWrites =>
  repo.applyImport.mock.calls[0]![0];

function stored(overrides: Partial<PuzzleRow>): PuzzleRow {
  return {
    id: 'p-1',
    title: 'Cache A',
    gcCode: 'GC11111',
    difficulty: 2,
    terrain: 1.5,
    lat: 48.5,
    lon: 2.5,
    hint: 'Old hint',
    spoiler: null,
    checkerUrl: null,
    finalStatus: 'none',
    ...overrides,
  } as PuzzleRow;
}

describe('CsvImportService.import', () => {
  it('creates puzzles from the mapped columns, parsing numbers and coordinates', async () => {
    const repo = makeRepo();
    const report = await new CsvImportService(repo).import(
      collectionId,
      SIMPLE_CSV,
      MAPPING,
    );

    expect(report).toMatchObject({ created: 2, updated: 0, blocking: false });
    expect(writesOf(repo).create).toEqual([
      expect.objectContaining({
        collectionId,
        sortOrder: 0,
        title: 'Cache A',
        gcCode: 'GC11111',
        difficulty: 2,
        terrain: 1.5,
        lat: 48.5,
        lon: 2.5,
      }),
      expect.objectContaining({ title: 'Cache B', sortOrder: 1 }),
    ]);
  });

  it('maps any column name to a field and stores spoiler and checker URL', async () => {
    const repo = makeRepo();
    const csv = `Name,Pos,Answer,Check\nCache A,N 48° 51.500 E 002° 21.000,The spoiler,https://checker.example/a`;

    await new CsvImportService(repo).import(collectionId, csv, {
      Name: 'title',
      Pos: 'coords',
      Answer: 'spoiler',
      Check: 'checkerUrl',
    });

    expect(writesOf(repo).create[0]).toMatchObject({
      title: 'Cache A',
      lat: 48.858333,
      lon: 2.35,
      spoiler: 'The spoiler',
      checkerUrl: 'https://checker.example/a',
    });
  });

  it('leaves out a checker URL that is not an http(s) URL', async () => {
    const repo = makeRepo();
    await new CsvImportService(repo).import(
      collectionId,
      'title,check\nA,javascript:alert(1)\nB,not a url',
      { title: 'title', check: 'checkerUrl' },
    );

    expect(writesOf(repo).create[0]).not.toHaveProperty('checkerUrl');
    expect(writesOf(repo).create[1]).not.toHaveProperty('checkerUrl');
  });

  it('reads a file starting with a UTF-8 byte order mark', async () => {
    const repo = makeRepo();
    await new CsvImportService(repo).import(
      collectionId,
      '\uFEFFtitle,hint\nCache A,h',
      { title: 'title', hint: 'hint' },
    );

    expect(writesOf(repo).create[0]).toMatchObject({ title: 'Cache A' });
  });

  it('ignores ratings out of 1..5 or not numbers and reports them, without blocking', async () => {
    const repo = makeRepo();
    const report = await new CsvImportService(repo).import(
      collectionId,
      'title,d,t\nA,0,5.5\nB,Infinity,abc\nC,1,5',
      { title: 'title', d: 'difficulty', t: 'terrain' },
    );

    const [a, b, c] = writesOf(repo).create;
    expect(a).not.toHaveProperty('difficulty');
    expect(a).not.toHaveProperty('terrain');
    expect(b).not.toHaveProperty('difficulty');
    expect(c).toMatchObject({ difficulty: 1, terrain: 5 });
    expect(report.blocking).toBe(false);
    expect(report.items[0]!.problems).toEqual([
      expect.objectContaining({
        code: 'INVALID_VALUE',
        blocking: false,
        message: expect.stringContaining('difficulty, terrain'),
      }),
    ]);
    expect(report.items[2]!.problems).toEqual([]);
  });

  it('ignores ratings not on a 0.5 step and reports them', async () => {
    const repo = makeRepo();
    const report = await new CsvImportService(repo).import(
      collectionId,
      'title,d,t\nA,2.3,"2,5"',
      { title: 'title', d: 'difficulty', t: 'terrain' },
    );

    const [a] = writesOf(repo).create;
    expect(a).not.toHaveProperty('difficulty');
    expect(a).toMatchObject({ terrain: 2.5 });
    expect(report.items[0]!.problems).toEqual([
      expect.objectContaining({
        code: 'INVALID_VALUE',
        blocking: false,
        message: 'Invalid values left out: difficulty',
      }),
    ]);
  });

  it('ignores a GC code that is not one and reports it', async () => {
    const repo = makeRepo();
    const report = await new CsvImportService(repo).import(
      collectionId,
      'title,code\nA,ABC123',
      { title: 'title', code: 'gcCode' },
    );

    expect(writesOf(repo).create[0]).not.toHaveProperty('gcCode');
    expect(report.items[0]!.problems[0]).toMatchObject({
      code: 'INVALID_VALUE',
      message: expect.stringContaining('gcCode'),
    });
  });

  it('skips a row whose title is longer than 255 characters, without blocking', async () => {
    const repo = makeRepo();
    const report = await new CsvImportService(repo).import(
      collectionId,
      `title\n${'x'.repeat(256)}\nOK`,
      { title: 'title' },
    );

    expect(report.blocking).toBe(false);
    expect(report.items[0]).toMatchObject({
      action: 'skip',
      problems: [expect.objectContaining({ code: 'INVALID_VALUE' })],
    });
    expect(report.items[0]!.title).toHaveLength(255);
    expect(writesOf(repo).create).toEqual([
      expect.objectContaining({ title: 'OK' }),
    ]);
  });

  it('only analyzes on a dry run', async () => {
    const repo = makeRepo();
    const report = await new CsvImportService(repo).import(
      collectionId,
      SIMPLE_CSV,
      MAPPING,
      { dryRun: true },
    );

    expect(report.created).toBe(2);
    expect(report.items.map((i) => i.action)).toEqual(['create', 'create']);
    expect(repo.applyImport).not.toHaveBeenCalled();
  });

  it('updates a puzzle matched by GC code case-insensitively, with the field changes', async () => {
    const repo = makeRepo([stored({})]);
    const csv = `title,gcCode,difficulty,hint,spoiler,coords\nCache A renamed,gc11111,3,Old hint,New spoiler,48.6 2.6`;

    const report = await new CsvImportService(repo).import(collectionId, csv, {
      title: 'title',
      gcCode: 'gcCode',
      difficulty: 'difficulty',
      hint: 'hint',
      spoiler: 'spoiler',
      coords: 'coords',
    });

    expect(report).toMatchObject({ created: 0, updated: 1 });
    expect(report.items[0]!.changes).toEqual([
      { field: 'title', from: 'Cache A', to: 'Cache A renamed' },
      { field: 'difficulty', from: 2, to: 3 },
      { field: 'spoiler', from: null, to: 'New spoiler' },
      { field: 'position', from: '48.5, 2.5', to: '48.6, 2.6' },
    ]);
    // A CSV position is a published one: a big move is applied, not doubted
    expect(report.positionsNotApplied).toEqual([]);
    expect(writesOf(repo).update[0]).toMatchObject({
      id: 'p-1',
      data: { title: 'Cache A renamed', lat: 48.6, lon: 2.6 },
    });
  });

  it('matches a puzzle without GC code by its exact title', async () => {
    const repo = makeRepo([
      stored({ id: 'p-2', title: 'Plain', gcCode: null, hint: null }),
    ]);

    const report = await new CsvImportService(repo).import(
      collectionId,
      'title,hint\nPlain,A hint\nplain,Other',
      { title: 'title', hint: 'hint' },
    );

    expect(report.items.map((i) => i.action)).toEqual(['update', 'create']);
  });

  it('never overwrites a stored value with an empty or unparsable cell', async () => {
    const repo = makeRepo([stored({})]);
    const csv = `title,gcCode,difficulty,hint,coords\nCache A,GC11111,,,`;

    const report = await new CsvImportService(repo).import(collectionId, csv, {
      title: 'title',
      gcCode: 'gcCode',
      difficulty: 'difficulty',
      hint: 'hint',
      coords: 'coords',
    });

    // The stored position is kept, so a GC code without a position cell is fine here
    expect(report).toMatchObject({ unchanged: 1, blocking: false });
    expect(repo.applyImport).not.toHaveBeenCalled();
  });

  it('does not block an update on a required field kept from the stored puzzle', async () => {
    const repo = makeRepo([stored({})], {
      ...OPTIONAL_MODES,
      difficultyMode: 'required',
    });

    const report = await new CsvImportService(repo).import(
      collectionId,
      'title,gcCode,hint\nCache A,GC11111,New hint',
      { title: 'title', gcCode: 'gcCode', hint: 'hint' },
    );

    expect(report).toMatchObject({ updated: 1, blocking: false });
  });

  it('reports a row without title as skipped, in file order, without blocking', async () => {
    const repo = makeRepo();
    const report = await new CsvImportService(repo).import(
      collectionId,
      'name,code\nCache A,\n,GC2\nCache C,',
      { name: 'title', code: 'gcCode' },
    );

    expect(report.blocking).toBe(false);
    expect(report.items.map((i) => [i.title, i.action])).toEqual([
      ['Cache A', 'create'],
      ['Row 2', 'skip'],
      ['Cache C', 'create'],
    ]);
    expect(report.items[1]!.problems[0]).toMatchObject({
      code: 'MISSING_TITLE',
      blocking: false,
    });
    expect(writesOf(repo).create).toHaveLength(2);
  });

  it('skips a GC code repeated in the file', async () => {
    const repo = makeRepo();
    const report = await new CsvImportService(repo).import(
      collectionId,
      'title,gcCode,coords\nA,GC1,48 2\nB,gc1,48 2',
      { title: 'title', gcCode: 'gcCode', coords: 'coords' },
    );

    expect(report.items[1]!.problems[0]!.code).toBe('DUPLICATE_IN_FILE');
    expect(writesOf(repo).create).toHaveLength(1);
  });

  it('refuses a new GC code without a usable position, listing the rows', async () => {
    const repo = makeRepo();
    const csv = `title,gcCode,coords
Cache A,GC1,48.5 2.5
Cache B,GC2,somewhere
Cache C,GC3,`;

    await expect(
      new CsvImportService(repo).import(collectionId, csv, {
        title: 'title',
        gcCode: 'gcCode',
        coords: 'coords',
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('Cache B, Cache C'),
    });
    expect(repo.applyImport).not.toHaveBeenCalled();
  });

  it('reports a missing required field as blocking on a dry run', async () => {
    const repo = makeRepo([], {
      ...OPTIONAL_MODES,
      difficultyMode: 'required',
    });

    const report = await new CsvImportService(repo).import(
      collectionId,
      'title\nCache A',
      { title: 'title' },
      { dryRun: true },
    );

    expect(report.blocking).toBe(true);
    expect(report.items[0]!.problems[0]!.code).toBe('MISSING_REQUIRED');
  });

  it('drops the fields disabled by the template and reports them', async () => {
    const repo = makeRepo([], { ...OPTIONAL_MODES, hintMode: 'disabled' });

    const report = await new CsvImportService(repo).import(
      collectionId,
      'title,hint\nCache A,secret',
      { title: 'title', hint: 'hint' },
    );

    expect(report.ignoredFields).toEqual(['hint']);
    expect(writesOf(repo).create[0]).not.toHaveProperty('hint');
  });

  it('ignores the columns left out of the mapping', async () => {
    const repo = makeRepo();
    await new CsvImportService(repo).import(
      collectionId,
      'title,secret\nCache A,sensitive',
      { title: 'title' },
    );

    expect(JSON.stringify(writesOf(repo).create)).not.toContain('sensitive');
  });

  it('throws 400 when no column is mapped to title', async () => {
    await expect(
      new CsvImportService(makeRepo()).import(collectionId, SIMPLE_CSV, {
        gcCode: 'gcCode',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('throws 400 when the mapping names a column absent from the file', async () => {
    await expect(
      new CsvImportService(makeRepo()).import(collectionId, SIMPLE_CSV, {
        title: 'title',
        nope: 'hint',
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining('nope'),
    });
  });

  it('throws 400 for invalid CSV content', async () => {
    await expect(
      new CsvImportService(makeRepo()).import(collectionId, '"unclosed quote', {
        title: 'title',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it(`throws 400 beyond ${MAX_CSV_ROWS} rows`, async () => {
    const csv = `title\n${Array.from({ length: MAX_CSV_ROWS + 1 }, (_, i) => `P${i}`).join('\n')}`;

    await expect(
      new CsvImportService(makeRepo()).import(collectionId, csv, {
        title: 'title',
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining(String(MAX_CSV_ROWS)),
    });
  });

  it('returns an empty report for a file without rows', async () => {
    const repo = makeRepo();
    const report = await new CsvImportService(repo).import(
      collectionId,
      'title\n',
      { title: 'title' },
    );

    expect(report).toMatchObject({ created: 0, items: [] });
    expect(repo.applyImport).not.toHaveBeenCalled();
  });

  it('throws 404 when the collection does not exist', async () => {
    await expect(
      new CsvImportService(makeRepo([], null)).import(
        collectionId,
        SIMPLE_CSV,
        MAPPING,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
