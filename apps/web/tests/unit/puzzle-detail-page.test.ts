import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import PuzzleDetailPage from '../../src/pages/PuzzleDetailPage.vue';
import { usePuzzleStore } from '../../src/stores/puzzle';
import { useNoteStore } from '../../src/stores/note';
import { useAttemptStore } from '../../src/stores/attempt';
import { useAuthStore } from '../../src/stores/auth';
import { useCollectionStore } from '../../src/stores/collection';
import { useToastStore } from '../../src/stores/toast';

vi.mock('../../src/lib/api-fetch', () => ({ apiFetch: vi.fn() }));

const mockPuzzle = {
  id: 'pzl-1',
  collectionId: 'col-1',
  sortOrder: 1,
  title: 'Mystery #1',
  status: 'open',
  workers: [] as { id: string; username: string }[],
  checkerUrl: 'https://checker.example.com',
  gcCode: 'GC12345',
  updatedAt: '2025-01-01T00:00:00.000Z',
};

const mockNote = {
  id: 'note-1',
  puzzleId: 'pzl-1',
  userId: 'user-1',
  content: 'Interesting cipher',
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-01-01T00:00:00.000Z',
};

const mockAttempt = {
  id: 'att-1',
  puzzleId: 'pzl-1',
  userId: 'user-1',
  valueTested: '12345',
  checkerResult: false,
  comment: null,
  createdAt: '2025-01-01T00:00:00.000Z',
};

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/collections/:id/puzzles/:pid',
        component: PuzzleDetailPage,
      },
      {
        path: '/collections/:id/puzzles',
        component: { template: '<div/>' },
      },
    ],
  });
}

let pinia: ReturnType<typeof createPinia>;

beforeEach(() => {
  pinia = createPinia();
  setActivePinia(pinia);
  vi.clearAllMocks();
});

describe('PuzzleDetailPage', () => {
  it('renders the puzzle title and status badge', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Mystery #1');
    expect(wrapper.text()).toContain('Open');
  });

  it('shows the GC code when present', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('GC12345');
  });

  it('renders existing notes in the notes tab', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = mockPuzzle;
    noteStore.notes = [mockNote];

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Interesting cipher');
  });

  it('renders existing attempts in the attempts tab', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = mockPuzzle;
    attemptStore.attempts = [mockAttempt];

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const attemptsTab = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Attempts');
    await attemptsTab?.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('12345');
  });

  it('shows the "Mark as In progress" button for open puzzle', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Mark as In progress');
  });

  it('shows the "Mark as Solved" button for in_progress puzzle', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = { ...mockPuzzle, status: 'in_progress' };

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Mark as Solved');
  });

  it('shows the "Mark as Verified" button for solved puzzle', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = { ...mockPuzzle, status: 'solved' };

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Mark as Verified');
  });

  it('does not show a status button for verified puzzles', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = { ...mockPuzzle, status: 'verified' };

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).not.toContain('Mark as');
  });

  it('shows a Claim button for unclaimed puzzle', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Claim');
  });

  it('shows "Save changes" button when entering puzzle edit mode', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Edit')
      ?.trigger('click');
    await flushPromises();

    expect(
      wrapper.findAll('button').some((b) => b.text() === 'Save changes'),
    ).toBe(true);
  });

  it('calls puzzleStore.update when submitting the edit form', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(puzzleStore, 'update').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Edit')
      ?.trigger('click');
    await flushPromises();

    await wrapper.find('form[aria-label="Edit puzzle"]').trigger('submit');
    await flushPromises();

    expect(puzzleStore.update).toHaveBeenCalledWith(
      'col-1',
      'pzl-1',
      expect.objectContaining({ title: 'Mystery #1' }),
    );
  });

  it('shows an error message when loading fails', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockRejectedValue(
      new Error('Not found'),
    );
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toContain('Not found');
  });

  it('calls puzzleStore.update when advancing status', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(puzzleStore, 'update').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const statusBtn = wrapper
      .findAll('button')
      .find((b) => b.text().startsWith('Mark as'));
    await statusBtn?.trigger('click');
    await flushPromises();

    expect(puzzleStore.update).toHaveBeenCalledWith(
      'col-1',
      'pzl-1',
      expect.objectContaining({ status: 'in_progress' }),
    );
  });

  it('calls puzzleStore.claim when clicking Claim', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(puzzleStore, 'claim').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const claimBtn = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Claim');
    await claimBtn?.trigger('click');
    await flushPromises();

    expect(puzzleStore.claim).toHaveBeenCalledWith('col-1', 'pzl-1');
  });

  it('calls noteStore.add when submitting a note', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(noteStore, 'add').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    await wrapper
      .find('textarea[placeholder="Add a note…"]')
      .setValue('My note');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(noteStore.add).toHaveBeenCalledWith('pzl-1', 'My note');
  });

  it('calls attemptStore.add when recording an attempt', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'add').mockResolvedValue();
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const attemptsTab = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Attempts');
    await attemptsTab?.trigger('click');
    await flushPromises();

    await wrapper.find('input[placeholder="Value to test"]').setValue('12345');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(attemptStore.add).toHaveBeenCalledWith(
      'pzl-1',
      expect.objectContaining({ valueTested: '12345' }),
    );
  });

  it('renders optional fields (coords, difficulty, terrain, hint, spoiler) when present', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    puzzleStore.current = {
      ...mockPuzzle,
      lat: 48.858333,
      lon: 2.35,
      difficulty: 3.0,
      terrain: 2.5,
      hint: 'Look under the stone',
      spoiler: 'The answer is 42',
    };

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('N 48° 51.500 E 002° 21.000');
    expect(wrapper.text()).toContain('3.0 / 5');
    expect(wrapper.text()).toContain('2.5 / 5');
    expect(wrapper.text()).toContain('Look under the stone');
    expect(wrapper.text()).toContain('Show spoiler');
  });

  it('shows the Release button when the puzzle is claimed by the current user', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    const authStore = useAuthStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    authStore.user = {
      id: 'user-1',
      username: 'alice',
      email: 'alice@example.com',
      isAdmin: false,
      language: 'en',
      createdAt: '2025-01-01',
    };
    puzzleStore.current = {
      ...mockPuzzle,
      workers: [{ id: 'user-1', username: 'alice' }],
    };

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    expect(wrapper.text()).toContain('Release');
  });

  it('calls puzzleStore.unclaim when clicking Release', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    const authStore = useAuthStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(puzzleStore, 'unclaim').mockResolvedValue();
    authStore.user = {
      id: 'user-1',
      username: 'alice',
      email: 'alice@example.com',
      isAdmin: false,
      language: 'en',
      createdAt: '2025-01-01',
    };
    puzzleStore.current = {
      ...mockPuzzle,
      workers: [{ id: 'user-1', username: 'alice' }],
    };

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const releaseBtn = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Release');
    await releaseBtn?.trigger('click');
    await flushPromises();

    expect(puzzleStore.unclaim).toHaveBeenCalledWith('col-1', 'pzl-1');
  });

  it('shows the "I\'m on it" button when user is authenticated but not in workers', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    const authStore = useAuthStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    authStore.user = {
      id: 'user-1',
      username: 'alice',
      email: 'alice@example.com',
      isAdmin: false,
      language: 'en',
      createdAt: '2025-01-01',
    };
    puzzleStore.current = {
      ...mockPuzzle,
      workers: [{ id: 'user-99', username: 'bob' }],
    };

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const claimBtn = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Claim');
    expect(claimBtn).toBeDefined();
  });

  it('shows an edit form when clicking Edit on an own note', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    const authStore = useAuthStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    authStore.user = {
      id: 'user-1',
      username: 'alice',
      email: 'alice@example.com',
      isAdmin: false,
      language: 'en',
      createdAt: '2025-01-01',
    };
    puzzleStore.current = mockPuzzle;
    noteStore.notes = [mockNote];

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const editBtn = wrapper.findAll('button').find((b) => b.text() === 'Edit');
    await editBtn?.trigger('click');
    await flushPromises();

    expect(wrapper.find('textarea').exists()).toBe(true);
  });

  it('calls noteStore.update when saving an edited note', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    const authStore = useAuthStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(noteStore, 'update').mockResolvedValue();
    authStore.user = {
      id: 'user-1',
      username: 'alice',
      email: 'alice@example.com',
      isAdmin: false,
      language: 'en',
      createdAt: '2025-01-01',
    };
    puzzleStore.current = mockPuzzle;
    noteStore.notes = [mockNote];

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const noteEditBtn = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Edit' && b.classes().includes('text-xs'));
    await noteEditBtn?.trigger('click');
    await flushPromises();

    const saveBtn = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Save' && b.classes().includes('text-xs'));
    await saveBtn?.trigger('click');
    await flushPromises();

    expect(noteStore.update).toHaveBeenCalledWith(
      'pzl-1',
      'note-1',
      expect.any(String),
    );
  });

  it('calls noteStore.delete when clicking Delete on an own note', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    const authStore = useAuthStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(noteStore, 'delete').mockResolvedValue();
    authStore.user = {
      id: 'user-1',
      username: 'alice',
      email: 'alice@example.com',
      isAdmin: false,
      language: 'en',
      createdAt: '2025-01-01',
    };
    puzzleStore.current = mockPuzzle;
    noteStore.notes = [mockNote];

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const deleteBtn = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Delete');
    await deleteBtn?.trigger('click');
    await flushPromises();

    expect(noteStore.delete).toHaveBeenCalledWith('pzl-1', 'note-1');
  });

  it('shows a note error when adding a note fails', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(noteStore, 'add').mockRejectedValue(new Error('Server error'));
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    await wrapper.find('textarea[placeholder="Add a note…"]').setValue('bad');
    await wrapper.find('form[aria-label="Add note"]').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toContain('Server error');
  });

  it('shows an attempt error when recording an attempt fails', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'add').mockRejectedValue(new Error('Duplicate'));
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const attemptsTab = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Attempts');
    await attemptsTab?.trigger('click');
    await flushPromises();

    await wrapper.find('input[placeholder="Value to test"]').setValue('bad');
    await wrapper.find('form[aria-label="Record attempt"]').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toContain('Duplicate');
  });

  it('shows an error toast when advancing status fails', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(puzzleStore, 'update').mockRejectedValue(
      new Error('Server error'),
    );
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const toast = useToastStore();
    const statusBtn = wrapper
      .findAll('button')
      .find((b) => b.text().startsWith('Mark as'));
    await statusBtn?.trigger('click');
    await flushPromises();

    expect(toast.toasts.some((t) => t.type === 'error')).toBe(true);
  });

  it('shows an error toast when claiming fails', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(puzzleStore, 'claim').mockRejectedValue(new Error('Forbidden'));
    puzzleStore.current = mockPuzzle;

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const toast = useToastStore();
    const claimBtn = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Claim');
    await claimBtn?.trigger('click');
    await flushPromises();

    expect(toast.toasts.some((t) => t.type === 'error')).toBe(true);
  });

  it('shows an error toast when unclaiming fails', async () => {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    const authStore = useAuthStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(puzzleStore, 'unclaim').mockRejectedValue(new Error('Forbidden'));
    authStore.user = {
      id: 'user-1',
      username: 'alice',
      email: 'alice@example.com',
      isAdmin: false,
      language: 'en',
      createdAt: '2025-01-01',
    };
    puzzleStore.current = {
      ...mockPuzzle,
      workers: [{ id: 'user-1', username: 'alice' }],
    };

    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');

    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();

    const toast = useToastStore();
    const releaseBtn = wrapper
      .findAll('button')
      .find((b) => b.text() === 'Release');
    await releaseBtn?.trigger('click');
    await flushPromises();

    expect(toast.toasts.some((t) => t.type === 'error')).toBe(true);
  });
});

// ── Edit form, note editing and attempt details ───────────────────────────────

describe('PuzzleDetailPage interactions', () => {
  async function mountPage() {
    const puzzleStore = usePuzzleStore();
    const noteStore = useNoteStore();
    const attemptStore = useAttemptStore();
    const collectionStore = useCollectionStore();
    vi.spyOn(puzzleStore, 'fetchById').mockResolvedValue();
    vi.spyOn(noteStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(attemptStore, 'fetchAll').mockResolvedValue();
    vi.spyOn(collectionStore, 'fetchById').mockResolvedValue();
    // Template with no mode set: every optional field is visible
    collectionStore.current = { id: 'col-1', templateSnapshot: {} } as never;
    puzzleStore.current = mockPuzzle;
    noteStore.notes = [mockNote];
    useAuthStore().user = {
      id: 'user-1',
      username: 'alice',
      email: 'alice@example.com',
      isAdmin: false,
      language: 'en',
      createdAt: '2025-01-01',
    };
    const router = makeRouter();
    await router.push('/collections/col-1/puzzles/pzl-1');
    const wrapper = mount(PuzzleDetailPage, {
      global: { plugins: [pinia, router] },
    });
    await flushPromises();
    return { wrapper, puzzleStore, noteStore, attemptStore };
  }

  const button = (
    wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper'],
    text: string,
    cls?: string,
  ) =>
    wrapper
      .findAll('button')
      .find((b) => b.text() === text && (!cls || b.classes().includes(cls)));

  async function openEditForm(
    wrapper: Awaited<ReturnType<typeof mountPage>>['wrapper'],
  ) {
    await button(wrapper, 'Edit', 'h-9')!.trigger('click');
    await flushPromises();
  }

  it('saves every edited puzzle field', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    vi.spyOn(puzzleStore, 'update').mockResolvedValue();
    await openEditForm(wrapper);

    await wrapper.find('#edit-title').setValue('Renamed');
    await wrapper.find('#edit-description').setValue('New desc');
    await wrapper.find('#edit-checker').setValue('https://new.example.com');
    await wrapper.find('#edit-gc-code').setValue('GC999');
    await wrapper.find('#edit-difficulty').setValue('4');
    await wrapper.find('#edit-terrain').setValue('1');
    await wrapper.find('#edit-coords').setValue('S 1 W 2');
    await wrapper.find('#edit-hint').setValue('Magnetic');
    await wrapper.find('#edit-spoiler').setValue('Under the rock');
    await wrapper.find('form[aria-label="Edit puzzle"]').trigger('submit');
    await flushPromises();

    expect(puzzleStore.update).toHaveBeenCalledWith('col-1', 'pzl-1', {
      title: 'Renamed',
      description: 'New desc',
      checkerUrl: 'https://new.example.com',
      gcCode: 'GC999',
      difficulty: 4,
      terrain: 1,
      coords: 'S 1 W 2',
      hint: 'Magnetic',
      spoiler: 'Under the rock',
    });
    expect(wrapper.find('form[aria-label="Edit puzzle"]').exists()).toBe(false);
  });

  it('sends null for a cleared rating and the chosen step otherwise', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    puzzleStore.current = {
      ...puzzleStore.current!,
      difficulty: 3,
      terrain: 2,
    };
    vi.spyOn(puzzleStore, 'update').mockResolvedValue();
    await openEditForm(wrapper);

    await wrapper.find('#edit-difficulty').setValue('');
    await wrapper.find('#edit-terrain').setValue('2.5');
    await wrapper.find('form[aria-label="Edit puzzle"]').trigger('submit');
    await flushPromises();

    expect(puzzleStore.update).toHaveBeenCalledWith(
      'col-1',
      'pzl-1',
      expect.objectContaining({ difficulty: null, terrain: 2.5 }),
    );
  });

  it('keeps an off-step rating stored before the 0.5 rule untouched on save', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    puzzleStore.current = {
      ...puzzleStore.current!,
      difficulty: 2.3,
      terrain: 2.3,
    };
    vi.spyOn(puzzleStore, 'update').mockResolvedValue();
    await openEditForm(wrapper);

    const difficulty = wrapper.find('#edit-difficulty');
    expect((difficulty.element as HTMLSelectElement).value).toBe('2.3');
    expect(difficulty.find('option:checked').text()).toBe(
      '2.3 (old value, to correct)',
    );

    await wrapper.find('#edit-title').setValue('Renamed');
    await wrapper.find('#edit-terrain').setValue('2.5');
    await wrapper.find('form[aria-label="Edit puzzle"]').trigger('submit');
    await flushPromises();

    const payload = vi.mocked(puzzleStore.update).mock.calls[0]![2];
    expect(payload).toMatchObject({ title: 'Renamed', terrain: 2.5 });
    expect(payload).not.toHaveProperty('difficulty');
  });

  it('makes the position required in the edit form when the puzzle has a GC code', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    puzzleStore.current = { ...puzzleStore.current!, gcCode: 'GC1' };
    await openEditForm(wrapper);

    const input = wrapper.find('#edit-coords').element as HTMLInputElement;
    expect(input.required).toBe(true);
    await wrapper.find('#edit-gc-code').setValue('');
    expect(input.required).toBe(false);
  });

  it('shows the final coordinates panel when the puzzle returns final coordinates', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    puzzleStore.current = {
      ...puzzleStore.current!,
      final: {
        lat: null,
        lon: null,
        status: 'none',
        proposedBy: null,
        proposedAt: null,
        validatedAt: null,
      },
    };
    await flushPromises();

    expect(wrapper.text()).toContain('Final coordinates');
  });

  it('shows the address below the coordinates once geocoded', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    puzzleStore.current = {
      ...puzzleStore.current!,
      lat: 48.96,
      lon: 2.88,
      geo: {
        status: 'done',
        address: null,
        postcode: '77100',
        city: 'Meaux',
        department: null,
        departmentCode: null,
        region: null,
        country: 'France',
        countryCode: 'FR',
      },
    };
    await flushPromises();

    expect(wrapper.find('[data-testid="geo-address"]').text()).toContain(
      '77100 Meaux',
    );
  });

  it('flags a geocache saved without a position', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    puzzleStore.current = {
      ...puzzleStore.current!,
      gcCode: 'GC1',
      lat: null,
      lon: null,
    };
    await flushPromises();

    expect(wrapper.text()).toContain('Coordinates missing');
  });

  it('prefills the position in the geocaching notation and omits it when unchanged', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    puzzleStore.current = {
      ...puzzleStore.current!,
      lat: 48.858333,
      lon: 2.35,
    };
    vi.spyOn(puzzleStore, 'update').mockResolvedValue();
    await openEditForm(wrapper);

    const input = wrapper.find('#edit-coords').element as HTMLInputElement;
    expect(input.value).toBe('N 48° 51.500 E 002° 21.000');

    await wrapper.find('form[aria-label="Edit puzzle"]').trigger('submit');
    await flushPromises();

    expect(puzzleStore.update).toHaveBeenCalledWith(
      'col-1',
      'pzl-1',
      expect.not.objectContaining({ coords: expect.anything() }),
    );
  });

  it('sends null when the position is cleared', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    puzzleStore.current = {
      ...puzzleStore.current!,
      lat: 48.858333,
      lon: 2.35,
    };
    vi.spyOn(puzzleStore, 'update').mockResolvedValue();
    await openEditForm(wrapper);

    await wrapper.find('#edit-coords').setValue('');
    await wrapper.find('form[aria-label="Edit puzzle"]').trigger('submit');
    await flushPromises();

    expect(puzzleStore.update).toHaveBeenCalledWith(
      'col-1',
      'pzl-1',
      expect.objectContaining({ coords: null }),
    );
  });

  it('keeps the edit form open with an error when saving fails', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    vi.spyOn(puzzleStore, 'update').mockRejectedValue(
      new Error('Save refused'),
    );
    await openEditForm(wrapper);

    await wrapper.find('form[aria-label="Edit puzzle"]').trigger('submit');
    await flushPromises();

    expect(
      wrapper.find('form[aria-label="Edit puzzle"] [role="alert"]').text(),
    ).toBe('Save refused');
  });

  it('closes the edit form on cancel without saving', async () => {
    const { wrapper, puzzleStore } = await mountPage();
    vi.spyOn(puzzleStore, 'update').mockResolvedValue();
    await openEditForm(wrapper);

    await button(wrapper, 'Cancel')!.trigger('click');

    expect(wrapper.find('form[aria-label="Edit puzzle"]').exists()).toBe(false);
    expect(puzzleStore.update).not.toHaveBeenCalled();
  });

  it('switches back to the notes tab from the attempts tab', async () => {
    const { wrapper } = await mountPage();

    await wrapper.find('#tab-attempts').trigger('click');
    await wrapper.find('#tab-notes').trigger('click');

    expect(wrapper.find('#tab-notes').attributes('aria-selected')).toBe('true');
    expect(wrapper.text()).toContain('Interesting cipher');
  });

  it('saves the edited note content', async () => {
    const { wrapper, noteStore } = await mountPage();
    vi.spyOn(noteStore, 'update').mockResolvedValue();

    await button(wrapper, 'Edit', 'text-xs')!.trigger('click');
    await wrapper.find('textarea[rows="3"]').setValue('Solved with ROT13');
    await button(wrapper, 'Save', 'text-xs')!.trigger('click');
    await flushPromises();

    expect(noteStore.update).toHaveBeenCalledWith(
      'pzl-1',
      'note-1',
      'Solved with ROT13',
    );
    expect(wrapper.find('textarea[rows="3"]').exists()).toBe(false);
  });

  it('leaves note edit mode on cancel without saving', async () => {
    const { wrapper, noteStore } = await mountPage();
    vi.spyOn(noteStore, 'update').mockResolvedValue();

    await button(wrapper, 'Edit', 'text-xs')!.trigger('click');
    await button(wrapper, 'Cancel', 'text-xs')!.trigger('click');

    expect(wrapper.find('textarea[rows="3"]').exists()).toBe(false);
    expect(noteStore.update).not.toHaveBeenCalled();
  });

  it('shows a note error when saving an edited note fails', async () => {
    const { wrapper, noteStore } = await mountPage();
    vi.spyOn(noteStore, 'update').mockRejectedValue(new Error('Note locked'));

    await button(wrapper, 'Edit', 'text-xs')!.trigger('click');
    await button(wrapper, 'Save', 'text-xs')!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Note locked');
  });

  it('shows a note error when deleting a note fails', async () => {
    const { wrapper, noteStore } = await mountPage();
    vi.spyOn(noteStore, 'delete').mockRejectedValue(
      new Error('Delete refused'),
    );

    await button(wrapper, 'Delete')!.trigger('click');
    await flushPromises();

    expect(wrapper.text()).toContain('Delete refused');
    expect(wrapper.text()).toContain('Interesting cipher');
  });

  it('records an attempt with its result and comment, then resets the form', async () => {
    const { wrapper, attemptStore } = await mountPage();
    vi.spyOn(attemptStore, 'add').mockResolvedValue();
    await wrapper.find('#tab-attempts').trigger('click');

    await wrapper.find('#attempt-value').setValue('N 48 E 2');
    await wrapper.find('#attempt-result').setValue('true');
    await wrapper.find('#attempt-comment').setValue('Checker said yes');
    // trigger, not requestSubmit: jsdom 31.3 follows the spec, a form outside the document never submits
    await wrapper.find('form[aria-label="Record attempt"]').trigger('submit');
    await flushPromises();

    expect(attemptStore.add).toHaveBeenCalledWith('pzl-1', {
      valueTested: 'N 48 E 2',
      checkerResult: true,
      comment: 'Checker said yes',
    });
    expect(
      (wrapper.find('#attempt-comment').element as HTMLInputElement).value,
    ).toBe('');
  });
});
