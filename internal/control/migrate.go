package control

import (
	"bytes"
	"context"
	"crypto/sha256"
	"embed"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
)

//go:embed migrations/*.sql
var migrations embed.FS

// Migrate applies the ordered, append-only schema in one PostgreSQL transaction.
func (s *Store) Migrate(ctx context.Context) error {
	return pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(30998122); CREATE TABLE IF NOT EXISTS torveth_migrations(name text primary key, digest bytea not null)`); err != nil {
			return err
		}
		files, err := migrations.ReadDir("migrations")
		if err != nil {
			return err
		}
		for _, f := range files {
			body, err := migrations.ReadFile("migrations/" + f.Name())
			if err != nil {
				return err
			}
			hash := sha256.Sum256(body)
			var digest []byte
			err = tx.QueryRow(ctx, "SELECT digest FROM torveth_migrations WHERE name=$1", f.Name()).Scan(&digest)
			if err == nil {
				if !bytes.Equal(hash[:], digest) {
					return errors.New("migration checksum changed")
				}
				continue
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			if f.Name() == "012_credential_drop_plaintext.sql" {
				if err := s.backfillCredentialSecrets(ctx, tx); err != nil {
					return err
				}
			}
			if _, err = tx.Exec(ctx, string(body)); err != nil {
				return err
			}
			if _, err = tx.Exec(ctx, "INSERT INTO torveth_migrations VALUES ($1,$2)", f.Name(), hash[:]); err != nil {
				return err
			}
		}
		return nil
	})
}

// backfillCredentialSecrets re-encrypts legacy plaintext credential rows
// before migration 012 drops the plaintext column. With no plaintext rows
// it is a no-op and no key is required; with rows but no resolvable key it
// fails closed and the enclosing transaction rolls back unchanged.
func (s *Store) backfillCredentialSecrets(ctx context.Context, tx pgx.Tx) error {
	var pending int
	if err := tx.QueryRow(ctx, `SELECT count(*) FROM credential_secrets WHERE ciphertext IS NULL`).Scan(&pending); err != nil {
		return err
	}
	if pending == 0 {
		return nil
	}
	key, err := s.credentialKey()
	if err != nil {
		return fmt.Errorf("cannot migrate %d plaintext credential(s): %w (set TORVETH_CREDENTIAL_KEY or TORVETH_CREDENTIAL_KEY_FILE, or place credential.key in the local data directory)", pending, err)
	}
	rows, err := tx.Query(ctx, `SELECT workspace::text,id::text,secret FROM credential_secrets WHERE ciphertext IS NULL`)
	if err != nil {
		return err
	}
	defer rows.Close()
	type legacy struct {
		workspace, id string
		secret        []byte
	}
	var batch []legacy
	for rows.Next() {
		var r legacy
		if err := rows.Scan(&r.workspace, &r.id, &r.secret); err != nil {
			return err
		}
		batch = append(batch, r)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, r := range batch {
		ciphertext, err := encryptSecret(key, r.workspace, r.id, r.secret)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE credential_secrets SET ciphertext=$3 WHERE workspace=$1 AND id=$2`, r.workspace, r.id, ciphertext); err != nil {
			return err
		}
	}
	return nil
}
