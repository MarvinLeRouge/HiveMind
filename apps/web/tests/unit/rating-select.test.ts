import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import RatingSelect from '../../src/components/RatingSelect.vue';
import en from '../../src/i18n/locales/en.json';
import fr from '../../src/i18n/locales/fr.json';

function mountSelect(modelValue: number | null, locale?: string) {
  return mount(RatingSelect, {
    props: { modelValue, id: 'rating', required: true },
    global: locale
      ? {
          plugins: [
            createI18n({ legacy: false, locale, messages: { en, fr } }),
          ],
        }
      : undefined,
  });
}

describe('RatingSelect', () => {
  it('takes its accessible name from its label', () => {
    const wrapper = mount(
      {
        components: { RatingSelect },
        data: () => ({ rating: null }),
        template:
          '<label for="difficulty">Difficulty</label><RatingSelect id="difficulty" v-model="rating" />',
      },
      { attachTo: document.body },
    );

    const select = wrapper.find('select').element as HTMLSelectElement;
    expect([...select.labels].map((l) => l.textContent)).toEqual([
      'Difficulty',
    ]);
    wrapper.unmount();
  });

  it('keeps a stored value off the 0.5 steps as a labelled choice', () => {
    const wrapper = mountSelect(2.3, 'fr');
    const options = wrapper.findAll('option');

    expect(options).toHaveLength(11);
    expect((wrapper.element as HTMLSelectElement).value).toBe('2.3');
    expect(wrapper.find('option:checked').text()).toBe(
      '2,3 (ancienne valeur, à corriger)',
    );
  });

  it('offers an empty choice then 1 to 5 by steps of 0.5', () => {
    const wrapper = mountSelect(null);
    const options = wrapper.findAll('option');

    expect(options).toHaveLength(10);
    expect(options[0]!.text()).toBe('');
    expect(options.slice(1).map((o) => o.text())).toEqual([
      '1.0',
      '1.5',
      '2.0',
      '2.5',
      '3.0',
      '3.5',
      '4.0',
      '4.5',
      '5.0',
    ]);
    expect(wrapper.attributes('id')).toBe('rating');
    expect((wrapper.element as HTMLSelectElement).required).toBe(true);
  });

  it('labels the ratings in the current locale', () => {
    const wrapper = mountSelect(null, 'fr');
    expect(wrapper.findAll('option')[4]!.text()).toBe('2,5');
  });

  it('shows the current rating and emits numbers, or null when cleared', async () => {
    const wrapper = mountSelect(3);
    expect((wrapper.element as HTMLSelectElement).value).toBe('3');

    await wrapper.find('select').setValue('2.5');
    await wrapper.find('select').setValue('');

    expect(wrapper.emitted('update:modelValue')).toEqual([[2.5], [null]]);
  });
});
