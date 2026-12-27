-- Phase 9 (M6): workspace workflow templates. Starter graphs are workspace
-- data seeded from the built-in API QA examples; editors can save their own
-- snapshots from drafts. Built-in templates are read-only seeds.
CREATE TABLE workflow_templates (
 workspace uuid NOT NULL REFERENCES workspaces,
 id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL,
 description text NOT NULL DEFAULT '',
 graph jsonb NOT NULL,
 builtin boolean NOT NULL DEFAULT false,
 created_by text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace,id),
 UNIQUE(workspace,name)
);
