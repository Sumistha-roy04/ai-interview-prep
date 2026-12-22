-- Technical fundamentals, HR and managerial rounds.
ALTER TYPE "RoundType" ADD VALUE IF NOT EXISTS 'technical';
ALTER TYPE "RoundType" ADD VALUE IF NOT EXISTS 'hr';
ALTER TYPE "RoundType" ADD VALUE IF NOT EXISTS 'managerial';
