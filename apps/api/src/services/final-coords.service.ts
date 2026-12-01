import type {
  FinalCoordsData,
  PuzzleRepository,
  PuzzleRow,
} from '../repositories/puzzle.repository.js';
import {
  filterPuzzleFields,
  toPosition,
  type FilteredPuzzle,
} from './puzzle.service.js';

const CLEARED: FinalCoordsData = {
  finalLat: null,
  finalLon: null,
  finalStatus: 'none',
  finalProposedById: null,
  finalProposedAt: null,
  finalValidatedAt: null,
};

const httpError = (statusCode: number, message: string): Error =>
  Object.assign(new Error(message), { statusCode });

/**
 * Final coordinates of a puzzle: a member proposes them (pending), the owner
 * validates or rejects them, or sets them directly. While a proposal is pending,
 * no other member can replace it.
 *
 * Access control: routes require membership; owner-only actions use requireOwner,
 * and withdrawing a proposal is checked here (proposer or owner).
 */
export class FinalCoordsService {
  constructor(private readonly repo: PuzzleRepository) {}

  /**
   * Proposes final coordinates (`none` > `pending`).
   * Throws 409 if coordinates are already pending or validated, 400 if the
   * coordinates are invalid or disabled by the template, 404 if no puzzle.
   */
  async propose(
    collectionId: string,
    puzzleId: string,
    userId: string,
    coords: string,
  ): Promise<FilteredPuzzle> {
    const puzzle = await this.findWithCoords(collectionId, puzzleId);
    const { lat, lon } = toPosition(coords);
    const written = await this.repo.updateFinal(
      puzzleId,
      {
        ...CLEARED,
        finalLat: lat,
        finalLon: lon,
        finalStatus: 'pending',
        finalProposedById: userId,
        finalProposedAt: new Date(),
      },
      'none',
    );
    if (written === 0) throw this.conflict(puzzle);
    return this.reload(collectionId, puzzleId);
  }

  /**
   * Withdraws (proposer) or rejects (owner) a pending proposal (`pending` > `none`).
   * Throws 403 for another member, 409 if nothing is pending, 404 if no puzzle.
   */
  async withdraw(
    collectionId: string,
    puzzleId: string,
    userId: string,
    isOwner: boolean,
  ): Promise<FilteredPuzzle> {
    const puzzle = await this.findWithCoords(collectionId, puzzleId);
    if (puzzle.finalStatus !== 'pending') {
      throw httpError(409, 'No final coordinates are pending validation');
    }
    if (!isOwner && puzzle.finalProposedById !== userId) {
      throw httpError(
        403,
        'Only the proposer or the collection owner can withdraw this proposal',
      );
    }
    const written = await this.repo.updateFinal(puzzleId, CLEARED, 'pending');
    if (written === 0) {
      throw httpError(409, 'No final coordinates are pending validation');
    }
    return this.reload(collectionId, puzzleId);
  }

  /**
   * Validates a pending proposal (`pending` > `validated`). Owner only (route).
   * Throws 409 if nothing is pending, 404 if no puzzle.
   */
  async validate(
    collectionId: string,
    puzzleId: string,
  ): Promise<FilteredPuzzle> {
    const puzzle = await this.findWithCoords(collectionId, puzzleId);
    const written = await this.repo.updateFinal(
      puzzleId,
      {
        finalLat: puzzle.finalLat,
        finalLon: puzzle.finalLon,
        finalStatus: 'validated',
        finalProposedById: puzzle.finalProposedById,
        finalProposedAt: puzzle.finalProposedAt,
        finalValidatedAt: new Date(),
      },
      'pending',
    );
    if (written === 0) {
      throw httpError(409, 'No final coordinates are pending validation');
    }
    return this.reload(collectionId, puzzleId);
  }

  /**
   * Sets final coordinates directly as validated, or clears them with null or
   * blank text. Owner only (route). Replaces a pending proposal.
   * Throws 400 for invalid coordinates or a template disabling them, 404 if no puzzle.
   */
  async set(
    collectionId: string,
    puzzleId: string,
    coords: string | null,
  ): Promise<FilteredPuzzle> {
    await this.findWithCoords(collectionId, puzzleId);
    if (!coords?.trim()) {
      await this.repo.updateFinal(puzzleId, CLEARED);
    } else {
      const { lat, lon } = toPosition(coords);
      await this.repo.updateFinal(puzzleId, {
        ...CLEARED,
        finalLat: lat,
        finalLon: lon,
        finalStatus: 'validated',
        finalValidatedAt: new Date(),
      });
    }
    return this.reload(collectionId, puzzleId);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  /** Loads the puzzle; 404 if missing, 400 if the template disables coordinates. */
  private async findWithCoords(
    collectionId: string,
    puzzleId: string,
  ): Promise<PuzzleRow> {
    const puzzle = await this.repo.findById(collectionId, puzzleId);
    if (!puzzle) throw httpError(404, 'Puzzle not found');
    if (puzzle.collection.templateSnapshot.coordsMode === 'disabled') {
      throw httpError(400, 'Coordinates are disabled by the template');
    }
    return puzzle;
  }

  private async reload(
    collectionId: string,
    puzzleId: string,
  ): Promise<FilteredPuzzle> {
    const puzzle = await this.repo.findById(collectionId, puzzleId);
    if (!puzzle) throw httpError(404, 'Puzzle not found');
    return filterPuzzleFields(puzzle);
  }

  private conflict(puzzle: PuzzleRow): Error {
    return puzzle.finalStatus === 'validated'
      ? httpError(409, 'Final coordinates are already validated by the owner')
      : httpError(
          409,
          'Final coordinates are pending owner validation and cannot be replaced',
        );
  }
}
