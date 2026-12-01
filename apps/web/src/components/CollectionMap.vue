<template>
  <div>
    <div
      ref="container"
      class="h-[60vh] min-h-80 w-full rounded-md border"
      role="region"
      :aria-label="t('map.title')"
    />
    <p
      class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
    >
      <span
        v-for="s in STATUSES"
        :key="s"
        class="inline-flex items-center gap-1"
      >
        <span
          class="inline-block h-3 w-3 rounded-full border border-white"
          :style="{ backgroundColor: `var(--status-${cssKey(s)}-text)` }"
        />
        {{ t(`puzzle.status.${s}`) }}
      </span>
      <span class="inline-flex items-center gap-1">
        <span aria-hidden="true">⚑</span> {{ t('map.final') }}
      </span>
      <span v-if="unplaced > 0">{{
        t('map.unplaced', { count: unplaced })
      }}</span>
    </p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch, computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Puzzle } from '@/types/puzzle';

const props = defineProps<{
  collectionId: string;
  puzzles: Puzzle[];
}>();

const { t } = useI18n();
const router = useRouter();
const container = ref<HTMLElement | null>(null);

const STATUSES = ['open', 'in_progress', 'solved', 'verified'] as const;
const cssKey = (status: string) => status.replace(/_/g, '-');

let map: L.Map | null = null;
let layer: L.LayerGroup | null = null;

const placed = computed(() =>
  props.puzzles.filter((p) => p.lat != null && p.lon != null),
);
const unplaced = computed(() => props.puzzles.length - placed.value.length);

/**
 * Popup content built as DOM nodes: titles are user input (textContent, no HTML),
 * and the link has its own listener because Leaflet stops clicks inside popups
 * from bubbling, so the router navigates instead of a full page load.
 */
function popup(p: Puzzle): HTMLElement {
  const href = `/collections/${encodeURIComponent(props.collectionId)}/puzzles/${encodeURIComponent(p.id)}`;
  const content = document.createElement('div');
  const link = document.createElement('a');
  link.href = href;
  link.textContent = p.title;
  link.addEventListener('click', (event) => {
    event.preventDefault();
    void router.push(href);
  });
  content.append(link);
  if (p.gcCode) {
    const code = document.createElement('div');
    code.textContent = p.gcCode;
    content.append(code);
  }
  return content;
}

// CSS markers instead of Leaflet's default PNG icons, which Vite does not resolve
const dot = (status: string) =>
  L.divIcon({
    className: '',
    html: `<span style="display:block;width:14px;height:14px;border-radius:9999px;border:2px solid white;box-shadow:0 0 2px rgba(0,0,0,.6);background:var(--status-${cssKey(status)}-text)"></span>`,
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
const flag = L.divIcon({
  className: '',
  html: '<span style="font-size:18px;line-height:18px;text-shadow:0 0 2px white">⚑</span>',
  iconSize: [18, 18],
  iconAnchor: [3, 17],
});

/** Draws one marker per placed puzzle, plus its final coordinates and the line to them. */
function draw() {
  if (!map || !layer) return;
  layer.clearLayers();
  const points: L.LatLngExpression[] = [];

  for (const p of placed.value) {
    const published: L.LatLngExpression = [p.lat!, p.lon!];
    points.push(published);
    L.marker(published, { icon: dot(p.status), title: p.title })
      .bindPopup(popup(p))
      .addTo(layer);

    const final = p.final;
    if (
      final &&
      final.status !== 'none' &&
      final.lat != null &&
      final.lon != null
    ) {
      const finalPos: L.LatLngExpression = [final.lat, final.lon];
      points.push(finalPos);
      const validated = final.status === 'validated';
      L.polyline([published, finalPos], {
        color: validated ? '#16a34a' : '#6b7280',
        weight: 2,
        dashArray: validated ? undefined : '4 6',
      }).addTo(layer);
      L.marker(finalPos, {
        icon: flag,
        title: `${p.title} (${t(validated ? 'map.finalValidated' : 'map.finalPending')})`,
      })
        .bindPopup(popup(p))
        .addTo(layer);
    }
  }

  if (points.length) {
    map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 15 });
  }
}

onMounted(() => {
  if (!container.value) return;
  map = L.map(container.value);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
  }).addTo(map);
  layer = L.layerGroup().addTo(map);
  draw();
});

watch(placed, draw);

onUnmounted(() => {
  map?.remove();
  map = null;
  layer = null;
});
</script>
