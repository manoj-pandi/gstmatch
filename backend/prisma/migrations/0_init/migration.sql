-- Baseline migration: no business tables yet.
-- It gives `prisma migrate deploy` something to apply on the first deploy, so the
-- migration history table (_prisma_migrations) exists before Module 1 adds tables.
SELECT 1;
