package control

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRejectAmbiguousInput(t *testing.T) {
	for _, raw := range []string{`{"role":"viewer","Role":"editor"}`, `{"graph":[{"id":"x","id":"y"}]}`, `{} {}`, `{`} {
		r := &request{Request: httptest.NewRequest("POST", "/", strings.NewReader(raw))}
		if r.decode(new(object)) == nil {
			t.Errorf("accepted %s", raw)
		}
	}
}
