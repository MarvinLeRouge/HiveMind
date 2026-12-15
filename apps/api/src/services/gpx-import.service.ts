import type {
  CreatePuzzleData,
  FinalCoordsData,
  ImportWrites,
  PuzzleRepository,
  PuzzleRow,
  UpdatePuzzleData,
} from '../repositories/puzzle.repository.js';
import {
  isRating,
  type ParsedCache,
  type ParsedGpx,
} from './gpx-parser.service.js';
import { inspectImportFieldModes } from '../lib/field-modes.js';
import { distanceMeters, type LatLon } from '../lib/coords.js';
import { geoQueueFields } from '../lib/geo-queue.js';

/** Outcome of an import: puzzles created and fields dropped because the template disables them. */
export interface ImportResult {
  created: number;
  ignoredFields: string[];
}

/** What the import does with one geocache of the file. */
export type ImportAction = 'create' | 'update' | 'unchanged' | 'skip';

/** Problem found on one geocache; a blocking one refuses the whole import. */
export interface ImportProblem {
  code:
    | 'DUPLICATE_IN_FILE'
    | 'POSITION_MOVED'
    | 'FINALS_KEPT'
    | 'MISSING_REQUIRED'
    | 'GC_WITHOUT_POSITION'
    | 'ADVENTURE_LAB'
    | 'MISSING_TITLE'
    | 'INVALID_VALUE';
  blocking: boolean;
  message: string;
}

/** A field an update changes, with its stored and imported values. */
export interface ImportFieldChange {
  field:
    | 'title'
    | 'difficulty'
    | 'terrain'
    | 'hint'
    | 'spoiler'
    | 'checkerUrl'
    | 'position';
  from: string | number | null;
  to: string | number | null;
}

/** Report line for one geocache of the file. */
export interface ImportItem {
  title: string;
  gcCode: string | null;
  action: ImportAction;
  changes: ImportFieldChange[];
  /** Corrected position: stored as validated finals, or left out because finals already exist. */
  final: 'set' | 'kept' | null;
  problems: ImportProblem[];
}

/** Detailed outcome of a GPX import or of its analysis. */
export interface GpxImportReport extends ImportResult {
  /** Existing puzzles refreshed (matched by GC code, or by title without one). */
  updated: number;
  /** Existing puzzles the file does not change. */
  unchanged: number;
  /** Waypoints of the file that are not geocaches. */
  skippedWaypoints: number;
  /** Corrected positions stored as validated final coordinates. */
  finalsSet: number;
  /** Puzzles whose corrected position was left alone (final coordinates already pending or set). */
  finalsSkipped: string[];
  /** Puzzles whose position moved beyond the threshold in a file that cannot tell published from corrected positions. */
  positionsNotApplied: string[];
  /** True when a problem refuses the import; nothing is written then. */
  blocking: boolean;
  items: ImportItem[];
}

/**
 * Beyond this move, a position from a file that cannot tell published from
 * corrected coordinates (geocaching.com) is treated as a probable correction.
 */
export const POSITION_CHANGE_THRESHOLD_M = 50;

/** Below this distance, two positions are the same point (rounding of the exports). */
const SAME_POINT_M = 5;

/**
 * Imports the geocaches of a GPX file into a collection, or only analyzes them.
 *
 * - A puzzle with the same GC code (or the same title, for a cache without one)
 *   is updated: title, published position, ratings, hint (and, from a CSV, spoiler
 *   and checker URL). A value the file lacks keeps the stored one. Its status, notes,
 *   attempts and final coordinates are never touched; nothing is written when the
 *   file brings no change.
 * - A corrected position (c:geo, GSAK) becomes validated final coordinates, since
 *   only the owner imports, unless final coordinates are already pending or set.
 * - A GC code (or, without one, a title) repeated in the file is imported once;
 *   the repeats are skipped.
 * - Adventure Labs are not puzzles: they are listed in the report, never imported.
 * - Template field modes apply: disabled fields are dropped and reported. A
 *   missing required field, or a GC code without a position, blocks the import,
 *   unless the matched puzzle already stores it.
 * - A rating outside 1 to 5 or off a 0.5 step is left out and reported, as the
 *   puzzle routes refuse it.
 *
 * The analysis and the import share the same plan, so the report of a dry run is
 * what the import writes; all writes happen in one transaction.
 */
export class GpxImportService {
  constructor(private readonly repo: PuzzleRepository) {}

  /**
   * Imports the parsed file, or with `dryRun` only reports what it would do.
   * Throws 404 if the collection does not exist, and 400 when a blocking problem
   * refuses a real import (the dry run reports it instead).
   */
  async import(
    collectionId: string,
    parsed: ParsedGpx,
    { dryRun = false }: { dryRun?: boolean } = {},
  ): Promise<GpxImportReport> {
    const { report, writes } = await this.plan(collectionId, parsed);
    if (dryRun) return report;
    if (report.blocking) throw blockingError(report);
    if (writes.create.length || writes.update.length || writes.finals.length) {
      await this.repo.applyImport(writes);
    }
    return report;
  }

  /** Computes the report and the writes of an import, without writing anything. */
  private async plan(
    collectionId: string,
    parsed: ParsedGpx,
  ): Promise<{ report: GpxImportReport; writes: ImportWrites }> {
    const report: GpxImportReport = {
      created: 0,
      updated: 0,
      unchanged: 0,
      skippedWaypoints: parsed.skippedWaypoints,
      ignoredFields: [],
      finalsSet: 0,
      finalsSkipped: [],
      positionsNotApplied: [],
      blocking: false,
      items: [],
    };
    const writes: ImportWrites = { create: [], update: [], finals: [] };
    // Adventure Labs are app-based stages, not puzzles: reported, never imported
    for (const title of parsed.adventureLabs ?? []) {
      report.items.push({
        title,
        gcCode: null,
        action: 'skip',
        changes: [],
        final: null,
        problems: [
          {
            code: 'ADVENTURE_LAB',
            blocking: false,
            message: 'Adventure Lab: not a puzzle, not imported',
          },
        ],
      });
    }
    if (parsed.caches.length === 0) return { report, writes };

    const modes = await this.repo.findTemplateModes(collectionId);
    if (!modes) {
      throw Object.assign(new Error('Collection not found'), {
        statusCode: 404,
      });
    }
    const checked = parsed.caches.map(dropInvalidRatings);
    const { rows, ignoredFields, missing } = inspectImportFieldModes(
      modes,
      checked.map(({ row }) => row),
    );
    report.ignoredFields = ignoredFields;
    const coordsEnabled = modes.coordsMode !== 'disabled';

    const existing = await this.repo.findAllByCollection(collectionId);
    const byGcCode = new Map(
      existing.filter((p) => p.gcCode).map((p) => [p.gcCode!.toUpperCase(), p]),
    );
    const byTitle = new Map(
      existing.filter((p) => !p.gcCode).map((p) => [p.title, p]),
    );
    const seenGcCodes = new Set<string>();
    // Puzzles without GC code are matched by title, so a repeated title is a repeat too
    const seenTitles = new Set<string>();
    let sortOrder = await this.repo.findNextSortOrder(collectionId);

    rows.forEach((row, i) => {
      const item: ImportItem = {
        title: row.title,
        gcCode: row.gcCode ?? null,
        action: 'skip',
        changes: [],
        final: null,
        problems: [],
      };
      report.items.push(item);
      const { invalid } = checked[i]!;
      if (invalid.length) item.problems.push(invalidValueProblem(invalid));

      const [seen, key] = row.gcCode
        ? [seenGcCodes, row.gcCode]
        : [seenTitles, row.title];
      if (seen.has(key)) {
        item.problems.push({
          code: 'DUPLICATE_IN_FILE',
          blocking: false,
          message: `${key} appears more than once in the file: only the first one is imported`,
        });
        return;
      }
      seen.add(key);

      const match = row.gcCode
        ? byGcCode.get(row.gcCode)
        : byTitle.get(row.title);
      // On an update, a field the file leaves out keeps its stored value
      const lacking = missing[i]!.filter((field) => !hasStored(match, field));
      if (lacking.length) {
        item.problems.push({
          code: 'MISSING_REQUIRED',
          blocking: true,
          message: `Missing fields required by the template: ${lacking.join(', ')}`,
        });
      }
      if (row.gcCode && row.lat === undefined && !hasStored(match, 'coords')) {
        item.problems.push({
          code: 'GC_WITHOUT_POSITION',
          blocking: true,
          message: 'Coordinates are required when a GC code is set',
        });
      }
      if (item.problems.some((p) => p.blocking)) {
        report.blocking = true;
        return;
      }

      const corrected = coordsEnabled ? row.corrected : undefined;

      if (!match) {
        item.action = 'create';
        writes.create.push({
          ...newPuzzle(collectionId, sortOrder++, row),
          ...(corrected && {
            finalLat: corrected.lat,
            finalLon: corrected.lon,
            finalStatus: 'validated' as const,
            finalValidatedAt: new Date(),
          }),
        });
        if (corrected) {
          item.final = 'set';
          report.finalsSet++;
        }
        report.created++;
        return;
      }

      const { data, changes } = refresh(match, row, item, report);
      item.changes = changes;
      if (corrected && match.finalStatus === 'none') {
        writes.finals.push({ id: match.id, data: validatedFinal(corrected) });
        item.final = 'set';
        report.finalsSet++;
      } else if (corrected) {
        item.final = 'kept';
        item.problems.push({
          code: 'FINALS_KEPT',
          blocking: false,
          message:
            'Final coordinates are already pending or confirmed: the corrected position of the file is not applied',
        });
        report.finalsSkipped.push(row.title);
      }

      if (changes.length) {
        writes.update.push({ id: match.id, data });
        item.action = 'update';
        report.updated++;
      } else if (item.final === 'set') {
        item.action = 'update';
        report.updated++;
      } else {
        item.action = 'unchanged';
        report.unchanged++;
      }
    });

    return { report, writes };
  }
}

/** True when the matched puzzle already holds a value for a template field. */
function hasStored(match: PuzzleRow | undefined, field: string): boolean {
  if (!match) return false;
  const value =
    field === 'coords' ? match.lat : match[field as keyof PuzzleRow];
  return value != null && value !== '';
}

/** Non-blocking problem listing the fields whose value was refused and left out. */
export function invalidValueProblem(fields: string[]): ImportProblem {
  return {
    code: 'INVALID_VALUE',
    blocking: false,
    message: `Invalid values left out: ${fields.join(', ')}`,
  };
}

/** Copy of a cache without the ratings the puzzle routes refuse, and their names. */
function dropInvalidRatings(cache: ParsedCache): {
  row: ParsedCache;
  invalid: string[];
} {
  const row = { ...cache };
  const invalid = (['difficulty', 'terrain'] as const).filter((field) => {
    const value = row[field];
    return value !== undefined && !isRating(value);
  });
  for (const field of invalid) delete row[field];
  return { row, invalid };
}

/** One 400 error listing the blocking problems, grouped by kind. */
function blockingError(report: GpxImportReport): Error {
  const listed = (code: ImportProblem['code']) =>
    report.items
      .filter((item) => item.problems.some((p) => p.code === code))
      .map((item) => item.title);
  const parts = [
    ['Missing fields required by the template', listed('MISSING_REQUIRED')],
    [
      'Coordinates are required when a GC code is set',
      listed('GC_WITHOUT_POSITION'),
    ],
  ] as const;
  const message = parts
    .filter(([, titles]) => titles.length)
    .map(([label, titles]) => {
      const shown = titles.slice(0, 10).join(', ');
      const more = titles.length > 10 ? ` and ${titles.length - 10} more` : '';
      return `${label}: ${shown}${more}`;
    })
    .join('; ');
  return Object.assign(new Error(message), { statusCode: 400 });
}

const positionText = (lat: number | null, lon: number | null) =>
  lat == null || lon == null ? null : `${lat}, ${lon}`;

/**
 * Fields refreshed on an existing puzzle, with the list of actual changes; a
 * doubtful position move is reported, not applied.
 */
function refresh(
  match: PuzzleRow,
  row: ParsedCache,
  item: ImportItem,
  report: GpxImportReport,
): { data: UpdatePuzzleData; changes: ImportFieldChange[] } {
  const data: UpdatePuzzleData = {};
  const changes: ImportFieldChange[] = [];
  const set = (
    field:
      'title' | 'difficulty' | 'terrain' | 'hint' | 'spoiler' | 'checkerUrl',
    value: string | number | undefined,
  ) => {
    const stored = match[field];
    if (value === undefined || value === stored) return;
    (data as Record<string, unknown>)[field] = value;
    changes.push({ field, from: stored ?? null, to: value });
  };
  set('title', row.title);
  set('difficulty', row.difficulty);
  set('terrain', row.terrain);
  set('hint', row.hint);
  set('spoiler', row.spoiler);
  set('checkerUrl', row.checkerUrl);

  if (row.lat === undefined || row.lon === undefined) {
    return { data, changes };
  }
  if (row.lat === match.lat && row.lon === match.lon) return { data, changes };

  // A geocaching.com file holds the corrected position of solved caches: when it is
  // the final coordinates already confirmed, the move is expected, not a problem
  const isConfirmedFinal =
    !row.publishedKnown &&
    match.finalStatus === 'validated' &&
    match.finalLat != null &&
    match.finalLon != null &&
    distanceMeters(
      { lat: match.finalLat, lon: match.finalLon },
      { lat: row.lat, lon: row.lon },
    ) <= SAME_POINT_M;
  if (isConfirmedFinal) return { data, changes };

  const doubtful =
    !row.publishedKnown &&
    match.lat != null &&
    match.lon != null &&
    distanceMeters(
      { lat: match.lat, lon: match.lon },
      { lat: row.lat, lon: row.lon },
    ) > POSITION_CHANGE_THRESHOLD_M;
  if (doubtful) {
    report.positionsNotApplied.push(row.title);
    item.problems.push({
      code: 'POSITION_MOVED',
      blocking: false,
      message: `The position moved by more than ${POSITION_CHANGE_THRESHOLD_M} m in a file that does not tell published from corrected positions: it is not applied`,
    });
    return { data, changes };
  }
  Object.assign(data, { lat: row.lat, lon: row.lon }, geoQueueFields(true));
  changes.push({
    field: 'position',
    from: positionText(match.lat, match.lon),
    to: positionText(row.lat, row.lon),
  });
  return { data, changes };
}

function newPuzzle(
  collectionId: string,
  sortOrder: number,
  row: ParsedCache,
): CreatePuzzleData {
  const { gcCode, difficulty, terrain, hint, spoiler, checkerUrl, lat, lon } =
    row;
  return Object.fromEntries(
    Object.entries({
      collectionId,
      sortOrder,
      title: row.title,
      gcCode,
      difficulty,
      terrain,
      hint,
      spoiler,
      checkerUrl,
      lat,
      lon,
      ...(lat !== undefined && geoQueueFields(true)),
    }).filter(([, v]) => v !== undefined),
  ) as unknown as CreatePuzzleData;
}

function validatedFinal(position: LatLon): FinalCoordsData {
  return {
    finalLat: position.lat,
    finalLon: position.lon,
    finalStatus: 'validated',
    finalProposedById: null,
    finalProposedAt: null,
    finalValidatedAt: new Date(),
  };
}
