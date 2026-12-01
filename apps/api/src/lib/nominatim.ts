import type { LatLon } from './coords.js';

/** Address fields stored on a puzzle after reverse geocoding (null when unknown). */
export interface GeoAddress {
  geoAddress: string | null;
  geoPostcode: string | null;
  geoCity: string | null;
  geoDepartment: string | null;
  geoDepartmentCode: string | null;
  geoRegion: string | null;
  geoCountry: string | null;
  geoCountryCode: string | null;
}

type NominatimBody = {
  error?: string;
  address?: Record<string, string | undefined>;
};

const REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
const TIMEOUT_MS = 10_000;

const first = (
  address: Record<string, string | undefined>,
  keys: string[],
): string | null => keys.map((k) => address[k]).find(Boolean) ?? null;

/**
 * Maps a Nominatim `jsonv2` reverse response to the puzzle address fields.
 * A point without address (sea, error body) maps to all-null fields.
 */
export function toGeoAddress(body: NominatimBody): GeoAddress {
  const a = body.address ?? {};
  // A house number alone is meaningless: keep it only with a street name
  const streetName = first(a, [
    'road',
    'pedestrian',
    'square',
    'footway',
    'path',
    'place',
  ]);
  const street = streetName
    ? [a['house_number'], streetName].filter(Boolean).join(' ')
    : '';
  // "FR-77" for a French department, "IT-MI" for an Italian province
  const lvl6 = a['ISO3166-2-lvl6'];
  return {
    geoAddress: street || null,
    geoPostcode: a['postcode'] ?? null,
    geoCity: first(a, ['city', 'town', 'village', 'municipality', 'hamlet']),
    geoDepartment: a['county'] ?? null,
    geoDepartmentCode: lvl6 ? (lvl6.split('-')[1] ?? null) : null,
    geoRegion: a['state'] ?? null,
    geoCountry: a['country'] ?? null,
    geoCountryCode: a['country_code']?.toUpperCase() ?? null,
  };
}

/**
 * Reverse-geocodes positions with the public Nominatim service (OpenStreetMap).
 * Its usage policy requires an identifying User-Agent and at most one request per
 * second, which the caller (the geocoding worker) enforces.
 */
export class NominatimClient {
  constructor(
    private readonly userAgent: string,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  /** Returns the address of a position; throws on an HTTP or network error. */
  async reverse({ lat, lon }: LatLon): Promise<GeoAddress> {
    const url = `${REVERSE_URL}?format=jsonv2&addressdetails=1&accept-language=fr&lat=${lat}&lon=${lon}`;
    const response = await this.fetchFn(url, {
      headers: { 'User-Agent': this.userAgent },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`Nominatim answered HTTP ${response.status}`);
    }
    return toGeoAddress((await response.json()) as NominatimBody);
  }
}
