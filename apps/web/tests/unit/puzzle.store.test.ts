import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { usePuzzleStore } from '../../src/stores/puzzle';
import { useAuthStore } from '../../src/stores/auth';

vi.mock('../../src/lib/api-fetch', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../../src/lib/api-fetch';
const mockFetch = vi.mocked(apiFetch);

const mockPuzzle = {
  id: 'pzl-1',
  collectionId: 'col-1',
  sortOrder: 1,
  title: 'Mystery #1',
  status: 'open',
  workers: [] as { id: string; username: string }[],
  checkerUrl: null,
  updatedAt: '2025-01-01T00:00:00.000Z',
};

beforeEach(() => {
  setActivePinia(createPinia());
  vi.clearAllMocks();
});

describe('usePuzzleStore', () => {
  describe('fetchAll', () => {
    it('loads puzzles from the API', async () => {
      mockFetch.mockResolvedValueOnce([mockPuzzle]);
      const store = usePuzzleStore();

      await store.fetchAll('col-1');

      expect(store.puzzles).toHaveLength(1);
      expect(store.puzzles[0].id).toBe('pzl-1');
    });
  });

  describe('fetchById', () => {
    it('sets current puzzle', async () => {
      mockFetch.mockResolvedValueOnce(mockPuzzle);
      const store = usePuzzleStore();

      await store.fetchById('col-1', 'pzl-1');

      expect(store.current?.id).toBe('pzl-1');
    });
  });

  describe('create', () => {
    it('creates a puzzle and appends it to the list', async () => {
      mockFetch.mockResolvedValueOnce(mockPuzzle);
      const store = usePuzzleStore();

      const result = await store.create('col-1', { title: 'Mystery #1' });

      expect(result.id).toBe('pzl-1');
      expect(store.puzzles).toHaveLength(1);
    });
  });

  describe('update', () => {
    it('updates the current puzzle and syncs the list', async () => {
      const updated = { ...mockPuzzle, status: 'in_progress' };
      mockFetch.mockResolvedValueOnce(updated);
      const store = usePuzzleStore();
      store.puzzles = [mockPuzzle];
      store.current = mockPuzzle;

      await store.update('col-1', 'pzl-1', { status: 'in_progress' });

      expect(store.current?.status).toBe('in_progress');
      expect(store.puzzles[0].status).toBe('in_progress');
    });
  });

  describe('changeFinal', () => {
    const base = '/collections/col-1/puzzles/pzl-1/final';

    it.each([
      [
        'propose',
        '48, 2',
        `${base}/proposal`,
        { method: 'POST', body: { coords: '48, 2' } },
      ],
      ['withdraw', undefined, `${base}/proposal`, { method: 'DELETE' }],
      ['validate', undefined, `${base}/validate`, { method: 'POST' }],
      ['set', null, base, { method: 'PUT', body: { coords: null } }],
    ] as const)(
      'calls the %s route and stores the puzzle',
      async (action, coords, path, options) => {
        const updated = { ...mockPuzzle, title: action };
        mockFetch.mockResolvedValueOnce(updated);
        const store = usePuzzleStore();
        store.puzzles = [mockPuzzle];

        await store.changeFinal('col-1', 'pzl-1', action, coords);

        expect(mockFetch).toHaveBeenCalledWith(
          expect.stringContaining(path),
          options,
        );
        expect(mockFetch.mock.calls[0]![0]).toMatch(new RegExp(`${path}$`));
        expect(store.current).toEqual(updated);
        expect(store.puzzles[0]).toEqual(updated);
      },
    );
  });

  describe('requeueGeocoding', () => {
    it('posts to the geocode route and stores the puzzle', async () => {
      const updated = { ...mockPuzzle, title: 'requeued' };
      mockFetch.mockResolvedValueOnce(updated);
      const store = usePuzzleStore();
      store.puzzles = [mockPuzzle];

      await store.requeueGeocoding('col-1', 'pzl-1');

      expect(mockFetch.mock.calls[0]![0]).toMatch(
        /\/collections\/col-1\/puzzles\/pzl-1\/geocode$/,
      );
      expect(mockFetch.mock.calls[0]![1]).toEqual({ method: 'POST' });
      expect(store.current).toEqual(updated);
      expect(store.puzzles[0]).toEqual(updated);
    });
  });

  describe('importGpx', () => {
    const report = { created: 1, items: [] };
    const file = new File(['<gpx/>'], 'caches.gpx', {
      type: 'application/octet-stream',
    });

    it('analyzes with dryRun without reloading the puzzles', async () => {
      mockFetch.mockResolvedValueOnce(report);
      const store = usePuzzleStore();

      await expect(
        store.importGpx('col-1', file, { dryRun: true }),
      ).resolves.toEqual(report);

      const [url, options] = mockFetch.mock.calls[0]!;
      expect(url).toMatch(/\/collections\/col-1\/import\/gpx\?dryRun=true$/);
      const sent = (options!.body as FormData).get('file') as File;
      expect(sent.name).toBe('caches.gpx');
      expect(sent.type).toBe('application/gpx+xml');
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('imports, then reloads the puzzle list', async () => {
      mockFetch
        .mockResolvedValueOnce(report)
        .mockResolvedValueOnce([mockPuzzle]);
      const store = usePuzzleStore();

      await store.importGpx('col-1', file);

      expect(mockFetch.mock.calls[0]![0]).toMatch(/\/import\/gpx$/);
      expect(mockFetch.mock.calls[1]![0]).toMatch(
        /\/collections\/col-1\/puzzles$/,
      );
      expect(store.puzzles).toEqual([mockPuzzle]);
    });
  });

  describe('CSV import', () => {
    const report = { created: 1, items: [] };
    const file = new File(['title\nA'], 'puzzles.csv', {
      type: 'application/vnd.ms-excel',
    });

    it('previews the file sent as text/csv', async () => {
      const preview = { columns: ['title'], rows: [{ title: 'A' }] };
      mockFetch.mockResolvedValueOnce(preview);
      const store = usePuzzleStore();

      await expect(store.previewCsv('col-1', file)).resolves.toEqual(preview);

      const [url, options] = mockFetch.mock.calls[0]!;
      expect(url).toMatch(/\/collections\/col-1\/import\/csv\/preview$/);
      const sent = (options!.body as FormData).get('file') as File;
      expect(sent.name).toBe('puzzles.csv');
      expect(sent.type).toBe('text/csv');
    });

    it('analyzes with the mapping on a dry run without reloading puzzles', async () => {
      mockFetch.mockResolvedValueOnce(report);
      const store = usePuzzleStore();

      await store.importCsv('col-1', file, { Name: 'title' }, { dryRun: true });

      const [url, options] = mockFetch.mock.calls[0]!;
      expect(url).toMatch(/\/import\/csv\?dryRun=true$/);
      expect((options!.body as FormData).get('mapping')).toBe(
        JSON.stringify({ Name: 'title' }),
      );
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('imports, then reloads the puzzle list', async () => {
      mockFetch
        .mockResolvedValueOnce(report)
        .mockResolvedValueOnce([mockPuzzle]);
      const store = usePuzzleStore();

      await store.importCsv('col-1', file, { title: 'title' });

      expect(mockFetch.mock.calls[0]![0]).toMatch(/\/import\/csv$/);
      expect(store.puzzles).toEqual([mockPuzzle]);
    });
  });

  describe('delete', () => {
    it('removes the puzzle from the list and clears current', async () => {
      mockFetch.mockResolvedValueOnce(undefined);
      const store = usePuzzleStore();
      store.puzzles = [mockPuzzle];
      store.current = mockPuzzle;

      await store.delete('col-1', 'pzl-1');

      expect(store.puzzles).toHaveLength(0);
      expect(store.current).toBeNull();
    });
  });

  describe('reorder', () => {
    it('calls the reorder endpoint', async () => {
      mockFetch.mockResolvedValueOnce(undefined);
      const store = usePuzzleStore();

      await store.reorder('col-1', [{ id: 'pzl-1', sortOrder: 1 }]);

      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/reorder'),
        expect.objectContaining({ method: 'PATCH' }),
      );
    });
  });

  describe('claim', () => {
    it('does nothing when auth.user is null', async () => {
      mockFetch.mockResolvedValueOnce(undefined);
      const store = usePuzzleStore();
      store.puzzles = [{ ...mockPuzzle, workers: [] }];
      // auth.user remains null by default

      await store.claim('col-1', 'pzl-1');

      expect(store.puzzles[0].workers).toHaveLength(0);
    });

    it('also updates current when it matches the puzzle', async () => {
      mockFetch.mockResolvedValueOnce(undefined);
      const store = usePuzzleStore();
      store.puzzles = [];
      store.current = { ...mockPuzzle, workers: [] };
      const auth = useAuthStore();
      auth.user = {
        id: 'user-1',
        username: 'alice',
        email: 'alice@example.com',
        isAdmin: false,
        language: 'en',
        createdAt: '',
      };

      await store.claim('col-1', 'pzl-1');

      expect(store.current.workers).toHaveLength(1);
    });

    it('adds the current user to workers', async () => {
      mockFetch.mockResolvedValueOnce(undefined);
      const store = usePuzzleStore();
      store.puzzles = [{ ...mockPuzzle, workers: [] }];
      const auth = useAuthStore();
      auth.user = {
        id: 'user-1',
        username: 'alice',
        email: 'alice@example.com',
        isAdmin: false,
        language: 'en',
        createdAt: '',
      };

      await store.claim('col-1', 'pzl-1');

      expect(store.puzzles[0].workers).toHaveLength(1);
      expect(store.puzzles[0].workers[0].id).toBe('user-1');
    });

    it('is idempotent when the user is already a worker', async () => {
      mockFetch.mockResolvedValueOnce(undefined);
      const store = usePuzzleStore();
      store.puzzles = [
        { ...mockPuzzle, workers: [{ id: 'user-1', username: 'alice' }] },
      ];
      const auth = useAuthStore();
      auth.user = {
        id: 'user-1',
        username: 'alice',
        email: 'alice@example.com',
        isAdmin: false,
        language: 'en',
        createdAt: '',
      };

      await store.claim('col-1', 'pzl-1');

      expect(store.puzzles[0].workers).toHaveLength(1);
    });
  });

  describe('unclaim', () => {
    it('does nothing when auth.user is null', async () => {
      mockFetch.mockResolvedValueOnce(undefined);
      const store = usePuzzleStore();
      store.puzzles = [
        { ...mockPuzzle, workers: [{ id: 'user-1', username: 'alice' }] },
      ];
      // auth.user remains null by default

      await store.unclaim('col-1', 'pzl-1');

      expect(store.puzzles[0].workers).toHaveLength(1);
    });

    it('also updates current when it matches the puzzle', async () => {
      mockFetch.mockResolvedValueOnce(undefined);
      const store = usePuzzleStore();
      store.puzzles = [];
      store.current = {
        ...mockPuzzle,
        workers: [{ id: 'user-1', username: 'alice' }],
      };
      const auth = useAuthStore();
      auth.user = {
        id: 'user-1',
        username: 'alice',
        email: 'alice@example.com',
        isAdmin: false,
        language: 'en',
        createdAt: '',
      };

      await store.unclaim('col-1', 'pzl-1');

      expect(store.current.workers).toHaveLength(0);
    });

    it('removes the current user from workers', async () => {
      mockFetch.mockResolvedValueOnce(undefined);
      const store = usePuzzleStore();
      store.puzzles = [
        { ...mockPuzzle, workers: [{ id: 'user-1', username: 'alice' }] },
      ];
      const auth = useAuthStore();
      auth.user = {
        id: 'user-1',
        username: 'alice',
        email: 'alice@example.com',
        isAdmin: false,
        language: 'en',
        createdAt: '',
      };

      await store.unclaim('col-1', 'pzl-1');

      expect(store.puzzles[0].workers).toHaveLength(0);
    });
  });
});
