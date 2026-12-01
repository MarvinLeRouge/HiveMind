import type { PuzzleRepository } from '../repositories/puzzle.repository.js';
import type { NominatimClient } from '../lib/nominatim.js';

/** Attempts before a puzzle is marked `failed` (a manual retry re-queues it). */
export const MAX_GEOCODING_ATTEMPTS = 3;
/** Pause between two Nominatim calls: its usage policy allows one request per second. */
export const REQUEST_INTERVAL_MS = 1_100;
/** Pause when the queue is empty. */
export const IDLE_INTERVAL_MS = 10_000;

type Logger = { warn: (obj: object, msg: string) => void };

/**
 * Reverse-geocodes puzzle positions in the background, one at a time. The queue
 * is the `geoStatus = 'pending'` puzzles, so a restart resumes where it stopped.
 */
export class GeocodingWorker {
  private timer: NodeJS.Timeout | null = null;
  private stopped = true;

  constructor(
    private readonly repo: PuzzleRepository,
    private readonly client: NominatimClient,
    private readonly log: Logger,
  ) {}

  /** Starts the loop. */
  start(): void {
    this.stopped = false;
    this.schedule(0);
  }

  /** Stops the loop; an in-flight request finishes but nothing new starts. */
  stop(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /**
   * Geocodes the oldest pending puzzle. Returns false when the queue is empty.
   * A failure leaves the puzzle pending until MAX_GEOCODING_ATTEMPTS, then failed.
   */
  async processNext(): Promise<boolean> {
    const puzzle = await this.repo.findNextToGeocode();
    if (!puzzle) return false;
    const position = { lat: puzzle.lat, lon: puzzle.lon };
    try {
      const address = await this.client.reverse(position);
      await this.repo.saveGeocoding(puzzle.id, position, {
        geoStatus: 'done',
        ...address,
      });
    } catch (err) {
      const attempts = puzzle.geoAttempts + 1;
      this.log.warn(
        { puzzleId: puzzle.id, attempts, err: (err as Error).message },
        'Reverse geocoding failed',
      );
      await this.repo.saveGeocoding(puzzle.id, position, {
        geoStatus: attempts >= MAX_GEOCODING_ATTEMPTS ? 'failed' : 'pending',
        geoAttempts: attempts,
      });
    }
    return true;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => void this.tick(), delayMs);
  }

  private async tick(): Promise<void> {
    let busy = false;
    try {
      busy = await this.processNext();
    } catch (err) {
      // Database unavailable: keep the loop alive and retry later
      this.log.warn({ err: (err as Error).message }, 'Geocoding worker error');
    }
    this.schedule(busy ? REQUEST_INTERVAL_MS : IDLE_INTERVAL_MS);
  }
}
