CREATE TABLE qa_targets (
 workspace uuid REFERENCES workspaces, target text NOT NULL, mode text NOT NULL CHECK(mode IN ('local','cloud')),
 binding text NOT NULL, path text NOT NULL, adapters text[] NOT NULL,
 PRIMARY KEY(workspace,target)
);
CREATE TRIGGER fixed_target BEFORE UPDATE OR DELETE ON qa_targets FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TABLE environments (
 workspace uuid, id uuid DEFAULT gen_random_uuid(), name text NOT NULL, target text NOT NULL,
 enabled boolean NOT NULL DEFAULT true, PRIMARY KEY(workspace,id), UNIQUE(workspace,name),
 FOREIGN KEY(workspace,target) REFERENCES qa_targets
);
CREATE TABLE runners (
 workspace uuid, id uuid DEFAULT gen_random_uuid(), name text NOT NULL, target text NOT NULL,
 token_hash bytea UNIQUE NOT NULL, enabled boolean NOT NULL DEFAULT true, last_seen timestamptz,
 PRIMARY KEY(workspace,id), UNIQUE(workspace,name), FOREIGN KEY(workspace,target) REFERENCES qa_targets
);
CREATE TABLE jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL, project uuid NOT NULL,
 run uuid NOT NULL, node text NOT NULL, environment uuid NOT NULL, runner uuid, lease uuid,
 adapter text NOT NULL, state text NOT NULL DEFAULT 'QUEUED' CHECK(state IN ('QUEUED','RUNNING','COMPLETED','FAILED','CANCELLED','OUTCOME_UNKNOWN')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL, result jsonb, error text,
 UNIQUE(run,node), FOREIGN KEY(workspace,project,run) REFERENCES runs,
 FOREIGN KEY(workspace,environment) REFERENCES environments, FOREIGN KEY(workspace,runner) REFERENCES runners
);
CREATE INDEX job_assignment ON jobs(workspace,environment,created_at) WHERE state='QUEUED';
CREATE INDEX job_expiration ON jobs(expires_at) WHERE state IN ('RUNNING','QUEUED');
