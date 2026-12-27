// Package fixture implements a local-only, versioned QA scenario.
package fixture

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"strings"
	"time"

	"go.temporal.io/sdk/temporal"
	"go.temporal.io/sdk/workflow"
	"torveth/examples"
	"torveth/internal/graph"
)

const (
	Queue  = "torveth-fixture-v1"
	Query  = "approval"
	Update = "decide"
	// Pin the graph for replay. Changing the example requires a new fixture revision.
	snapshot = "sha256:ec871dc761ca3d621da0d9789336fcc0954b8b85ebf6e1b22499be4ac77bb62e"
)

type Input struct {
	Digest   string
	Scenario string
}

func Prepare(scenario string) (Input, error) {
	p, err := graph.Compile(strings.NewReader(examples.APIQA))
	if err != nil {
		return Input{}, err
	}
	in := Input{p.Digest, scenario}
	return in, in.validate()
}

func (in Input) validate() error {
	if in.Digest != snapshot || (in.Scenario != "healthy" && in.Scenario != "unavailable") {
		return errors.New("expected fixture v1 and scenario healthy or unavailable")
	}
	return nil
}

type TestCase struct {
	Target   string
	Method   string
	Path     string
	Expected int
}

func plan(scenario string) TestCase {
	return TestCase{"fixture/v1/" + scenario, "GET", "/health", 200}
}

type Approval struct {
	Reason       string `json:",omitempty"`
	DecidedAt    string `json:",omitempty"`
	Actor        string `json:",omitempty"`
	OutputDigest string `json:",omitempty"`
	ID           string
	Test         TestCase
	Decision     string
}

type Decision struct {
	Reason string `json:",omitempty"`
	Actor  string `json:",omitempty"`
	Digest string `json:",omitempty"`
	ID     string
	Action string
}

type Evidence struct {
	Actual     int
	Verdict    string
	BodyDigest string
}

type Report struct {
	GraphDigest string
	Approval    Approval
	Evidence    *Evidence `json:",omitempty"`
	Summary     string
}

func RunV1(ctx workflow.Context, in Input) (Report, error) {
	if err := in.validate(); err != nil {
		return Report{}, temporal.NewNonRetryableApplicationError(err.Error(), "InvalidFixture", nil)
	}
	test := plan(in.Scenario)
	run := workflow.GetInfo(ctx).WorkflowExecution.RunID
	id := fmt.Sprintf("%x", sha256.Sum256([]byte(fmt.Sprintf("%s|%s|%s|%s|%s|%d", run, in.Digest, test.Target, test.Method, test.Path, test.Expected))))
	gate := Approval{ID: id, Test: test}
	if err := workflow.SetQueryHandler(ctx, Query, func() (Approval, error) { return gate, nil }); err != nil {
		return Report{}, err
	}
	validate := func(d Decision) error {
		if gate.Decision != "" || d.ID != gate.ID {
			return errors.New("stale or already decided approval")
		}
		if d.Action != "approve" && d.Action != "reject" {
			return errors.New("expected approve or reject")
		}
		return nil
	}
	err := workflow.SetUpdateHandlerWithOptions(ctx, Update, func(_ workflow.Context, d Decision) error {
		if err := validate(d); err != nil {
			return err
		}
		gate.Decision = d.Action
		return nil
	}, workflow.UpdateHandlerOptions{Validator: validate})
	if err != nil {
		return Report{}, err
	}
	if err := workflow.Await(ctx, func() bool { return gate.Decision != "" }); err != nil {
		return Report{}, err
	}
	report := Report{GraphDigest: in.Digest, Approval: gate}
	if gate.Decision == "reject" {
		report.Summary = "Rejected before execution"
		return report, nil
	}

	ctx = workflow.WithActivityOptions(ctx, workflow.ActivityOptions{
		StartToCloseTimeout: 5 * time.Second, ScheduleToCloseTimeout: 30 * time.Second,
		RetryPolicy: &temporal.RetryPolicy{MaximumAttempts: 3},
	})
	var result Evidence
	if err := workflow.ExecuteActivity(ctx, CheckV1, test).Get(ctx, &result); err != nil {
		return Report{}, err
	}
	report.Evidence = &result
	report.Summary = fmt.Sprintf("%s %s: expected HTTP %d, received %d", test.Method, test.Path, test.Expected, result.Actual)
	return report, nil
}
