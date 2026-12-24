-- Migration 003 added `content` but copied body only WHERE content IS NOT NULL.
-- A freshly added column is NULL on every existing row, so nothing was copied
-- and pre-existing notes read as empty. 003 has already run in production and
-- must not be edited, so backfill here instead.
UPDATE notes SET content = body WHERE content IS NULL;
