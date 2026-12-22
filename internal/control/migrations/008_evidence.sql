CREATE TABLE artifacts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), job uuid NOT NULL REFERENCES jobs,
 kind text NOT NULL CHECK(kind IN ('log','report','screenshot')), media_type text NOT NULL,
 size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 524288), digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 UNIQUE(job,kind)
);
-- A bounded development object store. Keeping bytes separate makes it possible
-- to remove content on expiry while retaining provenance and completion receipts.
CREATE TABLE artifact_objects (
 artifact uuid PRIMARY KEY REFERENCES artifacts, content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 524288)
);
CREATE INDEX artifact_expiry ON artifacts(expires_at);
CREATE TRIGGER immutable_artifact BEFORE UPDATE OR DELETE ON artifacts FOR EACH ROW EXECUTE FUNCTION reject_change();
