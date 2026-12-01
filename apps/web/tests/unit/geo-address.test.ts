import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createI18n } from 'vue-i18n';
import GeoAddress, {
  REFRESH_INTERVAL_MS,
  MAX_REFRESHES,
} from '../../src/components/GeoAddress.vue';
import { usePuzzleStore } from '../../src/stores/puzzle';
import en from '../../src/i18n/locales/en.json';
import type { GeoInfo } from '../../src/types/puzzle';

const EMPTY: GeoInfo = {
  status: 'done',
  address: null,
  postcode: null,
  city: null,
  department: null,
  departmentCode: null,
  region: null,
  country: null,
  countryCode: null,
};

function mountGeo(geo: GeoInfo, isOwner = false) {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } });
  return mount(GeoAddress, {
    props: { collectionId: 'col-1', puzzleId: 'pzl-1', geo, isOwner },
    global: { plugins: [i18n] },
  });
}

describe('GeoAddress', () => {
  beforeEach(() => setActivePinia(createPinia()));

  it('shows the address lines and the OpenStreetMap attribution', () => {
    const wrapper = mountGeo({
      ...EMPTY,
      address: '12 Rue de la Paix',
      postcode: '77100',
      city: 'Meaux',
      department: 'Seine-et-Marne',
      departmentCode: '77',
      region: 'Île-de-France',
      country: 'France',
    });

    const text = wrapper.text();
    expect(text).toContain('12 Rue de la Paix');
    expect(text).toContain('77100 Meaux');
    expect(text).toContain('Seine-et-Marne (77), Île-de-France, France');
    expect(wrapper.find('a').attributes('href')).toBe(
      'https://www.openstreetmap.org/copyright',
    );
  });

  it('says when the position has no address', () => {
    expect(mountGeo(EMPTY).text()).toContain('No address at this position.');
  });

  it('shows the pending lookup', () => {
    expect(mountGeo({ ...EMPTY, status: 'pending' }).text()).toContain(
      'Looking up the address',
    );
  });

  it('offers a retry to the owner only after a failure', async () => {
    expect(
      mountGeo({ ...EMPTY, status: 'failed' })
        .find('button')
        .exists(),
    ).toBe(false);

    const store = usePuzzleStore();
    vi.spyOn(store, 'requeueGeocoding').mockResolvedValue();
    const wrapper = mountGeo({ ...EMPTY, status: 'failed' }, true);
    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(store.requeueGeocoding).toHaveBeenCalledWith('col-1', 'pzl-1');
  });

  it('shows the API error of a retry', async () => {
    const store = usePuzzleStore();
    vi.spyOn(store, 'requeueGeocoding').mockRejectedValue(
      new Error('No position'),
    );
    const wrapper = mountGeo({ ...EMPTY, status: 'failed' }, true);

    await wrapper.find('button').trigger('click');
    await flushPromises();

    expect(wrapper.find('[role="alert"]').text()).toBe('No position');
  });

  describe('refresh while pending', () => {
    afterEach(() => vi.useRealTimers());

    it('reloads the puzzle until the status changes, then stops', async () => {
      vi.useFakeTimers();
      const store = usePuzzleStore();
      vi.spyOn(store, 'fetchById').mockResolvedValue();
      const wrapper = mountGeo({ ...EMPTY, status: 'pending' });

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS);
      expect(store.fetchById).toHaveBeenCalledWith('col-1', 'pzl-1');
      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS);
      expect(store.fetchById).toHaveBeenCalledTimes(2);

      await wrapper.setProps({ geo: { ...EMPTY, city: 'Meaux' } });
      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS * 3);
      expect(store.fetchById).toHaveBeenCalledTimes(2);
    });

    it('stops after the maximum number of reloads', async () => {
      vi.useFakeTimers();
      const store = usePuzzleStore();
      vi.spyOn(store, 'fetchById').mockResolvedValue();
      mountGeo({ ...EMPTY, status: 'pending' });

      await vi.advanceTimersByTimeAsync(
        REFRESH_INTERVAL_MS * (MAX_REFRESHES + 5),
      );
      expect(store.fetchById).toHaveBeenCalledTimes(MAX_REFRESHES);
    });

    it('stops when the component is unmounted and keeps going after a failed reload', async () => {
      vi.useFakeTimers();
      const store = usePuzzleStore();
      vi.spyOn(store, 'fetchById')
        .mockRejectedValueOnce(new Error('offline'))
        .mockResolvedValue();
      const wrapper = mountGeo({ ...EMPTY, status: 'pending' });

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS * 2);
      expect(store.fetchById).toHaveBeenCalledTimes(2);

      wrapper.unmount();
      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS * 3);
      expect(store.fetchById).toHaveBeenCalledTimes(2);
    });

    it('does not reload when the address is already known', async () => {
      vi.useFakeTimers();
      const store = usePuzzleStore();
      vi.spyOn(store, 'fetchById').mockResolvedValue();
      mountGeo(EMPTY);

      await vi.advanceTimersByTimeAsync(REFRESH_INTERVAL_MS * 3);
      expect(store.fetchById).not.toHaveBeenCalled();
    });
  });
});
