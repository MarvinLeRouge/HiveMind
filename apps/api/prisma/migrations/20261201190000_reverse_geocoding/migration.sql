-- Reverse geocoding (FEAT-006): address of the published position, filled by a background worker.
ALTER TABLE "Puzzle" ADD COLUMN "geoStatus" TEXT NOT NULL DEFAULT 'none',
ADD COLUMN "geoAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "geoAddress" TEXT,
ADD COLUMN "geoPostcode" TEXT,
ADD COLUMN "geoCity" TEXT,
ADD COLUMN "geoDepartment" TEXT,
ADD COLUMN "geoDepartmentCode" TEXT,
ADD COLUMN "geoRegion" TEXT,
ADD COLUMN "geoCountry" TEXT,
ADD COLUMN "geoCountryCode" TEXT,
ADD COLUMN "geocodedAt" TIMESTAMP(3);

CREATE INDEX "Puzzle_geoStatus_idx" ON "Puzzle"("geoStatus");

-- Queue every puzzle that already has a position
UPDATE "Puzzle" SET "geoStatus" = 'pending' WHERE "lat" IS NOT NULL AND "lon" IS NOT NULL;
