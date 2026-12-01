import type {
  CreatePuzzleData,
  FinalCoordsData,
  ImportWrites,
  PuzzleRepository,
  PuzzleRow,
  UpdatePuzzleData,
} from '../repositories/puzzle.repository.js';
import type { ParsedCache, ParsedGpx } from './gpx-parser.service.js';
import { assertImportPositions } from './puzzle.service.js';
import { applyImportFieldModes } from '../lib/field-modes.js';
import { distanceMeters, type LatLon } from '../lib/coords.js';
import { geoQueueFields } from '../lib/geo-queue.js';

/** Outcome of an import: puzzles created and fields dropped because the template disables them. */
export interface ImportResult {
  created: number;
  ignoredFields: string[];
}

/** Detailed outcome of a GPX import. */
export interface GpxImportReport extends ImportResult {
  /** Existing puzzles refreshed (matched by GC code, or by title without one). */
  updated: number;
  /** Waypoints of the file that are not geocaches. */
  skippedWaypoints: number;
  /** Corrected positions stored as validated final coordinates. */
  finalsSet: number;
  /** Puzzles whose corrected position was left alone (final coordinates already pending or set). */
  finalsSkipped: string[];
  /** Puzzles whose position moved beyond the threshold in a file that cannot tell published from corrected positions. */
  positionsNotApplied: string[];
}

/**
 * Beyond this move, a position from a file that cannot tell published from
 * corrected coordinates (geocaching.com) is treated as a probable correction.
 */
export const POSITION_CHANGE_THRESHOLD_M = 50;

/**
 * Imports the geocaches of a GPX file into a collection.
 *
 * - A puzzle with the same GC code (or the same title, for a cache without one)
 *   is updated: title, published position, ratings and hint. Its status, notes,
 *   attempts and final coordinates are never touched.
 * - A corrected position (c:geo, GSAK) becomes validated final coordinates, since
 *   only the owner imports, unless final coordinates are already pending or set.
 * - Template field modes apply: disabled fields are dropped and reported, missing
 *   required ones refuse the import.
 *
 * All writes happen in one transaction.
 */
export class GpxImportService {
  constructor(private readonly repo: PuzzleRepository) {}

  /**
   * Imports the parsed file. Throws 404 if the collection does not exist and 400
   * when the template modes or the GC code position rule refuse it.
   */
  async import(
    collectionId: string,
    parsed: ParsedGpx,
  ): Promise<GpxImportReport> {
    const report: GpxImportReport = {
      created: 0,
      updated: 0,
      skippedWaypoints: parsed.skippedWaypoints,
      ignoredFields: [],
      finalsSet: 0,
      finalsSkipped: [],
      positionsNotApplied: [],
    };
    if (parsed.caches.length === 0) return report;

    const modes = await this.repo.findTemplateModes(collectionId);
    if (!modes) {
      throw Object.assign(new Error('Collection not found'), {
        statusCode: 404,
      });
    }
    const { rows, ignoredFields } = applyImportFieldModes(modes, parsed.caches);
    report.ignoredFields = ignoredFields;
    const coordsEnabled = modes.coordsMode !== 'disabled';

    assertImportPositions(
      rows.map((r) => ({
        label: r.title,
        gcCode: r.gcCode,
        hasPosition: r.lat !== undefined,
      })),
    );

    const existing = await this.repo.findAllByCollection(collectionId);
    const byGcCode = new Map(
      existing.filter((p) => p.gcCode).map((p) => [p.gcCode!.toUpperCase(), p]),
    );
    const byTitle = new Map(
      existing.filter((p) => !p.gcCode).map((p) => [p.title, p]),
    );

    const writes: ImportWrites = { create: [], update: [], finals: [] };
    let sortOrder = await this.repo.findNextSortOrder(collectionId);

    for (const row of rows) {
      const match = row.gcCode
        ? byGcCode.get(row.gcCode)
        : byTitle.get(row.title);
      const corrected = coordsEnabled ? row.corrected : undefined;

      if (!match) {
        writes.create.push({
          ...newPuzzle(collectionId, sortOrder++, row),
          ...(corrected && {
            finalLat: corrected.lat,
            finalLon: corrected.lon,
            finalStatus: 'validated' as const,
            finalValidatedAt: new Date(),
          }),
        });
        if (corrected) report.finalsSet++;
        continue;
      }

      writes.update.push({
        id: match.id,
        data: refresh(match, row, report),
      });
      if (!corrected) continue;
      if (match.finalStatus === 'none') {
        writes.finals.push({ id: match.id, data: validatedFinal(corrected) });
        report.finalsSet++;
      } else {
        report.finalsSkipped.push(row.title);
      }
    }

    await this.repo.applyImport(writes);
    report.created = writes.create.length;
    report.updated = writes.update.length;
    return report;
  }
}

/** Fields refreshed on an existing puzzle; a doubtful position move is reported, not applied. */
function refresh(
  match: PuzzleRow,
  row: ParsedCache,
  report: GpxImportReport,
): UpdatePuzzleData {
  const data: UpdatePuzzleData = { title: row.title };
  if (row.difficulty !== undefined) data.difficulty = row.difficulty;
  if (row.terrain !== undefined) data.terrain = row.terrain;
  if (row.hint !== undefined) data.hint = row.hint;
  if (row.lat === undefined || row.lon === undefined) return data;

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
  } else {
    data.lat = row.lat;
    data.lon = row.lon;
    if (row.lat !== match.lat || row.lon !== match.lon) {
      Object.assign(data, geoQueueFields(true));
    }
  }
  return data;
}

function newPuzzle(
  collectionId: string,
  sortOrder: number,
  row: ParsedCache,
): CreatePuzzleData {
  const { gcCode, difficulty, terrain, hint, lat, lon } = row;
  return Object.fromEntries(
    Object.entries({
      collectionId,
      sortOrder,
      title: row.title,
      gcCode,
      difficulty,
      terrain,
      hint,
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
