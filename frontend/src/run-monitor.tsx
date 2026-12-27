import { lazy, Suspense, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { ControlError, type Scope, useRead, useWrite } from './control'
import {
  approvals,
  canCancel,
  date,
  runStatus,
  terminal,
  type Approval,
  type DecisionAction,
  type Run,
  type RunEvent,
} from './run-model'
import { Badge, Dialog, ErrorNotice, Header, Resource } from './ui'
import { RunReport } from './run-report'
import { AgentConfigSummary } from './agent-config-summary'
import { ExecutionDetails } from './execution-selection'
import { RunJobs } from './run-jobs'
import { RunArtifacts } from './run-artifacts'
import { RunSteps } from './run-steps'
import { StepCatalogGate } from './step-catalog'
import { specBytes, type Execution } from './gateway'

const RunPath = lazy(() => import('./run-path'))
const RunIntelligenceView = lazy(() =>
  import('./run-intelligence').then((m) => ({ default: m.RunIntelligenceView })),
)

export function RunMonitor({ scope, id }: { scope: Scope; id: string }) {
  return (
    <StepCatalogGate workspaceBase={`/workspaces/${scope.workspace.id}`}>
      <Monitor scope={scope} id={id} />
    </StepCatalogGate>
  )
}

function Monitor({ scope, id }: { scope: Scope; id: string }) {
  const path = `${scope.base}/runs/${id}`
  const run = useRead<Run>(path, (q) => (terminal(q.state.data?.state) ? false : q.state.error ? 5000 : 2000))
  const [view, setView] = useState<'overview' | 'steps' | 'path' | 'report' | 'artifacts' | 'intelligence'>(
    'overview',
  )
  return (
    <Resource query={run} name="run status">
      {(data) => (
        <>
          <Header
            path={
              <>
                <Link to={`${scope.base}/runs`}>Runs</Link> / {scope.project.name}
              </>
            }
            title={`Run ${id.slice(0, 8)}`}
          >
            <div className="actions" role="status">
              <Badge value={runStatus(data.state)} />
            </div>
            <p>Version {data.version}</p>
            <div className="actions">
              <button
                aria-pressed={view === 'overview'}
                className={view === 'overview' ? 'primary' : ''}
                onClick={() => setView('overview')}
              >
                Overview
              </button>
              <button
                aria-pressed={view === 'steps'}
                className={view === 'steps' ? 'primary' : ''}
                onClick={() => setView('steps')}
              >
                Steps
              </button>
              <button
                aria-pressed={view === 'path'}
                className={view === 'path' ? 'primary' : ''}
                onClick={() => setView('path')}
              >
                Execution path
              </button>
              <button
                aria-pressed={view === 'report'}
                className={view === 'report' ? 'primary' : ''}
                onClick={() => setView('report')}
              >
                Test report
              </button>
              {data.plan.Intelligence && (
                <button
                  aria-pressed={view === 'intelligence'}
                  className={view === 'intelligence' ? 'primary' : ''}
                  onClick={() => setView('intelligence')}
                >
                  Intelligence
                </button>
              )}
              {data.plan.Execution && (
                <button
                  aria-pressed={view === 'artifacts'}
                  className={view === 'artifacts' ? 'primary' : ''}
                  onClick={() => setView('artifacts')}
                >
                  Artifacts
                </button>
              )}
              <button onClick={() => run.refetch()} disabled={run.isFetching}>
                Refresh status
              </button>
            </div>
          </Header>
          <div className="stack">
            {view === 'overview' ? (
              <Overview
                scope={scope}
                run={data}
                path={path}
                stale={run.isRefetchError}
                refresh={async () => {
                  const result = await run.refetch()
                  return result.isSuccess ? result.data : undefined
                }}
              />
            ) : view === 'steps' ? (
              <RunSteps path={path} run={data} />
            ) : view === 'path' ? (
              <Suspense fallback={<p role="status">Loading execution path…</p>}>
                <RunPath run={data} />
              </Suspense>
            ) : view === 'intelligence' && data.plan.Intelligence ? (
              <Suspense fallback={<p role="status">Loading agent intelligence…</p>}>
                <RunIntelligenceView path={path} runState={data.state} />
              </Suspense>
            ) : view === 'artifacts' && data.plan.Execution ? (
              <RunArtifacts path={path} runState={data.state} />
            ) : (
              <RunReport run={data} stale={run.isRefetchError} />
            )}
          </div>
        </>
      )}
    </Resource>
  )
}

function Overview({
  scope,
  run,
  path,
  stale,
  refresh,
}: {
  scope: Scope
  run: Run
  path: string
  stale: boolean
  refresh: () => Promise<Run | undefined>
}) {
  const events = useRead<RunEvent[]>(`${path}/events`, () => (terminal(run.state) ? false : 4000))
  const { refetch } = events
  useEffect(() => {
    if (terminal(run.state)) refetch()
  }, [run.state, refetch])
  const [selected, setSelected] = useState<{ gate: Approval; action: DecisionAction; node: string }>()
  const [cancel, setCancel] = useState(false)
  const [message, setMessage] = useState('')
  const gates = approvals(run)
  return (
    <>
      <section className="panel stack" aria-label="Run details">
        <div className="actions between">
          <h3>Run details</h3>
          {scope.editable && !stale && canCancel(run.state) && (
            <button onClick={() => setCancel(true)}>Cancel run</button>
          )}
        </div>
        <dl className="facts">
          <div>
            <dt>Run ID</dt>
            <dd>{run.id}</dd>
          </div>
          <div>
            <dt>Started</dt>
            <dd>{date(run.created_at)}</dd>
          </div>
          <div>
            <dt>Projection updated</dt>
            <dd>{date(run.updated_at)}</dd>
          </div>
          {!run.plan.Execution && (
            <div>
              <dt>{run.plan.Scenario === 'external' ? 'Target alias' : 'Fixture target'}</dt>
              <dd>{run.plan.Target}</dd>
            </div>
          )}
          <div>
            <dt>Triage framework</dt>
            <dd>{run.plan.Framework}</dd>
          </div>
          <div>
            <dt>Policy</dt>
            <dd>{run.plan.Policy}</dd>
          </div>
          {run.plan.Intelligence && (
            <>
              <div>
                <dt>Model profile</dt>
                <dd className="wrap">{run.plan.Intelligence.profile}</dd>
              </div>
              <div>
                <dt>Model provider</dt>
                <dd>{run.plan.Intelligence.provider}</dd>
              </div>
              <div>
                <dt>Model</dt>
                <dd>{run.plan.Intelligence.model}</dd>
              </div>
            </>
          )}
        </dl>
        {run.plan.Execution && <ExecutionDetails execution={run.plan.Execution} />}
        {run.plan.Scenario === 'external' && !run.plan.Execution && (
          <p role="alert" className="notice warning">
            Execution details are missing. Refresh status before approving this run.
          </p>
        )}
        {!terminal(run.state) && (
          <p>Control’s projection can lag behind the worker. Refreshing only reads this run.</p>
        )}
        {run.state === 'OUTCOME_UNKNOWN' && (
          <p className="notice warning">
            Control could not establish the execution outcome. Review the observed events before starting
            another run.
          </p>
        )}
      </section>
      {message && (
        <div role="status" className="notice">
          {message}
        </div>
      )}
      {run.plan.Spec && (
        <section className="panel stack" aria-label="Spec">
          <h3>Spec</h3>
          <dl className="facts">
            <div>
              <dt>Kind</dt>
              <dd>{run.plan.Spec.kind}</dd>
            </div>
            <div>
              <dt>Size</dt>
              <dd>{specBytes(run.plan.Spec.text).toLocaleString()} bytes</dd>
            </div>
          </dl>
          <p className="spec-preview">{specPreview(run.plan.Spec.text)}</p>
          <details>
            <summary>Show full spec text</summary>
            <pre className="spec-text" tabIndex={0}>
              {run.plan.Spec.text}
            </pre>
          </details>
        </section>
      )}
      {run.plan.Config != null && (
        <section className="panel stack" aria-label="Saved agent configuration">
          <h3>Saved agent configuration</h3>
          <p>Values pinned to this run’s workflow version.</p>
          <AgentConfigSummary config={run.plan.Config} />
        </section>
      )}
      <section className="panel stack" aria-label="Approvals">
        <h3>Approvals</h3>
        {!gates.length && <p>No approval recorded in this projection.</p>}
        {gates.map(({ name, pending, approval }) => (
          <div className="gate stack" key={approval.ID}>
            <div className="actions between">
              <strong>{name}</strong>
              <Badge
                value={
                  pending
                    ? runStatus('WAITING_APPROVAL')
                    : approval.Decision
                      ? { label: approval.Decision === 'approve' ? 'Approved' : 'Rejected' }
                      : { label: 'Decision unavailable' }
                }
              />
            </div>
            <p>
              {approval.Test.Method} {approval.Test.Path} on {approval.Test.Target}. Expected HTTP{' '}
              {approval.Test.Expected}.
            </p>
            {run.plan.Execution && <ExecutionDetails execution={run.plan.Execution} />}
            {pending && run.plan.Execution && run.plan.Execution.target !== approval.Test.Target && (
              <p role="alert" className="notice warning">
                The approval target differs from the pinned execution target. Approval is unavailable.
              </p>
            )}
            {approval.Reason && <p>Reason: {approval.Reason}</p>}
            {approval.Actor && <small>Actor: {approval.Actor}</small>}
            {approval.DecidedAt && <small>Decided: {date(approval.DecidedAt)}</small>}
            {pending &&
              !terminal(run.state) &&
              !stale &&
              scope.editable &&
              ['RUNNING', 'WAITING_APPROVAL'].includes(run.state) && (
                <div className="actions">
                  <button
                    className="primary"
                    disabled={
                      (run.plan.Scenario === 'external' && !run.plan.Execution) ||
                      (!!run.plan.Execution && run.plan.Execution.target !== approval.Test.Target)
                    }
                    onClick={() => setSelected({ gate: approval, action: 'approve', node: name })}
                  >
                    Approve
                  </button>
                  <button onClick={() => setSelected({ gate: approval, action: 'reject', node: name })}>
                    Reject
                  </button>
                </div>
              )}
            {pending && !scope.editable && <p>An editor or owner can decide this gate.</p>}
          </div>
        ))}
      </section>
      {run.plan.Execution && <RunJobs path={path} runState={run.state} />}
      <section className="panel stack" aria-label="Observed events">
        <div className="actions between">
          <h3>Observed events</h3>
          <button onClick={() => events.refetch()} disabled={events.isFetching}>
            Refresh events
          </button>
        </div>
        <p>Control records changes to its projection. Several events can share the same execution status.</p>
        <Resource query={events} name="events">
          {(items) =>
            items.length ? (
              <ol className="events">
                {items.map((e) => (
                  <li key={e.seq}>
                    <span>{date(e.occurred_at)}</span>
                    <Badge value={runStatus(e.state)} />
                  </li>
                ))}
              </ol>
            ) : (
              <p>No events recorded yet.</p>
            )
          }
        </Resource>
      </section>
      {selected && (
        <Decide
          path={path}
          execution={run.plan.Execution}
          stale={
            stale ||
            !gates.some((g) => g.pending && g.approval.ID === selected.gate.ID) ||
            !['RUNNING', 'WAITING_APPROVAL'].includes(run.state)
          }
          {...selected}
          close={() => setSelected(undefined)}
          refresh={refresh}
          done={(label) => {
            setMessage(label)
            setSelected(undefined)
            events.refetch()
          }}
        />
      )}
      {cancel && (
        <Cancel
          path={path}
          close={() => setCancel(false)}
          done={() => {
            setCancel(false)
            setMessage('Cancellation recorded. Check the run status for completion.')
            refresh()
            events.refetch()
          }}
        />
      )}
    </>
  )
}

function specPreview(text: string) {
  const lines = text.split(/\r?\n/)
  const head = lines.slice(0, 3).join('\n')
  if (head.length > 240) return `${head.slice(0, 240)}…`
  return lines.length > 3 ? `${head}…` : head
}

function Decide({
  path,
  execution,
  stale,
  gate,
  action,
  node,
  close,
  refresh,
  done,
}: {
  path: string
  execution?: Execution
  stale: boolean
  gate: Approval
  action: DecisionAction
  node: string
  close: () => void
  refresh: () => Promise<Run | undefined>
  done: (note: string) => void
}) {
  const [reason, setReason] = useState('')
  const [uncertainAttempt, setUncertainAttempt] = useState(false)
  const [requiresReview, setRequiresReview] = useState(false)
  const [checking, setChecking] = useState(false)
  const [note, setNote] = useState('')
  const submit = useWrite(
    (api) =>
      api<{ decision: DecisionAction }>(`${path}/decisions`, { id: gate.ID, action, reason: reason.trim() }),
    () => {
      done('Decision recorded. The run projection may take a moment to update.')
      refresh()
    },
  )
  async function verify() {
    setChecking(true)
    try {
      const fresh = await refresh()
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
  const title = action === 'approve' ? 'Approve run' : 'Reject run'
  const busy = checking || submit.isPending
  return (
    <Dialog title={title} close={close} busy={busy}>
      <p>
        <strong>{node}</strong>: {gate.Test.Method} {gate.Test.Path} on {gate.Test.Target}. Expected HTTP{' '}
        {gate.Test.Expected}.{' '}
        {action === 'approve'
          ? 'The approved plan can continue.'
          : 'Steps depending on this gate will be skipped.'}
      </p>
      {execution && (
        <>
          <ExecutionDetails execution={execution} />
          <p className="notice">
            This decision applies to the pinned environment. The run cannot switch to a fixture.
          </p>
        </>
      )}
      {stale && (
        <p role="alert" className="notice warning">
          The pending gate could not be confirmed. Check the latest run status.
        </p>
      )}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (busy || stale || requiresReview || !reason.trim()) return
          setNote('')
          submit.mutate(undefined, {
            onError: (error) => {
              if (
                !(error instanceof ControlError) ||
                error.status === 0 ||
                error.status === 200 ||
                error.status === 409 ||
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
          {requiresReview ? 'Check the latest gate state before retrying.' : ''}
        </ErrorNotice>
        {note && <p role="status">{note}</p>}
        {requiresReview && (
          <button type="button" onClick={verify} disabled={busy}>
            {checking ? 'Checking…' : 'Check gate status'}
          </button>
        )}
        <div className="actions between">
          <button type="button" onClick={close} disabled={busy}>
            Close
          </button>
          <button className="primary" disabled={busy || stale || requiresReview || !reason.trim()}>
            {submit.isPending ? 'Submitting decision…' : action === 'approve' ? 'Approve' : 'Reject'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function Cancel({ path, close, done }: { path: string; close: () => void; done: () => void }) {
  const cancel = useWrite((api) => api(`${path}/cancel`, {}), done)
  return (
    <Dialog title="Cancel run" close={close} busy={cancel.isPending}>
      <p>Control will request cancellation of this execution. An in-progress step may finish first.</p>
      <ErrorNotice error={cancel.error}>
        Could not confirm cancellation. Refresh status to see whether it was recorded.
      </ErrorNotice>
      <div className="actions between">
        <button onClick={close} disabled={cancel.isPending}>
          Keep run
        </button>
        <button className="primary" onClick={() => cancel.mutate()} disabled={cancel.isPending}>
          {cancel.isPending ? 'Requesting cancellation…' : 'Confirm cancellation'}
        </button>
      </div>
    </Dialog>
  )
}
