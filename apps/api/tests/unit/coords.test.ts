import { describe, it, expect } from 'vitest';
import { parseCoords } from '../../src/lib/coords.js';

describe('parseCoords', () => {
  it('parses the geocaching notation (degrees and decimal minutes)', () => {
    expect(parseCoords('N 48° 51.500 E 002° 21.000')).toEqual({
      lat: 48.858333,
      lon: 2.35,
    });
  });

  it('parses the geocaching notation without degree signs or spaces', () => {
    expect(parseCoords('N48 51.500 E2 21.000')).toEqual({
      lat: 48.858333,
      lon: 2.35,
    });
  });

  it('applies S and W hemispheres as negative values', () => {
    expect(parseCoords('S 33° 52.000 W 070° 39.000')).toEqual({
      lat: -33.866667,
      lon: -70.65,
    });
  });

  it('accepts lowercase hemispheres and a comma decimal separator in minutes', () => {
    expect(parseCoords('n 48° 51,500 e 002° 21,000')).toEqual({
      lat: 48.858333,
      lon: 2.35,
    });
  });

  it('parses hemisphere letters without minutes (whole degrees)', () => {
    expect(parseCoords('N 48 E 2')).toEqual({ lat: 48, lon: 2 });
  });

  it('parses decimal degrees separated by a comma', () => {
    expect(parseCoords('48.8583,2.2945')).toEqual({
      lat: 48.8583,
      lon: 2.2945,
    });
  });

  it('parses decimal degrees separated by spaces, semicolon or comma and space', () => {
    expect(parseCoords('48.8583 2.2945')).toEqual({
      lat: 48.8583,
      lon: 2.2945,
    });
    expect(parseCoords('48.8583; 2.2945')).toEqual({
      lat: 48.8583,
      lon: 2.2945,
    });
    expect(parseCoords(' -33.5, -70.25 ')).toEqual({ lat: -33.5, lon: -70.25 });
  });

  it('parses the legacy CSV form with a dash between positive values', () => {
    expect(parseCoords('48.850293-2.349241')).toEqual({
      lat: 48.850293,
      lon: 2.349241,
    });
  });

  it('rounds to 6 decimals (about 10 cm)', () => {
    expect(parseCoords('48.123456789,2.987654321')).toEqual({
      lat: 48.123457,
      lon: 2.987654,
    });
  });

  it('returns null for out-of-range values', () => {
    expect(parseCoords('91,2')).toBeNull();
    expect(parseCoords('48,181')).toBeNull();
    expect(parseCoords('N 48° 61.000 E 002° 21.000')).toBeNull();
    expect(parseCoords('N 95° 00.000 E 002° 21.000')).toBeNull();
  });

  it('returns null for text that is not coordinates', () => {
    expect(parseCoords('')).toBeNull();
    expect(parseCoords('somewhere near the bridge')).toBeNull();
    expect(parseCoords('48.85')).toBeNull();
    expect(parseCoords('S 1 W')).toBeNull();
  });
});
