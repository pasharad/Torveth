-- Phase 10 (M7): workspace admin role and admin-managed step types.
-- admins sit above owners and are the only role that manages step types.
-- Existing owners are promoted to the new superset role so every workspace
-- keeps an administrator; new workspaces make their creator an admin.
ALTER TABLE members DROP CONSTRAINT IF EXISTS members_role_check;
ALTER TABLE members ADD CONSTRAINT members_role_check CHECK(role IN ('admin','owner','editor','viewer','removed'));
UPDATE members SET role='admin' WHERE role='owner';
-- Step types are now workspace data: built-ins are seeded from the Go
-- catalog and can be enabled/disabled; admins may add agent-backed custom
-- step types with an admin-supplied JSON Schema. Agents' step_type is no
-- longer a closed database list.
ALTER TABLE agents DROP CONSTRAINT IF EXISTS agents_step_type_check;
CREATE TABLE step_types (
 workspace uuid NOT NULL REFERENCES workspaces,
 ref text NOT NULL,
 step_type text NOT NULL,
 name text NOT NULL,
 description text NOT NULL DEFAULT '',
 inputs jsonb NOT NULL DEFAULT '{}'::jsonb,
 outputs jsonb NOT NULL DEFAULT '{}'::jsonb,
 schema_name text NOT NULL,
 output_schema jsonb NOT NULL,
 enabled boolean NOT NULL DEFAULT true,
 builtin boolean NOT NULL DEFAULT false,
 created_by text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace,ref),
 UNIQUE(workspace,step_type)
);
-- Published versions snapshot the custom step type definitions they use so
-- disabling or editing a step type later never changes existing versions.
ALTER TABLE versions ADD COLUMN IF NOT EXISTS step_types jsonb NOT NULL DEFAULT '{}'::jsonb;
