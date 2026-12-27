import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router'
import { type Scope, useRead, useWrite } from './control'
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
import { RunGraph } from './run-graph'
import { DecisionDialog } from './run-decision'
import { useRunStream, type LiveStatus } from './run-stream'
import { StepCatalogGate } from './step-catalog'
import { specBytes } from './gateway'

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
  const queryClient = useQueryClient()
  const [streamStatus, setStreamStatus] = useState<LiveStatus>('idle')
  const run = useRead<Run>(path, (q) =>
    terminal(q.state.data?.state) ? false : streamStatus === 'live' ? false : q.state.error ? 5000 : 2000,
  )
  const reconnects = useRunStream(path, run.data?.state, setStreamStatus)
  const previousState = useRef<string | undefined>(undefined)
  useEffect(() => {
    const current = run.data?.state
    if (terminal(current) && previousState.current && !terminal(previousState.current)) {
      queryClient.invalidateQueries({ queryKey: [`${path}/steps`] })
      queryClient.invalidateQueries({ queryKey: [`${path}/events`] })
    }
    previousState.current = current
  }, [run.data?.state, path, queryClient])
  const [view, setView] = useState<'overview' | 'steps' | 'path' | 'report' | 'artifacts' | 'intelligence'>(
    'overview',
  )
  const refresh = async () => {
    const result = await run.refetch()
    return result.isSuccess ? result.data : undefined
  }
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
              {!terminal(data.state) && streamStatus !== 'idle' && (
                <span role="status" className={`pill ${streamStatus === 'reconnecting' ? 'warning' : ''}`}>
                  {streamStatus === 'reconnecting'
                    ? 'Reconnecting…'
                    : streamStatus === 'live'
                      ? 'Live updates'
                      : 'Connecting…'}
                </span>
              )}
              <button onClick={() => run.refetch()} disabled={run.isFetching}>
                Refresh status
              </button>
            </div>
          </Header>
          <div className="stack">
            <RunGraph
              scope={scope}
              run={data}
              path={path}
              stale={run.isRefetchError}
              refresh={refresh}
              stream={streamStatus}
              reconnects={reconnects}
            />
            <div className="actions run-tabs" role="group" aria-label="Run views">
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
            </div>
            <div key={view} className="stack view-panel">
              {view === 'overview' ? (
                <Overview scope={scope} run={data} path={path} stale={run.isRefetchError} refresh={refresh} />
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
  const selectedGate = selected
    ? (gates.find((gate) => gate.approval.ID === selected.gate.ID)?.approval ?? selected.gate)
    : undefined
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
                    onClick={(event) => {
                      event.currentTarget.focus()
                      setSelected({ gate: approval, action: 'approve', node: name })
                    }}
                  >
                    Approve
                  </button>
                  <button
                    onClick={(event) => {
                      event.currentTarget.focus()
                      setSelected({ gate: approval, action: 'reject', node: name })
                    }}
                  >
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
      {selected && selectedGate && (
        <DecisionDialog
          path={path}
          run={run}
          node={selected.node}
          gate={selectedGate}
          action={selected.action}
          stale={
            stale ||
            !gates.some((g) => g.pending && g.approval.ID === selected.gate.ID) ||
            !['RUNNING', 'WAITING_APPROVAL'].includes(run.state)
          }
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
