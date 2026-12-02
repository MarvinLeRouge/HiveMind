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
}));

vi.mock('leaflet', () => {
  const chain = { addTo: () => chain };
  const L = {
    map: () => ({ fitBounds: calls.fitBounds, remove: calls.remove }),
    tileLayer: () => chain,
    layerGroup: () => ({ addTo: () => ({ clearLayers: calls.clearLayers }) }),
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
        bindPopup: (content: HTMLElement) => {
          entry.popup = content;
          return m;
        },
        addTo: () => m,
      };
      return m;
    },
    polyline: (points: unknown, options: Record<string, unknown>) => {
      calls.lines.push({ points, options });
      return chain;
    },
  };
  return { default: L };
});
vi.mock('leaflet/dist/leaflet.css', () => ({}));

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

  it('draws the final coordinates with a solid line once validated, dashed while pending', () => {
    mountMap([
      puzzle({
        id: 'v',
        title: 'V',
        final: { ...NO_FINAL, status: 'validated', lat: 48.6, lon: 2.6 },
      }),
      puzzle({
        id: 'p',
        title: 'P',
        final: { ...NO_FINAL, status: 'pending', lat: 48.7, lon: 2.7 },
      }),
    ]);

    expect(calls.markers.map((m) => m.title)).toEqual([
      'V',
      'V (validated)',
      'P',
      'P (pending validation)',
    ]);
    expect(calls.lines).toEqual([
      {
        points: [
          [48.5, 2.5],
          [48.6, 2.6],
        ],
        options: expect.objectContaining({ dashArray: undefined }),
      },
      {
        points: [
          [48.5, 2.5],
          [48.7, 2.7],
        ],
        options: expect.objectContaining({ dashArray: '4 6' }),
      },
    ]);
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

  it('colors unsolved puzzles warm and solved ones green, with a check on verified', () => {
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
    expect(html.filter((h) => h.includes('<svg'))).toEqual([html[3]]);
    expect(html[0]).toContain('border:3px solid white');
    expect(html.join('')).not.toContain('var(--status');
  });

  it('fills the final flag green once validated and grey while pending', () => {
    mountMap([
      puzzle({
        id: 'v',
        title: 'V',
        final: { ...NO_FINAL, status: 'validated', lat: 48.6, lon: 2.6 },
      }),
      puzzle({
        id: 'p',
        title: 'P',
        final: { ...NO_FINAL, status: 'pending', lat: 48.7, lon: 2.7 },
      }),
    ]);

    expect(calls.markers[1]!.html).toContain('fill="#16a34a"');
    expect(calls.markers[3]!.html).toContain('fill="#6b7280"');
    expect(calls.lines.map((l) => l.options['color'])).toEqual([
      '#16a34a',
      '#6b7280',
    ]);
  });
});
