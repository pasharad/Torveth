import { useState } from 'react'
import { ControlError, useWrite } from './control'
import { ExecutionDetails } from './execution-selection'
import { approvals, type Approval, type DecisionAction, type Run } from './run-model'
import { checkApprovalDigest, decisionBody, planNodeFor } from './run-live'
import { StepOutputPreview, useStepOutputs } from './run-outputs'
import { Badge, Dialog, ErrorNotice } from './ui'

export function DecisionDialog({
  path,
  run,
  node,
  gate,
  action,
  stale,
  close,
  refresh,
  done,
}: {
  path: string
  run: Run
  node: string
  gate: Approval
  action: DecisionAction
  stale: boolean
  close: () => void
  refresh: () => Promise<Run | undefined>
  done: (note: string) => void
}) {
  const [reason, setReason] = useState('')
  const [uncertainAttempt, setUncertainAttempt] = useState(false)
  const [requiresReview, setRequiresReview] = useState(false)
  const [checking, setChecking] = useState(false)
  const [note, setNote] = useState('')
  const steps = useStepOutputs(path, run.state)
  const planNode = planNodeFor(run, node)
  const planOutput = planNode ? steps.data?.find((output) => output.node === planNode) : undefined
  const digestCheck = checkApprovalDigest(gate.OutputDigest, planOutput)
  const needsDigest = !!gate.OutputDigest
  const verifying = needsDigest && steps.isPending
  const digestBlocked = needsDigest && !verifying && (steps.isError || digestCheck !== 'match')
  const submit = useWrite(
    (api) =>
      api<{ decision: DecisionAction }>(`${path}/decisions`, decisionBody(gate, action, reason)),
    () => {
      done('Decision recorded. The run projection may take a moment to update.')
      refresh()
    },
  )
  async function verify() {
    setChecking(true)
    try {
      const fresh = await refresh()
      steps.refetch()
      if (!fresh) {
        setNote('Could not verify this gate. Refresh before retrying.')
        return
      }
      const current = approvals(fresh).find((g) => g.approval.ID === gate.ID)
      if (current?.approval.Decision) {
        done(
          `The refreshed projection records this gate as ${current.approval.Decision === 'approve' ? 'approved' : 'rejected'}.`,
        )
        return
      }
      if (current?.pending && ['WAITING_APPROVAL', 'RUNNING'].includes(fresh.state)) {
        setRequiresReview(false)
        setNote('This gate is still pending in the latest projection. You can retry the same decision.')
        return
      }
      setNote('This gate no longer accepts decisions in the current projection.')
    } finally {
      setChecking(false)
    }
  }
  async function reload() {
    setChecking(true)
    try {
      await Promise.all([refresh(), steps.refetch()])
    } finally {
      setChecking(false)
    }
  }
  const title = action === 'approve' ? 'Approve run' : 'Reject run'
  const busy = checking || submit.isPending
  const blocked = busy || stale || verifying || digestBlocked || requiresReview || !reason.trim()
  const digestWarning = steps.isError
    ? 'The plan output could not be verified. Refresh the run before deciding.'
    : digestCheck === 'mismatch'
      ? 'The plan output changed since this gate was created. Refresh the run before deciding.'
      : digestCheck === 'unavailable'
        ? 'The plan output is unavailable. Refresh the run before deciding.'
        : 'The plan output is missing. Refresh the run before deciding.'
  return (
    <Dialog title={title} close={close} busy={busy}>
      <p>
        <strong>{node}</strong>: {gate.Test.Method} {gate.Test.Path} on {gate.Test.Target}. Expected HTTP{' '}
        {gate.Test.Expected}.{' '}
        {action === 'approve'
          ? 'The approved plan can continue.'
          : 'Steps depending on this gate will be skipped.'}
      </p>
      {run.plan.Execution && (
        <>
          <ExecutionDetails execution={run.plan.Execution} />
          <p className="notice">
            This decision applies to the pinned environment. The run cannot switch to a fixture.
          </p>
        </>
      )}
      <section className="stack approval-preview" aria-label="Plan output">
        <div className="actions between">
          <h3>Plan output</h3>
          {planOutput && (
            <Badge
              value={
                planOutput.available
                  ? { label: 'Available', tone: 'success' }
                  : { label: 'Expired', tone: 'warning' }
              }
            />
          )}
        </div>
        <p>
          Output digest:{' '}
          <span className="live-digest">
            {gate.OutputDigest || 'Not recorded for this run version'}
          </span>
        </p>
        {planNode ? (
          planOutput ? (
            <StepOutputPreview path={path} node={planNode} output={planOutput} />
          ) : steps.isPending ? (
            <p role="status">Loading plan output…</p>
          ) : steps.isError ? (
            <>
              <ErrorNotice error={steps.error}>Could not load the plan output.</ErrorNotice>
              <button type="button" onClick={() => steps.refetch()} disabled={steps.isFetching}>
                Retry plan output
              </button>
            </>
          ) : (
            <p>No step output recorded for {planNode} yet.</p>
          )
        ) : (
          <p>No upstream plan step is connected to this gate.</p>
        )}
        {verifying && <p role="status">Checking the plan output before enabling this decision…</p>}
        {digestBlocked && (
          <p role="alert" className="notice warning">
            {digestWarning}
          </p>
        )}
      </section>
      {stale && (
        <p role="alert" className="notice warning">
          The pending gate could not be confirmed. Check the latest run status.
        </p>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (blocked) return
          setNote('')
          submit.mutate(undefined, {
            onError: (error) => {
              if (error instanceof ControlError && error.status === 409) {
                setRequiresReview(true)
                refresh()
                steps.refetch()
                return
              }
              if (
                !(error instanceof ControlError) ||
                error.status === 0 ||
                error.status === 200 ||
                error.status >= 500
              ) {
                setUncertainAttempt(true)
                setRequiresReview(true)
              }
            },
          })
        }}
      >
        <small>* Required</small>
        <label>
          Reason *
          <textarea
            required
            maxLength={500}
            value={reason}
            readOnly={busy || uncertainAttempt}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <ErrorNotice error={submit.error}>
          Could not confirm the decision.{' '}
          {submit.error instanceof ControlError && submit.error.status === 409
            ? 'The gate changed or was already decided; the run was refreshed.'
            : requiresReview
              ? 'Check the latest gate state before retrying.'
              : ''}
        </ErrorNotice>
        {note && <p role="status">{note}</p>}
        {requiresReview && (
          <button type="button" onClick={verify} disabled={busy}>
            {checking ? 'Checking…' : 'Check gate status'}
          </button>
        )}
        {(stale || digestBlocked) && (
          <button type="button" onClick={reload} disabled={busy}>
            {checking ? 'Refreshing…' : 'Refresh run status'}
          </button>
        )}
        <div className="actions between">
          <button type="button" onClick={close} disabled={busy}>
            Close
          </button>
          <button className="primary" disabled={blocked}>
            {submit.isPending ? 'Submitting decision…' : action === 'approve' ? 'Approve' : 'Reject'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
