import type { FastifyInstance } from 'fastify';
import { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { PuzzleRepository } from '../repositories/puzzle.repository.js';
import {
  PuzzleService,
  type FilteredPuzzle,
} from '../services/puzzle.service.js';
import { FinalCoordsService } from '../services/final-coords.service.js';
import { authenticate } from '../middlewares/authenticate.js';
import { requireMember } from '../middlewares/requireMember.js';
import { requireOwner } from '../middlewares/requireOwner.js';
import { errorSchema } from './auth.schemas.js';
import {
  puzzleParamsSchema,
  reorderBodySchema,
  createPuzzleBodySchema,
  updatePuzzleBodySchema,
  puzzleSchema,
  puzzleListSchema,
  proposeFinalBodySchema,
  setFinalBodySchema,
} from './puzzle.schemas.js';
import { collectionIdParamSchema } from './collection.schemas.js';

/** Serializes a FilteredPuzzle to the API response shape (dates as ISO strings). */
function serializePuzzle({ final, geo, ...p }: FilteredPuzzle) {
  return {
    ...p,
    ...(geo && {
      geo: {
        ...geo,
        status: geo.status as 'none' | 'pending' | 'done' | 'failed',
      },
    }),
    updatedAt: p.updatedAt.toISOString(),
    ...(final && {
      final: {
        ...final,
        status: final.status as 'none' | 'pending' | 'validated',
        proposedAt: final.proposedAt?.toISOString() ?? null,
        validatedAt: final.validatedAt?.toISOString() ?? null,
      },
    }),
  };
}

/**
 * Puzzle routes — all mounted under the /collections prefix.
 * Handles CRUD, bulk reorder, claim/unclaim and final coordinates.
 */
export default async function puzzleRoutes(
  app: FastifyInstance,
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();
  const repo = new PuzzleRepository(app.prisma);
  const service = new PuzzleService(repo);
  const finalService = new FinalCoordsService(repo);

  // ── GET /collections/:id/puzzles ──────────────────────────────────────────
  typed.get('/:id/puzzles', {
    schema: {
      tags: ['puzzles'],
      summary: 'List puzzles in a collection (member only)',
      security: [{ bearerAuth: [] }],
      params: collectionIdParamSchema,
      response: { 200: puzzleListSchema, 403: errorSchema },
    },
    preHandler: [authenticate, requireMember],
    handler: async (request, reply) => {
      const puzzles = await service.list(request.resolvedCollectionId!);
      return reply.send(puzzles.map(serializePuzzle));
    },
  });

  // ── GET /collections/:id/puzzles/:pid ─────────────────────────────────────
  typed.get('/:id/puzzles/:pid', {
    schema: {
      tags: ['puzzles'],
      summary: 'Get a puzzle by ID (member only)',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      response: { 200: puzzleSchema, 403: errorSchema, 404: errorSchema },
    },
    preHandler: [authenticate, requireMember],
    handler: async (request, reply) => {
      const puzzle = await service.getById(
        request.resolvedCollectionId!,
        request.params.pid,
      );
      return reply.send(serializePuzzle(puzzle));
    },
  });

  // ── POST /collections/:id/puzzles ─────────────────────────────────────────
  typed.post('/:id/puzzles', {
    schema: {
      tags: ['puzzles'],
      summary: 'Create a puzzle in a collection (owner only)',
      security: [{ bearerAuth: [] }],
      params: collectionIdParamSchema,
      body: createPuzzleBodySchema,
      response: { 201: puzzleSchema, 400: errorSchema, 403: errorSchema },
    },
    preHandler: [authenticate, requireOwner],
    handler: async (request, reply) => {
      const puzzle = await service.create(
        request.resolvedCollectionId!,
        request.body,
      );
      return reply.status(201).send(serializePuzzle(puzzle));
    },
  });

  // ── PATCH /collections/:id/puzzles/reorder ────────────────────────────────
  // Must be registered before /:id/puzzles/:pid so Fastify routes the static
  // "reorder" segment before the parametric :pid.
  typed.patch('/:id/puzzles/reorder', {
    schema: {
      tags: ['puzzles'],
      summary: 'Bulk-reorder puzzles in a collection (owner only)',
      security: [{ bearerAuth: [] }],
      params: collectionIdParamSchema,
      body: reorderBodySchema,
      response: { 204: z.object({}), 403: errorSchema },
    },
    preHandler: [authenticate, requireOwner],
    handler: async (request, reply) => {
      await service.reorder(
        request.resolvedCollectionId!,
        request.body.puzzles,
      );
      return reply.status(204).send({});
    },
  });

  // ── PATCH /collections/:id/puzzles/:pid ───────────────────────────────────
  typed.patch('/:id/puzzles/:pid', {
    schema: {
      tags: ['puzzles'],
      summary: 'Update a puzzle (member only)',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      body: updatePuzzleBodySchema,
      response: {
        200: puzzleSchema,
        400: errorSchema,
        403: errorSchema,
        404: errorSchema,
        422: errorSchema,
      },
    },
    preHandler: [authenticate, requireMember],
    handler: async (request, reply) => {
      const puzzle = await service.update(
        request.resolvedCollectionId!,
        request.params.pid,
        request.body,
      );
      return reply.send(serializePuzzle(puzzle));
    },
  });

  // ── DELETE /collections/:id/puzzles/:pid ──────────────────────────────────
  typed.delete('/:id/puzzles/:pid', {
    schema: {
      tags: ['puzzles'],
      summary: 'Delete a puzzle (owner only)',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      response: { 204: z.object({}), 403: errorSchema, 404: errorSchema },
    },
    preHandler: [authenticate, requireOwner],
    handler: async (request, reply) => {
      await service.delete(request.resolvedCollectionId!, request.params.pid);
      return reply.status(204).send({});
    },
  });

  // ── POST /collections/:id/puzzles/:pid/claim ──────────────────────────────
  typed.post('/:id/puzzles/:pid/claim', {
    schema: {
      tags: ['puzzles'],
      summary: 'Claim a puzzle (set as working on it)',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      response: {
        204: z.object({}),
        403: errorSchema,
        404: errorSchema,
      },
    },
    preHandler: [authenticate, requireMember],
    handler: async (request, reply) => {
      await service.claim(
        request.resolvedCollectionId!,
        request.params.pid,
        request.user.sub,
      );
      return reply.status(204).send({});
    },
  });

  // ── DELETE /collections/:id/puzzles/:pid/claim ────────────────────────────
  typed.delete('/:id/puzzles/:pid/claim', {
    schema: {
      tags: ['puzzles'],
      summary: 'Release the claim on a puzzle',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      response: {
        204: z.object({}),
        403: errorSchema,
        404: errorSchema,
      },
    },
    preHandler: [authenticate, requireMember],
    handler: async (request, reply) => {
      await service.unclaim(
        request.resolvedCollectionId!,
        request.params.pid,
        request.user.sub,
      );
      return reply.status(204).send({});
    },
  });

  const finalErrors = {
    400: errorSchema,
    403: errorSchema,
    404: errorSchema,
    409: errorSchema,
  };

  // ── POST /collections/:id/puzzles/:pid/final/proposal ─────────────────────
  typed.post('/:id/puzzles/:pid/final/proposal', {
    schema: {
      tags: ['puzzles'],
      summary:
        'Propose final coordinates (member; 409 while a proposal is pending or once validated)',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      body: proposeFinalBodySchema,
      response: { 200: puzzleSchema, ...finalErrors },
    },
    preHandler: [authenticate, requireMember],
    handler: async (request, reply) => {
      const puzzle = await finalService.propose(
        request.resolvedCollectionId!,
        request.params.pid,
        request.user.sub,
        request.body.coords,
      );
      return reply.send(serializePuzzle(puzzle));
    },
  });

  // ── DELETE /collections/:id/puzzles/:pid/final/proposal ───────────────────
  typed.delete('/:id/puzzles/:pid/final/proposal', {
    schema: {
      tags: ['puzzles'],
      summary:
        'Withdraw (proposer) or reject (owner) pending final coordinates',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      response: { 200: puzzleSchema, ...finalErrors },
    },
    preHandler: [authenticate, requireMember],
    handler: async (request, reply) => {
      const puzzle = await finalService.withdraw(
        request.resolvedCollectionId!,
        request.params.pid,
        request.user.sub,
        request.resolvedMemberRole === 'owner',
      );
      return reply.send(serializePuzzle(puzzle));
    },
  });

  // ── POST /collections/:id/puzzles/:pid/final/validate ─────────────────────
  typed.post('/:id/puzzles/:pid/final/validate', {
    schema: {
      tags: ['puzzles'],
      summary: 'Validate pending final coordinates (owner only)',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      response: { 200: puzzleSchema, ...finalErrors },
    },
    preHandler: [authenticate, requireOwner],
    handler: async (request, reply) => {
      const puzzle = await finalService.validate(
        request.resolvedCollectionId!,
        request.params.pid,
      );
      return reply.send(serializePuzzle(puzzle));
    },
  });

  // ── PUT /collections/:id/puzzles/:pid/final ───────────────────────────────
  typed.put('/:id/puzzles/:pid/final', {
    schema: {
      tags: ['puzzles'],
      summary:
        'Set final coordinates as validated, or clear them with null (owner only)',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      body: setFinalBodySchema,
      response: { 200: puzzleSchema, ...finalErrors },
    },
    preHandler: [authenticate, requireOwner],
    handler: async (request, reply) => {
      const puzzle = await finalService.set(
        request.resolvedCollectionId!,
        request.params.pid,
        request.body.coords,
      );
      return reply.send(serializePuzzle(puzzle));
    },
  });

  // ── POST /collections/:id/puzzles/:pid/geocode ────────────────────────────
  typed.post('/:id/puzzles/:pid/geocode', {
    schema: {
      tags: ['puzzles'],
      summary:
        'Queue the puzzle position for reverse geocoding again (owner only)',
      security: [{ bearerAuth: [] }],
      params: puzzleParamsSchema,
      response: {
        200: puzzleSchema,
        400: errorSchema,
        403: errorSchema,
        404: errorSchema,
      },
    },
    preHandler: [authenticate, requireOwner],
    handler: async (request, reply) => {
      const puzzle = await service.requeueGeocoding(
        request.resolvedCollectionId!,
        request.params.pid,
      );
      return reply.send(serializePuzzle(puzzle));
    },
  });
}
