// Package runtime contains the local protocol fixture used to exercise runtime
// admission semantics without requiring a network server or generated stubs.
package runtime

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	bolt "go.etcd.io/bbolt"
	"io"
	"sync"
)

type State string

const (
	Accepted        State = "ACCEPTED"
	Running         State = "RUNNING"
	Unknown         State = "OUTCOME_UNKNOWN"
	Suspended       State = "SUSPENDED"
	Succeeded       State = "SUCCEEDED"
	Failed          State = "FAILED"
	CancelRequested State = "CANCEL_REQUESTED"
	Cancelled       State = "CANCELLED"
)

type Request struct {
	WireFingerprint          string `json:",omitempty"`
	WorkspaceID              string
	ExecutionID              string
	IdempotencyKey           string
	Component                string
	RunID, NodeRunID, Digest string
	Input                    json.RawMessage
	Config                   json.RawMessage
}

type Event struct {
	ExecutionID string
	Sequence    uint64
	Type        string
	Payload     json.RawMessage
}

type Execution struct {
	Request    Request
	State      State
	Output     json.RawMessage
	Checkpoint string
	LastEvent  uint64
}

var (
	ErrConflict       = errors.New("conflicting execution identity or idempotency key")
	ErrNotFound       = errors.New("execution not found")
	ErrNotSuspended   = errors.New("execution is not suspended")
	ErrAlreadyResumed = errors.New("suspended execution was already resumed")
)

type Worker struct {
	calls      map[string]context.CancelFunc
	db         *bolt.DB
	committed  func(string)
	mu         sync.Mutex
	executions map[string]*Execution
	keys       map[[2]string]string
	events     map[string][]Event
	resumed    map[string]bool
}

func New() *Worker {
	return &Worker{
		executions: make(map[string]*Execution),
		keys:       make(map[[2]string]string),
		events:     make(map[string][]Event),
		resumed:    make(map[string]bool),
	}
}

// Execute admits one logical segment in memory. Repeating the same key and
// semantic request returns the original segment without appending an event.
func (w *Worker) Execute(req Request) (Execution, error) {
	fingerprint, err := fingerprint(req)
	if err != nil {
		return Execution{}, err
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if priorID, ok := w.keys[[2]string{req.WorkspaceID, req.IdempotencyKey}]; ok {
		if prior := w.executions[priorID]; prior != nil {
			if w.fingerprintLocked(prior.Request) != fingerprint {
				return Execution{}, ErrConflict
			}
			return clone(*prior), nil
		}
	}
	if req.WorkspaceID == "" || req.ExecutionID == "" || req.IdempotencyKey == "" {
		return Execution{}, errors.New("workspace, execution and idempotency key are required")
	}
	if w.executions[req.ExecutionID] != nil {
		return Execution{}, ErrConflict
	}
	state := Running
	checkpoint := ""
	if suspends(req.Config) {
		state = Suspended
		checkpoint = "checkpoint:" + req.ExecutionID
	}
	exec := &Execution{Request: req, State: state, Checkpoint: checkpoint}
	w.executions[req.ExecutionID] = exec
	w.keys[[2]string{req.WorkspaceID, req.IdempotencyKey}] = req.ExecutionID
	w.appendLocked(req.ExecutionID, "STARTED", nil)
	if state == Suspended {
		w.appendLocked(req.ExecutionID, "SUSPENDED", map[string]string{"checkpoint": checkpoint})
	}
	w.commitLocked("admission", req.ExecutionID)
	return clone(*exec), nil
}

func (w *Worker) Get(workspace, executionID string) (Execution, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	exec := w.executions[executionID]
	if exec == nil || exec.Request.WorkspaceID != workspace {
		return Execution{}, ErrNotFound
	}
	return clone(*exec), nil
}

func (w *Worker) EventsAfter(workspace, executionID string, after uint64) ([]Event, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	exec := w.executions[executionID]
	if exec == nil || exec.Request.WorkspaceID != workspace {
		return nil, ErrNotFound
	}
	out := make([]Event, 0)
	for _, event := range w.events[executionID] {
		if event.Sequence > after {
			out = append(out, cloneEvent(event))
		}
	}
	return out, nil
}

// Complete preserves the first terminal outcome if cancellation or a retry wins.
func (w *Worker) Complete(workspace, executionID string, output json.RawMessage) (Execution, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	exec, err := w.lookupLocked(workspace, executionID)
	if err != nil {
		return Execution{}, err
	}
	if exec.State == Running {
		if !json.Valid(output) {
			return Execution{}, errors.New("invalid result JSON")
		}
		exec.Output = bytes.Clone(output)
		exec.State = Succeeded
		w.appendLocked(executionID, "COMPLETED", nil)
		w.commitLocked("completion", executionID)
	}
	return clone(*exec), nil
}

// failModel records a terminal outcome so a duplicate cannot rerun the model.
func (w *Worker) failModel(workspace, executionID string) (Execution, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	exec, err := w.lookupLocked(workspace, executionID)
	if err != nil {
		return Execution{}, err
	}
	if exec.State == Running {
		exec.State = Failed
		w.appendLocked(executionID, "FAILED", nil)
		w.commitLocked("completion", executionID)
	}
	return clone(*exec), nil
}

func (w *Worker) Cancel(workspace, executionID string) (Execution, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	exec, err := w.lookupLocked(workspace, executionID)
	if err != nil {
		return Execution{}, err
	}
	if exec.State == Running {
		exec.State = CancelRequested
		w.appendLocked(executionID, "CANCEL_REQUESTED", nil)
		if cancel := w.calls[executionID]; cancel != nil {
			cancel()
			w.commitLocked("cancellation", executionID)
			return clone(*exec), nil
		}
		exec.State = Cancelled
		w.appendLocked(executionID, "CANCELLED", nil)
		w.commitLocked("cancellation", executionID)
	}
	return clone(*exec), nil
}

func (w *Worker) Resume(workspace, priorID, approval string, next Request) (Execution, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	prior, err := w.lookupLocked(workspace, priorID)
	if err != nil {
		return Execution{}, err
	}
	if prior.State != Suspended {
		return Execution{}, ErrNotSuspended
	}
	if w.resumed[priorID] {
		return Execution{}, ErrAlreadyResumed
	}
	if approval == "" || next.ExecutionID == "" || next.IdempotencyKey == "" {
		return Execution{}, errors.New("approval and next segment identity are required")
	}
	if next.WorkspaceID == "" {
		next.WorkspaceID = workspace
	}
	if next.WorkspaceID != workspace {
		return Execution{}, ErrNotFound
	}
	if _, err := fingerprint(next); err != nil {
		return Execution{}, err
	}
	if _, exists := w.keys[[2]string{workspace, next.IdempotencyKey}]; exists || w.executions[next.ExecutionID] != nil {
		return Execution{}, ErrConflict
	}
	exec := &Execution{Request: next, State: Running}
	w.executions[next.ExecutionID] = exec
	w.keys[[2]string{workspace, next.IdempotencyKey}] = next.ExecutionID
	w.resumed[priorID] = true
	w.appendLocked(next.ExecutionID, "RESUMED", map[string]string{"prior_execution_id": priorID, "approval_ref": approval})
	w.commitLocked("resume", priorID, next.ExecutionID)
	return clone(*exec), nil
}

func (w *Worker) lookupLocked(workspace, executionID string) (*Execution, error) {
	exec := w.executions[executionID]
	if exec == nil || exec.Request.WorkspaceID != workspace {
		return nil, ErrNotFound
	}
	return exec, nil
}

func (w *Worker) appendLocked(id, kind string, payload any) {
	data, _ := json.Marshal(payload)
	events := w.events[id]
	events = append(events, Event{ExecutionID: id, Sequence: uint64(len(events) + 1), Type: kind, Payload: data})
	w.events[id] = events
	w.executions[id].LastEvent = uint64(len(events))
}

func (w *Worker) fingerprintLocked(req Request) string {
	value, _ := fingerprint(req)
	return value
}

func fingerprint(req Request) (string, error) {
	if req.WireFingerprint != "" {
		return req.WireFingerprint, nil
	}
	input, err := canonicalJSON(req.Input)
	if err != nil {
		return "", fmt.Errorf("input: %w", err)
	}
	config, err := canonicalJSON(req.Config)
	if err != nil {
		return "", fmt.Errorf("config: %w", err)
	}
	semantic := struct {
		Workspace, Component, RunID, NodeRunID, Digest string
		Input, Config                                  []byte
	}{req.WorkspaceID, req.Component, req.RunID, req.NodeRunID, req.Digest, input, config}
	b, err := json.Marshal(semantic)
	if err != nil {
		return "", err
	}
	digest := sha256.Sum256(b)
	return hex.EncodeToString(digest[:]), nil
}

func canonicalJSON(raw []byte) ([]byte, error) {
	if len(bytes.TrimSpace(raw)) == 0 {
		return []byte("null"), nil
	}
	var value any
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.UseNumber()
	if err := decodeValue(decoder, &value); err != nil {
		return nil, err
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		if err == nil {
			return nil, errors.New("multiple JSON values")
		}
		return nil, err
	}
	return json.Marshal(value)
}

func decodeValue(decoder *json.Decoder, value *any) error {
	token, err := decoder.Token()
	if err != nil {
		return err
	}
	switch token {
	case json.Delim('{'):
		object := make(map[string]any)
		for decoder.More() {
			key, err := decoder.Token()
			if err != nil {
				return err
			}
			name := key.(string)
			if _, exists := object[name]; exists {
				return fmt.Errorf("duplicate JSON key %q", name)
			}
			var child any
			if err := decodeValue(decoder, &child); err != nil {
				return err
			}
			object[name] = child
		}
		if _, err := decoder.Token(); err != nil {
			return err
		}
		*value = object
	case json.Delim('['):
		array := make([]any, 0)
		for decoder.More() {
			var child any
			if err := decodeValue(decoder, &child); err != nil {
				return err
			}
			array = append(array, child)
		}
		if _, err := decoder.Token(); err != nil {
			return err
		}
		*value = array
	default:
		*value = token
	}
	return nil
}

func suspends(config []byte) bool {
	var value struct {
		Suspend bool `json:"suspend"`
	}
	return json.Unmarshal(config, &value) == nil && value.Suspend
}

func clone(exec Execution) Execution {
	exec.Request.Input = bytes.Clone(exec.Request.Input)
	exec.Request.Config = bytes.Clone(exec.Request.Config)
	exec.Output = bytes.Clone(exec.Output)
	return exec
}

func cloneEvent(event Event) Event {
	event.Payload = bytes.Clone(event.Payload)
	return event
}
