CREATE TABLE principals (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text UNIQUE NOT NULL,
 token_hash bytea UNIQUE NOT NULL, disabled boolean NOT NULL DEFAULT false
);
CREATE TABLE workspaces (id uuid PRIMARY KEY, name text NOT NULL);
CREATE TABLE members (
 workspace uuid REFERENCES workspaces, actor uuid REFERENCES principals,
 role text NOT NULL CHECK(role IN ('owner','editor','viewer')), PRIMARY KEY(workspace,actor)
);
CREATE TABLE projects (
 workspace uuid REFERENCES workspaces, id uuid NOT NULL, name text NOT NULL,
 PRIMARY KEY(workspace,id), UNIQUE(workspace,name)
);
CREATE TABLE audit (
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, workspace uuid REFERENCES workspaces,
 actor uuid REFERENCES principals, action text NOT NULL, resource text NOT NULL,
 request_id uuid NOT NULL, occurred_at timestamptz NOT NULL DEFAULT now()
);
