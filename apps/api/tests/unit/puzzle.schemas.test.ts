import { describe, it, expect } from 'vitest';
import {
  createPuzzleBodySchema,
  updatePuzzleBodySchema,
} from '../../src/routes/puzzle.schemas.js';

describe('puzzle rating schemas', () => {
  it.each([1, 2.5, 5])('accepts %s', (rating) => {
    expect(
      createPuzzleBodySchema.safeParse({
        title: 'A',
        difficulty: rating,
        terrain: rating,
      }).success,
    ).toBe(true);
    expect(updatePuzzleBodySchema.safeParse({ terrain: rating }).success).toBe(
      true,
    );
  });

  it.each([2.3, 0.5, 5.5])('rejects %s', (rating) => {
    expect(
      createPuzzleBodySchema.safeParse({ title: 'A', difficulty: rating })
        .success,
    ).toBe(false);
    expect(
      updatePuzzleBodySchema.safeParse({ difficulty: rating }).success,
    ).toBe(false);
  });

  it('accepts null to clear a rating on update', () => {
    expect(updatePuzzleBodySchema.safeParse({ difficulty: null }).success).toBe(
      true,
    );
  });
});
