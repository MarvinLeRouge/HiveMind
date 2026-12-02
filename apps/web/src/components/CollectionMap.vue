<template>
  <div>
    <div
      ref="container"
      class="collection-map h-[60vh] min-h-80 w-full rounded-md border"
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
          class="inline-block h-3.5 w-3.5 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.6)]"
          :style="{ backgroundColor: STATUS_COLORS[s] }"
        />
        {{ t(`puzzle.status.${s}`) }}
      </span>
      <span class="inline-flex items-center gap-1">
        <svg width="12" height="15" viewBox="0 0 16 20" aria-hidden="true">
          <path
            d="M2 19V2h11l-2.5 4L13 10H4"
            fill="#111827"
            stroke="white"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
        </svg>
        {{ t('map.final') }}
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
/**
 * Marker fill per status. Fixed colors rather than the theme tokens: the tiles stay
 * light in both themes, so the dark-theme tokens (pale) disappear on them.
 */
const STATUS_COLORS: Record<string, string> = {
  open: '#2563eb',
  in_progress: '#ea580c',
  solved: '#0891b2',
  verified: '#16a34a',
};
const FALLBACK_COLOR = '#6b7280';
/** Final coordinates flag: dark fill with a white outline, readable on any tile. */
const FLAG_SVG =
  '<svg width="16" height="20" viewBox="0 0 16 20" aria-hidden="true"><path d="M2 19V2h11l-2.5 4L13 10H4" fill="#111827" stroke="white" stroke-width="1.5" stroke-linejoin="round"/></svg>';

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
// White ring plus a dark halo, so a marker stands out on light and dark map areas
const dot = (status: string) =>
  L.divIcon({
    className: '',
    html: `<span style="display:block;width:18px;height:18px;border-radius:9999px;border:3px solid white;box-shadow:0 0 0 1.5px rgba(0,0,0,.65),0 1px 4px rgba(0,0,0,.5);background:${STATUS_COLORS[status] ?? FALLBACK_COLOR}"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
const flag = L.divIcon({
  className: '',
  html: FLAG_SVG,
  iconSize: [16, 20],
  iconAnchor: [2, 19],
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
        weight: 3,
        opacity: 0.9,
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

<style scoped>
/* Dark theme: dim the bright OpenStreetMap tiles so the map is not a white block */
:global(.dark) .collection-map :deep(.leaflet-tile-pane) {
  filter: brightness(0.75) contrast(1.1) saturate(0.85);
}
</style>
