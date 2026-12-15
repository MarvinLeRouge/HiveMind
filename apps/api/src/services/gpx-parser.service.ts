import { XMLParser } from 'fast-xml-parser';
import { parseCoords, type LatLon } from '../lib/coords.js';

/** A geocache read from a GPX file, ready to be imported as a puzzle. */
export interface ParsedCache {
  title: string;
  gcCode?: string;
  difficulty?: number;
  terrain?: number;
  hint?: string;
  /** Only set by the CSV import: GPX files carry neither. */
  spoiler?: string;
  checkerUrl?: string;
  /** Published (listing) position. */
  lat?: number;
  lon?: number;
  /**
   * True when the file tells the published position apart from a corrected one
   * (c:geo, GSAK). False when `<wpt>` may hold either (geocaching.com exports).
   */
  publishedKnown: boolean;
  /** Position corrected by the player, when the file says so. */
  corrected?: LatLon;
}

/** Result of parsing a GPX file. */
export interface ParsedGpx {
  caches: ParsedCache[];
  /** `<wpt>` elements that are not geocaches (stages, parking, notes, original coordinates). */
  skippedWaypoints: number;
  /** Names of Adventure Labs: listed as geocaches, but not puzzles, so never imported. */
  adventureLabs?: string[];
}

type RawWaypoint = {
  '@_lat'?: string;
  '@_lon'?: string;
  name?: string;
  sym?: string;
  type?: string;
  cache?: {
    name?: string;
    type?: string;
    difficulty?: string;
    terrain?: string;
    encoded_hints?: string;
  };
  wptExtension?: {
    LatBeforeCorrect?: string;
    LonBeforeCorrect?: string;
    Parent?: string;
  };
};

/** A geocaching.com cache code, such as GC1A2B3. */
export const GC_CODE = /^GC[0-9A-Z]+$/i;

/** True for a difficulty or terrain rating: 1 to 5 by steps of 0.5, as on the puzzle routes. */
export const isRating = (n: number): boolean =>
  n >= 1 && n <= 5 && Number.isInteger(n * 2);

const text = (v: unknown): string => (v == null ? '' : String(v).trim());

function num(v: unknown): number | undefined {
  const n = Number(text(v));
  return text(v) !== '' && Number.isFinite(n) ? n : undefined;
}

function position(lat: unknown, lon: unknown): LatLon | null {
  return text(lat) && text(lon)
    ? parseCoords(`${text(lat)},${text(lon)}`)
    : null;
}

/** Adventure Labs ("Lab Cache") are app-based stages, not puzzles to solve. */
const isAdventureLab = (wpt: RawWaypoint): boolean =>
  text(wpt.type).endsWith('|Lab Cache') ||
  (typeof wpt.cache === 'object' && text(wpt.cache.type) === 'Lab Cache');

const isOriginal = (wpt: RawWaypoint): boolean =>
  text(wpt.sym) === 'Original Coordinates' ||
  text(wpt.type).endsWith('|Original Coordinates');

/**
 * Parses a GPX export from geocaching.com (pocket query or cache download), c:geo
 * or GSAK. Only `<wpt>` elements holding a `groundspeak:cache` become caches, except
 * Adventure Labs, which are listed apart since they are not puzzles; the
 * published position comes from `gsak:LatBeforeCorrect`/`LonBeforeCorrect`, else
 * from an "Original Coordinates" child waypoint, else from `<wpt>` itself, and the
 * `<wpt>` position is then the corrected one when it differs.
 */
export class GpxParserService {
  private readonly parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    removeNSPrefix: true,
    // Keep values as text: names like "007" or "1E5" must not turn into numbers
    parseTagValue: false,
    // Decode numeric character references: c:geo writes emojis as &#127907;
    htmlEntities: true,
  });

  /**
   * Parses the given GPX XML string.
   * Throws 400 if the string is not valid GPX XML.
   */
  parse(xml: string): ParsedGpx {
    let parsed: { gpx?: { wpt?: RawWaypoint | RawWaypoint[] } | string };
    try {
      parsed = this.parser.parse(xml) as typeof parsed;
    } catch {
      throw Object.assign(new Error('Invalid GPX file'), { statusCode: 400 });
    }

    if (parsed.gpx === undefined || parsed.gpx === null) {
      throw Object.assign(
        new Error('Invalid GPX file: missing <gpx> root element'),
        { statusCode: 400 },
      );
    }

    // fast-xml-parser returns '' for an empty element
    const raw = typeof parsed.gpx === 'object' ? parsed.gpx.wpt : undefined;
    const wpts: RawWaypoint[] = raw ? (Array.isArray(raw) ? raw : [raw]) : [];

    const originals = new Map<string, LatLon>();
    for (const wpt of wpts) {
      const parent = text(wpt.wptExtension?.Parent).toUpperCase();
      const pos = position(wpt['@_lat'], wpt['@_lon']);
      if (isOriginal(wpt) && parent && pos) originals.set(parent, pos);
    }

    const listed = wpts.filter((wpt) => wpt.cache !== undefined);
    const labs = listed.filter(isAdventureLab);
    const caches = listed
      .filter((wpt) => !isAdventureLab(wpt))
      .map((wpt) => this.toCache(wpt, originals));
    return {
      caches,
      skippedWaypoints: wpts.length - listed.length,
      adventureLabs: labs.map((wpt) => this.toCache(wpt, originals).title),
    };
  }

  private toCache(
    wpt: RawWaypoint,
    originals: Map<string, LatLon>,
  ): ParsedCache {
    const name = text(wpt.name);
    const cache = typeof wpt.cache === 'object' ? wpt.cache : {};
    const gcCode = GC_CODE.test(name) ? name.toUpperCase() : undefined;
    const result: ParsedCache = {
      title: text(cache.name) || name,
      publishedKnown: false,
    };
    if (gcCode) result.gcCode = gcCode;
    const difficulty = num(cache.difficulty);
    if (difficulty !== undefined) result.difficulty = difficulty;
    const terrain = num(cache.terrain);
    if (terrain !== undefined) result.terrain = terrain;
    const hint = text(cache.encoded_hints);
    if (hint) result.hint = hint;

    const wptPos = position(wpt['@_lat'], wpt['@_lon']);
    const listed =
      position(
        wpt.wptExtension?.LatBeforeCorrect,
        wpt.wptExtension?.LonBeforeCorrect,
      ) ?? originals.get(name.toUpperCase());

    const published = listed ?? wptPos;
    if (published) Object.assign(result, published);
    if (listed) {
      result.publishedKnown = true;
      if (wptPos && (wptPos.lat !== listed.lat || wptPos.lon !== listed.lon)) {
        result.corrected = wptPos;
      }
    }
    return result;
  }
}
