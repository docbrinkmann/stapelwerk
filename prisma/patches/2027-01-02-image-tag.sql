-- Image version of a service when it is not the catalog's. Additive, empty for
-- every existing row; code from before does not know it. `prisma db push` does the same.
ALTER TABLE "stack_service_configurations" ADD COLUMN IF NOT EXISTS "imageTag" TEXT;
