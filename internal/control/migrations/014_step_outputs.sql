-- Typed step outputs (RunDAGV4). The provenance row survives expiry; the
-- content lives in bounded 512 KiB parts that are removed on expiry, keeping
-- the 512 KiB object cap while allowing larger outputs to be split.
CREATE TABLE step_outputs (
 workspace uuid NOT NULL REFERENCES workspaces, run uuid NOT NULL, node text NOT NULL,
 step_type text NOT NULL, schema_name text NOT NULL, schema_version integer NOT NULL CHECK(schema_version >= 1),
 digest text NOT NULL, size_bytes integer NOT NULL CHECK(size_bytes BETWEEN 1 AND 8388608),
 agent_version uuid, provider text NOT NULL DEFAULT '', model text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL DEFAULT now()+interval '7 days',
 PRIMARY KEY(workspace,run,node)
);
CREATE INDEX step_outputs_run ON step_outputs(workspace,run,created_at);
CREATE INDEX step_outputs_expiry ON step_outputs(expires_at);
CREATE TABLE step_output_parts (
 workspace uuid NOT NULL, run uuid NOT NULL, node text NOT NULL, part integer NOT NULL CHECK(part BETWEEN 1 AND 16),
 content bytea NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 524288),
 PRIMARY KEY(workspace,run,node,part),
 FOREIGN KEY(workspace,run,node) REFERENCES step_outputs(workspace,run,node) ON DELETE CASCADE
);
CREATE TRIGGER immutable_step_output BEFORE UPDATE OR DELETE ON step_outputs FOR EACH ROW EXECUTE FUNCTION reject_change();
