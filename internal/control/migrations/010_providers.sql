-- Phase 7: user-configured model providers. Offline stays the default kind;
-- anthropic/openai kinds name an owner-configured HTTP base URL that the
-- control plane calls server-side with the profile's credential.
ALTER TABLE model_providers DROP CONSTRAINT IF EXISTS model_providers_kind_check;
ALTER TABLE model_providers ADD CONSTRAINT model_providers_kind_check
  CHECK(kind IN ('offline','anthropic','openai'));
ALTER TABLE model_providers ADD COLUMN base_url text NOT NULL DEFAULT '';
