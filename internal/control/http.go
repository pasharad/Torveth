package control

import (
	"context"
	"encoding/json"
	"errors"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"go.temporal.io/sdk/client"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"
)

type API struct {
	Store    *Store
	Temporal client.Client
}
type object = map[string]any
type problem struct {
	code    int
	message string
}

func (p problem) Error() string { return p.message }

var invalid = problem{400, "invalid request"}
var missing = problem{404, "resource not found"}
var forbidden = problem{403, "insufficient permission"}
var conflict = problem{409, "resource conflict"}

type request struct {
	context.Context
	*http.Request
	tx                                   pgx.Tx
	actor, workspace, project, requestID string
}
type endpoint func(*request) (any, error)

func (q *request) decode(dst any) error {
	d := json.NewDecoder(q.Body)
	d.DisallowUnknownFields()
	if d.Decode(dst) != nil || d.Decode(new(any)) != io.EOF {
		return invalid
	}
	return nil
}
func validID(id string) bool  { v, err := uuid.Parse(id); return err == nil && v.String() == id }
func validName(s string) bool { return len(s) <= 128 && strings.TrimSpace(s) != "" }

func send(w http.ResponseWriter, id string, value any, err error) int {
	code := 200
	if err != nil {
		p := problem{500, "internal error"}
		var db *pgconn.PgError
		switch {
		case errors.As(err, &p):
		case errors.Is(err, pgx.ErrNoRows):
			p = missing
		case errors.As(err, &db):
			switch db.Code {
			case "23505", "40001", "40P01":
				p = conflict
			case "23503":
				p = missing
			case "22P02", "23514", "22P05":
				p = invalid
			}
		case errors.Is(err, context.DeadlineExceeded):
			p = problem{504, "deadline exceeded"}
		}
		code = p.code
		value = object{"error": p.message, "request_id": id}
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("X-Request-ID", id)
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(value)
	return code
}

func (a *API) wrap(role string, fn endpoint) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		id := uuid.NewString()
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		q := &request{Context: ctx, Request: r, requestID: id, workspace: r.PathValue("workspace"), project: r.PathValue("project")}
		var response any
		actor, err := a.Store.authenticate(ctx, r.Header.Get("Authorization"))
		if err != nil {
			err = problem{401, "authentication required"}
		} else {
			q.actor = actor
			err = pgx.BeginFunc(ctx, a.Store.Pool, func(tx pgx.Tx) error {
				q.tx = tx
				if err := q.authorize(role); err != nil {
					return err
				}
				var e error
				response, e = fn(q)
				return e
			})
		}
		code := send(w, id, response, err)
		slog.Info("control request", "request_id", id, "route", r.Pattern, "status", code, "duration", time.Since(start))
	}
}
