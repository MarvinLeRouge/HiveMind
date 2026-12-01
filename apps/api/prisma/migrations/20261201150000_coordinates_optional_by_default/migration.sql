-- Coordinates and templates (FEAT-002): coordinates are optional by default, and a
-- template that enables the GC code cannot disable coordinates.

ALTER TABLE "Template" ALTER COLUMN "coordsMode" SET DEFAULT 'optional';

-- The Generic system template and every template or collection snapshot using GC codes
UPDATE "Template"
SET "coordsMode" = 'optional'
WHERE "coordsMode" = 'disabled'
  AND ("id" = 'system-template-generic' OR "gcCodeMode" <> 'disabled');
