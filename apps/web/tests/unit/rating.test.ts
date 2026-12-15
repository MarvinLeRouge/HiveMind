import { describe, it, expect } from 'vitest';
import { RATINGS, formatRating } from '../../src/lib/rating';

describe('rating', () => {
  it('lists 1 to 5 by steps of 0.5', () => {
    expect(RATINGS).toEqual([1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5]);
  });

  it('formats with one decimal in the given locale', () => {
    expect(formatRating(2.5, 'en')).toBe('2.5');
    expect(formatRating(2.5, 'fr')).toBe('2,5');
    expect(formatRating(3, 'en')).toBe('3.0');
  });
});
