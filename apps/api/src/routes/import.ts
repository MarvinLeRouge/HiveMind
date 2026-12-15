import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { PuzzleRepository } from '../repositories/puzzle.repository.js';
import { GpxParserService } from '../services/gpx-parser.service.js';
import { GpxImportService } from '../services/gpx-import.service.js';
import { CsvPreviewService } from '../services/csv-preview.service.js';
import {
  CSV_FIELDS,
  CsvImportService,
} from '../services/csv-import.service.js';
import { authenticate } from '../middlewares/authenticate.js';
import { requireOwner } from '../middlewares/requireOwner.js';
import { errorSchema } from './auth.schemas.js';
import { collectionIdParamSchema } from './collection.schemas.js';

const gpxImportReportSchema = z.object({
  created: z.number(),
  // Fields present in the file but disabled by the collection template, so not stored
  ignoredFields: z.array(z.string()),
  // Existing puzzles refreshed, matched by GC code (or by title without one)
  updated: z.number(),
  // Waypoints of the file that are not geocaches (stages, parking, notes)
  skippedWaypoints: z.number(),
  // Corrected positions (c:geo, GSAK) stored as validated final coordinates
  finalsSet: z.number(),
  // Puzzles whose final coordinates were already pending or set, left untouched
  finalsSkipped: z.array(z.string()),
  // Puzzles whose position moved too far in a file that cannot tell published
  // from corrected positions (geocaching.com), not applied
  positionsNotApplied: z.array(z.string()),
  // Existing puzzles the file does not change (nothing written for them)
  unchanged: z.number(),
  // True when a problem refuses the import: a dry run reports it, an import answers 400
  blocking: z.boolean(),
  // One line per geocache of the file, in file order
  items: z.array(
    z.object({
      title: z.string(),
      gcCode: z.string().nullable(),
      action: z.enum(['create', 'update', 'unchanged', 'skip']),
      changes: z.array(
        z.object({
          field: z.enum([
            'title',
            'difficulty',
            'terrain',
            'hint',
            'spoiler',
            'checkerUrl',
            'position',
          ]),
          from: z.union([z.string(), z.number()]).nullable(),
          to: z.union([z.string(), z.number()]).nullable(),
        }),
      ),
      final: z.enum(['set', 'kept']).nullable(),
      problems: z.array(
        z.object({
          code: z.enum([
            'DUPLICATE_IN_FILE',
            'POSITION_MOVED',
            'FINALS_KEPT',
            'MISSING_REQUIRED',
            'GC_WITHOUT_POSITION',
            'ADVENTURE_LAB',
            'MISSING_TITLE',
            'INVALID_VALUE',
          ]),
          blocking: z.boolean(),
          message: z.string(),
        }),
      ),
    }),
  ),
});

const importQuerySchema = z.object({
  // Analyze only: the report of what the import would do, nothing written
  dryRun: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

// Column name -> puzzle field; unmapped columns are ignored, title is required
const csvMappingSchema = z
  .record(z.string(), z.enum(CSV_FIELDS))
  .refine((m) => Object.values(m).includes('title'), {
    message: "A column must be mapped to 'title'",
  })
  .refine((m) => new Set(Object.values(m)).size === Object.keys(m).length, {
    message: 'Each field can be mapped from one column only',
  });

const csvPreviewSchema = z.object({
  columns: z.array(z.string()),
  // rows uses unknown because column names are dynamic (fast-json-stringify
  // does not support additionalProperties in serialization schemas)
  rows: z.array(z.unknown()),
});

/**
 * Import routes — mounted under the /collections prefix.
 * Handles GPX pocket-query and CSV imports.
 */
export default async function importRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const puzzleRepo = new PuzzleRepository(app.prisma);
  const parser = new GpxParserService();
  const gpxImportService = new GpxImportService(puzzleRepo);
  const csvPreviewService = new CsvPreviewService();
  const csvImportService = new CsvImportService(puzzleRepo);

  // ── POST /collections/:id/import/gpx ─────────────────────────────────────
  typed.post('/:id/import/gpx', {
    schema: {
      tags: ['import'],
      summary:
        'Import or refresh geocaches from a GPX export: geocaching.com, c:geo or GSAK (owner only); with dryRun=true, only report what the import would do',
      security: [{ bearerAuth: [] }],
      params: collectionIdParamSchema,
      querystring: importQuerySchema,
      response: {
        200: gpxImportReportSchema,
        201: gpxImportReportSchema,
        400: errorSchema,
        403: errorSchema,
        404: errorSchema,
      },
      // No body schema — handled by @fastify/multipart
    },
    preHandler: [authenticate, requireOwner],
    handler: async (request, reply) => {
      const file = await request.file();
      if (!file) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'No file uploaded',
        });
      }

      const allowedMimes = [
        'application/gpx+xml',
        'text/xml',
        'application/xml',
      ];
      if (!allowedMimes.includes(file.mimetype)) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'File must be a GPX/XML file',
        });
      }

      const buffer = await file.toBuffer();
      const xml = buffer.toString('utf-8');

      const parsed = parser.parse(xml);
      const { dryRun } = request.query;
      const result = await gpxImportService.import(
        request.resolvedCollectionId!,
        parsed,
        { dryRun },
      );

      return reply.status(dryRun ? 200 : 201).send(result);
    },
  });

  // ── POST /collections/:id/import/csv/preview ──────────────────────────────
  typed.post('/:id/import/csv/preview', {
    schema: {
      tags: ['import'],
      summary: 'Preview CSV columns and sample rows (owner only)',
      security: [{ bearerAuth: [] }],
      params: collectionIdParamSchema,
      response: { 200: csvPreviewSchema, 400: errorSchema, 403: errorSchema },
    },
    preHandler: [authenticate, requireOwner],
    handler: async (request, reply) => {
      const file = await request.file();
      if (!file) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'No file uploaded',
        });
      }

      if (file.mimetype !== 'text/csv' && file.mimetype !== 'text/plain') {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'File must be a CSV file',
        });
      }

      const csv = (await file.toBuffer()).toString('utf-8');
      const preview = csvPreviewService.preview(csv);

      return reply.send(preview);
    },
  });

  // ── POST /collections/:id/import/csv ─────────────────────────────────────
  typed.post('/:id/import/csv', {
    schema: {
      tags: ['import'],
      summary:
        'Import or refresh puzzles from a CSV file with a column mapping (owner only): match by GC code, else by title, per-row report; with dryRun=true, only report what the import would do',
      description:
        'Multipart body: `file` (CSV, at most 5000 rows) and `mapping`, a JSON object from CSV column name to puzzle field (title, gcCode, difficulty, terrain, coords, hint, spoiler, checkerUrl). Empty cells never overwrite stored values.',
      security: [{ bearerAuth: [] }],
      params: collectionIdParamSchema,
      querystring: importQuerySchema,
      response: {
        200: gpxImportReportSchema,
        201: gpxImportReportSchema,
        400: errorSchema,
        403: errorSchema,
        404: errorSchema,
      },
    },
    preHandler: [authenticate, requireOwner],
    handler: async (request, reply) => {
      let csvContent: string | null = null;
      let mappingJson: unknown = {};

      for await (const part of request.parts()) {
        if (part.type === 'file' && part.fieldname === 'file') {
          if (part.mimetype !== 'text/csv' && part.mimetype !== 'text/plain') {
            return reply.status(400).send({
              statusCode: 400,
              error: 'Bad Request',
              message: 'File must be a CSV file',
            });
          }
          csvContent = (await part.toBuffer()).toString('utf-8');
        } else if (part.type === 'field' && part.fieldname === 'mapping') {
          try {
            mappingJson = JSON.parse(String(part.value));
          } catch {
            return reply.status(400).send({
              statusCode: 400,
              error: 'Bad Request',
              message: 'Invalid mapping JSON',
            });
          }
        }
      }

      if (!csvContent) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: 'No file uploaded',
        });
      }

      const mapping = csvMappingSchema.safeParse(mappingJson);
      if (!mapping.success) {
        return reply.status(400).send({
          statusCode: 400,
          error: 'Bad Request',
          message: `Invalid mapping: ${mapping.error.issues.map((i) => i.message).join('; ')}`,
        });
      }

      const { dryRun } = request.query;
      const result = await csvImportService.import(
        request.resolvedCollectionId!,
        csvContent,
        mapping.data,
        { dryRun },
      );

      return reply.status(dryRun ? 200 : 201).send(result);
    },
  });
}
