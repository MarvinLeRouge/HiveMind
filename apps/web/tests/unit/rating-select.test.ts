import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import RatingSelect from '../../src/components/RatingSelect.vue';

function mountSelect(modelValue: number | null, locale?: string) {
  return mount(RatingSelect, {
    props: { modelValue, id: 'rating', required: true },
    global: locale
      ? { plugins: [createI18n({ legacy: false, locale })] }
      : undefined,
  });
}

describe('RatingSelect', () => {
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
