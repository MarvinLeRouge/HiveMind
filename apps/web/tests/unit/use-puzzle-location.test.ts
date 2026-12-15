import { describe, it, expect } from 'vitest';
import { ref } from 'vue';
import {
  parseLocationQuery,
  toLocationQuery,
  usePuzzleLocation,
} from '../../src/composables/usePuzzleLocation';
import type { GeoInfo, Puzzle } from '../../src/types/puzzle';

function geo(overrides: Partial<GeoInfo>): GeoInfo {
  return {
    status: 'done',
    address: null,
    postcode: null,
    city: null,
    department: null,
    departmentCode: null,
    region: null,
    country: null,
    countryCode: null,
    ...overrides,
  };
}

const MEAUX = geo({
  department: 'Seine-et-Marne',
  departmentCode: '77',
  region: 'Île-de-France',
  country: 'France',
  countryCode: 'FR',
});
const PARIS = geo({
  department: 'Paris',
  departmentCode: '75',
  region: 'Île-de-France',
  country: 'France',
  countryCode: 'FR',
});
const BREST = geo({
  department: 'Finistère',
  departmentCode: '29',
  region: 'Bretagne',
  country: 'France',
  countryCode: 'FR',
});
const MILAN = geo({
  department: 'Milano',
  departmentCode: 'MI',
  region: 'Lombardia',
  country: 'Italia',
  countryCode: 'IT',
});

const puzzle = (id: string, g?: GeoInfo): Puzzle =>
  ({ id, title: id, geo: g }) as unknown as Puzzle;

function setup() {
  const puzzles = ref<Puzzle[]>([
    puzzle('a', MEAUX),
    puzzle('b', BREST),
    puzzle('c', PARIS),
    puzzle('d', MILAN),
    puzzle('e', geo({ status: 'pending' })),
    puzzle('f'),
  ]);
  return usePuzzleLocation(puzzles);
}

const ids = (list: Puzzle[]) => list.map((p) => p.id);

describe('usePuzzleLocation', () => {
  it('lists sorted options and knows when locations exist', () => {
    const loc = setup();

    expect(loc.hasLocations.value).toBe(true);
    expect(loc.countryOptions.value).toEqual([
      { value: 'FR', label: 'France' },
      { value: 'IT', label: 'Italia' },
    ]);
    expect(loc.departmentOptions.value.map((o) => o.label)).toEqual([
      'Finistère (29)',
      'Milano (MI)',
      'Paris (75)',
      'Seine-et-Marne (77)',
    ]);
  });

  it('cascades the options from the selected country and region', () => {
    const loc = setup();

    loc.country.value = 'FR';
    expect(loc.regionOptions.value.map((o) => o.value)).toEqual([
      'Bretagne',
      'Île-de-France',
    ]);
    loc.region.value = 'Île-de-France';
    expect(loc.departmentOptions.value.map((o) => o.value)).toEqual([
      '75',
      '77',
    ]);
  });

  it('filters by the selected levels and counts the result', () => {
    const loc = setup();

    expect(loc.isActive.value).toBe(false);
    loc.country.value = 'FR';
    expect(ids(loc.filtered.value)).toEqual(['a', 'b', 'c']);
    loc.department.value = '77';
    expect(ids(loc.filtered.value)).toEqual(['a']);
    expect(loc.isActive.value).toBe(true);
  });

  it('clears the lower levels when a higher one changes', async () => {
    const loc = setup();
    loc.country.value = 'FR';
    loc.region.value = 'Bretagne';
    loc.department.value = '29';

    loc.country.value = 'IT';
    await Promise.resolve();

    expect(loc.region.value).toBe('');
    expect(loc.department.value).toBe('');
  });

  it('keeps a country and region set in the same tick', async () => {
    const loc = setup();

    loc.country.value = 'FR';
    loc.region.value = 'Bretagne';
    await Promise.resolve();

    expect(loc.region.value).toBe('Bretagne');
    expect(ids(loc.filtered.value)).toEqual(['b']);
  });

  it('drops the selected values that match no option', () => {
    const loc = setup();
    loc.country.value = 'FR';
    loc.region.value = 'Lombardia';
    loc.department.value = 'MI';

    loc.dropUnknown();

    expect(loc.country.value).toBe('FR');
    expect(loc.region.value).toBe('');
    expect(loc.department.value).toBe('');

    loc.country.value = 'XX';
    loc.dropUnknown();
    expect(loc.country.value).toBe('');
  });

  it('keeps a single unlabelled group when not grouping', () => {
    const loc = setup();
    expect(loc.groups.value).toEqual([
      { key: '', label: '', puzzles: loc.filtered.value },
    ]);
  });

  it('groups by department with the puzzles without address last', () => {
    const loc = setup();
    loc.groupBy.value = 'department';

    expect(loc.groups.value.map((g) => [g.label, ids(g.puzzles)])).toEqual([
      ['Finistère (29)', ['b']],
      ['Milano (MI)', ['d']],
      ['Paris (75)', ['c']],
      ['Seine-et-Marne (77)', ['a']],
      [null, ['e', 'f']],
    ]);
    expect(loc.isActive.value).toBe(true);
  });

  it('groups by region and country', () => {
    const loc = setup();
    loc.groupBy.value = 'country';
    expect(loc.groups.value.map((g) => g.label)).toEqual([
      'France',
      'Italia',
      null,
    ]);

    loc.groupBy.value = 'region';
    expect(loc.groups.value.map((g) => g.label)).toEqual([
      'Bretagne',
      'Île-de-France',
      'Lombardia',
      null,
    ]);
  });

  it('resets every filter and the grouping', () => {
    const loc = setup();
    loc.country.value = 'FR';
    loc.groupBy.value = 'region';

    loc.reset();

    expect(loc.isActive.value).toBe(false);
    expect(loc.filtered.value).toHaveLength(6);
  });

  it('reports no locations when nothing is geocoded', () => {
    const loc = usePuzzleLocation(
      ref([puzzle('x'), puzzle('y', geo({ status: 'failed' }))]),
    );
    expect(loc.hasLocations.value).toBe(false);
  });
});

describe('parseLocationQuery', () => {
  it('reads every key', () => {
    expect(
      parseLocationQuery({
        country: 'FR',
        region: 'Bretagne',
        dept: '29',
        group: 'department',
        view: 'map',
      }),
    ).toEqual({
      country: 'FR',
      region: 'Bretagne',
      department: '29',
      groupBy: 'department',
      map: true,
    });
  });

  it('defaults every missing key', () => {
    expect(parseLocationQuery({})).toEqual({
      country: '',
      region: '',
      department: '',
      groupBy: '',
      map: false,
    });
  });

  it('takes the first item of a repeated key', () => {
    expect(parseLocationQuery({ country: ['IT', 'FR'] }).country).toBe('IT');
  });

  it('ignores values that are not strings or too long', () => {
    const view = parseLocationQuery({
      country: null,
      region: 'x'.repeat(101),
      dept: [42],
    });
    expect(view).toMatchObject({ country: '', region: '', department: '' });
    expect(parseLocationQuery({ region: 'x'.repeat(100) }).region).toHaveLength(
      100,
    );
  });

  it('ignores an unknown grouping or view', () => {
    expect(parseLocationQuery({ group: 'city', view: 'list' })).toMatchObject({
      groupBy: '',
      map: false,
    });
    expect(parseLocationQuery({ group: 'toString' }).groupBy).toBe('');
  });
});

describe('toLocationQuery', () => {
  it('writes the set values', () => {
    expect(
      toLocationQuery({
        country: 'FR',
        region: 'Bretagne',
        department: '29',
        groupBy: 'region',
        map: true,
      }),
    ).toEqual({
      country: 'FR',
      region: 'Bretagne',
      dept: '29',
      group: 'region',
      view: 'map',
    });
  });

  it('omits empty and default values', () => {
    expect(
      toLocationQuery({
        country: '',
        region: '',
        department: '',
        groupBy: '',
        map: false,
      }),
    ).toEqual({});
  });
});
