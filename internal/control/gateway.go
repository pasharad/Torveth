package control

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"torveth/internal/fixture"
)

// RunnerHandler is served on its own TLS listener. No user or admin routes.
func (s *Store) RunnerHandler() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("POST /runner/{action}", func(w http.ResponseWriter, r *http.Request) {
		id := uuid.NewString()
		token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if r.TLS == nil || !ok || len(token) != 43 || len(r.Header.Values("Authorization")) != 1 {
			send(w, id, nil, forbidden)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
		defer cancel()
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		q := &request{Context: ctx, Request: r, requestID: id}
		var response any
		err := pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
			q.tx = tx
			hash := sha256.Sum256([]byte(token))
			var binding string
			err := tx.QueryRow(ctx, `UPDATE runners r SET last_seen=now() FROM qa_targets t WHERE r.workspace=t.workspace AND r.target=t.target AND r.enabled AND r.token_hash=$1 RETURNING r.workspace::text,r.id::text,t.binding`, hash[:]).Scan(&q.workspace, &q.actor, &binding)
			if errors.Is(err, pgx.ErrNoRows) {
				return forbidden
			}
			if err != nil {
				return err
			}
			switch r.PathValue("action") {
			case "claim":
				response, err = claim(q, binding)
			case "complete":
				response, err = complete(q)
			case "heartbeat":
				response, err = heartbeat(q)
			default:
				return missing
			}
			return err
		})
		send(w, id, response, err)
	})
	return m
}

func claim(q *request, binding string) (any, error) {
	var in struct{ Binding string }
	if q.decode(&in) != nil || in.Binding != binding {
		return nil, forbidden
	}
	var raw json.RawMessage
	// Lock authorization rows and the job in the same transaction. No failover to
	// another target, workspace, or mode is permitted, even for identical aliases.
	err := q.tx.QueryRow(q, `WITH candidate AS (
 SELECT j.id FROM jobs j JOIN environments e ON e.workspace=j.workspace AND e.id=j.environment
 JOIN runners r ON r.workspace=j.workspace AND r.target=e.target
 JOIN runs u ON u.id=j.run JOIN trust t ON t.workspace=j.workspace AND t.component=(u.plan->>'Component')::uuid
 JOIN projections x ON x.run=j.run
 WHERE j.workspace=$1 AND r.id=$2 AND r.enabled AND e.enabled AND t.approved
 AND x.state IN ('RUNNING','WAITING_APPROVAL') AND j.state='QUEUED' AND j.expires_at>now()
 ORDER BY j.created_at LIMIT 1 FOR UPDATE OF j SKIP LOCKED FOR SHARE OF e,t,x SKIP LOCKED
 ), leased AS (UPDATE jobs SET runner=$2,lease=gen_random_uuid(),state='RUNNING',updated_at=now()
 WHERE id=(SELECT id FROM candidate) RETURNING id,lease,adapter,expires_at)
 SELECT to_jsonb(leased) FROM leased`, q.workspace, q.actor).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return object{}, nil
	}
	return raw, err
}

type receipt struct {
	Screenshot    []byte
	ID, Lease     string
	Actual        int
	Digest, Error string
}

func heartbeat(q *request) (any, error) {
	var in receipt
	if q.decode(&in) != nil || !validID(in.ID) || !validID(in.Lease) {
		return nil, invalid
	}
	var ok bool
	err := q.tx.QueryRow(q, `SELECT EXISTS(SELECT 1 FROM jobs j JOIN environments e ON e.workspace=j.workspace AND e.id=j.environment WHERE j.workspace=$1 AND j.runner=$2 AND j.id=$3 AND j.lease=$4 AND j.state='RUNNING' AND j.expires_at>now() AND e.enabled)`, q.workspace, q.actor, in.ID, in.Lease).Scan(&ok)
	return object{"active": ok}, err
}

func complete(q *request) (any, error) {
	var in receipt
	if q.decode(&in) != nil || !validID(in.ID) || !validID(in.Lease) {
		return nil, invalid
	}
	var state string
	var result *fixture.Evidence
	var failure *string
	if in.Error != "" {
		switch in.Error {
		case "transport", "timeout", "adapter", "unsupported_response":
		default:
			return nil, invalid
		}
		state = "FAILED"
		failure = &in.Error
	} else {
		if !digestPattern.MatchString(in.Digest) || (in.Actual != 200 && (in.Actual < 400 || in.Actual > 599)) {
			return nil, invalid
		}
		verdict := "FAIL"
		if in.Actual == 200 {
			verdict = "PASS"
		}
		state = "COMPLETED"
		result = &fixture.Evidence{Actual: in.Actual, Verdict: verdict, BodyDigest: in.Digest}
	}
	tag, err := q.tx.Exec(q, `UPDATE jobs j SET state=$5,result=$6,error=$7,updated_at=now() FROM environments e
 WHERE j.workspace=$1 AND j.runner=$2 AND j.id=$3 AND j.lease=$4 AND j.state='RUNNING' AND j.expires_at>now()
 AND e.workspace=j.workspace AND e.id=j.environment AND e.enabled`, q.workspace, q.actor, in.ID, in.Lease, state, result, failure)
	if err != nil {
		return nil, err
	}
	if tag.RowsAffected() == 0 {
		var same bool
		err = q.tx.QueryRow(q, `SELECT EXISTS(SELECT 1 FROM jobs WHERE workspace=$1 AND runner=$2 AND id=$3 AND lease=$4 AND state=$5 AND result IS NOT DISTINCT FROM $6::jsonb AND error IS NOT DISTINCT FROM $7::text)`, q.workspace, q.actor, in.ID, in.Lease, state, result, failure).Scan(&same)
		if err != nil {
			return nil, err
		}
		if !same {
			return nil, conflict
		}
		var prior string
		if err = q.tx.QueryRow(q, `SELECT coalesce((SELECT digest FROM artifacts WHERE job=$1 AND kind='screenshot'),'')`, in.ID).Scan(&prior); err != nil {
			return nil, err
		}
		if (prior != "" || len(in.Screenshot) > 0) && digestOf(in.Screenshot) != prior {
			return nil, conflict
		}
	} else if err = recordEvidence(q, in, state, result); err != nil {
		return nil, err
	}
	return object{"state": state}, nil
}
