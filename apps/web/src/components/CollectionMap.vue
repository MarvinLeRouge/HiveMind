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
            :d="FLAG_PATH"
            :fill="FLAG_COLORS.validated"
            stroke="white"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
        </svg>
        {{ t('map.final') }} ({{ t('map.finalValidated') }})
      </span>
      <span class="inline-flex items-center gap-1">
        <svg width="12" height="15" viewBox="0 0 16 20" aria-hidden="true">
          <path
            :d="FLAG_PATH"
            :fill="FLAG_COLORS.pending"
            stroke="white"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
        </svg>
        {{ t('map.final') }} ({{ t('map.finalPending') }})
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
import 'leaflet.markercluster';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster/dist/MarkerCluster.css';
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
 * Marker fill per status: warm colors while a puzzle is unsolved, greens once it is
 * solved, so the two groups read apart at a glance. Fixed colors rather than the
 * theme tokens: the tiles stay light in both themes, so the dark-theme tokens
 * (pale) disappear on them.
 */
const STATUS_COLORS: Record<string, string> = {
  open: '#dc2626',
  in_progress: '#f59e0b',
  solved: '#16a34a',
  verified: '#166534',
};
const FALLBACK_COLOR = '#6b7280';
/** Statuses drawn with a check mark (puzzle checked on the field). */
const CHECKED = new Set(['verified']);
const CHECK_SVG =
  '<svg width="10" height="10" viewBox="0 0 10 10" style="display:block;margin:1px auto 0" aria-hidden="true"><path d="M2 5.2l2 2L8 3" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** Final coordinates flag fill: green once validated by the owner, grey while pending. */
const FLAG_COLORS = { validated: '#16a34a', pending: '#6b7280' } as const;
const FLAG_PATH = 'M2 19V2h11l-2.5 4L13 10H4';
const flagSvg = (fill: string) =>
  `<svg width="16" height="20" viewBox="0 0 16 20" aria-hidden="true"><path d="${FLAG_PATH}" fill="${fill}" stroke="white" stroke-width="1.5" stroke-linejoin="round"/><path d="${FLAG_PATH}" fill="none" stroke="rgba(0,0,0,.55)" stroke-width="0.6" stroke-linejoin="round"/></svg>`;

let map: L.Map | null = null;
let layer: L.LayerGroup | null = null;
/** Markers of published and final positions, grouped when they get close. */
let clusters: L.MarkerClusterGroup | null = null;

/** A line from a published position to its final coordinates, with both markers. */
type FinalLink = { line: L.Polyline; ends: [L.Marker, L.Marker] };
let links: FinalLink[] = [];

const SOLVED = new Set(['solved', 'verified']);
/** Marker options carrying the puzzle status, read back by the cluster bubble. */
type StatusMarkerOptions = L.MarkerOptions & { puzzleStatus: string };

/**
 * Cluster bubble: a disc with a white ring and the marker count, readable on the
 * light tiles in both themes, sized by the count. Green when every puzzle inside
 * is solved, dark otherwise, so the solved/unsolved reading survives clustering.
 */
const clusterIcon = (cluster: L.MarkerCluster) => {
  const count = cluster.getChildCount();
  const size = count < 10 ? 30 : count < 50 ? 36 : 42;
  const allSolved = cluster
    .getAllChildMarkers()
    .every((m) => SOLVED.has((m.options as StatusMarkerOptions).puzzleStatus));
  return L.divIcon({
    className: '',
    html: `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;border:3px solid white;box-shadow:0 0 0 1.5px rgba(0,0,0,.65),0 1px 4px rgba(0,0,0,.5);background:${allSolved ? STATUS_COLORS['verified'] : '#1f2937'};color:white;font:600 13px/1 system-ui,sans-serif">${count}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
};

/**
 * Shows a final coordinates line only when both of its markers are drawn on their
 * own: a line ending inside a cluster bubble would point at nothing.
 */
function syncLinks() {
  if (!layer || !clusters) return;
  for (const { line, ends } of links) {
    const visible = ends.every((m) => clusters!.getVisibleParent(m) === m);
    if (visible) layer.addLayer(line);
    else layer.removeLayer(line);
  }
}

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
    html: `<span style="display:block;width:18px;height:18px;border-radius:9999px;border:3px solid white;box-shadow:0 0 0 1.5px rgba(0,0,0,.65),0 1px 4px rgba(0,0,0,.5);background:${STATUS_COLORS[status] ?? FALLBACK_COLOR}">${CHECKED.has(status) ? CHECK_SVG : ''}</span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
const flag = (validated: boolean) =>
  L.divIcon({
    className: '',
    html: flagSvg(FLAG_COLORS[validated ? 'validated' : 'pending']),
    iconSize: [16, 20],
    iconAnchor: [2, 19],
  });

/** Draws one marker per placed puzzle, plus its final coordinates and the line to them. */
function draw() {
  if (!map || !layer || !clusters) return;
  layer.clearLayers();
  clusters.clearLayers();
  links = [];
  const points: L.LatLngExpression[] = [];

  for (const p of placed.value) {
    const published: L.LatLngExpression = [p.lat!, p.lon!];
    points.push(published);
    const marker = L.marker(published, {
      icon: dot(p.status),
      title: p.title,
      puzzleStatus: p.status,
    } as StatusMarkerOptions)
      .bindPopup(popup(p))
      .addTo(clusters);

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
      const line = L.polyline([published, finalPos], {
        color: FLAG_COLORS[validated ? 'validated' : 'pending'],
        weight: 3,
        opacity: 0.9,
        dashArray: validated ? undefined : '4 6',
      });
      const finalMarker = L.marker(finalPos, {
        icon: flag(validated),
        title: `${p.title} (${t(validated ? 'map.finalValidated' : 'map.finalPending')})`,
        puzzleStatus: p.status,
      } as StatusMarkerOptions)
        .bindPopup(popup(p))
        .addTo(clusters);
      links.push({ line, ends: [marker, finalMarker] });
    }
  }

  if (points.length) {
    map.fitBounds(L.latLngBounds(points), { padding: [30, 30], maxZoom: 15 });
  }
  syncLinks();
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
  clusters = L.markerClusterGroup({
    iconCreateFunction: clusterIcon,
    maxClusterRadius: 40,
    // Street level: show every marker, overlapping ones spread out on click
    disableClusteringAtZoom: 17,
    showCoverageOnHover: false,
  }).addTo(map);
  // Clusters split and merge after a zoom: refresh which lines can be drawn
  clusters.on('animationend', syncLinks);
  map.on('zoomend', syncLinks);
  draw();
});

watch(placed, draw);

onUnmounted(() => {
  map?.remove();
  map = null;
  layer = null;
  clusters = null;
  links = [];
});
</script>

<style scoped>
/* Dark theme: dim the bright OpenStreetMap tiles so the map is not a white block */
:global(.dark) .collection-map :deep(.leaflet-tile-pane) {
  filter: brightness(0.75) contrast(1.1) saturate(0.85);
}
</style>
