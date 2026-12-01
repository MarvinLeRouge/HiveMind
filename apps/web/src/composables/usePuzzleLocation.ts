import { computed, ref, watch, type Ref } from 'vue';
import type { GeoInfo, Puzzle } from '@/types/puzzle';

/** Location level a list can be grouped by. */
export type LocationLevel = 'country' | 'region' | 'department';

/** One choice of a location select. */
export interface LocationOption {
  value: string;
  label: string;
}

/** A group of puzzles; `label` is null for the puzzles without address. */
export interface PuzzleGroup {
  key: string;
  label: string | null;
  puzzles: Puzzle[];
}

type Level = {
  value: (g: GeoInfo) => string | null;
  label: (g: GeoInfo) => string | null;
};

const LEVELS: Record<LocationLevel, Level> = {
  country: { value: (g) => g.countryCode, label: (g) => g.country },
  region: { value: (g) => g.region, label: (g) => g.region },
  department: {
    value: (g) => g.departmentCode ?? g.department,
    label: (g) =>
      g.department && g.departmentCode
        ? `${g.department} (${g.departmentCode})`
        : g.department,
  },
};

/** Address of a puzzle once geocoded, else null. */
const located = (p: Puzzle): GeoInfo | null =>
  p.geo?.status === 'done' ? p.geo : null;

const byLabel = (a: { label: string }, b: { label: string }) =>
  a.label.localeCompare(b.label);

function optionsOf(puzzles: Puzzle[], level: Level): LocationOption[] {
  const options = new Map<string, string>();
  for (const p of puzzles) {
    const g = located(p);
    const value = g && level.value(g);
    if (g && value) options.set(value, level.label(g) ?? value);
  }
  return [...options].map(([value, label]) => ({ value, label })).sort(byLabel);
}

/**
 * Filters and groups the puzzles of a collection by the country, region and
 * department found by reverse geocoding. Options cascade: choosing a country
 * restricts the regions, choosing a region restricts the departments, and changing
 * a level clears the levels below it. Puzzles without address match no filter and
 * are grouped last.
 */
export function usePuzzleLocation(puzzles: Ref<Puzzle[]>) {
  const country = ref('');
  const region = ref('');
  const department = ref('');
  const groupBy = ref<LocationLevel | ''>('');

  watch(country, () => {
    region.value = '';
    department.value = '';
  });
  watch(region, () => {
    department.value = '';
  });

  const matches = (p: Puzzle, levels: [Ref<string>, Level][]): boolean =>
    levels.every(([selected, level]) => {
      if (!selected.value) return true;
      const g = located(p);
      return !!g && level.value(g) === selected.value;
    });

  const inCountry = computed(() =>
    puzzles.value.filter((p) => matches(p, [[country, LEVELS.country]])),
  );
  const inRegion = computed(() =>
    inCountry.value.filter((p) => matches(p, [[region, LEVELS.region]])),
  );
  const filtered = computed(() =>
    inRegion.value.filter((p) => matches(p, [[department, LEVELS.department]])),
  );

  const hasLocations = computed(() => puzzles.value.some((p) => located(p)));
  const countryOptions = computed(() =>
    optionsOf(puzzles.value, LEVELS.country),
  );
  const regionOptions = computed(() =>
    optionsOf(inCountry.value, LEVELS.region),
  );
  const departmentOptions = computed(() =>
    optionsOf(inRegion.value, LEVELS.department),
  );

  const isActive = computed(
    () =>
      !!(country.value || region.value || department.value || groupBy.value),
  );

  const groups = computed<PuzzleGroup[]>(() => {
    if (!groupBy.value) {
      return [{ key: '', label: '', puzzles: filtered.value }];
    }
    const level = LEVELS[groupBy.value];
    const named = new Map<string, PuzzleGroup>();
    const unlocated: Puzzle[] = [];
    for (const p of filtered.value) {
      const g = located(p);
      const key = g && level.value(g);
      if (!g || !key) {
        unlocated.push(p);
        continue;
      }
      const group = named.get(key) ?? {
        key,
        label: level.label(g) ?? key,
        puzzles: [],
      };
      group.puzzles.push(p);
      named.set(key, group);
    }
    const sorted = [...named.values()].sort((a, b) =>
      (a.label ?? '').localeCompare(b.label ?? ''),
    );
    return unlocated.length
      ? [...sorted, { key: '-', label: null, puzzles: unlocated }]
      : sorted;
  });

  function reset() {
    country.value = '';
    region.value = '';
    department.value = '';
    groupBy.value = '';
  }

  return {
    country,
    region,
    department,
    groupBy,
    hasLocations,
    countryOptions,
    regionOptions,
    departmentOptions,
    filtered,
    groups,
    isActive,
    reset,
  };
}
