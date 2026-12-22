-- Phase 7 (M1): credential secrets move to authenticated ciphertext. The Go
-- migration runner re-encrypts existing plaintext rows after this file and
-- before 012 drops the plaintext column.
ALTER TABLE credential_secrets ADD COLUMN IF NOT EXISTS ciphertext bytea;
