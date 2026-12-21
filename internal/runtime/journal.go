package runtime

import (
	"encoding/json"
	"errors"
	bolt "go.etcd.io/bbolt"
	"time"
)

type record struct {
	Execution Execution
	Events    []Event
	Resumed   bool
}

var bucket = []byte("segments-v1")

// OpenWorker holds an exclusive file lock until Close. The fixture fits in memory.
func OpenWorker(path string) (*Worker, error) {
	db, err := bolt.Open(path, 0600, &bolt.Options{Timeout: time.Second})
	if err != nil {
		return nil, err
	}
	w := New()
	err = db.Update(func(tx *bolt.Tx) error {
		b, err := tx.CreateBucketIfNotExists(bucket)
		if err != nil {
			return err
		}
		return b.ForEach(func(k, v []byte) error {
			var r record
			if err := json.Unmarshal(v, &r); err != nil {
				return err
			}
			id := string(k)
			req := r.Execution.Request
			if id != req.ExecutionID || len(r.Events) == 0 || uint64(len(r.Events)) != r.Execution.LastEvent {
				return errors.New("invalid execution journal")
			}
			for i, e := range r.Events {
				if e.ExecutionID != id || e.Sequence != uint64(i+1) {
					return errors.New("invalid event journal")
				}
			}
			w.keys[[2]string{req.WorkspaceID, req.IdempotencyKey}] = id
			w.executions[id] = &r.Execution
			w.events[id] = r.Events
			w.resumed[id] = r.Resumed
			return nil
		})
	})
	if err != nil {
		db.Close()
		return nil, err
	}
	w.db = db
	for id, e := range w.executions {
		var cfg struct {
			Hold bool `json:"hold"`
		}
		if e.State == CancelRequested || e.State == Running && (json.Unmarshal(e.Request.Config, &cfg) != nil || !cfg.Hold) {
			e.State = Unknown
			w.appendLocked(id, "OUTCOME_UNKNOWN", nil)
			w.commitLocked("recovery", id)
		}
	}
	return w, nil
}

func (w *Worker) Close() error {
	if w.db != nil {
		return w.db.Close()
	}
	return nil
}

// Persist under the worker mutex. Stop serving on a failed commit so readers
// can never observe a transition that exists only in the memory cache.
func (w *Worker) commitLocked(phase string, ids ...string) {
	if w.db == nil {
		return
	}
	err := w.db.Update(func(tx *bolt.Tx) error {
		for _, id := range ids {
			raw, err := json.Marshal(record{*w.executions[id], w.events[id], w.resumed[id]})
			if err != nil {
				return err
			}
			if err = tx.Bucket(bucket).Put([]byte(id), raw); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		panic("execution journal commit failed")
	}
	if w.committed != nil {
		w.committed(phase)
	}
}
