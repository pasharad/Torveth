package control

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"net/http"
)

var memberRoles = map[string]bool{"admin": true, "owner": true, "editor": true, "viewer": true}

func callerRole(q *request) (string, error) {
	var role string
	err := q.tx.QueryRow(q, `SELECT role FROM members WHERE workspace=$1 AND actor=$2`, q.workspace, q.actor).Scan(&role)
	return role, err
}

func (a *API) members(m *http.ServeMux) {
	m.HandleFunc("GET "+root+"/members", a.wrap("owner", func(q *request) (any, error) {
		return q.list(`SELECT m.actor,p.name,m.role,p.disabled FROM members m JOIN principals p ON p.id=m.actor WHERE m.workspace=$1 ORDER BY p.name`, q.workspace)
	}))
	// Provisioning creates a principal and its bearer token (returned once,
	// hash-only at rest, mirroring the operator CLI). Workspace owners use
	// it to onboard teammates without shell access to the server.
	m.HandleFunc("POST "+root+"/principals", a.wrap("owner", func(q *request) (any, error) {
		var in struct {
			Name string `json:"name"`
			Role string `json:"role"`
		}
		if q.decode(&in) != nil || !validName(in.Name) {
			return nil, invalid
		}
		role := in.Role
		if role == "" {
			role = "viewer"
		}
		if !memberRoles[role] {
			return nil, invalid
		}
		caller, err := callerRole(q)
		if err != nil {
			return nil, err
		}
		// Owners can onboard editors and viewers; only admins grant owner or admin.
		if (role == "admin" || role == "owner") && caller != "admin" {
			return nil, forbidden
		}
		var key [32]byte
		if _, err := rand.Read(key[:]); err != nil {
			return nil, err
		}
		token := base64.RawURLEncoding.EncodeToString(key[:])
		digest := sha256.Sum256([]byte(token))
		var id string
		if err := q.tx.QueryRow(q, `INSERT INTO principals(name,token_hash) VALUES($1,$2) RETURNING id::text`, in.Name, digest[:]).Scan(&id); err != nil {
			return nil, conflict
		}
		if _, err := q.tx.Exec(q, `INSERT INTO members VALUES($1,$2,$3)`, q.workspace, id, role); err != nil {
			return nil, err
		}
		return object{"id": id, "token": token, "name": in.Name, "role": role}, q.audit("principal.provision", id)
	}))
	m.HandleFunc("PUT "+root+"/principals/{id}", a.wrap("owner", func(q *request) (any, error) {
		id := q.PathValue("id")
		var in struct {
			Disabled *bool `json:"disabled"`
		}
		if !validID(id) || id == q.actor || q.decode(&in) != nil || in.Disabled == nil {
			return nil, invalid
		}
		var targetRole string
		if err := q.tx.QueryRow(q, `SELECT coalesce((SELECT role FROM members WHERE workspace=$1 AND actor=$2),'')`, q.workspace, id).Scan(&targetRole); err != nil {
			return nil, err
		}
		if (targetRole == "admin" || targetRole == "owner") && q.role != "admin" {
			return nil, forbidden
		}
		tag, err := q.tx.Exec(q, `UPDATE principals SET disabled=$3 WHERE id=$1 AND EXISTS(SELECT 1 FROM members WHERE workspace=$2 AND actor=principals.id)`, id, q.workspace, *in.Disabled)
		if err != nil {
			return nil, err
		}
		if tag.RowsAffected() != 1 {
			return nil, missing
		}
		return object{"id": id, "disabled": *in.Disabled}, q.audit("principal.disabled", id)
	}))
	m.HandleFunc("PUT "+root+"/members/{actor}", a.wrap("owner", func(q *request) (any, error) {
		actor := q.PathValue("actor")
		var in struct{ Role string }
		if q.decode(&in) != nil || !validID(actor) || actor == q.actor || (!memberRoles[in.Role] && in.Role != "removed") {
			return nil, invalid
		}
		var targetRole string
		if err := q.tx.QueryRow(q, `SELECT coalesce((SELECT role FROM members WHERE workspace=$1 AND actor=$2),'')`, q.workspace, actor).Scan(&targetRole); err != nil {
			return nil, err
		}
		// Only admins may change owner or admin members, or grant those roles.
		if ((targetRole == "admin" || targetRole == "owner") || in.Role == "admin" || in.Role == "owner") && q.role != "admin" {
			return nil, forbidden
		}
		_, err := q.tx.Exec(q, `INSERT INTO members VALUES($1,$2,$3) ON CONFLICT(workspace,actor) DO UPDATE SET role=excluded.role`, q.workspace, actor, in.Role)
		if err != nil {
			return nil, err
		}
		return object{"role": in.Role}, q.audit("member."+in.Role, actor)
	}))
	m.HandleFunc("GET "+root+"/audit", a.wrap("owner", func(q *request) (any, error) {
		return q.list(`SELECT seq,actor,action,resource,occurred_at,request_id FROM audit WHERE workspace=$1 ORDER BY seq DESC LIMIT 200`, q.workspace)
	}))
}
