/** A geographic position in decimal degrees (WGS84). */
export interface LatLon {
  lat: number;
  lon: number;
}

const NUM = String.raw`\d+(?:[.,]\d+)?`;
// "N 48° 51.500 E 002° 21.000": hemisphere, degrees, optional decimal minutes
const GEOCACHING = new RegExp(
  String.raw`^([NS])\s*(\d{1,2})(?:\s*°\s*|\s+)?(${NUM})?\s*'?\s*([EW])\s*(\d{1,3})(?:\s*°\s*|\s+)?(${NUM})?\s*'?$`,
  'i',
);
// "48.85,2.35", "48.85 2.35", "48.85; 2.35", and the legacy CSV form "48.85-2.35"
const DECIMAL = /^(-?\d+(?:\.\d+)?)\s*[,;\s-]\s*(-?\d+(?:\.\d+)?)$/;

const round6 = (n: number): number => Math.round(n * 1e6) / 1e6;
const toNumber = (s: string): number => Number(s.replace(',', '.'));

function toDegrees(deg: string, min: string | undefined): number | null {
  const minutes = min ? toNumber(min) : 0;
  if (minutes >= 60) return null;
  return Number(deg) + minutes / 60;
}

function inRange({ lat, lon }: LatLon): boolean {
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

/**
 * Parses coordinates typed by a user or found in an import file.
 * Accepts the geocaching notation (`N 48° 51.500 E 002° 21.000`, degree signs optional,
 * S/W negative) and decimal degrees separated by a comma, semicolon, spaces or, for
 * the legacy CSV form, a dash. Returns null when the text is not valid coordinates.
 */
export function parseCoords(text: string): LatLon | null {
  const value = text.trim();

  const gc = GEOCACHING.exec(value);
  if (gc) {
    const [, ns, latDeg, latMin, ew, lonDeg, lonMin] = gc;
    const lat = toDegrees(latDeg!, latMin);
    const lon = toDegrees(lonDeg!, lonMin);
    if (lat === null || lon === null) return null;
    const result = {
      lat: round6(ns!.toUpperCase() === 'S' ? -lat : lat),
      lon: round6(ew!.toUpperCase() === 'W' ? -lon : lon),
    };
    return inRange(result) ? result : null;
  }

  const dec = DECIMAL.exec(value);
  if (dec) {
    const result = { lat: round6(Number(dec[1])), lon: round6(Number(dec[2])) };
    return inRange(result) ? result : null;
  }

  return null;
}

/** Great-circle distance between two positions, in meters (haversine). */
export function distanceMeters(a: LatLon, b: LatLon): number {
  const rad = (deg: number): number => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
