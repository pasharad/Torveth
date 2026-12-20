package runtime

import (
	"errors"
	"testing"
)

func TestExecuteIsIdempotentAndRejectsSemanticConflict(t *testing.T) {
	w := New()
	req := Request{WorkspaceID: "ws", ExecutionID: "exec-1", IdempotencyKey: "key-1", Component: "planner", Input: []byte(`{"b":2,"a":1}`)}
	first, err := w.Execute(req)
	if err != nil {
		t.Fatal(err)
	}
	second, err := w.Execute(Request{WorkspaceID: "ws", ExecutionID: "different", IdempotencyKey: "key-1", Component: "planner", Input: []byte(`{"a":1,"b":2}`)})
	if err != nil {
		t.Fatal(err)
	}
	if first.Request.ExecutionID != second.Request.ExecutionID || first.LastEvent != 1 {
		t.Fatalf("duplicate admission changed execution: first=%+v second=%+v", first, second)
	}
	_, err = w.Execute(Request{WorkspaceID: "ws", ExecutionID: "different", IdempotencyKey: "key-1", Component: "other", Input: req.Input})
	if !errors.Is(err, ErrConflict) {
		t.Fatalf("expected conflict, got %v", err)
	}
}

func TestEventsReplayAndCancellation(t *testing.T) {
	w := New()
	_, err := w.Execute(Request{WorkspaceID: "ws", ExecutionID: "exec-1", IdempotencyKey: "key-1"})
	if err != nil {
		t.Fatal(err)
	}
	exec, err := w.Cancel("ws", "exec-1")
	if err != nil || exec.State != Cancelled {
		t.Fatalf("cancel = %+v, %v", exec, err)
	}
	events, err := w.EventsAfter("ws", "exec-1", 1)
	if err != nil || len(events) != 2 || events[0].Type != "CANCEL_REQUESTED" || events[1].Sequence != 3 {
		t.Fatalf("events = %+v, %v", events, err)
	}
	if _, err := w.Cancel("ws", "exec-1"); err != nil {
		t.Fatal(err)
	}
	events, _ = w.EventsAfter("ws", "exec-1", 0)
	if len(events) != 3 {
		t.Fatalf("terminal cancel appended events: %+v", events)
	}
}

func TestSuspensionCanResumeOnlyOnce(t *testing.T) {
	w := New()
	prior, err := w.Execute(Request{WorkspaceID: "ws", ExecutionID: "exec-1", IdempotencyKey: "key-1", Config: []byte(`{"suspend":true}`)})
	if err != nil || prior.State != Suspended || prior.Checkpoint == "" {
		t.Fatalf("suspend = %+v, %v", prior, err)
	}
	next := Request{WorkspaceID: "ws", ExecutionID: "exec-2", IdempotencyKey: "key-2"}
	resumed, err := w.Resume("ws", "exec-1", "approval-1", next)
	if err != nil || resumed.State != Running {
		t.Fatalf("resume = %+v, %v", resumed, err)
	}
	if _, err := w.Resume("ws", "exec-1", "approval-1", Request{WorkspaceID: "ws", ExecutionID: "exec-3", IdempotencyKey: "key-3"}); !errors.Is(err, ErrAlreadyResumed) {
		t.Fatalf("expected single-use resume, got %v", err)
	}
	events, _ := w.EventsAfter("ws", "exec-2", 0)
	if len(events) != 1 || events[0].Type != "RESUMED" {
		t.Fatalf("resume event = %+v", events)
	}
}

func TestCompletionPreservesIdentityAndFirstOutcome(t *testing.T) {
	w := New()
	req := Request{WorkspaceID: "ws", ExecutionID: "id", IdempotencyKey: "key"}
	if _, err := w.Execute(req); err != nil {
		t.Fatal(err)
	}
	if _, err := w.Complete("ws", "id", []byte(`{`)); err == nil {
		t.Fatal("accepted malformed output")
	}
	if _, err := w.Complete("ws", "id", []byte(`42`)); err != nil {
		t.Fatal(err)
	}
	req.IdempotencyKey = "other"
	if _, err := w.Execute(req); !errors.Is(err, ErrConflict) {
		t.Fatalf("overwrite: %v", err)
	}
	got, err := w.Cancel("ws", "id")
	if err != nil || got.State != Succeeded || got.LastEvent != 2 || string(got.Output) != "42" {
		t.Fatalf("terminal outcome changed: %+v, %v", got, err)
	}
}

func TestDuplicateJSONKeysAreRejected(t *testing.T) {
	_, err := New().Execute(Request{WorkspaceID: "ws", ExecutionID: "exec-1", IdempotencyKey: "key-1", Input: []byte(`{"a":1,"a":2}`)})
	if err == nil {
		t.Fatal("expected duplicate key rejection")
	}
}
