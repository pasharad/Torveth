package control

import (
	"context"
	"encoding/base64"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/stretchr/testify/require"
)

// TestCredentialBackfillMigration proves the legacy-plaintext upgrade path:
// a database at migration 011 with plaintext credential rows fails closed
// without a valid key, then re-encrypts and drops the plaintext column
// once a key is configured. Skips unless TORVETH_TEST_DATABASE_URL points
// at a disposable database (a dedicated legacy database is created).
func TestCredentialBackfillMigration(t *testing.T) {
	dsn := os.Getenv("TORVETH_TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("set TORVETH_TEST_DATABASE_URL to a disposable database")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	cfg, err := pgx.ParseConfig(dsn)
	require.NoError(t, err)
	adminCfg := cfg.Copy()
	conn, err := pgx.ConnectConfig(ctx, adminCfg)
	require.NoError(t, err)
	defer conn.Close(ctx)
	_, err = conn.Exec(ctx, `DROP DATABASE IF EXISTS torveth_legacy_it WITH (FORCE)`)
	require.NoError(t, err)
	_, err = conn.Exec(ctx, `CREATE DATABASE torveth_legacy_it`)
	require.NoError(t, err)
	defer func() {
		_, _ = conn.Exec(ctx, `DROP DATABASE IF EXISTS torveth_legacy_it WITH (FORCE)`)
	}()

	legacyCfg := cfg.Copy()
	legacyCfg.Database = "torveth_legacy_it"
	store, err := Open(ctx, legacyCfg.ConnString())
	require.NoError(t, err)
	defer store.Close()
	require.NoError(t, store.Migrate(ctx))

	// Roll the schema back to the 011 shape with one plaintext credential.
	wsID, credID := uuid.NewString(), uuid.NewString()
	_, err = store.Exec(ctx, `ALTER TABLE credential_secrets ALTER COLUMN ciphertext DROP NOT NULL, ADD COLUMN secret bytea`)
	require.NoError(t, err)
	_, err = store.Exec(ctx, `INSERT INTO workspaces(id,name) VALUES($1,'legacy')`, wsID)
	require.NoError(t, err)
	_, err = store.Exec(ctx, `INSERT INTO credentials(workspace,id,name,kind,fingerprint) VALUES($1,$2,'legacy-key','api-key','sha256:legacy')`, wsID, credID)
	require.NoError(t, err)
	_, err = store.Exec(ctx, `INSERT INTO credential_secrets(workspace,id,secret) VALUES($1,$2,$3)`, wsID, credID, []byte("legacy-plaintext-secret"))
	require.NoError(t, err)
	_, err = store.Exec(ctx, `DELETE FROM torveth_migrations WHERE name='012_credential_drop_plaintext.sql'`)
	require.NoError(t, err)

	// Without a valid key the migration must fail closed and change nothing.
	t.Setenv("TORVETH_CREDENTIAL_KEY", "not-valid-base64!!")
	t.Setenv("TORVETH_CREDENTIAL_KEY_FILE", "")
	require.Error(t, store.Migrate(ctx))
	var stillThere int
	require.NoError(t, store.QueryRow(ctx, `SELECT count(*) FROM credential_secrets WHERE secret IS NOT NULL`).Scan(&stillThere))
	require.Equal(t, 1, stillThere)

	// With a key configured it re-encrypts and drops the plaintext column.
	key := make([]byte, 32)
	for i := range key {
		key[i] = byte(i + 1)
	}
	t.Setenv("TORVETH_CREDENTIAL_KEY", base64.StdEncoding.EncodeToString(key))
	require.NoError(t, store.Migrate(ctx))
	var columnCount int
	require.NoError(t, store.QueryRow(ctx, `SELECT count(*) FROM information_schema.columns WHERE table_name='credential_secrets' AND column_name='secret'`).Scan(&columnCount))
	require.Equal(t, 0, columnCount)
	var ciphertext []byte
	require.NoError(t, store.QueryRow(ctx, `SELECT ciphertext FROM credential_secrets WHERE workspace=$1 AND id=$2`, wsID, credID).Scan(&ciphertext))
	require.NotContains(t, string(ciphertext), "legacy-plaintext-secret")
	plain, err := decryptSecret(key, wsID, credID, ciphertext)
	require.NoError(t, err)
	require.Equal(t, "legacy-plaintext-secret", string(plain))
}
