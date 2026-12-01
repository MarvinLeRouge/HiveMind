-- Structured coordinates (FEAT-001): the free-text "coords" column becomes numeric lat/lon.
-- Same notations as src/lib/coords.ts parseCoords. A value that cannot be converted is
-- appended to the puzzle description, so no data is lost, then the column is dropped.

ALTER TABLE "Puzzle" ADD COLUMN "lat" DOUBLE PRECISION,
ADD COLUMN "lon" DOUBLE PRECISION;

-- Geocaching notation: N 48° 51.500 E 002° 21.000 (degree signs optional, S/W negative)
WITH parsed AS (
  SELECT "id",
         regexp_match(
           btrim("coords"),
           '^([NS])\s*(\d{1,2})(?:\s*°\s*|\s+)?(\d+(?:[.,]\d+)?)?\s*''?\s*([EW])\s*(\d{1,3})(?:\s*°\s*|\s+)?(\d+(?:[.,]\d+)?)?\s*''?$',
           'i'
         ) AS m
  FROM "Puzzle"
  WHERE "coords" IS NOT NULL
), converted AS (
  SELECT "id",
         (CASE WHEN upper(m[1]) = 'S' THEN -1 ELSE 1 END)
           * (m[2]::double precision + coalesce(replace(m[3], ',', '.')::double precision, 0) / 60) AS lat,
         (CASE WHEN upper(m[4]) = 'W' THEN -1 ELSE 1 END)
           * (m[5]::double precision + coalesce(replace(m[6], ',', '.')::double precision, 0) / 60) AS lon,
         coalesce(replace(m[3], ',', '.')::double precision, 0) AS lat_min,
         coalesce(replace(m[6], ',', '.')::double precision, 0) AS lon_min
  FROM parsed
  WHERE m IS NOT NULL
)
UPDATE "Puzzle" p
SET "lat" = round(c.lat::numeric, 6)::double precision,
    "lon" = round(c.lon::numeric, 6)::double precision
FROM converted c
WHERE p."id" = c."id"
  AND c.lat_min < 60 AND c.lon_min < 60
  AND abs(c.lat) <= 90 AND abs(c.lon) <= 180;

-- Decimal degrees: "48.85,2.35", "48.85 2.35", "48.85; 2.35", legacy CSV "48.85-2.35"
WITH parsed AS (
  SELECT "id",
         regexp_match(btrim("coords"), '^(-?\d+(?:\.\d+)?)\s*[,;[:space:]-]\s*(-?\d+(?:\.\d+)?)$') AS m
  FROM "Puzzle"
  WHERE "coords" IS NOT NULL AND "lat" IS NULL
)
UPDATE "Puzzle" p
SET "lat" = round(m[1]::numeric, 6)::double precision,
    "lon" = round(m[2]::numeric, 6)::double precision
FROM parsed
WHERE p."id" = parsed."id"
  AND m IS NOT NULL
  AND abs(m[1]::double precision) <= 90 AND abs(m[2]::double precision) <= 180;

-- Anything else is kept in the description
UPDATE "Puzzle"
SET "description" = concat_ws(E'\n\n', nullif("description", ''), 'Coordinates (could not be converted): ' || btrim("coords"))
WHERE "coords" IS NOT NULL AND btrim("coords") <> '' AND "lat" IS NULL;

ALTER TABLE "Puzzle" DROP COLUMN "coords";
