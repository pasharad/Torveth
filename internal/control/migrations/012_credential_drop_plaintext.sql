-- Runs only after the Go backfill in Migrate() has encrypted every legacy
-- plaintext row (or when no such rows exist).
ALTER TABLE credential_secrets DROP COLUMN IF EXISTS secret;
ALTER TABLE credential_secrets ALTER COLUMN ciphertext SET NOT NULL;
