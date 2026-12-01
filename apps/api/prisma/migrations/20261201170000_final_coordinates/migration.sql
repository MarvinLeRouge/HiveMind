-- Final coordinates (FEAT-004): proposed by a member, validated by the owner.
ALTER TABLE "Puzzle" ADD COLUMN "finalLat" DOUBLE PRECISION,
ADD COLUMN "finalLon" DOUBLE PRECISION,
ADD COLUMN "finalStatus" TEXT NOT NULL DEFAULT 'none',
ADD COLUMN "finalProposedById" TEXT,
ADD COLUMN "finalProposedAt" TIMESTAMP(3),
ADD COLUMN "finalValidatedAt" TIMESTAMP(3);

ALTER TABLE "Puzzle" ADD CONSTRAINT "Puzzle_finalProposedById_fkey" FOREIGN KEY ("finalProposedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
