-- Phase 8 (M2): workspace agents with immutable versions, per-node pins.
-- Agents are data (instructions, default model profile, tool grants, output
-- schema) — never executable code. Publishing pins each agent-capable node's
-- agent version and resolved model into versions.agent_pins, which becomes
-- part of the immutable plan at run start.
CREATE TABLE agents (
 workspace uuid REFERENCES workspaces, id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL, step_type text NOT NULL
   CHECK(step_type IN ('knowledge-retrieval','test-plan-creator','test-case-creator','test-executor','failure-analyzer','report-writer')),
 builtin boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace,id), UNIQUE(workspace,name)
);
CREATE TABLE agent_versions (
 workspace uuid, id uuid NOT NULL DEFAULT gen_random_uuid(), agent uuid NOT NULL,
 version int NOT NULL CHECK(version>=1), instructions text NOT NULL DEFAULT '',
 model_profile uuid, tools jsonb NOT NULL DEFAULT '[]'::jsonb,
 output_schema jsonb NOT NULL DEFAULT '{}'::jsonb, digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace,id), UNIQUE(workspace,agent,version),
 FOREIGN KEY(workspace,agent) REFERENCES agents,
 FOREIGN KEY(workspace,model_profile) REFERENCES model_profiles
);
ALTER TABLE versions ADD COLUMN IF NOT EXISTS agent_pins jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE agent_outputs ADD COLUMN IF NOT EXISTS agent_version uuid;
ALTER TABLE agent_outputs ADD COLUMN IF NOT EXISTS step_type text NOT NULL DEFAULT '';
