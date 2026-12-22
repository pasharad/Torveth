-- Phase 6: agent intelligence and knowledge. Secret values live in a separate
-- table and are never returned by list endpoints; only a fingerprint is exposed.
CREATE TABLE credentials (
 workspace uuid REFERENCES workspaces, id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL, kind text NOT NULL DEFAULT 'api-key', fingerprint text NOT NULL,
 revoked boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace,id), UNIQUE(workspace,name)
);
CREATE TABLE credential_secrets (
 workspace uuid, id uuid, secret bytea NOT NULL CHECK(octet_length(secret) BETWEEN 1 AND 512),
 PRIMARY KEY(workspace,id), FOREIGN KEY(workspace,id) REFERENCES credentials
);
CREATE TABLE model_providers (
 workspace uuid REFERENCES workspaces, id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL, kind text NOT NULL DEFAULT 'offline' CHECK(kind='offline'),
 enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace,id), UNIQUE(workspace,name)
);
CREATE TABLE model_profiles (
 workspace uuid, id uuid NOT NULL DEFAULT gen_random_uuid(), name text NOT NULL,
 provider uuid NOT NULL, model text NOT NULL, credential uuid,
 token_budget bigint NOT NULL DEFAULT 100000 CHECK(token_budget BETWEEN 1 AND 100000000),
 enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace,id), UNIQUE(workspace,name),
 FOREIGN KEY(workspace,provider) REFERENCES model_providers,
 FOREIGN KEY(workspace,credential) REFERENCES credentials
);
CREATE TABLE model_usage (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), workspace uuid NOT NULL REFERENCES workspaces,
 profile uuid NOT NULL, run uuid, node text NOT NULL DEFAULT '', agent text NOT NULL,
 provider text NOT NULL, model text NOT NULL, input_tokens integer NOT NULL CHECK(input_tokens>=0),
 output_tokens integer NOT NULL CHECK(output_tokens>=0), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace,run,node,agent),
 FOREIGN KEY(workspace,profile) REFERENCES model_profiles
);
CREATE INDEX model_usage_profile ON model_usage(workspace,profile,created_at);
CREATE TABLE knowledge_sources (
 workspace uuid REFERENCES workspaces, id uuid NOT NULL DEFAULT gen_random_uuid(),
 name text NOT NULL, kind text NOT NULL DEFAULT 'document-provider/v1',
 enabled boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace,id), UNIQUE(workspace,name)
);
CREATE TABLE knowledge_documents (
 workspace uuid, id uuid NOT NULL DEFAULT gen_random_uuid(), source uuid NOT NULL,
 title text NOT NULL, version text NOT NULL, body text NOT NULL, digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace,id),
 UNIQUE(workspace,source,title,version),
 FOREIGN KEY(workspace,source) REFERENCES knowledge_sources
);
CREATE TABLE knowledge_chunks (
 workspace uuid, id uuid NOT NULL DEFAULT gen_random_uuid(), document uuid NOT NULL,
 section integer NOT NULL, text text NOT NULL, digest text NOT NULL,
 PRIMARY KEY(workspace,id), UNIQUE(workspace,document,section),
 FOREIGN KEY(workspace,document) REFERENCES knowledge_documents
);
CREATE TABLE tool_grants (
 workspace uuid REFERENCES workspaces, id uuid NOT NULL DEFAULT gen_random_uuid(),
 agent text NOT NULL, tool text NOT NULL, enabled boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace,id),
 UNIQUE(workspace,agent,tool)
);
CREATE TABLE agent_outputs (
 workspace uuid NOT NULL REFERENCES workspaces, run uuid NOT NULL, node text NOT NULL,
 agent text NOT NULL, provider text NOT NULL, model text NOT NULL, output jsonb NOT NULL,
 citations jsonb NOT NULL DEFAULT '[]', digest text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace,run,node,agent)
);
CREATE INDEX agent_outputs_run ON agent_outputs(workspace,run,created_at);
