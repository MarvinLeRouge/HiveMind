import { describe, it, expect } from 'vitest';
import { formatCoords } from '../../src/lib/coords';

describe('formatCoords', () => {
  it('formats a position in the geocaching notation', () => {
    expect(formatCoords(48.858333, 2.35)).toBe('N 48° 51.500 E 002° 21.000');
  });

  it('uses S and W for negative values and pads degrees and minutes', () => {
    expect(formatCoords(-3.0751, -70.65)).toBe('S 03° 04.506 W 070° 39.000');
  });

  it('carries minutes that round to 60 into the degrees', () => {
    expect(formatCoords(48.9999999, 2)).toBe('N 49° 00.000 E 002° 00.000');
  });

  it('returns an empty string when the position is not set', () => {
    expect(formatCoords(null, 2)).toBe('');
    expect(formatCoords(48, undefined)).toBe('');
  });
});
