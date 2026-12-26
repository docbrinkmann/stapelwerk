-- PostgreSQL catalog row: the volume path of postgres 18 (2026-12-24).
-- 18 keeps its data below /var/lib/postgresql, a volume on the old .../data path stays
-- empty. The compose generator already picks the right path per image tag, this row is
-- what the service page, the volume editor and the stack README show.
-- Idempotent. Mirrors prisma/seed.ts. Apply to a live catalog like the 2026-07-09 patch.
UPDATE services SET
  volumes = '[{"containerPath":"/var/lib/postgresql","description":"Database data directory","named":true}]',
  "updatedAt" = NOW()
WHERE slug = 'postgresql'
  AND volumes = '[{"containerPath":"/var/lib/postgresql/data","description":"Database data directory","named":true}]';
