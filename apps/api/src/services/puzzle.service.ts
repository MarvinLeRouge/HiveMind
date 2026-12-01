import type {
  PuzzleRepository,
  PuzzleRow,
  WorkerSummary,
  CreatePuzzleData,
  UpdatePuzzleData,
} from '../repositories/puzzle.repository.js';
import { parseCoords, type LatLon } from '../lib/coords.js';
import { assertFieldModes } from '../lib/field-modes.js';
import { geoQueueFields } from '../lib/geo-queue.js';

/** Valid forward-only status transitions for a puzzle. */
const STATUS_TRANSITIONS: Record<string, string[]> = {
  open: ['in_progress'],
  in_progress: ['solved'],
  solved: ['verified'],
  verified: [],
};

/**
 * A puzzle response with only the fields enabled by the collection's template
 * snapshot. Fields not enabled by the template are omitted entirely.
 */
export type FilteredPuzzle = {
  id: string;
  collectionId: string;
  sortOrder: number;
  title: string;
  description?: string | null;
  status: string;
  workers: WorkerSummary[];
  checkerUrl: string | null;
  updatedAt: Date;
  gcCode?: string | null;
  difficulty?: number | null;
  terrain?: number | null;
  lat?: number | null;
  lon?: number | null;
  final?: FinalCoords;
  geo?: GeoInfo;
  hint?: string | null;
  spoiler?: string | null;
  customFields?: unknown;
};

/** Final coordinates of a puzzle with their validation status. */
export type FinalCoords = {
  lat: number | null;
  lon: number | null;
  status: string;
  proposedBy: WorkerSummary | null;
  proposedAt: Date | null;
  validatedAt: Date | null;
};

/** Address of the published position, filled by the geocoding worker. */
export type GeoInfo = {
  status: string;
  address: string | null;
  postcode: string | null;
  city: string | null;
  department: string | null;
  departmentCode: string | null;
  region: string | null;
  country: string | null;
  countryCode: string | null;
};

/**
 * Input shape for creating a puzzle (sortOrder assigned automatically).
 * The position is given as text in `coords` and stored as lat/lon.
 */
export type CreatePuzzleInput = Omit<
  CreatePuzzleData,
  'collectionId' | 'sortOrder' | 'lat' | 'lon'
> & { coords?: string };

/** Input shape for patching a puzzle; `coords: null` clears the position. */
export type UpdatePuzzleInput = Omit<UpdatePuzzleData, 'lat' | 'lon'> & {
  coords?: string | null;
};

/**
 * Business logic for puzzles.
 *
 * Access control (membership / ownership) is enforced by the requireMember and
 * requireOwner HTTP middlewares. This service handles:
 * - Template-driven field filtering on list/get responses
 * - Auto sortOrder assignment on create
 * - Forward-only status transition validation
 * - Claim / unclaim ownership checks
 */
export class PuzzleService {
  constructor(private readonly repo: PuzzleRepository) {}

  /**
   * Returns all puzzles for a collection, with template-filtered fields.
   */
  async list(collectionId: string): Promise<FilteredPuzzle[]> {
    const puzzles = await this.repo.findAllByCollection(collectionId);
    return puzzles.map((p) => filterPuzzleFields(p));
  }

  /**
   * Returns a single puzzle by ID within a collection.
   * Throws 404 if the puzzle does not exist.
   */
  async getById(
    collectionId: string,
    puzzleId: string,
  ): Promise<FilteredPuzzle> {
    const puzzle = await this.repo.findById(collectionId, puzzleId);
    if (!puzzle) throw this.notFound();
    return filterPuzzleFields(puzzle);
  }

  /**
   * Creates a puzzle, appending it at the end of the collection's sort order.
   */
  async create(
    collectionId: string,
    data: CreatePuzzleInput,
  ): Promise<FilteredPuzzle> {
    const modes = await this.repo.findTemplateModes(collectionId);
    if (!modes) {
      throw Object.assign(new Error('Collection not found'), {
        statusCode: 404,
      });
    }
    assertFieldModes(modes, data, false);
    const { coords, ...rest } = data;
    const position = coords?.trim()
      ? { ...toPosition(coords), ...geoQueueFields(true) }
      : {};
    assertPositionWithGcCode(rest.gcCode, 'lat' in position);
    const sortOrder = await this.repo.findNextSortOrder(collectionId);
    const puzzle = await this.repo.create({
      collectionId,
      sortOrder,
      ...rest,
      ...position,
    });
    return filterPuzzleFields(puzzle);
  }

  /**
   * Updates a puzzle's fields.
   * Throws 404 if the puzzle does not exist.
   * Throws 422 if the requested status transition is invalid.
   */
  async update(
    collectionId: string,
    puzzleId: string,
    data: UpdatePuzzleInput,
  ): Promise<FilteredPuzzle> {
    const puzzle = await this.repo.findById(collectionId, puzzleId);
    if (!puzzle) throw this.notFound();

    if (data.status !== undefined) {
      const allowed = STATUS_TRANSITIONS[puzzle.status] ?? [];
      if (!allowed.includes(data.status)) {
        throw Object.assign(
          new Error(
            `Invalid status transition: ${puzzle.status} → ${data.status}`,
          ),
          { statusCode: 422 },
        );
      }
    }

    assertFieldModes(puzzle.collection.templateSnapshot, data, true);
    const { coords, ...rest } = data;
    const position: Pick<UpdatePuzzleData, 'lat' | 'lon' | 'geoStatus'> =
      coords === undefined
        ? {}
        : coords?.trim()
          ? { ...toPosition(coords), ...geoQueueFields(true) }
          : { lat: null, lon: null, ...geoQueueFields(false) };
    // Checked only when the request writes one of the two fields, so a puzzle saved
    // before the rule existed can still be edited (status, title...)
    if (data.gcCode !== undefined || coords !== undefined) {
      const gcCode = data.gcCode !== undefined ? data.gcCode : puzzle.gcCode;
      const hasPosition =
        coords !== undefined ? position.lat != null : puzzle.lat != null;
      assertPositionWithGcCode(gcCode, hasPosition);
    }
    const updated = await this.repo.update(puzzleId, { ...rest, ...position });
    return filterPuzzleFields(updated);
  }

  /**
   * Deletes a puzzle and all its notes and attempts (cascade).
   * Throws 404 if the puzzle does not exist.
   */
  async delete(collectionId: string, puzzleId: string): Promise<void> {
    const puzzle = await this.repo.findById(collectionId, puzzleId);
    if (!puzzle) throw this.notFound();
    await this.repo.delete(puzzleId);
  }

  /**
   * Bulk-updates the sortOrder of puzzles in a collection.
   */
  async reorder(
    collectionId: string,
    items: { id: string; sortOrder: number }[],
  ): Promise<void> {
    await this.repo.reorder(collectionId, items);
  }

  /**
   * Marks the current user as working on a puzzle (idempotent, non-exclusive).
   * Throws 404 if the puzzle does not exist.
   */
  async claim(
    collectionId: string,
    puzzleId: string,
    userId: string,
  ): Promise<void> {
    const puzzle = await this.repo.findById(collectionId, puzzleId);
    if (!puzzle) throw this.notFound();
    await this.repo.addWorker(puzzleId, userId);
  }

  /**
   * Removes the current user from the puzzle's workers list.
   * Throws 404 if the puzzle does not exist.
   */
  async unclaim(
    collectionId: string,
    puzzleId: string,
    userId: string,
  ): Promise<void> {
    const puzzle = await this.repo.findById(collectionId, puzzleId);
    if (!puzzle) throw this.notFound();
    await this.repo.removeWorker(puzzleId, userId);
  }

  /**
   * Queues the puzzle for reverse geocoding again (after a failure, or to refresh
   * the address). Throws 404 if no puzzle, 400 if it has no position.
   */
  async requeueGeocoding(
    collectionId: string,
    puzzleId: string,
  ): Promise<FilteredPuzzle> {
    const puzzle = await this.repo.findById(collectionId, puzzleId);
    if (!puzzle) throw this.notFound();
    if (puzzle.lat == null || puzzle.lon == null) {
      throw Object.assign(new Error('The puzzle has no position to geocode'), {
        statusCode: 400,
      });
    }
    const updated = await this.repo.update(puzzleId, geoQueueFields(true));
    return filterPuzzleFields(updated);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private notFound(): Error {
    return Object.assign(new Error('Puzzle not found'), { statusCode: 404 });
  }
}

/** A geocache (non-empty GC code) needs a position; throws 400 otherwise. */
export function assertPositionWithGcCode(
  gcCode: string | null | undefined,
  hasPosition: boolean,
): void {
  if (gcCode?.trim() && !hasPosition) {
    throw Object.assign(
      new Error('Coordinates are required when a GC code is set'),
      { statusCode: 400 },
    );
  }
}

/**
 * Refuses an import where a geocache (non-empty GC code) has no position, listing
 * the offending puzzles so the file can be fixed. Throws 400.
 */
export function assertImportPositions(
  puzzles: { label: string; gcCode?: string; hasPosition: boolean }[],
): void {
  const missing = puzzles.filter((p) => p.gcCode?.trim() && !p.hasPosition);
  if (missing.length === 0) return;
  const shown = missing.slice(0, 10).map((p) => p.label);
  const more = missing.length > 10 ? ` and ${missing.length - 10} more` : '';
  throw Object.assign(
    new Error(
      `Coordinates are required when a GC code is set: ${shown.join(', ')}${more}`,
    ),
    { statusCode: 400 },
  );
}

/** Parses position text from a request; throws 400 when it is not valid coordinates. */
export function toPosition(coords: string): LatLon {
  const position = parseCoords(coords);
  if (!position) {
    throw Object.assign(
      new Error(
        'Invalid coordinates: use N 48° 51.500 E 002° 21.000 or 48.85, 2.35',
      ),
      { statusCode: 400 },
    );
  }
  return position;
}

/** Strips fields disabled in the collection's template snapshot from the puzzle. */
export function filterPuzzleFields(puzzle: PuzzleRow): FilteredPuzzle {
  const snap = puzzle.collection.templateSnapshot;
  const result: FilteredPuzzle = {
    id: puzzle.id,
    collectionId: puzzle.collectionId,
    sortOrder: puzzle.sortOrder,
    title: puzzle.title,
    description: puzzle.description,
    status: puzzle.status,
    workers: puzzle.workers.map((w) => w.user),
    checkerUrl: puzzle.checkerUrl,
    updatedAt: puzzle.updatedAt,
  };

  if (snap.gcCodeMode !== 'disabled') result.gcCode = puzzle.gcCode;
  if (snap.difficultyMode !== 'disabled') result.difficulty = puzzle.difficulty;
  if (snap.terrainMode !== 'disabled') result.terrain = puzzle.terrain;
  if (snap.coordsMode !== 'disabled') {
    result.lat = puzzle.lat;
    result.lon = puzzle.lon;
    result.final = {
      lat: puzzle.finalLat,
      lon: puzzle.finalLon,
      status: puzzle.finalStatus,
      proposedBy: puzzle.finalProposedBy,
      proposedAt: puzzle.finalProposedAt,
      validatedAt: puzzle.finalValidatedAt,
    };
    result.geo = {
      status: puzzle.geoStatus,
      address: puzzle.geoAddress,
      postcode: puzzle.geoPostcode,
      city: puzzle.geoCity,
      department: puzzle.geoDepartment,
      departmentCode: puzzle.geoDepartmentCode,
      region: puzzle.geoRegion,
      country: puzzle.geoCountry,
      countryCode: puzzle.geoCountryCode,
    };
  }
  if (snap.hintMode !== 'disabled') result.hint = puzzle.hint;
  if (snap.spoilerMode !== 'disabled') result.spoiler = puzzle.spoiler;
  if (
    snap.customField1Mode !== 'disabled' ||
    snap.customField2Mode !== 'disabled'
  )
    result.customFields = puzzle.customFields;

  return result;
}
