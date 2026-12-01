import { parse } from 'csv-parse/sync';
import type {
  PuzzleRepository,
  CreatePuzzleData,
} from '../repositories/puzzle.repository.js';
import { parseCoords } from '../lib/coords.js';
import { geoQueueFields } from '../lib/geo-queue.js';
import { assertImportPositions } from './puzzle.service.js';
import { applyImportFieldModes } from '../lib/field-modes.js';
import type { ImportResult } from './gpx-import.service.js';

/** Maps a CSV column name to a target puzzle field name. */
export type ColumnMapping = Record<string, string>;

/** Puzzle field names that can be targeted by a column mapping. */
const VALID_FIELDS = new Set([
  'title',
  'gcCode',
  'difficulty',
  'terrain',
  'coords',
  'hint',
  'spoiler',
  'checkerUrl',
]);

/**
 * Parses a CSV string and bulk-inserts rows as puzzles using the provided
 * column-to-field mapping.
 * Throws 400 if the CSV cannot be parsed or if no column is mapped to 'title'.
 */
export class CsvImportService {
  constructor(private readonly repo: PuzzleRepository) {}

  /**
   * Imports CSV rows as puzzles in the given collection, applying the template
   * field modes (disabled fields dropped, missing required fields: 400).
   * Rows where the mapped title value is empty are skipped silently.
   * Throws 404 if the collection does not exist.
   */
  async import(
    collectionId: string,
    csvContent: string,
    mapping: ColumnMapping,
  ): Promise<ImportResult> {
    // Validate that at least one column is mapped to 'title'
    const hasTitleMapping = Object.values(mapping).includes('title');
    if (!hasTitleMapping) {
      throw Object.assign(
        new Error("Column mapping must include a field mapped to 'title'"),
        { statusCode: 400 },
      );
    }

    let records: Record<string, string>[];
    try {
      records = parse(csvContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      }) as Record<string, string>[];
    } catch {
      throw Object.assign(new Error('Invalid CSV file'), { statusCode: 400 });
    }

    if (records.length === 0) return { created: 0, ignoredFields: [] };

    const startOrder = await this.repo.findNextSortOrder(collectionId);

    const puzzles = records
      .map((row, i) => {
        const puzzle: Record<string, unknown> = {
          collectionId,
          sortOrder: startOrder + i,
        };

        for (const [columnName, fieldKey] of Object.entries(mapping)) {
          if (!VALID_FIELDS.has(fieldKey)) continue;
          const raw = row[columnName] ?? '';
          if (raw === '') continue;

          if (fieldKey === 'difficulty' || fieldKey === 'terrain') {
            const n = parseFloat(raw);
            if (!isNaN(n)) puzzle[fieldKey] = n;
          } else if (fieldKey === 'coords') {
            // Unparsable coordinates are skipped, like non-numeric ratings
            Object.assign(puzzle, parseCoords(raw));
          } else {
            puzzle[fieldKey] = raw;
          }
        }

        return puzzle;
      })
      .filter(
        (p): p is typeof p & { title: string } =>
          typeof p.title === 'string' && p.title.length > 0,
      );

    if (puzzles.length === 0) return { created: 0, ignoredFields: [] };

    const modes = await this.repo.findTemplateModes(collectionId);
    if (!modes) {
      throw Object.assign(new Error('Collection not found'), {
        statusCode: 404,
      });
    }
    const { rows, ignoredFields } = applyImportFieldModes(modes, puzzles);

    assertImportPositions(
      rows.map((p) => ({
        label: p.title,
        gcCode: p['gcCode'] as string | undefined,
        hasPosition: p['lat'] !== undefined,
      })),
    );

    // Queued for geocoding after the template modes, which may drop the position
    const created = await this.repo.createMany(
      rows.map((r) =>
        r['lat'] !== undefined ? { ...r, ...geoQueueFields(true) } : r,
      ) as unknown as CreatePuzzleData[],
    );
    return { created, ignoredFields };
  }
}
