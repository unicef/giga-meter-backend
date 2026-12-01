-- Timestamp of when an existing registration's app_instance_id was claimed via
-- PUT /api/v1/dailycheckapp_schools/app-instance (distinct from registrations
-- created directly with an app_instance_id via POST, where this stays NULL).
-- Nullable metadata-only column, so adding it does not rewrite the table.
ALTER TABLE "dailycheckapp_school"
  ADD COLUMN IF NOT EXISTS "app_instance_claimed_at" TIMESTAMPTZ(6);
