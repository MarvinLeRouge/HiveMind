<template>
  <div class="container max-w-4xl py-8">
    <div class="mb-6 flex items-center gap-4">
      <RouterLink
        :to="`/collections/${collectionStore.current?.slug ?? collectionId}`"
        class="text-sm text-muted-foreground hover:text-foreground"
      >
        {{ t('collection.back') }}
      </RouterLink>
      <h1 class="text-2xl font-bold">{{ t('import.title') }}</h1>
    </div>

    <p
      v-if="error"
      role="alert"
      class="mb-4 rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive"
    >
      {{ error }}
    </p>

    <!-- Step 1: file -->
    <form
      v-if="!report && !csvPreview"
      class="space-y-4 rounded-md border p-5"
      :aria-label="t('import.title')"
      @submit.prevent="analyze"
    >
      <div class="space-y-2">
        <label for="import-file" class="inline-block text-sm font-medium">
          {{ t('import.file') }}
        </label>
        <input
          id="import-file"
          type="file"
          accept=".gpx,.xml,.csv,application/gpx+xml,application/xml,text/xml,text/csv"
          required
          class="block w-full text-sm file:mr-3 file:rounded-md file:border file:bg-transparent file:px-3 file:py-1.5 file:text-sm"
          @change="onFile"
        />
        <p class="text-xs text-muted-foreground">{{ t('import.fileHelp') }}</p>
      </div>
      <button
        type="submit"
        :disabled="!file || busy"
        class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
      >
        {{
          busy
            ? t('import.analyzing')
            : t(isCsv ? 'import.next' : 'import.analyze')
        }}
      </button>
    </form>

    <!-- Step 1b, CSV only: column mapping -->
    <form
      v-else-if="!report && csvPreview"
      class="space-y-4 rounded-md border p-5"
      :aria-label="t('import.csv.mapping')"
      @submit.prevent="send(true)"
    >
      <div>
        <h2 class="text-lg font-semibold">{{ t('import.csv.mapping') }}</h2>
        <p class="text-sm text-muted-foreground">{{ t('import.csv.help') }}</p>
      </div>
      <table class="w-full text-sm">
        <thead>
          <tr class="border-b text-left text-muted-foreground">
            <th class="py-2 pr-4 font-medium">{{ t('import.csv.column') }}</th>
            <th class="py-2 pr-4 font-medium">{{ t('import.csv.samples') }}</th>
            <th class="py-2 font-medium">{{ t('import.csv.field') }}</th>
          </tr>
        </thead>
        <tbody class="divide-y">
          <tr v-for="column in csvPreview.columns" :key="column">
            <td class="py-2 pr-4 font-medium">{{ column }}</td>
            <td class="max-w-xs truncate py-2 pr-4 text-muted-foreground">
              {{ samples(column) }}
            </td>
            <td class="py-2">
              <select
                v-model="mapping[column]"
                :aria-label="t('import.csv.fieldFor', { column })"
                class="h-9 rounded-md border bg-background px-2 text-sm"
              >
                <option value="">{{ t('import.csv.ignore') }}</option>
                <option v-for="f in CSV_FIELDS" :key="f" :value="f">
                  {{ t(`import.fields.${f}`) }}
                </option>
              </select>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-if="mappingError" class="text-sm text-destructive">
        {{ t(mappingError) }}
      </p>
      <div class="flex gap-2">
        <button
          type="button"
          class="inline-flex h-9 items-center rounded-md border px-4 text-sm hover:bg-accent"
          @click="reset"
        >
          {{ t('import.otherFile') }}
        </button>
        <button
          type="submit"
          :disabled="!!mappingError || busy"
          class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
        >
          {{ busy ? t('import.analyzing') : t('import.analyze') }}
        </button>
      </div>
    </form>

    <!-- Steps 2 and 3: analysis, then result -->
    <section v-else-if="report" :aria-label="t('import.report')">
      <p
        v-if="imported"
        role="status"
        class="mb-4 rounded-md bg-primary/10 px-4 py-3 text-sm"
      >
        {{ t('import.done') }}
        <RouterLink
          :to="`/collections/${collectionStore.current?.slug ?? collectionId}`"
          class="ml-1 font-medium underline hover:no-underline"
        >
          {{ t('import.backToCollection') }}
        </RouterLink>
      </p>
      <p
        v-else-if="report.blocking"
        role="alert"
        class="mb-4 rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive"
      >
        {{ t('import.blocked') }}
      </p>

      <dl
        class="mb-4 grid grid-cols-2 gap-x-6 gap-y-2 rounded-md border p-4 text-sm sm:grid-cols-4"
        data-testid="import-summary"
      >
        <div v-for="s in summary" :key="s.key">
          <dt class="text-muted-foreground">
            {{ t(`import.${imported ? 'summaryDone' : 'summary'}.${s.key}`) }}
          </dt>
          <dd class="text-lg font-semibold">{{ s.value }}</dd>
        </div>
      </dl>
      <p
        v-if="report.ignoredFields.length"
        class="mb-4 text-sm text-muted-foreground"
      >
        {{
          t('import.ignoredFields', {
            fields: report.ignoredFields
              .map((f) => t(`import.fields.${f}`))
              .join(', '),
          })
        }}
      </p>

      <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
        <label class="inline-flex items-center gap-2 text-sm">
          <input v-model="problemsOnly" type="checkbox" />
          {{ t('import.problemsOnly', { count: withProblems }) }}
        </label>
        <div v-if="!imported" class="flex gap-2">
          <button
            type="button"
            class="inline-flex h-9 items-center rounded-md border px-4 text-sm hover:bg-accent"
            @click="reset"
          >
            {{ t('import.otherFile') }}
          </button>
          <button
            type="button"
            :disabled="report.blocking || busy || !hasWork"
            :title="report.blocking ? t('import.blocked') : undefined"
            class="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none"
            @click="runImport"
          >
            {{ busy ? t('import.importing') : t('import.confirm') }}
          </button>
        </div>
      </div>

      <ul
        :aria-label="t('import.items')"
        class="overflow-hidden rounded-md border divide-y text-sm"
      >
        <li
          v-if="shownItems.length === 0"
          class="px-4 py-3 text-muted-foreground"
        >
          {{ t('import.noItems') }}
        </li>
        <li
          v-for="(item, index) in shownItems"
          :key="`${index}-${item.gcCode ?? item.title}`"
          class="px-4 py-3"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="rounded-full px-2 py-0.5 text-xs font-medium"
              :class="ACTION_CLASSES[item.action]"
            >
              {{ t(`import.action.${item.action}`) }}
            </span>
            <span class="font-medium">{{ item.title }}</span>
            <span v-if="item.gcCode" class="text-xs text-muted-foreground">
              {{ item.gcCode }}
            </span>
            <span
              v-if="item.final === 'set'"
              class="text-xs text-muted-foreground"
            >
              · {{ t('import.finalSet') }}
            </span>
          </div>
          <ul
            v-if="item.changes.length"
            class="mt-1 text-xs text-muted-foreground"
          >
            <li v-for="c in item.changes" :key="c.field">
              {{
                t('import.change', {
                  field: t(`import.fields.${c.field}`),
                  from: c.from ?? t('import.empty'),
                  to: c.to ?? t('import.empty'),
                })
              }}
            </li>
          </ul>
          <ul v-if="item.problems.length" class="mt-1 space-y-0.5 text-xs">
            <li
              v-for="p in item.problems"
              :key="p.code"
              :class="
                p.blocking
                  ? 'text-destructive'
                  : 'text-amber-700 dark:text-amber-400'
              "
            >
              {{ p.blocking ? '⛔' : '⚠' }} {{ t(`import.problem.${p.code}`) }}
            </li>
          </ul>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useCollectionStore } from '@/stores/collection';
import { usePuzzleStore } from '@/stores/puzzle';
import {
  CSV_FIELDS,
  type CsvField,
  type CsvMapping,
  type CsvPreview,
  type GpxImportReport,
  type ImportAction,
} from '@/types/import';

const { t } = useI18n();
const route = useRoute();
const collectionId = route.params.id as string;
const collectionStore = useCollectionStore();
const puzzleStore = usePuzzleStore();

const file = ref<File | null>(null);
const report = ref<GpxImportReport | null>(null);
const imported = ref(false);
const busy = ref(false);
const error = ref('');
const problemsOnly = ref(false);
const csvPreview = ref<CsvPreview | null>(null);
/** Column name to mapped field; an empty string ignores the column. */
const mapping = ref<Record<string, CsvField | ''>>({});

const isCsv = computed(() => /\.csv$/i.test(file.value?.name ?? ''));
const chosenMapping = computed(
  () =>
    Object.fromEntries(
      Object.entries(mapping.value).filter(([, field]) => field),
    ) as CsvMapping,
);
/** i18n key of what prevents the analysis of the mapping, or null when it is valid. */
const mappingError = computed(() => {
  const fields = Object.values(chosenMapping.value);
  if (!fields.includes('title')) return 'import.csv.titleRequired';
  if (new Set(fields).size !== fields.length) return 'import.csv.duplicate';
  return null;
});

const ACTION_CLASSES: Record<ImportAction, string> = {
  create: 'bg-primary/15 text-primary',
  update: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  unchanged: 'bg-muted text-muted-foreground',
  skip: 'bg-destructive/10 text-destructive',
};

const summary = computed(() => {
  const r = report.value!;
  const counts = [
    { key: 'created', value: r.created },
    { key: 'updated', value: r.updated },
    { key: 'unchanged', value: r.unchanged },
    {
      key: 'skipped',
      value: r.items.filter((i) => i.action === 'skip').length,
    },
  ];
  // A CSV file has neither corrected positions nor other waypoints
  return csvPreview.value
    ? counts
    : [
        ...counts,
        { key: 'finalsSet', value: r.finalsSet },
        { key: 'waypoints', value: r.skippedWaypoints },
      ];
});
const withProblems = computed(
  () => report.value?.items.filter((i) => i.problems.length).length ?? 0,
);
const shownItems = computed(() =>
  (report.value?.items ?? []).filter(
    (i) => !problemsOnly.value || i.problems.length,
  ),
);
/** Nothing to write when every geocache is unchanged or skipped. */
const hasWork = computed(
  () => !!report.value && report.value.created + report.value.updated > 0,
);

onMounted(() => {
  // The back link uses the slug; the page works with the id from the URL either way
  if (!collectionStore.current) {
    collectionStore.fetchById(collectionId).catch(() => undefined);
  }
});

function onFile(event: Event) {
  file.value = (event.target as HTMLInputElement).files?.[0] ?? null;
}

/** Sample values of a column, from the first rows of the file. */
function samples(column: string): string {
  return (csvPreview.value?.rows ?? [])
    .map((row) => row[column])
    .filter(Boolean)
    .join(', ');
}

/** Step 1b, CSV only: reads the columns and pre-maps those named after a field. */
async function loadCsvPreview() {
  error.value = '';
  busy.value = true;
  try {
    const preview = await puzzleStore.previewCsv(collectionId, file.value!);
    if (!preview.columns.length) {
      error.value = t('import.csv.empty');
      return;
    }
    mapping.value = Object.fromEntries(
      preview.columns.map((column) => [
        column,
        CSV_FIELDS.find((f) => f.toLowerCase() === column.toLowerCase()) ?? '',
      ]),
    );
    csvPreview.value = preview;
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('common.error.generic');
  } finally {
    busy.value = false;
  }
}

async function send(dryRun: boolean) {
  if (!file.value) return;
  error.value = '';
  busy.value = true;
  try {
    report.value = csvPreview.value
      ? await puzzleStore.importCsv(
          collectionId,
          file.value,
          chosenMapping.value,
          { dryRun },
        )
      : await puzzleStore.importGpx(collectionId, file.value, { dryRun });
    imported.value = !dryRun;
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('common.error.generic');
  } finally {
    busy.value = false;
  }
}

/** Step 2: the API reports what the import would do, nothing is written; a CSV file goes through the mapping first. */
const analyze = () => (isCsv.value ? loadCsvPreview() : send(true));
/** Step 3: the same file is imported; the API report is the final one. */
const runImport = () => send(false);

function reset() {
  file.value = null;
  report.value = null;
  csvPreview.value = null;
  mapping.value = {};
  imported.value = false;
  problemsOnly.value = false;
  error.value = '';
}
</script>
