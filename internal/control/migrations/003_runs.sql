CREATE TABLE runs (
 workspace uuid, project uuid, id uuid, version uuid NOT NULL, actor uuid NOT NULL,
 request_key text NOT NULL, scenario text NOT NULL, plan jsonb NOT NULL, digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace,project,id),
 UNIQUE(id), UNIQUE(workspace,request_key), FOREIGN KEY(workspace,project,version) REFERENCES versions,
 FOREIGN KEY(workspace,actor) REFERENCES members
);
CREATE TRIGGER pinned BEFORE UPDATE OR DELETE ON runs FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TABLE projections (
 run uuid PRIMARY KEY REFERENCES runs(id), temporal_run text,
 state text NOT NULL DEFAULT 'PENDING_START', report jsonb, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX active_projections ON projections(updated_at) WHERE state IN ('PENDING_START','RUNNING','WAITING_APPROVAL','CANCELLING');
CREATE TABLE run_events (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, run uuid NOT NULL REFERENCES runs(id),
 state text NOT NULL, report jsonb, occurred_at timestamptz NOT NULL DEFAULT now()
);
