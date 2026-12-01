/** Formats one axis as degrees and zero-padded decimal minutes, e.g. `002° 21.000`. */
function formatAxis(value: number, degreeDigits: number): string {
  const abs = Math.abs(value);
  let degrees = Math.floor(abs);
  let minutes = Math.round((abs - degrees) * 60 * 1000) / 1000;
  // 59.9996' rounds to 60.000': carry into the degrees
  if (minutes >= 60) {
    degrees += 1;
    minutes = 0;
  }
  return `${String(degrees).padStart(degreeDigits, '0')}° ${minutes.toFixed(3).padStart(6, '0')}`;
}

/**
 * Formats a position in the geocaching notation, e.g. `N 48° 51.500 E 002° 21.000`.
 * Returns an empty string when the position is not set.
 */
export function formatCoords(
  lat: number | null | undefined,
  lon: number | null | undefined,
): string {
  if (lat == null || lon == null) return '';
  const ns = lat < 0 ? 'S' : 'N';
  const ew = lon < 0 ? 'W' : 'E';
  return `${ns} ${formatAxis(lat, 2)} ${ew} ${formatAxis(lon, 3)}`;
}
