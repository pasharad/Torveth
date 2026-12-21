package control

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"strings"
)

// Provision is operator-only. Return the opaque token once; persist only its hash.
func (s *Store) Provision(ctx context.Context, name string) (string, string, error) {
	if strings.TrimSpace(name) == "" || len(name) > 128 {
		return "", "", errors.New("invalid principal name")
	}
	var key [32]byte
	rand.Read(key[:])
	token := base64.RawURLEncoding.EncodeToString(key[:])
	digest := sha256.Sum256([]byte(token))
	var id string
	err := s.QueryRow(ctx, "INSERT INTO principals(name,token_hash) VALUES ($1,$2) RETURNING id::text", name, digest[:]).Scan(&id)
	if err != nil {
		return "", "", err
	}
	return id, token, nil
}

func (s *Store) authenticate(ctx context.Context, header string) (string, error) {
	token, ok := strings.CutPrefix(header, "Bearer ")
	if !ok || len(token) != 43 {
		return "", errors.New("missing token")
	}
	digest := sha256.Sum256([]byte(token))
	var actor string
	err := s.QueryRow(ctx, "SELECT id::text FROM principals WHERE token_hash=$1 AND NOT disabled", digest[:]).Scan(&actor)
	return actor, err
}
