package control

import (
	"bytes"
	"context"
	"crypto/sha256"
	"embed"
	"errors"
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
