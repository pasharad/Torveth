// Package control owns application data, never Temporal's persistence tables.
package control

import (
	"context"
	"errors"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct{ *pgxpool.Pool }

func Open(ctx context.Context, dsn string) (*Store, error) {
	if dsn == "" {
		return nil, errors.New("TORVETH_DATABASE_URL is required")
	}
	pool, err := pgxpool.New(ctx, dsn)
	if err != nil {
		return nil, errors.New("invalid database configuration")
	}
	if err = pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, errors.New("application database unavailable")
	}
	return &Store{pool}, nil
}
