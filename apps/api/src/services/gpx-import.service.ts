import type { PuzzleRepository } from '../repositories/puzzle.repository.js';
import type { ParsedWaypoint } from './gpx-parser.service.js';
import { assertImportPositions } from './puzzle.service.js';
import { applyImportFieldModes } from '../lib/field-modes.js';

/** Outcome of an import: puzzles created and fields dropped because the template disables them. */
export interface ImportResult {
  created: number;
  ignoredFields: string[];
}

/**
 * Bulk-imports parsed GPX waypoints as puzzles in a collection.
 * sortOrder is assigned starting from the current collection maximum + 1.
 */
export class GpxImportService {
  constructor(private readonly repo: PuzzleRepository) {}

  /**
   * Inserts all waypoints as puzzles in the given collection, applying the
   * template field modes (disabled fields dropped, missing required fields: 400).
   * Throws 404 if the collection does not exist.
   */
  async import(
    collectionId: string,
    waypoints: ParsedWaypoint[],
  ): Promise<ImportResult> {
    if (waypoints.length === 0) return { created: 0, ignoredFields: [] };

    const modes = await this.repo.findTemplateModes(collectionId);
    if (!modes) {
      throw Object.assign(new Error('Collection not found'), {
        statusCode: 404,
      });
    }
    const { rows, ignoredFields } = applyImportFieldModes(modes, waypoints);

    assertImportPositions(
      rows.map((wp) => ({
        label: wp.title,
        gcCode: wp.gcCode,
        hasPosition: wp.lat !== undefined,
      })),
    );

    const startOrder = await this.repo.findNextSortOrder(collectionId);

    const data = rows.map((wp, i) => ({
      collectionId,
      sortOrder: startOrder + i,
      title: wp.title,
      gcCode: wp.gcCode,
      difficulty: wp.difficulty,
      terrain: wp.terrain,
      lat: wp.lat,
      lon: wp.lon,
      hint: wp.hint,
    }));

    return { created: await this.repo.createMany(data), ignoredFields };
  }
}
