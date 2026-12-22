package control

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strings"

	"github.com/jackc/pgx/v5"
)

var alias = regexp.MustCompile(`^[a-z][a-z0-9-]{0,62}$`)
var digestPattern = regexp.MustCompile(`^sha256:[0-9a-f]{64}$`)
var safePath = regexp.MustCompile(`^/[a-zA-Z0-9_./-]{0,255}$`)

// Enrollment is operator-only. Never accept a destination from a workflow or an API request.
func (s *Store) Enroll(ctx context.Context, workspace, name, target, mode, endpoint string) (object, error) {
	u, err := url.Parse(endpoint)
	if err != nil || !validID(workspace) || !validName(name) || !alias.MatchString(target) || mode != "local" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || u.RawPath != "" || !safePath.MatchString(u.Path) || strings.Contains(u.Path, "..") || strings.Contains(u.Path, "//") {
		return nil, errors.New("invalid runner or endpoint")
	}
	ip, err := netip.ParseAddr(u.Hostname())
	if err != nil || !ip.Is4() || !(ip.IsLoopback() || ip.IsPrivate()) || (u.Scheme != "https" && !(ip.IsLoopback() && u.Scheme == "http")) {
		return nil, errors.New("expected a private IPv4 HTTPS origin or HTTP loopback")
	}
	adapters := []string{"http", "pytest", "playwright"}
	key := make([]byte, 32)
	rand.Read(key)
	token := base64.RawURLEncoding.EncodeToString(key)
	hash := sha256.Sum256([]byte(token))
	binding := fmt.Sprintf("%x", sha256.Sum256([]byte(mode+"\n"+endpoint)))
	var id string
	err = pgx.BeginFunc(ctx, s.Pool, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO qa_targets(workspace,target,mode,binding,path,adapters) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`, workspace, target, mode, binding, u.Path, adapters)
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `INSERT INTO runners(workspace,name,target,token_hash) SELECT workspace,$3,target,$4 FROM qa_targets WHERE workspace=$1 AND target=$2 AND binding=$5 AND adapters=$6 RETURNING id::text`, workspace, target, name, hash[:], binding, adapters).Scan(&id)
	})
	if err != nil {
		return nil, errors.New("enrollment failed: check workspace, unique runner name and immutable target")
	}
	return object{"id": id, "token": token, "target": target, "mode": mode, "endpoint": endpoint, "adapters": adapters}, nil
}

func (a *API) environments(m *http.ServeMux) {
	m.HandleFunc("GET "+root+"/targets", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT target,mode,adapters FROM qa_targets WHERE workspace=$1 ORDER BY target`, q.workspace)
	}))
	m.HandleFunc("GET "+root+"/environments", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,name,target,mode,enabled,adapters FROM environments JOIN qa_targets USING(workspace,target) WHERE workspace=$1 ORDER BY name`, q.workspace)
	}))
	m.HandleFunc("GET "+root+"/runners", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT id,name,target,mode,enabled,adapters,last_seen,enabled AND coalesce(last_seen>now()-interval '15 seconds',false) online FROM runners JOIN qa_targets USING(workspace,target) WHERE workspace=$1 ORDER BY name`, q.workspace)
	}))
	m.HandleFunc("POST "+root+"/environments", a.wrap("owner", func(q *request) (any, error) {
		var in struct{ Name, Target string }
		if q.decode(&in) != nil || !validName(in.Name) || !alias.MatchString(in.Target) {
			return nil, invalid
		}
		var known bool
		err := q.tx.QueryRow(q, `SELECT EXISTS(SELECT 1 FROM qa_targets WHERE workspace=$1 AND target=$2)`, q.workspace, in.Target).Scan(&known)
		if err != nil {
			return nil, err
		}
		if !known {
			return nil, problem{400, fmt.Sprintf(
				"unknown target alias %q: enroll a runner for it first (make enroll WORKSPACE=<workspace> TARGET=%s ENDPOINT=<approved endpoint>), then create the environment",
				in.Target, in.Target)}
		}
		var id string
		err = q.tx.QueryRow(q, `INSERT INTO environments(workspace,name,target) VALUES($1,$2,$3) RETURNING id::text`, q.workspace, in.Name, in.Target).Scan(&id)
		if err != nil {
			return nil, err
		}
		return object{"id": id}, q.audit("environment.create", id)
	}))
	for _, table := range []string{"runners", "environments"} {
		m.HandleFunc("PUT "+root+"/"+table+"/{id}", a.wrap("owner", func(q *request) (any, error) {
			var in struct{ Enabled *bool }
			id := q.PathValue("id")
			if !validID(id) || q.decode(&in) != nil || in.Enabled == nil {
				return nil, invalid
			}
			tag, err := q.tx.Exec(q, `UPDATE `+table+` SET enabled=$3 WHERE workspace=$1 AND id=$2`, q.workspace, id, *in.Enabled)
			if err != nil {
				return nil, err
			}
			if tag.RowsAffected() != 1 {
				return nil, missing
			}
			return object{"enabled": *in.Enabled}, q.audit(fmt.Sprintf("%s.enabled.%t", table, *in.Enabled), id)
		}))
	}
	m.HandleFunc("GET "+runPath+"/jobs", a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT j.id,node,runner,state,adapter,mode,created_at,updated_at,error FROM jobs j JOIN environments e ON e.workspace=j.workspace AND e.id=j.environment JOIN qa_targets t ON t.workspace=e.workspace AND t.target=e.target WHERE j.workspace=$1 AND project=$2 AND run=$3 ORDER BY created_at`, q.workspace, q.project, q.PathValue("run"))
	}))
}
