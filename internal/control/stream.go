package control

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	streamPoll      = 500 * time.Millisecond
	streamKeepAlive = 15 * time.Second
)

// streamRun pushes run projection snapshots over Server-Sent Events. The
// projection is the single source of truth: each event carries the same
// RunDetail JSON as GET .../runs/{run} and an id equal to the latest
// run_events sequence, so a reconnecting client resumes from Last-Event-ID
// (or ?after=) without losing state. The handler authenticates and checks
// viewer membership in a short transaction, then streams without holding a
// database transaction open.
func (a *API) streamRun(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	id := uuid.NewString()
	run := r.PathValue("run")
	authCtx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	q := &request{Context: authCtx, Request: r, requestID: id, workspace: r.PathValue("workspace"), project: r.PathValue("project")}
	actor, err := a.Store.authenticate(authCtx, r.Header.Get("Authorization"))
	if err != nil || len(r.Header.Values("Authorization")) != 1 {
		err = problem{401, "authentication required"}
	} else {
		q.actor = actor
		err = pgx.BeginFunc(authCtx, a.Store.Pool, func(tx pgx.Tx) error {
			q.tx = tx
			if err := q.authorize("viewer"); err != nil {
				return err
			}
			var ok bool
			if err := tx.QueryRow(authCtx, `SELECT true FROM runs WHERE workspace=$1 AND project=$2 AND id=$3`, q.workspace, q.project, run).Scan(&ok); err != nil {
				return err
			}
			return q.audit("run.stream", run)
		})
	}
	if err != nil {
		code := send(w, id, nil, err)
		slog.Info("control request", "request_id", id, "route", r.Pattern, "status", code, "duration", time.Since(start))
		return
	}
	cursor := -1
	rawCursor := strings.TrimSpace(r.Header.Get("Last-Event-ID"))
	if rawCursor == "" {
		rawCursor = strings.TrimSpace(r.URL.Query().Get("after"))
	}
	if rawCursor != "" {
		n, perr := strconv.Atoi(rawCursor)
		if perr != nil || n < 0 {
			code := send(w, id, nil, invalid)
			slog.Info("control request", "request_id", id, "route", r.Pattern, "status", code, "duration", time.Since(start))
			return
		}
		cursor = n
	}
	rc := http.NewResponseController(w)
	// The server's write timeout must not cut a long-lived stream; clear the
	// deadline for this response only.
	_ = rc.SetWriteDeadline(time.Time{})
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")
	w.Header().Set("X-Request-ID", id)
	w.WriteHeader(http.StatusOK)
	_ = rc.Flush()
	defer func() {
		slog.Info("control request", "request_id", id, "route", r.Pattern, "status", http.StatusOK, "duration", time.Since(start))
	}()

	ctx := r.Context()
	lastWrite := time.Now()
	write := func(chunk string) error {
		if _, err := w.Write([]byte(chunk)); err != nil {
			return err
		}
		_ = rc.Flush()
		lastWrite = time.Now()
		return nil
	}
	sendSnapshot := func(seq int64, raw json.RawMessage) error {
		return write(fmt.Sprintf("id: %d\nevent: run\ndata: %s\n\n", seq, raw))
	}
	snapshot := func() (int64, json.RawMessage, string, error) {
		var seq int64
		var raw json.RawMessage
		err := a.Store.QueryRow(ctx, `SELECT coalesce((SELECT max(seq) FROM run_events WHERE run=$3),0), to_jsonb(x)
  FROM (SELECT id,version,plan,digest,temporal_run,state,report,created_at,updated_at FROM runs JOIN projections ON id=run WHERE workspace=$1 AND project=$2 AND id=$3) x`, q.workspace, q.project, run).Scan(&seq, &raw)
		if err != nil {
			return 0, nil, "", err
		}
		var head struct{ State string }
		_ = json.Unmarshal(raw, &head)
		return seq, raw, head.State, nil
	}
	seq, raw, state, err := snapshot()
	if err != nil {
		return
	}
	lastSeq := seq
	lastRaw := append([]byte(nil), raw...)
	if cursor < 0 || seq > int64(cursor) {
		if err := sendSnapshot(seq, raw); err != nil {
			return
		}
	}
	if isTerminalRun(state) {
		_ = write(fmt.Sprintf("event: end\ndata: {\"seq\":%d}\n\n", seq))
		return
	}
	ticker := time.NewTicker(streamPoll)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
		seq, raw, state, err = snapshot()
		if err != nil {
			if ctx.Err() != nil || errors.Is(err, pgx.ErrNoRows) {
				return
			}
			continue
		}
		if seq != lastSeq || !bytes.Equal(raw, lastRaw) {
			if err := sendSnapshot(seq, raw); err != nil {
				return
			}
			lastSeq, lastRaw = seq, append([]byte(nil), raw...)
		}
		if isTerminalRun(state) {
			_ = write(fmt.Sprintf("event: end\ndata: {\"seq\":%d}\n\n", seq))
			return
		}
		if time.Since(lastWrite) >= streamKeepAlive {
			if err := write(": keepalive\n\n"); err != nil {
				return
			}
		}
	}
}

func isTerminalRun(state string) bool {
	switch state {
	case "COMPLETED", "CANCELLED", "FAILED", "OUTCOME_UNKNOWN":
		return true
	}
	return false
}
