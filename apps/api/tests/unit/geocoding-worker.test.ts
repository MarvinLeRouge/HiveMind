import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  GeocodingWorker,
  IDLE_INTERVAL_MS,
  MAX_GEOCODING_ATTEMPTS,
  REQUEST_INTERVAL_MS,
} from '../../src/services/geocoding-worker.js';
import type { PuzzleRepository } from '../../src/repositories/puzzle.repository.js';
import type { NominatimClient } from '../../src/lib/nominatim.js';

const ADDRESS = {
  geoAddress: null,
  geoPostcode: '77100',
  geoCity: 'Meaux',
  geoDepartment: 'Seine-et-Marne',
  geoDepartmentCode: '77',
  geoRegion: 'Île-de-France',
  geoCountry: 'France',
  geoCountryCode: 'FR',
};

function setup(
  next: object | null,
  reverse = vi.fn().mockResolvedValue(ADDRESS),
) {
  const repo = {
    findNextToGeocode: vi.fn().mockResolvedValue(next),
    saveGeocoding: vi.fn().mockResolvedValue(undefined),
  } as unknown as PuzzleRepository & {
    findNextToGeocode: ReturnType<typeof vi.fn>;
    saveGeocoding: ReturnType<typeof vi.fn>;
  };
  const client = { reverse } as unknown as NominatimClient;
  const log = { warn: vi.fn() };
  return { repo, log, reverse, worker: new GeocodingWorker(repo, client, log) };
}

const pending = { id: 'p-1', lat: 48.96, lon: 2.88, geoAttempts: 0 };

describe('GeocodingWorker.processNext', () => {
  afterEach(() => vi.useRealTimers());

  it('returns false when nothing is pending', async () => {
    const { worker, reverse } = setup(null);
    await expect(worker.processNext()).resolves.toBe(false);
    expect(reverse).not.toHaveBeenCalled();
  });

  it('stores the address of the geocoded position', async () => {
    const { worker, repo } = setup(pending);

    await expect(worker.processNext()).resolves.toBe(true);

    expect(repo.saveGeocoding).toHaveBeenCalledWith(
      'p-1',
      { lat: 48.96, lon: 2.88 },
      { geoStatus: 'done', ...ADDRESS },
    );
  });

  it('keeps the puzzle pending after a failure, then marks it failed', async () => {
    const reverse = vi.fn().mockRejectedValue(new Error('HTTP 503'));
    const first = setup(pending, reverse);
    await first.worker.processNext();
    expect(first.repo.saveGeocoding).toHaveBeenCalledWith(
      'p-1',
      expect.anything(),
      {
        geoStatus: 'pending',
        geoAttempts: 1,
      },
    );
    expect(first.log.warn).toHaveBeenCalled();

    const last = setup(
      { ...pending, geoAttempts: MAX_GEOCODING_ATTEMPTS - 1 },
      reverse,
    );
    await last.worker.processNext();
    expect(last.repo.saveGeocoding).toHaveBeenCalledWith(
      'p-1',
      expect.anything(),
      {
        geoStatus: 'failed',
        geoAttempts: MAX_GEOCODING_ATTEMPTS,
      },
    );
  });
});

describe('GeocodingWorker loop', () => {
  afterEach(() => vi.useRealTimers());

  it('waits one request interval after work and the idle interval when empty', async () => {
    vi.useFakeTimers();
    const { worker, repo } = setup(pending);
    repo.findNextToGeocode
      .mockResolvedValueOnce(pending)
      .mockResolvedValue(null);

    worker.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(repo.findNextToGeocode).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(REQUEST_INTERVAL_MS);
    expect(repo.findNextToGeocode).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(IDLE_INTERVAL_MS - 1);
    expect(repo.findNextToGeocode).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(repo.findNextToGeocode).toHaveBeenCalledTimes(3);

    worker.stop();
    await vi.advanceTimersByTimeAsync(IDLE_INTERVAL_MS * 2);
    expect(repo.findNextToGeocode).toHaveBeenCalledTimes(3);
  });

  it('survives a database error and retries later', async () => {
    vi.useFakeTimers();
    const { worker, repo, log } = setup(null);
    repo.findNextToGeocode.mockRejectedValueOnce(new Error('db down'));

    worker.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(log.warn).toHaveBeenCalledWith(
      { err: 'db down' },
      'Geocoding worker error',
    );

    await vi.advanceTimersByTimeAsync(IDLE_INTERVAL_MS);
    expect(repo.findNextToGeocode).toHaveBeenCalledTimes(2);
    worker.stop();
  });
});
