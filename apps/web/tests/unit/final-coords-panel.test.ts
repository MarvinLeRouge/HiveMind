import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import FinalCoordsPanel from '../../src/components/FinalCoordsPanel.vue';
import { usePuzzleStore } from '../../src/stores/puzzle';
import en from '../../src/i18n/locales/en.json';
import type { FinalCoords } from '../../src/types/puzzle';

const NONE: FinalCoords = {
  lat: null,
  lon: null,
  status: 'none',
  proposedBy: null,
  proposedAt: null,
  validatedAt: null,
};
const PENDING: FinalCoords = {
  lat: 48.5,
  lon: 2.5,
  status: 'pending',
  proposedBy: { id: 'user-2', username: 'bob' },
  proposedAt: '2026-02-01T10:00:00.000Z',
  validatedAt: null,
};
const VALIDATED: FinalCoords = {
  ...PENDING,
  status: 'validated',
  validatedAt: '2026-02-02T10:00:00.000Z',
};

function mountPanel(
  final: FinalCoords,
  isOwner: boolean,
  currentUserId = 'user-2',
) {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } });
  return mount(FinalCoordsPanel, {
    props: {
      collectionId: 'col-1',
      puzzleId: 'pzl-1',
      final,
      isOwner,
      currentUserId,
    },
    global: { plugins: [i18n] },
  });
}

const buttonByText = (wrapper: ReturnType<typeof mountPanel>, text: string) =>
  wrapper.findAll('button').find((b) => b.text() === text);

describe('FinalCoordsPanel', () => {
  let store: ReturnType<typeof usePuzzleStore>;

  beforeEach(() => {
    setActivePinia(createPinia());
    store = usePuzzleStore();
    vi.spyOn(store, 'changeFinal').mockResolvedValue();
  });

  it('lets a member propose when there are no final coordinates', async () => {
    const wrapper = mountPanel(NONE, false);

    expect(wrapper.text()).toContain('No final coordinates yet.');
    await wrapper.find('#final-coords-input').setValue('48.5, 2.5');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(store.changeFinal).toHaveBeenCalledWith(
      'col-1',
      'pzl-1',
      'propose',
      '48.5, 2.5',
    );
  });

  it('shows a pending proposal to other members without any input', () => {
    const wrapper = mountPanel(PENDING, false, 'user-3');

    expect(wrapper.find('[data-testid="final-pending"]').text()).toContain(
      'Proposed by bob',
    );
    expect(wrapper.text()).toContain('N 48° 30.000 E 002° 30.000');
    expect(wrapper.find('form').exists()).toBe(false);
    expect(wrapper.findAll('button')).toHaveLength(0);
  });

  it('lets the proposer withdraw a pending proposal', async () => {
    const wrapper = mountPanel(PENDING, false, 'user-2');

    await buttonByText(wrapper, 'Withdraw my proposal')!.trigger('click');
    await flushPromises();

    expect(store.changeFinal).toHaveBeenCalledWith(
      'col-1',
      'pzl-1',
      'withdraw',
      undefined,
    );
  });

  it('lets the owner validate or reject a pending proposal', async () => {
    const wrapper = mountPanel(PENDING, true, 'owner');

    expect(wrapper.find('form').exists()).toBe(false);
    await buttonByText(wrapper, 'Validate')!.trigger('click');
    await buttonByText(wrapper, 'Reject')!.trigger('click');
    await flushPromises();

    expect(store.changeFinal).toHaveBeenNthCalledWith(
      1,
      'col-1',
      'pzl-1',
      'validate',
      undefined,
    );
    expect(store.changeFinal).toHaveBeenNthCalledWith(
      2,
      'col-1',
      'pzl-1',
      'withdraw',
      undefined,
    );
  });

  it('lets the owner edit or clear validated coordinates directly', async () => {
    const wrapper = mountPanel(VALIDATED, true, 'owner');
    const input = wrapper.find('#final-coords-input');

    expect(wrapper.find('[data-testid="final-validated"]').exists()).toBe(true);
    expect((input.element as HTMLInputElement).value).toBe(
      'N 48° 30.000 E 002° 30.000',
    );

    await input.setValue('');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(store.changeFinal).toHaveBeenCalledWith(
      'col-1',
      'pzl-1',
      'set',
      null,
    );
  });

  it('gives members no input once the coordinates are validated', () => {
    const wrapper = mountPanel(VALIDATED, false);
    expect(wrapper.find('form').exists()).toBe(false);
  });

  it('shows the API error', async () => {
    vi.mocked(store.changeFinal).mockRejectedValue(
      new Error(
        'Final coordinates are pending owner validation and cannot be replaced',
      ),
    );
    const wrapper = mountPanel(NONE, false);

    await wrapper.find('#final-coords-input').setValue('48.5, 2.5');
    await wrapper.find('form').trigger('submit');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toContain(
      'pending owner validation',
    );
  });
});
