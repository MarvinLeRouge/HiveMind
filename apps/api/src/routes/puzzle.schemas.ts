import { z } from 'zod';

/** Route params containing a collection slug (or UUID) and a puzzle UUID. */
export const puzzleParamsSchema = z.object({
  id: z.string().min(1),
  pid: z.string().uuid(),
});

/** Request body for bulk-reordering puzzles. */
export const reorderBodySchema = z.object({
  puzzles: z
    .array(
      z.object({
        id: z.string().uuid(),
        sortOrder: z.number().int().min(0),
      }),
    )
    .min(1),
});

/** Difficulty or terrain rating: 1 to 5 by steps of 0.5. */
const rating = z.number().min(1).max(5).multipleOf(0.5);

/** Request body for creating a puzzle. */
export const createPuzzleBodySchema = z.object({
  title: z.string().min(1).max(255),
  description: z.string().optional(),
  checkerUrl: z.string().url().optional(),
  gcCode: z.string().optional(),
  difficulty: rating.optional(),
  terrain: rating.optional(),
  coords: z
    .string()
    .optional()
    .describe(
      'Geocaching (N 48° 51.500 E 002° 21.000) or decimal (48.85, 2.35) notation',
    ),
  hint: z.string().optional(),
  spoiler: z.string().optional(),
  customFields: z.record(z.string(), z.unknown()).optional(),
});

/** Request body for partially updating a puzzle (at least one field required). */
export const updatePuzzleBodySchema = z
  .object({
    title: z.string().min(1).max(255).optional(),
    description: z.string().nullable().optional(),
    status: z.enum(['open', 'in_progress', 'solved', 'verified']).optional(),
    checkerUrl: z.string().url().nullable().optional(),
    gcCode: z.string().nullable().optional(),
    difficulty: rating.nullable().optional(),
    terrain: rating.nullable().optional(),
    coords: z
      .string()
      .nullable()
      .optional()
      .describe('Same notations as on create; null clears the position'),
    hint: z.string().nullable().optional(),
    spoiler: z.string().nullable().optional(),
    customFields: z.record(z.string(), z.unknown()).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
  });

/** Response shape for a puzzle resource (template-driven optional fields omitted when disabled). */
export const puzzleSchema = z.object({
  id: z.string(),
  collectionId: z.string(),
  sortOrder: z.number(),
  title: z.string(),
  description: z.string().nullable().optional(),
  status: z.string(),
  workers: z.array(z.object({ id: z.string(), username: z.string() })),
  checkerUrl: z.string().nullable(),
  updatedAt: z.string(),
  gcCode: z.string().nullable().optional(),
  difficulty: z.number().nullable().optional(),
  terrain: z.number().nullable().optional(),
  lat: z.number().nullable().optional(),
  lon: z.number().nullable().optional(),
  final: z
    .object({
      lat: z.number().nullable(),
      lon: z.number().nullable(),
      status: z.enum(['none', 'pending', 'validated']),
      proposedBy: z.object({ id: z.string(), username: z.string() }).nullable(),
      proposedAt: z.string().nullable(),
      validatedAt: z.string().nullable(),
    })
    .optional(),
  geo: z
    .object({
      status: z.enum(['none', 'pending', 'done', 'failed']),
      address: z.string().nullable(),
      postcode: z.string().nullable(),
      city: z.string().nullable(),
      department: z.string().nullable(),
      departmentCode: z.string().nullable(),
      region: z.string().nullable(),
      country: z.string().nullable(),
      countryCode: z.string().nullable(),
    })
    .optional(),
  hint: z.string().nullable().optional(),
  spoiler: z.string().nullable().optional(),
  customFields: z.unknown().optional(),
});

/** Response shape for a list of puzzles. */
export const puzzleListSchema = z.array(puzzleSchema);

/** Request body for proposing final coordinates. */
export const proposeFinalBodySchema = z.object({
  coords: z
    .string()
    .min(1)
    .describe(
      'Geocaching (N 48° 51.500 E 002° 21.000) or decimal (48.85, 2.35) notation',
    ),
});

/** Request body for setting final coordinates directly (owner); null clears them. */
export const setFinalBodySchema = z.object({
  coords: z
    .string()
    .nullable()
    .describe(
      'Same notations as a proposal; null or blank clears the final coordinates',
    ),
});
