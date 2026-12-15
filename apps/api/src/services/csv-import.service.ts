import { parse } from 'csv-parse/sync';
import type { PuzzleRepository } from '../repositories/puzzle.repository.js';
import { parseCoords } from '../lib/coords.js';
import {
  GpxImportService,
  type GpxImportReport,
  type ImportItem,
} from './gpx-import.service.js';
import { GC_CODE, type ParsedCache } from './gpx-parser.service.js';

/** Puzzle fields a CSV column can be mapped to. */
export const CSV_FIELDS = [
  'title',
  'gcCode',
  'difficulty',
  'terrain',
  'coords',
  'hint',
  'spoiler',
  'checkerUrl',
] as const;

/** A puzzle field a CSV column can be mapped to. */
export type CsvField = (typeof CSV_FIELDS)[number];

/** Maps a CSV column name to the puzzle field it fills; unmapped columns are ignored. */
export type ColumnMapping = Record<string, CsvField>;

/** Longest puzzle title, as on the puzzle create and update routes. */
const MAX_TITLE_LENGTH = 255;

/** Largest number of data rows accepted in one CSV import. */
export const MAX_CSV_ROWS = 5000;

const badRequest = (message: string): Error =>
  Object.assign(new Error(message), { statusCode: 400 });

/**
 * Imports the rows of a CSV file into a collection, or only analyzes them, through
 * the GPX import rules: a row matches a puzzle by GC code (case-insensitive) or, without
 * one, by exact title among the puzzles without GC code, and updates it instead of
 * creating a duplicate. An empty or unparsable cell never overwrites a stored value.
 * CSV positions are published ones, so a moved position is applied.
 */
export class CsvImportService {
  private readonly gpxImport: GpxImportService;

  constructor(repo: PuzzleRepository) {
    this.gpxImport = new GpxImportService(repo);
  }

  /**
   * Imports the rows with the column mapping, or with `dryRun` only reports what the
   * import would do. A row without title is reported as skipped. Throws 400 when the
   * CSV cannot be parsed, holds more than {@link MAX_CSV_ROWS} rows, the mapping has
   * no title or names a column absent from the file, or a blocking problem refuses a
   * real import; 404 when the collection does not exist.
   */
  async import(
    collectionId: string,
    csvContent: string,
    mapping: ColumnMapping,
    { dryRun = false }: { dryRun?: boolean } = {},
  ): Promise<GpxImportReport> {
    if (!Object.values(mapping).includes('title')) {
      throw badRequest("Column mapping must include a field mapped to 'title'");
    }

    let header: string[] = [];
    let records: Record<string, string>[];
    try {
      records = parse(csvContent, {
        bom: true,
        columns: (names: string[]) => (header = names),
        skip_empty_lines: true,
        trim: true,
      }) as Record<string, string>[];
    } catch {
      throw badRequest('Invalid CSV file');
    }
    if (records.length > MAX_CSV_ROWS) {
      throw badRequest(`A CSV import is limited to ${MAX_CSV_ROWS} rows`);
    }
    const unknown = Object.keys(mapping).filter((c) => !header.includes(c));
    if (unknown.length) {
      throw badRequest(`Unknown CSV columns: ${unknown.join(', ')}`);
    }

    const rows = records.map((record) => toParsedCache(record, mapping));
    const imported = ({ row, invalid }: (typeof rows)[number]) =>
      row.title !== '' && !invalid.includes('title');
    const report = await this.gpxImport.import(
      collectionId,
      {
        caches: rows.filter(imported).map(({ row }) => row),
        skippedWaypoints: 0,
      },
      { dryRun },
    );

    // Report lines back in file order, skipped rows included
    const planned = report.items[Symbol.iterator]();
    report.items = rows.map((parsed, i) => {
      const item = imported(parsed)
        ? planned.next().value!
        : skippedItem(i + 1, parsed.row.title);
      if (parsed.invalid.length) item.problems.push(invalidProblem(parsed));
      return item;
    });
    return report;
  }
}

/** A CSV row read through the mapping, with the mapped fields whose value was refused. */
interface CsvRow {
  row: ParsedCache;
  invalid: CsvField[];
}

/** True when the cell holds a valid value for the field (the puzzle route rules). */
function isValid(field: CsvField, raw: string): boolean {
  switch (field) {
    case 'difficulty':
    case 'terrain': {
      const n = Number(raw.replace(',', '.'));
      return Number.isFinite(n) && n >= 1 && n <= 5;
    }
    case 'title':
      return raw.length <= MAX_TITLE_LENGTH;
    case 'gcCode':
      return GC_CODE.test(raw);
    case 'coords':
      return parseCoords(raw) !== null;
    case 'checkerUrl':
      // Rendered as a link: only http(s) URLs
      return /^https?:$/.test(URL.parse(raw)?.protocol ?? '');
    default:
      return true;
  }
}

/** Reads one CSV row through the mapping; empty cells and refused values are left out. */
function toParsedCache(
  record: Record<string, string>,
  mapping: ColumnMapping,
): CsvRow {
  // CSV positions are published ones: a move is applied, never taken for a correction
  const row: ParsedCache = { title: '', publishedKnown: true };
  const invalid: CsvField[] = [];
  for (const [column, field] of Object.entries(mapping)) {
    const raw = record[column] ?? '';
    if (raw === '') continue;
    if (!isValid(field, raw)) {
      invalid.push(field);
      if (field === 'title') row.title = raw.slice(0, MAX_TITLE_LENGTH);
    } else if (field === 'difficulty' || field === 'terrain') {
      row[field] = Number(raw.replace(',', '.'));
    } else if (field === 'coords') {
      Object.assign(row, parseCoords(raw));
    } else if (field === 'gcCode') {
      row.gcCode = raw.toUpperCase();
    } else {
      row[field] = raw;
    }
  }
  return { row, invalid };
}

function invalidProblem({ invalid }: CsvRow): ImportItem['problems'][number] {
  return {
    code: 'INVALID_VALUE',
    blocking: false,
    message: `Invalid values left out: ${invalid.join(', ')}`,
  };
}

/** Report line of a row that is not imported: no title, or a title too long. */
function skippedItem(rowNumber: number, title: string): ImportItem {
  return {
    title: title || `Row ${rowNumber}`,
    gcCode: null,
    action: 'skip',
    changes: [],
    final: null,
    problems: title
      ? []
      : [
          {
            code: 'MISSING_TITLE',
            blocking: false,
            message: 'No title: the row is not imported',
          },
        ],
  };
}
