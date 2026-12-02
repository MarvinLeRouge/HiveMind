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
        <span
          class="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white bg-neutral-500 shadow-[0_0_0_1px_rgb(0_0_0/0.6)]"
        >
          <svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">
            <path
              :d="CHECK_PATH"
              fill="none"
              stroke="white"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </span>
        {{ t('map.finalConfirmed') }}
      </span>
      <span class="inline-flex items-center gap-1">
        <span
          class="inline-block h-3.5 w-3.5 rounded-full border-2 border-dashed border-neutral-500 bg-white/80"
        />
        {{ t('map.finalProposed') }}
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
import { formatCoords } from '@/lib/coords';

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
const PENDING_LINE_COLOR = '#6b7280';
const CHECK_PATH = 'M2 5.2l2 2L8 3';
const CHECK_SVG = `<svg width="10" height="10" viewBox="0 0 10 10" style="display:block;margin:1px auto 0" aria-hidden="true"><path d="${CHECK_PATH}" fill="none" stroke="white" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
// White ring plus a dark halo, so a marker stands out on light and dark map areas
const HALO = 'box-shadow:0 0 0 1.5px rgba(0,0,0,.65),0 1px 4px rgba(0,0,0,.5);';

let map: L.Map | null = null;
let layer: L.LayerGroup | null = null;
/** Puzzle markers, grouped when they get close. */
let clusters: L.MarkerClusterGroup | null = null;

/** A pending proposal: dashed line from the published position to the proposed one. */
type ProposalLink = { line: L.Polyline; ends: [L.Marker, L.Marker] };
let links: ProposalLink[] = [];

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
    html: `<span style="display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;border-radius:9999px;border:3px solid white;${HALO}background:${allSolved ? STATUS_COLORS['verified'] : '#1f2937'};color:white;font:600 13px/1 system-ui,sans-serif">${count}</span>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
};

/**
 * Shows a proposal line only when both of its markers are drawn on their own: a
 * line ending inside a cluster bubble would point at nothing.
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
 * from bubbling, so the router navigates instead of a full page load. With
 * confirmed final coordinates, the published position is given as text since it
 * has no marker.
 */
function popup(p: Puzzle, publishedNote = false): HTMLElement {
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
  if (publishedNote) {
    const published = document.createElement('div');
    published.textContent = `${t('map.published')}: ${formatCoords(p.lat, p.lon)}`;
    content.append(published);
  }
  return content;
}

/** Status disc at a published position, or at confirmed final coordinates (with a check). */
const dot = (status: string, confirmed = false) =>
  L.divIcon({
    className: '',
    html: `<span style="display:block;width:18px;height:18px;border-radius:9999px;border:3px solid white;${HALO}background:${STATUS_COLORS[status] ?? FALLBACK_COLOR}">${confirmed ? CHECK_SVG : ''}</span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
/** Proposed final coordinates: a hollow disc with a dashed rim in the status color. */
const proposed = (status: string) =>
  L.divIcon({
    className: '',
    html: `<span style="display:block;width:18px;height:18px;border-radius:9999px;border:3px dashed ${STATUS_COLORS[status] ?? FALLBACK_COLOR};background:rgba(255,255,255,.85);box-shadow:0 0 0 1.5px rgba(0,0,0,.45)"></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

/**
 * One marker per placed puzzle:
 * - no final coordinates: status disc at the published position;
 * - confirmed final coordinates: a single status disc with a check at the final
 *   position (the published one is in the popup);
 * - pending proposal: status disc at the published position, dashed hollow disc at
 *   the proposed one, and a dashed line between them.
 */
function draw() {
  if (!map || !layer || !clusters) return;
  layer.clearLayers();
  clusters.clearLayers();
  links = [];
  const points: L.LatLngExpression[] = [];

  for (const p of placed.value) {
    const published: L.LatLngExpression = [p.lat!, p.lon!];
    const final = p.final;
    const hasFinal =
      final &&
      final.status !== 'none' &&
      final.lat != null &&
      final.lon != null;
    const finalPos: L.LatLngExpression | null = hasFinal
      ? [final.lat!, final.lon!]
      : null;
    const options = { title: p.title, puzzleStatus: p.status };

    if (finalPos && final!.status === 'validated') {
      points.push(finalPos);
      L.marker(finalPos, {
        ...options,
        icon: dot(p.status, true),
        title: `${p.title} (${t('map.finalConfirmed')})`,
      } as StatusMarkerOptions)
        .bindPopup(popup(p, true))
        .addTo(clusters);
      continue;
    }

    points.push(published);
    const marker = L.marker(published, {
      ...options,
      icon: dot(p.status),
    } as StatusMarkerOptions)
      .bindPopup(popup(p))
      .addTo(clusters);

    if (finalPos) {
      points.push(finalPos);
      const proposal = L.marker(finalPos, {
        ...options,
        icon: proposed(p.status),
        title: `${p.title} (${t('map.finalProposed')})`,
      } as StatusMarkerOptions)
        .bindPopup(popup(p))
        .addTo(clusters);
      const line = L.polyline([published, finalPos], {
        color: PENDING_LINE_COLOR,
        weight: 2,
        opacity: 0.9,
        dashArray: '4 6',
      });
      links.push({ line, ends: [marker, proposal] });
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
