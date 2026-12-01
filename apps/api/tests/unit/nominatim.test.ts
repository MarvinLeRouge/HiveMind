import { describe, it, expect, vi } from 'vitest';
import { NominatimClient, toGeoAddress } from '../../src/lib/nominatim.js';

const FRANCE = {
  display_name: '12, Rue de la Paix, Meaux, Seine-et-Marne, France',
  address: {
    house_number: '12',
    road: 'Rue de la Paix',
    town: 'Meaux',
    county: 'Seine-et-Marne',
    'ISO3166-2-lvl6': 'FR-77',
    state: 'Île-de-France',
    postcode: '77100',
    country: 'France',
    country_code: 'fr',
  },
};

describe('toGeoAddress', () => {
  it('maps a French address with its department code', () => {
    expect(toGeoAddress(FRANCE)).toEqual({
      geoAddress: '12 Rue de la Paix',
      geoPostcode: '77100',
      geoCity: 'Meaux',
      geoDepartment: 'Seine-et-Marne',
      geoDepartmentCode: '77',
      geoRegion: 'Île-de-France',
      geoCountry: 'France',
      geoCountryCode: 'FR',
    });
  });

  it('uses other street kinds and never keeps a house number alone', () => {
    // Shape of a real response (a square, no road)
    expect(
      toGeoAddress({
        address: {
          house_number: '5',
          square: 'Place Charles de Gaulle',
          town: 'Meaux',
          'ISO3166-2-lvl6': 'FR-77',
        },
      }),
    ).toMatchObject({
      geoAddress: '5 Place Charles de Gaulle',
      geoCity: 'Meaux',
    });
    expect(
      toGeoAddress({ address: { house_number: '5', town: 'Meaux' } })
        .geoAddress,
    ).toBeNull();
  });

  it('falls back to village or municipality and leaves missing parts null', () => {
    expect(
      toGeoAddress({ address: { village: 'Le Bourg', country_code: 'it' } }),
    ).toMatchObject({
      geoAddress: null,
      geoCity: 'Le Bourg',
      geoDepartmentCode: null,
      geoCountryCode: 'IT',
    });
    expect(
      toGeoAddress({
        address: { municipality: 'Commune', hamlet: 'Lieu-dit' },
      }),
    ).toMatchObject({ geoCity: 'Commune' });
  });

  it('returns all null for a point without address (Nominatim error body)', () => {
    expect(toGeoAddress({ error: 'Unable to geocode' })).toEqual({
      geoAddress: null,
      geoPostcode: null,
      geoCity: null,
      geoDepartment: null,
      geoDepartmentCode: null,
      geoRegion: null,
      geoCountry: null,
      geoCountryCode: null,
    });
  });
});

describe('NominatimClient.reverse', () => {
  it('calls the reverse endpoint with the identifying User-Agent', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(FRANCE), { status: 200 }));
    const client = new NominatimClient('HiveMind (+repo)', fetchFn);

    const result = await client.reverse({ lat: 48.96, lon: 2.88 });

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).toBe(
      'https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1&accept-language=fr&lat=48.96&lon=2.88',
    );
    expect(init.headers['User-Agent']).toBe('HiveMind (+repo)');
    expect(result.geoDepartmentCode).toBe('77');
  });

  it('throws on an HTTP error so the worker can retry', async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response('busy', { status: 503 }));
    const client = new NominatimClient('ua', fetchFn);

    await expect(client.reverse({ lat: 1, lon: 2 })).rejects.toThrow(/503/);
  });
});
