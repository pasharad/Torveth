package runtime

import (
	"context"
	"errors"
)

func (w *Worker) beginCall(id string, cancel context.CancelFunc) bool {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.executions[id].State != Running {
		return false
	}
	if w.calls == nil {
		w.calls = map[string]context.CancelFunc{}
	}
	w.calls[id] = cancel
	return true
}

func (w *Worker) endCall(id string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	delete(w.calls, id)
	if e := w.executions[id]; e.State == CancelRequested {
		e.State = Cancelled
		w.appendLocked(id, "CANCELLED", nil)
		w.commitLocked("cancellation", id)
	}
}

func (w *Worker) progress(id string, n int) error {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.executions[id].State != Running {
		return context.Canceled
	}
	if n < 0 || n > 100 || len(w.events[id]) >= 101 {
		return errors.New("progress budget exceeded")
	}
	w.appendLocked(id, "PROGRESS", map[string]int{"percent": n})
	w.commitLocked("progress", id)
	return nil
}
