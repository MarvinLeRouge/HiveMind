import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createRouter, createMemoryHistory } from 'vue-router';
import { createI18n } from 'vue-i18n';
import CollectionImportPage from '../../src/pages/CollectionImportPage.vue';
import { usePuzzleStore } from '../../src/stores/puzzle';
import { useCollectionStore } from '../../src/stores/collection';
import en from '../../src/i18n/locales/en.json';
import type { GpxImportReport } from '../../src/types/import';

vi.mock('../../src/lib/api-fetch', () => ({ apiFetch: vi.fn() }));

const baseReport: GpxImportReport = {
  created: 1,
  updated: 1,
  unchanged: 1,
  skippedWaypoints: 4,
  ignoredFields: ['hint'],
  finalsSet: 1,
  finalsSkipped: [],
  positionsNotApplied: [],
  blocking: false,
  items: [
    {
      title: 'New cache',
      gcCode: 'GC1',
      action: 'create',
      changes: [],
      final: 'set',
      problems: [],
    },
    {
      title: 'Moved cache',
      gcCode: 'GC2',
      action: 'update',
      changes: [{ field: 'difficulty', from: 2, to: 3 }],
      final: null,
      problems: [{ code: 'POSITION_MOVED', blocking: false, message: 'moved' }],
    },
    {
      title: 'Same cache',
      gcCode: 'GC3',
      action: 'unchanged',
      changes: [],
      final: null,
      problems: [],
    },
  ],
};

async function mountPage() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/collections/:id/import', component: CollectionImportPage },
      { path: '/collections/:id', component: { template: '<div />' } },
    ],
  });
  await router.push('/collections/col-1/import');
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en } });
  const wrapper = mount(CollectionImportPage, {
    global: { plugins: [router, i18n] },
  });
  await flushPromises();
  return wrapper;
}

async function pickFileAndAnalyze(
  wrapper: Awaited<ReturnType<typeof mountPage>>,
  file = new File(['<gpx/>'], 'caches.gpx'),
) {
  const input = wrapper.find('#import-file');
  Object.defineProperty(input.element, 'files', {
    value: [file],
    configurable: true,
  });
  await input.trigger('change');
  await wrapper.find('form').trigger('submit');
  await flushPromises();
  return file;
}

const button = (wrapper: Awaited<ReturnType<typeof mountPage>>, text: string) =>
  wrapper.findAll('button').find((b) => b.text() === text);

describe('CollectionImportPage', () => {
  let puzzleStore: ReturnType<typeof usePuzzleStore>;

  beforeEach(() => {
    setActivePinia(createPinia());
    puzzleStore = usePuzzleStore();
    vi.spyOn(useCollectionStore(), 'fetchById').mockResolvedValue();
  });

  it('analyzes the file, then shows the summary and every geocache', async () => {
    vi.spyOn(puzzleStore, 'importGpx').mockResolvedValue(baseReport);
    const wrapper = await mountPage();

    const file = await pickFileAndAnalyze(wrapper);

    expect(puzzleStore.importGpx).toHaveBeenCalledWith('col-1', file, {
      dryRun: true,
    });
    const summary = wrapper.find('[data-testid="import-summary"]').text();
    expect(summary).toContain('To create');
    expect(summary).toContain('Other waypoints4');
    expect(wrapper.text()).toContain('Ignored, disabled by the template: Hint');
    expect(wrapper.text()).toContain('Difficulty: 2 → 3');
    expect(wrapper.text()).toContain('The position moved by more than 50 m');
    expect(
      wrapper.findAll('[aria-label="Geocaches of the file"] > li'),
    ).toHaveLength(3);
  });

  it('filters the geocaches with a problem', async () => {
    vi.spyOn(puzzleStore, 'importGpx').mockResolvedValue(baseReport);
    const wrapper = await mountPage();
    await pickFileAndAnalyze(wrapper);

    await wrapper.find('input[type="checkbox"]').setValue(true);

    const items = wrapper.findAll('[aria-label="Geocaches of the file"] > li');
    expect(items).toHaveLength(1);
    expect(items[0]!.text()).toContain('Moved cache');
  });

  it('imports the same file on confirmation and shows the final report', async () => {
    vi.spyOn(puzzleStore, 'importGpx').mockResolvedValue(baseReport);
    const wrapper = await mountPage();
    const file = await pickFileAndAnalyze(wrapper);

    await button(wrapper, 'Import')!.trigger('click');
    await flushPromises();

    expect(puzzleStore.importGpx).toHaveBeenLastCalledWith('col-1', file, {
      dryRun: false,
    });
    expect(wrapper.find('[role="status"]').text()).toContain('Import done.');
    expect(wrapper.find('[data-testid="import-summary"]').text()).toContain(
      'Created',
    );
    expect(button(wrapper, 'Import')).toBeUndefined();
  });

  it('disables the import when a problem blocks it', async () => {
    vi.spyOn(puzzleStore, 'importGpx').mockResolvedValue({
      ...baseReport,
      blocking: true,
      items: [
        {
          title: 'No position',
          gcCode: 'GC9',
          action: 'skip',
          changes: [],
          final: null,
          problems: [
            { code: 'GC_WITHOUT_POSITION', blocking: true, message: 'x' },
          ],
        },
      ],
    });
    const wrapper = await mountPage();
    await pickFileAndAnalyze(wrapper);

    expect(wrapper.find('[role="alert"]').text()).toContain('blocking problem');
    expect(button(wrapper, 'Import')!.attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('A GC code needs a position');
  });

  it('disables the import when the file changes nothing', async () => {
    vi.spyOn(puzzleStore, 'importGpx').mockResolvedValue({
      ...baseReport,
      created: 0,
      updated: 0,
    });
    const wrapper = await mountPage();
    await pickFileAndAnalyze(wrapper);

    expect(button(wrapper, 'Import')!.attributes('disabled')).toBeDefined();
  });

  it('shows the API error and lets the user start again with another file', async () => {
    vi.spyOn(puzzleStore, 'importGpx')
      .mockRejectedValueOnce(new Error('Invalid GPX file'))
      .mockResolvedValue(baseReport);
    const wrapper = await mountPage();

    await pickFileAndAnalyze(wrapper);
    expect(wrapper.find('[role="alert"]').text()).toBe('Invalid GPX file');

    await pickFileAndAnalyze(wrapper);
    await button(wrapper, 'Choose another file')!.trigger('click');
    expect(wrapper.find('#import-file').exists()).toBe(true);
  });

  describe('CSV file', () => {
    const preview = {
      columns: ['Name', 'gcCode', 'Notes'],
      rows: [
        { Name: 'Puzzle 1', gcCode: 'GC1', Notes: '' },
        { Name: 'Puzzle 2', gcCode: '', Notes: 'second' },
      ],
    };
    const csvFile = () => new File(['Name,gcCode,Notes'], 'puzzles.CSV');
    const select = (
      wrapper: Awaited<ReturnType<typeof mountPage>>,
      column: string,
    ) => wrapper.find(`select[aria-label="Field for the column ${column}"]`);

    beforeEach(() => {
      vi.spyOn(puzzleStore, 'previewCsv').mockResolvedValue(preview);
      vi.spyOn(puzzleStore, 'importCsv').mockResolvedValue(baseReport);
    });

    it('shows the mapping screen, pre-filled from the headers, with sample values', async () => {
      const wrapper = await mountPage();
      const file = csvFile();

      await pickFileAndAnalyze(wrapper, file);

      expect(puzzleStore.previewCsv).toHaveBeenCalledWith('col-1', file);
      expect(puzzleStore.importCsv).not.toHaveBeenCalled();
      expect(
        (select(wrapper, 'gcCode').element as HTMLSelectElement).value,
      ).toBe('gcCode');
      expect((select(wrapper, 'Name').element as HTMLSelectElement).value).toBe(
        '',
      );
      expect(wrapper.text()).toContain('Puzzle 1, Puzzle 2');
      // Title is required before the analysis
      expect(button(wrapper, 'Analyze')!.attributes('disabled')).toBeDefined();
      expect(wrapper.text()).toContain('Map one column to Title');
    });

    it('analyzes, then imports with the chosen mapping, ignored columns left out', async () => {
      const wrapper = await mountPage();
      const file = csvFile();
      await pickFileAndAnalyze(wrapper, file);

      await select(wrapper, 'Name').setValue('title');
      await wrapper.find('form').trigger('submit');
      await flushPromises();

      const mapping = { Name: 'title', gcCode: 'gcCode' };
      expect(puzzleStore.importCsv).toHaveBeenCalledWith(
        'col-1',
        file,
        mapping,
        {
          dryRun: true,
        },
      );
      const summary = wrapper.find('[data-testid="import-summary"]').text();
      expect(summary).toContain('To create');
      expect(summary).not.toContain('Other waypoints');

      await button(wrapper, 'Import')!.trigger('click');
      await flushPromises();
      expect(puzzleStore.importCsv).toHaveBeenLastCalledWith(
        'col-1',
        file,
        mapping,
        { dryRun: false },
      );
      expect(wrapper.find('[role="status"]').text()).toContain('Import done.');
    });

    it('refuses a field mapped from two columns', async () => {
      const wrapper = await mountPage();
      await pickFileAndAnalyze(wrapper, csvFile());

      await select(wrapper, 'Name').setValue('title');
      await select(wrapper, 'Notes').setValue('title');

      expect(button(wrapper, 'Analyze')!.attributes('disabled')).toBeDefined();
      expect(wrapper.text()).toContain('one column only');
    });

    it('reports a file without data rows', async () => {
      vi.mocked(puzzleStore.previewCsv).mockResolvedValue({
        columns: [],
        rows: [],
      });
      const wrapper = await mountPage();

      await pickFileAndAnalyze(wrapper, csvFile());

      expect(wrapper.find('[role="alert"]').text()).toContain('no data rows');
      expect(wrapper.find('#import-file').exists()).toBe(true);
    });

    it('goes back to the file choice from the mapping screen', async () => {
      const wrapper = await mountPage();
      await pickFileAndAnalyze(wrapper, csvFile());

      await button(wrapper, 'Choose another file')!.trigger('click');

      expect(wrapper.find('#import-file').exists()).toBe(true);
    });
  });
});
