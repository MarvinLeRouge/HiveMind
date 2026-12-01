import { env } from './config/env.js';
import { buildApp } from './app.js';
import { NominatimClient } from './lib/nominatim.js';
import { PuzzleRepository } from './repositories/puzzle.repository.js';
import { GeocodingWorker } from './services/geocoding-worker.js';

const app = await buildApp();

// Started here rather than in buildApp so tests never call Nominatim
if (env.GEOCODING_ENABLED) {
  const worker = new GeocodingWorker(
    new PuzzleRepository(app.prisma),
    new NominatimClient(env.GEOCODING_USER_AGENT),
    app.log,
  );
  app.addHook('onReady', async () => worker.start());
  app.addHook('onClose', async () => worker.stop());
}

try {
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
