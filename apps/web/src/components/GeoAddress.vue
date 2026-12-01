<template>
  <div class="mt-1 text-xs text-muted-foreground" data-testid="geo-address">
    <template v-if="geo.status === 'done'">
      <p v-if="lines.length">
        <span v-for="line in lines" :key="line" class="block">{{ line }}</span>
      </p>
      <p v-else>{{ t('geo.noAddress') }}</p>
      <!-- Required by the Nominatim / OpenStreetMap usage policy -->
      <p>
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          class="underline hover:no-underline"
          >© OpenStreetMap contributors</a
        >
      </p>
    </template>
    <p v-else-if="geo.status === 'pending'">{{ t('geo.pending') }}</p>
    <p v-else-if="geo.status === 'failed'">
      {{ t('geo.failed') }}
      <button
        v-if="isOwner"
        type="button"
        :disabled="busy"
        class="ml-1 underline hover:no-underline disabled:opacity-50"
        @click="retry"
      >
        {{ t('geo.retry') }}
      </button>
    </p>
    <p v-if="error" role="alert" class="text-destructive">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePuzzleStore } from '@/stores/puzzle';
import type { GeoInfo } from '@/types/puzzle';

const props = defineProps<{
  collectionId: string;
  puzzleId: string;
  geo: GeoInfo;
  isOwner: boolean;
}>();

const { t } = useI18n();
const puzzleStore = usePuzzleStore();
const busy = ref(false);
const error = ref('');

/** Street, then "postcode city", then "department (code), region, country". */
const lines = computed(() => {
  const g = props.geo;
  const department = g.department
    ? g.departmentCode
      ? `${g.department} (${g.departmentCode})`
      : g.department
    : null;
  return [
    g.address,
    [g.postcode, g.city].filter(Boolean).join(' '),
    [department, g.region, g.country].filter(Boolean).join(', '),
  ].filter((line): line is string => !!line);
});

async function retry() {
  error.value = '';
  busy.value = true;
  try {
    await puzzleStore.requeueGeocoding(props.collectionId, props.puzzleId);
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('common.error.generic');
  } finally {
    busy.value = false;
  }
}
</script>
