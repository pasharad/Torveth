CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable record'; END $$;
CREATE TABLE components (
 workspace uuid REFERENCES workspaces, id uuid NOT NULL, framework text NOT NULL,
 component text NOT NULL, version text NOT NULL, digest text NOT NULL, descriptor bytea NOT NULL,
 PRIMARY KEY(workspace,id), UNIQUE(workspace,framework,component,version)
);
CREATE TABLE trust (
 workspace uuid, component uuid, approved boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace,component), FOREIGN KEY(workspace,component) REFERENCES components
);
CREATE TABLE drafts (
 workspace uuid, project uuid, id uuid, name text NOT NULL, graph jsonb NOT NULL,
 revision int NOT NULL DEFAULT 1, PRIMARY KEY(workspace,project,id),
 FOREIGN KEY(workspace,project) REFERENCES projects
);
CREATE TABLE versions (
 workspace uuid, project uuid, id uuid, draft uuid NOT NULL, revision int NOT NULL,
 component uuid NOT NULL, digest text NOT NULL, graph jsonb NOT NULL,
 PRIMARY KEY(workspace,project,id), UNIQUE(workspace,project,draft,revision),
 FOREIGN KEY(workspace,project,draft) REFERENCES drafts,
 FOREIGN KEY(workspace,component) REFERENCES components
);
CREATE TRIGGER published BEFORE UPDATE OR DELETE ON versions FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER registered BEFORE UPDATE OR DELETE ON components FOR EACH ROW EXECUTE FUNCTION reject_change();
CREATE TRIGGER audited BEFORE UPDATE OR DELETE ON audit FOR EACH ROW EXECUTE FUNCTION reject_change();
