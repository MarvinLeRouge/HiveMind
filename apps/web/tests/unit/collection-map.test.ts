import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import { createRouter, createMemoryHistory } from 'vue-router';
import en from '../../src/i18n/locales/en.json';
import type { Puzzle } from '../../src/types/puzzle';

// Leaflet needs a real layout engine; the test checks what the component asks it to draw
const calls = vi.hoisted(() => ({
  markers: [] as {
    pos: unknown;
    title: string;
    html: string;
    popup: HTMLElement | null;
  }[],
  lines: [] as { points: unknown; options: Record<string, unknown> }[],
  fitBounds: vi.fn(),
  remove: vi.fn(),
  clearLayers: vi.fn(),
  clusterOptions: null as null | {
    iconCreateFunction: (c: {
      getChildCount: () => number;
      getAllChildMarkers: () => { options: { puzzleStatus: string } }[];
    }) => { html: string };
    disableClusteringAtZoom: number;
  },
  clusterClear: vi.fn(),
  // Markers currently hidden inside a cluster bubble (by title)
  clustered: new Set<string>(),
  shownLines: [] as unknown[],
}));

vi.mock('leaflet', () => {
  const chain = { addTo: () => chain };
  const L = {
    map: () => ({
      fitBounds: calls.fitBounds,
      remove: calls.remove,
      on: () => undefined,
    }),
    tileLayer: () => chain,
    layerGroup: () => ({
      addTo: () => ({
        clearLayers: () => {
          calls.clearLayers();
          calls.shownLines.length = 0;
        },
        addLayer: (line: unknown) => {
          if (!calls.shownLines.includes(line)) calls.shownLines.push(line);
        },
        removeLayer: (line: unknown) => {
          const i = calls.shownLines.indexOf(line);
          if (i !== -1) calls.shownLines.splice(i, 1);
        },
      }),
    }),
    markerClusterGroup: (options: typeof calls.clusterOptions) => {
      calls.clusterOptions = options;
      const group = {
        clearLayers: calls.clusterClear,
        on: () => group,
        getVisibleParent: (m: { title: string }) =>
          calls.clustered.has(m.title) ? { cluster: true } : m,
      };
      return { addTo: () => group };
    },
    divIcon: (o: unknown) => o,
    latLngBounds: (points: unknown) => points,
    marker: (
      pos: unknown,
      options: { title: string; icon: { html: string } },
    ) => {
      const entry = {
        pos,
        title: options.title,
        html: options.icon.html,
        popup: null as HTMLElement | null,
      };
      calls.markers.push(entry);
      const m = {
        title: options.title,
        bindPopup: (content: HTMLElement) => {
          entry.popup = content;
          return m;
        },
        addTo: () => m,
      };
      return m;
    },
    polyline: (points: unknown, options: Record<string, unknown>) => {
      const line = { points, options };
      calls.lines.push(line);
      return line;
    },
  };
  return { default: L };
});
vi.mock('leaflet/dist/leaflet.css', () => ({}));
vi.mock('leaflet.markercluster', () => ({}));
vi.mock('leaflet.markercluster/dist/MarkerCluster.css', () => ({}));

import CollectionMap from '../../src/components/CollectionMap.vue';

const NO_FINAL = {
  lat: null,
  lon: null,
  status: 'none' as const,
  proposedBy: null,
  proposedAt: null,
  validatedAt: null,
};

const puzzle = (overrides: Partial<Puzzle>): Puzzle =>
  ({
    id: 'p',
    title: 'Cache',
    status: 'open',
    gcCode: null,
    lat: 48.5,
    lon: 2.5,
    final: NO_FINAL,
    ...overrides,
  }) as unknown as Puzzle;

const router = createRouter({
  history: createMemoryHistory(),
  routes: [{ path: '/:pathMatch(.*)*', component: { template: '<div />' } }],
});

function mountMap(puzzles: Puzzle[]) {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } });
  return mount(CollectionMap, {
    props: { collectionId: 'col-1', puzzles },
    global: { plugins: [i18n, router] },
  });
}

describe('CollectionMap', () => {
  beforeEach(() => {
    calls.markers.length = 0;
    calls.lines.length = 0;
    calls.clustered.clear();
    vi.clearAllMocks();
  });

  it('places one marker per puzzle with a position and counts the others', () => {
    const wrapper = mountMap([
      puzzle({ id: 'a', title: 'A' }),
      puzzle({ id: 'b', title: 'B', lat: null, lon: null }),
    ]);

    expect(calls.markers.map((m) => m.title)).toEqual(['A']);
    expect(calls.fitBounds).toHaveBeenCalledWith(
      [[48.5, 2.5]],
      expect.anything(),
    );
    expect(wrapper.text()).toContain('1 puzzle without position');
  });

  it('links the popup to the puzzle and escapes the title', () => {
    mountMap([puzzle({ id: 'a', title: '<b>x</b>', gcCode: 'GC1' })]);

    expect(calls.markers[0]!.popup!.innerHTML).toBe(
      '<a href="/collections/col-1/puzzles/a">&lt;b&gt;x&lt;/b&gt;</a><div>GC1</div>',
    );
  });

  it('redraws when the puzzles change and removes the map on unmount', async () => {
    const wrapper = mountMap([puzzle({ id: 'a', title: 'A' })]);

    await wrapper.setProps({ puzzles: [puzzle({ id: 'b', title: 'B' })] });
    expect(calls.clearLayers).toHaveBeenCalledTimes(2);
    expect(calls.markers.map((m) => m.title)).toEqual(['A', 'B']);

    wrapper.unmount();
    expect(calls.remove).toHaveBeenCalled();
  });

  it('does not fit the bounds when no puzzle has a position', () => {
    mountMap([puzzle({ lat: null, lon: null })]);
    expect(calls.fitBounds).not.toHaveBeenCalled();
  });

  it('opens a popup link through the router', async () => {
    const push = vi.spyOn(router, 'push');
    mountMap([puzzle({ id: 'a' })]);
    const link = calls.markers[0]!.popup!.querySelector('a')!;
    const click = new MouseEvent('click', { cancelable: true });

    link.dispatchEvent(click);

    expect(click.defaultPrevented).toBe(true);
    expect(push).toHaveBeenCalledWith('/collections/col-1/puzzles/a');
  });

  it('groups markers in clusters, green when every puzzle inside is solved', () => {
    mountMap([puzzle({ id: 'a', title: 'A' })]);
    const options = calls.clusterOptions!;
    const cluster = (statuses: string[]) => ({
      getChildCount: () => statuses.length,
      getAllChildMarkers: () =>
        statuses.map((s) => ({ options: { puzzleStatus: s } })),
    });

    const mixed = options.iconCreateFunction(
      cluster(['open', 'solved', 'verified']),
    ).html;
    const solved = options.iconCreateFunction(
      cluster(Array(60).fill('solved')),
    ).html;

    expect(mixed).toContain('>3</span>');
    expect(mixed).toContain('width:30px');
    expect(mixed).toContain('background:#1f2937');
    expect(solved).toContain('width:42px');
    expect(solved).toContain('background:#166534');
    expect(options.disableClusteringAtZoom).toBe(17);
    expect(calls.clusterClear).toHaveBeenCalled();
  });

  const finalOf = (
    status: 'validated' | 'pending',
    lat: number,
    lon: number,
  ) => ({
    ...NO_FINAL,
    status,
    lat,
    lon,
  });

  it('colors markers by status, warm while unsolved and green once solved', () => {
    mountMap([
      puzzle({ id: 'a', title: 'A', status: 'open' }),
      puzzle({ id: 'b', title: 'B', status: 'in_progress' }),
      puzzle({ id: 'c', title: 'C', status: 'solved' }),
      puzzle({ id: 'd', title: 'D', status: 'verified' }),
      puzzle({ id: 'e', title: 'E', status: 'unknown' }),
    ]);

    const html = calls.markers.map((m) => m.html);
    expect(html[0]).toContain('background:#dc2626');
    expect(html[1]).toContain('background:#f59e0b');
    expect(html[2]).toContain('background:#16a34a');
    expect(html[3]).toContain('background:#166534');
    expect(html[4]).toContain('background:#6b7280');
    // The check means confirmed final coordinates, not the verified status
    expect(html.some((h) => h.includes('<svg'))).toBe(false);
    expect(html.join('')).not.toContain('var(--status');
  });

  it('draws a single checked disc at confirmed final coordinates, with the published position in the popup', () => {
    mountMap([
      puzzle({
        id: 'v',
        title: 'V',
        status: 'solved',
        lat: 48.858333,
        lon: 2.35,
        final: finalOf('validated', 48.6, 2.6),
      }),
    ]);

    expect(calls.markers).toHaveLength(1);
    expect(calls.markers[0]!.pos).toEqual([48.6, 2.6]);
    expect(calls.markers[0]!.title).toBe('V (Final coordinates confirmed)');
    expect(calls.markers[0]!.html).toContain('background:#16a34a');
    expect(calls.markers[0]!.html).toContain('<svg');
    expect(calls.lines).toHaveLength(0);
    expect(calls.markers[0]!.popup!.textContent).toContain(
      'Published: N 48° 51.500 E 002° 21.000',
    );
  });

  it('draws a pending proposal as a dashed hollow disc linked by a dashed line', () => {
    mountMap([
      puzzle({
        id: 'p',
        title: 'P',
        status: 'in_progress',
        final: finalOf('pending', 48.7, 2.7),
      }),
    ]);

    expect(calls.markers.map((m) => m.title)).toEqual([
      'P',
      'P (Final coordinates proposed)',
    ]);
    expect(calls.markers[1]!.html).toContain('border:3px dashed #f59e0b');
    expect(calls.lines).toEqual([
      {
        points: [
          [48.5, 2.5],
          [48.7, 2.7],
        ],
        options: expect.objectContaining({
          dashArray: '4 6',
          color: '#6b7280',
        }),
      },
    ]);
  });

  it('draws a proposal line only when both of its ends are outside clusters', () => {
    calls.clustered.add('C (Final coordinates proposed)');
    mountMap([
      puzzle({ id: 'v', title: 'V', final: finalOf('pending', 48.6, 2.6) }),
      puzzle({ id: 'c', title: 'C', final: finalOf('pending', 48.7, 2.7) }),
    ]);

    expect(calls.lines).toHaveLength(2);
    expect(calls.shownLines).toEqual([calls.lines[0]]);
  });
});
