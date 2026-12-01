import type { GeoAddress } from './nominatim.js';

const NO_ADDRESS: GeoAddress = {
  geoAddress: null,
  geoPostcode: null,
  geoCity: null,
  geoDepartment: null,
  geoDepartmentCode: null,
  geoRegion: null,
  geoCountry: null,
  geoCountryCode: null,
};

/** Geocoding columns written whenever the published position is set or cleared. */
export type GeoQueueFields = GeoAddress & {
  geoStatus: 'none' | 'pending';
  geoAttempts: number;
  geocodedAt: null;
};

/**
 * Columns to write with a new published position: the old address is dropped and
 * the puzzle is queued for the geocoding worker (`pending`), or `none` when the
 * position is cleared.
 */
export function geoQueueFields(hasPosition: boolean): GeoQueueFields {
  return {
    ...NO_ADDRESS,
    geoStatus: hasPosition ? 'pending' : 'none',
    geoAttempts: 0,
    geocodedAt: null,
  };
}
