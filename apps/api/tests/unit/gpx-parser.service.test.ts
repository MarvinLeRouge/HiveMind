import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import { GpxParserService } from '../../src/services/gpx-parser.service.js';

const fixture = (name: string): string =>
  readFileSync(
    fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)),
    'utf8',
  );

const parser = new GpxParserService();

describe('GpxParserService.parse, geocaching.com export', () => {
  const { caches, skippedWaypoints } = parser.parse(
    fixture('geocaching-com.gpx'),
  );

  it('keeps only geocaches and counts the other waypoints', () => {
    expect(caches).toHaveLength(2);
    expect(skippedWaypoints).toBe(2);
  });

  it('maps the cache name, GC code, ratings and encoded hint', () => {
    expect(caches[0]).toEqual({
      title: 'Test series #1',
      gcCode: 'GCTEST1',
      difficulty: 2.5,
      terrain: 1.5,
      hint: 'Under the stone',
      lat: 45.1,
      lon: 5.7,
      publishedKnown: false,
    });
  });

  it('decodes entities and leaves an empty hint unset', () => {
    expect(caches[1]!.title).toBe('Test series #2 & more');
    expect(caches[1]).not.toHaveProperty('hint');
  });
});

describe('GpxParserService.parse, c:geo export', () => {
  const { caches, skippedWaypoints, adventureLabs } = parser.parse(
    fixture('cgeo.gpx'),
  );
  const byCode = (code: string) => caches.find((c) => c.gcCode === code)!;

  it('keeps the two caches and skips original coordinates and notes', () => {
    expect(caches.map((c) => c.gcCode)).toEqual(['GCTEST3', 'GCTEST4']);
    expect(skippedWaypoints).toBe(3);
  });

  it('reads the published position from LatBeforeCorrect and the corrected one from wpt', () => {
    expect(byCode('GCTEST3')).toMatchObject({
      lat: 45.25,
      lon: 5.85,
      publishedKnown: true,
      corrected: { lat: 45.3, lon: 5.9 },
    });
  });

  it('falls back to the Original Coordinates child waypoint', () => {
    expect(byCode('GCTEST4')).toMatchObject({
      lat: 45.35,
      lon: 5.95,
      publishedKnown: true,
      corrected: { lat: 45.4, lon: 6 },
    });
  });

  it('lists Adventure Labs apart, by name kept as text, instead of as caches', () => {
    expect(adventureLabs).toEqual(['007 Adventure lab']);
    expect(caches.some((c) => c.title === '007 Adventure lab')).toBe(false);
  });
});

describe('GpxParserService.parse, edge cases', () => {
  it('uses <name> as the title when the cache has no name', () => {
    const { caches } = parser.parse(fixture('sample.gpx'));
    expect(caches[0]).toMatchObject({ title: 'GC12345', gcCode: 'GC12345' });
  });

  it('does not report a correction when the listed and wpt positions match', () => {
    const xml = `<gpx><wpt lat="45.1" lon="5.1"><name>GCA</name><cache><name>A</name></cache>
      <wptExtension><LatBeforeCorrect>45.1</LatBeforeCorrect><LonBeforeCorrect>5.1</LonBeforeCorrect></wptExtension></wpt></gpx>`;
    const [cache] = parser.parse(xml).caches;
    expect(cache).toMatchObject({ publishedKnown: true, lat: 45.1 });
    expect(cache).not.toHaveProperty('corrected');
  });

  it('decodes numeric character references, as c:geo writes emojis', () => {
    const xml = `<gpx><wpt lat="45.1" lon="5.1"><name>GCA</name>
      <cache><name>Series #19 &#127907; &#x1F3A3; caf&#233; &amp; co</name>
      <encoded_hints>Pr&#232;s du pont</encoded_hints></cache></wpt></gpx>`;
    const [cache] = parser.parse(xml).caches;
    expect(cache!.title).toBe('Series #19 🎣 🎣 café & co');
    expect(cache!.hint).toBe('Près du pont');
  });

  it('returns no caches for an empty gpx element', () => {
    expect(parser.parse('<gpx></gpx>')).toEqual({
      caches: [],
      skippedWaypoints: 0,
      adventureLabs: [],
    });
  });

  it('throws 400 for non-XML input', () => {
    expect(() => parser.parse('not xml at all <<<')).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
  });

  it('throws 400 when the root element is not <gpx>', () => {
    expect(() => parser.parse('<kml></kml>')).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
  });
});
