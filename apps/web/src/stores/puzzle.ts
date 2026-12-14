import { defineStore } from 'pinia';
import { apiFetch } from '@/lib/api-fetch';
import { useAuthStore } from '@/stores/auth';
import type { Puzzle } from '@/types/puzzle';
import type { CsvMapping, CsvPreview, GpxImportReport } from '@/types/import';

const BASE_URL = import.meta.env.VITE_API_BASE_URL;

/** Store for puzzle data within a collection. */
export const usePuzzleStore = defineStore('puzzle', {
  state: () => ({
    puzzles: [] as Puzzle[],
    current: null as Puzzle | null,
  }),

  actions: {
    /** Fetches all puzzles for a collection, ordered by sortOrder. */
    async fetchAll(collectionId: string): Promise<void> {
      this.puzzles = await apiFetch<Puzzle[]>(
        `${BASE_URL}/collections/${collectionId}/puzzles`,
      );
    },

    /** Fetches a single puzzle by ID. */
    async fetchById(collectionId: string, puzzleId: string): Promise<void> {
      this.current = await apiFetch<Puzzle>(
        `${BASE_URL}/collections/${collectionId}/puzzles/${puzzleId}`,
      );
    },

    /** Creates a new puzzle in the collection. */
    async create(
      collectionId: string,
      data: { title: string; checkerUrl?: string },
    ): Promise<Puzzle> {
      const puzzle = await apiFetch<Puzzle>(
        `${BASE_URL}/collections/${collectionId}/puzzles`,
        { method: 'POST', body: data },
      );
      this.puzzles.push(puzzle);
      return puzzle;
    },

    /** Updates a puzzle's fields. */
    async update(
      collectionId: string,
      puzzleId: string,
      data: Record<string, unknown>,
    ): Promise<void> {
      const updated = await apiFetch<Puzzle>(
        `${BASE_URL}/collections/${collectionId}/puzzles/${puzzleId}`,
        { method: 'PATCH', body: data },
      );
      this.current = updated;
      const idx = this.puzzles.findIndex((p) => p.id === puzzleId);
      if (idx !== -1) this.puzzles[idx] = updated;
    },

    /**
     * Calls a final coordinates route (propose, withdraw or reject, validate, set)
     * and stores the returned puzzle.
     */
    async changeFinal(
      collectionId: string,
      puzzleId: string,
      action: 'propose' | 'withdraw' | 'validate' | 'set',
      coords?: string | null,
    ): Promise<void> {
      const base = `${BASE_URL}/collections/${collectionId}/puzzles/${puzzleId}/final`;
      const request = {
        propose: { url: `${base}/proposal`, method: 'POST', body: { coords } },
        withdraw: { url: `${base}/proposal`, method: 'DELETE' },
        validate: { url: `${base}/validate`, method: 'POST' },
        set: { url: base, method: 'PUT', body: { coords: coords ?? null } },
      }[action];
      const updated = await apiFetch<Puzzle>(request.url, {
        method: request.method as 'POST' | 'PUT' | 'DELETE',
        ...('body' in request && { body: request.body }),
      });
      this.current = updated;
      const idx = this.puzzles.findIndex((p) => p.id === puzzleId);
      if (idx !== -1) this.puzzles[idx] = updated;
    },

    /** Queues the puzzle position for reverse geocoding again and stores the puzzle. */
    async requeueGeocoding(
      collectionId: string,
      puzzleId: string,
    ): Promise<void> {
      const updated = await apiFetch<Puzzle>(
        `${BASE_URL}/collections/${collectionId}/puzzles/${puzzleId}/geocode`,
        { method: 'POST' },
      );
      this.current = updated;
      const idx = this.puzzles.findIndex((p) => p.id === puzzleId);
      if (idx !== -1) this.puzzles[idx] = updated;
    },

    /**
     * Sends a GPX file to the import route. With `dryRun`, the API only reports what
     * the import would do; otherwise it imports and the puzzle list is reloaded.
     */
    async importGpx(
      collectionId: string,
      file: File,
      { dryRun = false }: { dryRun?: boolean } = {},
    ): Promise<GpxImportReport> {
      const body = new FormData();
      // Browsers often send .gpx files as application/octet-stream, refused by the API
      body.append(
        'file',
        new Blob([file], { type: 'application/gpx+xml' }),
        file.name,
      );
      const report = await apiFetch<GpxImportReport>(
        `${BASE_URL}/collections/${collectionId}/import/gpx${dryRun ? '?dryRun=true' : ''}`,
        { method: 'POST', body },
      );
      if (!dryRun) await this.fetchAll(collectionId);
      return report;
    },

    /** Sends a CSV file to the preview route: its columns and first rows. */
    async previewCsv(collectionId: string, file: File): Promise<CsvPreview> {
      return apiFetch<CsvPreview>(
        `${BASE_URL}/collections/${collectionId}/import/csv/preview`,
        { method: 'POST', body: csvBody(file) },
      );
    },

    /**
     * Sends a CSV file and its column mapping to the import route. With `dryRun`, the
     * API only reports what the import would do; otherwise it imports and the puzzle
     * list is reloaded.
     */
    async importCsv(
      collectionId: string,
      file: File,
      mapping: CsvMapping,
      { dryRun = false }: { dryRun?: boolean } = {},
    ): Promise<GpxImportReport> {
      const body = csvBody(file);
      body.append('mapping', JSON.stringify(mapping));
      const report = await apiFetch<GpxImportReport>(
        `${BASE_URL}/collections/${collectionId}/import/csv${dryRun ? '?dryRun=true' : ''}`,
        { method: 'POST', body },
      );
      if (!dryRun) await this.fetchAll(collectionId);
      return report;
    },

    /** Deletes a puzzle. */
    async delete(collectionId: string, puzzleId: string): Promise<void> {
      await apiFetch(
        `${BASE_URL}/collections/${collectionId}/puzzles/${puzzleId}`,
        { method: 'DELETE' },
      );
      this.puzzles = this.puzzles.filter((p) => p.id !== puzzleId);
      if (this.current?.id === puzzleId) this.current = null;
    },

    /** Sends a bulk sortOrder update for drag-and-drop reorder. */
    async reorder(
      collectionId: string,
      items: { id: string; sortOrder: number }[],
    ): Promise<void> {
      await apiFetch(
        `${BASE_URL}/collections/${collectionId}/puzzles/reorder`,
        { method: 'PATCH', body: { puzzles: items } },
      );
    },

    /** Marks the current user as working on the puzzle. */
    async claim(collectionId: string, puzzleId: string): Promise<void> {
      await apiFetch(
        `${BASE_URL}/collections/${collectionId}/puzzles/${puzzleId}/claim`,
        { method: 'POST' },
      );
      const auth = useAuthStore();
      const me = auth.user
        ? { id: auth.user.id, username: auth.user.username }
        : null;
      if (!me) return;
      const addWorker = (p: Puzzle) => {
        if (!p.workers.some((w) => w.id === me.id)) p.workers.push(me);
      };
      const puzzle = this.puzzles.find((p) => p.id === puzzleId);
      if (puzzle) addWorker(puzzle);
      if (this.current?.id === puzzleId) addWorker(this.current);
    },

    /** Removes the current user from the puzzle's workers list. */
    async unclaim(collectionId: string, puzzleId: string): Promise<void> {
      await apiFetch(
        `${BASE_URL}/collections/${collectionId}/puzzles/${puzzleId}/claim`,
        { method: 'DELETE' },
      );
      const auth = useAuthStore();
      const userId = auth.user?.id;
      if (!userId) return;
      const removeWorker = (p: Puzzle) => {
        p.workers = p.workers.filter((w) => w.id !== userId);
      };
      const puzzle = this.puzzles.find((p) => p.id === puzzleId);
      if (puzzle) removeWorker(puzzle);
      if (this.current?.id === puzzleId) removeWorker(this.current);
    },
  },
});

/** Multipart body with the CSV file, typed text/csv: some browsers send application/vnd.ms-excel, refused by the API. */
function csvBody(file: File): FormData {
  const body = new FormData();
  body.append('file', new Blob([file], { type: 'text/csv' }), file.name);
  return body;
}
