<template>
  <section
    aria-labelledby="final-coords-heading"
    class="mb-6 rounded-md border p-4 text-sm"
  >
    <h2 id="final-coords-heading" class="mb-2 font-medium">
      {{ t('final.title') }}
    </h2>

    <!-- Coordinates and status -->
    <template v-if="final.status !== 'none'">
      <p class="font-mono">{{ formatCoords(final.lat, final.lon) }}</p>
      <p
        v-if="final.status === 'pending'"
        class="text-muted-foreground"
        data-testid="final-pending"
      >
        {{
          t('final.pending', {
            user: final.proposedBy?.username ?? '?',
            date: formatDate(final.proposedAt),
          })
        }}
      </p>
      <p v-else class="text-muted-foreground" data-testid="final-validated">
        {{ t('final.validated', { date: formatDate(final.validatedAt) }) }}
      </p>
    </template>
    <p v-else class="text-muted-foreground">{{ t('final.none') }}</p>

    <!-- Pending: proposer withdraws, owner validates or rejects -->
    <div v-if="final.status === 'pending'" class="mt-3 flex flex-wrap gap-2">
      <button
        v-if="isOwner"
        type="button"
        :disabled="busy"
        class="h-8 rounded-md bg-primary px-3 text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        @click="run('validate')"
      >
        {{ t('final.validate') }}
      </button>
      <button
        v-if="isOwner || isProposer"
        type="button"
        :disabled="busy"
        class="h-8 rounded-md border px-3 hover:bg-accent disabled:opacity-50"
        @click="run('withdraw')"
      >
        {{ isOwner ? t('final.reject') : t('final.withdraw') }}
      </button>
    </div>

    <!-- Entry: member proposes when none, owner sets directly when not pending -->
    <form
      v-if="canEnter"
      :aria-label="t('final.title')"
      class="mt-3 flex flex-wrap items-end gap-2"
      @submit.prevent="submit"
    >
      <div class="min-w-56 flex-1 space-y-1">
        <label for="final-coords-input" class="inline-block font-medium">
          {{ isOwner ? t('final.ownerLabel') : t('final.proposeLabel') }}
        </label>
        <input
          id="final-coords-input"
          v-model="input"
          type="text"
          :required="!isOwner"
          :placeholder="t('puzzle.coordsPlaceholder')"
          class="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 shadow-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
        />
      </div>
      <button
        type="submit"
        :disabled="busy"
        class="h-9 rounded-md bg-primary px-3 text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
      >
        {{ isOwner ? t('final.save') : t('final.propose') }}
      </button>
    </form>

    <p v-if="error" role="alert" class="mt-2 text-destructive">{{ error }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { usePuzzleStore } from '@/stores/puzzle';
import { formatCoords } from '@/lib/coords';
import type { FinalCoords } from '@/types/puzzle';

const props = defineProps<{
  collectionId: string;
  puzzleId: string;
  final: FinalCoords;
  isOwner: boolean;
  currentUserId: string | undefined;
}>();

const { t } = useI18n();
const puzzleStore = usePuzzleStore();

const busy = ref(false);
const error = ref('');
const input = ref('');

const isProposer = computed(
  () => props.final.proposedBy?.id === props.currentUserId,
);
/** Members propose only when nothing is set; the owner can set unless a proposal waits. */
const canEnter = computed(() =>
  props.isOwner
    ? props.final.status !== 'pending'
    : props.final.status === 'none',
);

// The owner edits the validated value in place
watch(
  () => props.final,
  (final) => {
    input.value =
      props.isOwner && final.status === 'validated'
        ? formatCoords(final.lat, final.lon)
        : '';
  },
  { immediate: true },
);

function formatDate(iso: string | null): string {
  return iso ? new Date(iso).toLocaleString() : '';
}

/** Runs one final coordinates action and shows the API error, if any. */
async function run(
  action: 'propose' | 'withdraw' | 'validate' | 'set',
  coords?: string | null,
) {
  error.value = '';
  busy.value = true;
  try {
    await puzzleStore.changeFinal(
      props.collectionId,
      props.puzzleId,
      action,
      coords,
    );
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('common.error.generic');
  } finally {
    busy.value = false;
  }
}

function submit() {
  return props.isOwner
    ? run('set', input.value.trim() || null)
    : run('propose', input.value);
}
</script>
