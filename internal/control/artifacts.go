package control

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"image/png"
	"net/http"

	"torveth/internal/fixture"
)

func digestOf(data []byte) string { return fmt.Sprintf("sha256:%x", sha256.Sum256(data)) }

// Evidence writes and job settlement share one transaction. Never store raw
// requests, response bodies, credentials, or arbitrary runner exception text.
func saveArtifact(q *request, job, kind, media string, content []byte) error {
	if len(content) == 0 || len(content) > 524288 {
		return invalid
	}
	_, err := q.tx.Exec(q, `WITH meta AS (INSERT INTO artifacts(job,kind,media_type,size_bytes,digest) VALUES($1,$2,$3,$4,$5) RETURNING id)
 INSERT INTO artifact_objects(artifact,content) SELECT id,$6 FROM meta`, job, kind, media, len(content), digestOf(content), content)
	return err
}

func recordEvidence(q *request, in receipt, state string, result *fixture.Evidence) error {
	var adapter, mode, target, node, run string
	err := q.tx.QueryRow(q, `SELECT j.adapter,t.mode,e.target,j.node,j.run::text FROM jobs j JOIN environments e ON e.workspace=j.workspace AND e.id=j.environment JOIN qa_targets t ON t.workspace=e.workspace AND t.target=e.target WHERE j.id=$1`, in.ID).Scan(&adapter, &mode, &target, &node, &run)
	if err != nil {
		return err
	}
	if adapter == "playwright" && result != nil {
		cfg, err := png.DecodeConfig(bytes.NewReader(in.Screenshot))
		if err != nil || cfg.Width != 960 || cfg.Height != 540 {
			return invalid
		}
		if _, err = png.Decode(bytes.NewReader(in.Screenshot)); err != nil {
			return invalid
		}
		if err = saveArtifact(q, in.ID, "screenshot", "image/png", in.Screenshot); err != nil {
			return err
		}
	} else if len(in.Screenshot) != 0 {
		return invalid
	}
	report := object{"job": in.ID, "runner": q.actor, "run": run, "node": node, "adapter": adapter, "mode": mode, "target": target, "state": state, "expected": 200}
	log := fmt.Sprintf("%s %s GET %s: %s", mode, adapter, target, state)
	if result != nil {
		report["evidence"] = result
		log += fmt.Sprintf(" HTTP %d (%s)", result.Actual, result.Verdict)
	} else {
		report["error"] = in.Error
		log += " " + in.Error
	}
	data, err := json.Marshal(report)
	if err != nil {
		return err
	}
	if err = saveArtifact(q, in.ID, "report", "application/json", data); err != nil {
		return err
	}
	return saveArtifact(q, in.ID, "log", "text/plain", []byte(log+"\n"))
}

type download struct {
	media, digest, filename string
	data                    []byte
}

func (a *API) artifacts(m *http.ServeMux) {
	const path = runPath + "/artifacts"
	m.HandleFunc("GET "+path, a.wrap("viewer", func(q *request) (any, error) {
		return q.list(`SELECT a.id,a.job,j.node,a.kind,a.media_type,a.size_bytes,a.digest,a.created_at,a.expires_at,
  (a.expires_at>now() AND o.artifact IS NOT NULL) available,j.adapter,e.target,t.mode,j.runner FROM artifacts a
  JOIN jobs j ON j.id=a.job JOIN environments e ON e.workspace=j.workspace AND e.id=j.environment
  JOIN qa_targets t ON t.workspace=e.workspace AND t.target=e.target LEFT JOIN artifact_objects o ON o.artifact=a.id
  WHERE j.workspace=$1 AND j.project=$2 AND j.run=$3 ORDER BY a.created_at,a.kind`, q.workspace, q.project, q.PathValue("run"))
	}))
	m.HandleFunc("GET "+path+"/{artifact}", a.wrap("viewer", func(q *request) (any, error) {
		var file download
		var available bool
		err := q.tx.QueryRow(q, `SELECT a.media_type,a.digest,o.content,a.expires_at>now() FROM artifacts a JOIN jobs j ON j.id=a.job
  LEFT JOIN artifact_objects o ON o.artifact=a.id WHERE j.workspace=$1 AND j.project=$2 AND j.run=$3 AND a.id=$4`, q.workspace, q.project, q.PathValue("run"), q.PathValue("artifact")).Scan(&file.media, &file.digest, &file.data, &available)
		if err != nil {
			return nil, err
		}
		if !available || file.data == nil {
			return nil, problem{410, "artifact expired or removed"}
		}
		if digestOf(file.data) != file.digest {
			return nil, problem{500, "artifact integrity check failed"}
		}
		return file, q.audit("artifact.read", q.PathValue("artifact"))
	}))
}
