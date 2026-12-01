import { describe, it, expect } from 'vitest';
import {
  assertFieldModes,
  applyImportFieldModes,
  type FieldModes,
} from '../../src/lib/field-modes.js';

const modes: FieldModes = {
  gcCodeMode: 'required',
  difficultyMode: 'optional',
  terrainMode: 'disabled',
  coordsMode: 'required',
  hintMode: 'disabled',
  spoilerMode: 'optional',
};

describe('assertFieldModes', () => {
  it('accepts a complete create request', () => {
    expect(() =>
      assertFieldModes(modes, { gcCode: 'GC1', coords: '48 2' }, false),
    ).not.toThrow();
  });

  it('lists required fields missing or blank on create', () => {
    expect(() => assertFieldModes(modes, { gcCode: ' ' }, false)).toThrow(
      /required by the template: gcCode, coords/,
    );
  });

  it('rejects a value on a disabled field but tolerates null or empty', () => {
    expect(() =>
      assertFieldModes(
        modes,
        { gcCode: 'GC1', coords: '48 2', terrain: 2 },
        false,
      ),
    ).toThrow(/disabled by the template: terrain/);
    expect(() =>
      assertFieldModes(
        modes,
        { gcCode: 'GC1', coords: '48 2', terrain: null, hint: '' },
        false,
      ),
    ).not.toThrow();
  });

  it('only checks the written fields on update', () => {
    expect(() => assertFieldModes(modes, { title: 'x' }, true)).not.toThrow();
    expect(() => assertFieldModes(modes, { gcCode: null }, true)).toThrow(
      /required by the template: gcCode/,
    );
  });

  it('sets statusCode 400 on the error', () => {
    try {
      assertFieldModes(modes, {}, false);
      expect.unreachable();
    } catch (e) {
      expect(e).toMatchObject({ statusCode: 400 });
    }
  });
});

describe('applyImportFieldModes', () => {
  const rows = [
    { title: 'A', gcCode: 'GC1', lat: 48, lon: 2, terrain: 2, hint: 'h' },
    { title: 'B', gcCode: 'GC2', lat: 48, lon: 2 },
  ];

  it('drops disabled fields and reports them once', () => {
    const { rows: kept, ignoredFields } = applyImportFieldModes(modes, rows);

    expect(kept[0]).toEqual({ title: 'A', gcCode: 'GC1', lat: 48, lon: 2 });
    expect(ignoredFields).toEqual(['terrain', 'hint']);
  });

  it('refuses rows missing a required field, listing them', () => {
    expect(() =>
      applyImportFieldModes(modes, [{ title: 'C', lat: 48, lon: 2 }]),
    ).toThrow(/C \(gcCode\)/);
  });

  it('reads the position from lat/lon for the coordinates mode', () => {
    expect(() =>
      applyImportFieldModes(modes, [{ title: 'D', gcCode: 'GC3' }]),
    ).toThrow(/D \(coords\)/);
  });
});
