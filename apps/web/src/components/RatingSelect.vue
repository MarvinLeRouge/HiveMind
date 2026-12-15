<template>
  <select
    v-model="model"
    class="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-xs focus:outline-hidden focus:ring-2 focus:ring-ring"
  >
    <option :value="null"></option>
    <option v-for="rating in RATINGS" :key="rating" :value="rating">
      {{ formatRating(rating, locale) }}
    </option>
  </select>
</template>

<script setup lang="ts">
// A list, not a number input: no decimal separator typed in the browser locale
import { useI18n } from 'vue-i18n';
import { RATINGS, formatRating } from '@/lib/rating';

/** Selected difficulty or terrain rating, null when none. */
const model = defineModel<number | null>({ required: true });

const { locale } = useI18n();
</script>
