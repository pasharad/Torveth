import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ControlError, type Identified, type Scope, useRead, useWrite, validName } from './control'
import { type Draft, type Version } from './graph'
import { active, date, runStatus, type RunListEntry, type Scenario } from './run-model'
import { Badge, Dialog, ErrorNotice, Header, Resource } from './ui'
import { RunMonitor } from './run-monitor'
import { AgentConfigSummary } from './agent-config-summary'
import './runs.css'

export default function Runs({ scope, id }: { scope: Scope; id?: string }) {
  return id ? <RunMonitor key={id} scope={scope} id={id} /> : <RunList scope={scope} />
}

function RunList({ scope }: { scope: Scope }) {
  const path = `${scope.base}/runs`
  const runs = useRead<RunListEntry[]>(path, (q) =>
    q.state.data?.some((r) => active(r.state)) ? 3000 : false,
  )
  const [search] = useSearchParams()
  const version = search.get('version')
  const [open, setOpen] = useState(scope.editable && !!version)
  const navigate = useNavigate()
  return (
    <>
      <Header path={scope.project.name} title="Runs">
        <p>
          Monitor the most recent 100 runs in this project, and review the evidence collected for each one.
        </p>
        <div className="actions">
          {scope.editable && (
            <button className="primary" onClick={() => setOpen(true)}>
              New run
            </button>
          )}
          <button onClick={() => runs.refetch()} disabled={runs.isFetching}>
            Refresh
          </button>
        </div>
      </Header>
      <Resource query={runs} name="runs">
        {(items) =>
          items.length ? (
            <div className="stack">
              {items.map((r) => (
                <Link key={r.id} className="card run-link" to={`${path}/${r.id}`}>
                  <div className="actions between">
                    <strong>Run {r.id.slice(0, 8)}</strong>
                    <Badge value={runStatus(r.state)} />
                  </div>
                  <small>Started {date(r.created_at)}</small>
                  <small>Version {r.version}</small>
                </Link>
              ))}
            </div>
          ) : (
            <p>No runs yet. {scope.editable ? 'Start one from a published workflow version.' : ''}</p>
          )
        }
      </Resource>
      {open && (
        <StartRun
          scope={scope}
          preselected={version}
          close={() => {
            setOpen(false)
            if (version) navigate(path, { replace: true })
          }}
          started={(id) => navigate(`${path}/${id}`, { replace: !!version })}
        />
      )}
    </>
  )
}

function StartRun({
  scope,
  preselected,
  close,
  started,
}: {
  scope: Scope
  preselected: string | null
  close: () => void
  started: (id: string) => void
}) {
  const versions = useRead<Version[]>(`${scope.base}/versions`)
  const drafts = useRead<Draft[]>(`${scope.base}/workflows`)
  const [version, setVersion] = useState(preselected ?? '')
  const [scenario, setScenario] = useState<Scenario>('healthy')
  const [idempotency, setIdempotency] = useState(() => crypto.randomUUID() as string)
  const [frozen, setFrozen] = useState(false)
  const start = useWrite(
    (api) => api<Identified>(`${scope.base}/runs`, { version, scenario }, 'POST', idempotency.trim()),
    (r) => started(r.id),
  )
  const matched = versions.data?.find((v) => v.id === version)
  const uncertain =
    frozen &&
    start.error instanceof ControlError &&
    (start.error.status === 0 || start.error.status >= 500 || start.error.status === 200)
  function leave() {
    if (
      !uncertain ||
      confirm('Leave this request? Copy its idempotency key first if you intend to retry it.')
    )
      close()
  }
  return (
    <Dialog title="Start run" close={leave} busy={start.isPending}>
      <p>
        Choose an immutable workflow version and a local fixture scenario. Control queues the run after
        recording the start request.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (start.isPending || !matched || !validName(idempotency)) return
          setFrozen(true)
          start.mutate(undefined, {
            onError: (error) => {
              if (error instanceof ControlError && error.status >= 400 && error.status < 500) setFrozen(false)
            },
          })
        }}
      >
        <Resource query={versions} name="published versions">
          {(items) =>
            items.length ? (
              <label>
                Published version
                <select
                  value={version}
                  disabled={frozen}
                  required
                  onChange={(e) => setVersion(e.target.value)}
                >
                  <option value="">Select a version</option>
                  {items.map((v) => (
                    <option key={v.id} value={v.id}>
                      {drafts.data?.find((d) => d.id === v.draft)?.name ?? 'Workflow'} / Revision {v.revision}{' '}
                      / {v.id}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>
                No versions published. <Link to={`${scope.base}/workflows`}>Open workflows</Link> to publish a
                draft.
              </p>
            )
          }
        </Resource>
        {matched?.config != null && (
          <details>
            <summary>Saved agent configuration</summary>
            <AgentConfigSummary config={matched.config} />
          </details>
        )}
        <label>
          Scenario
          <select
            value={scenario}
            disabled={frozen}
            onChange={(e) => setScenario(e.target.value as Scenario)}
          >
            <option value="healthy">Healthy fixture</option>
            <option value="unavailable">Unavailable fixture</option>
          </select>
        </label>
        <label>
          Idempotency key
          <input
            value={idempotency}
            maxLength={128}
            readOnly={frozen}
            required
            onChange={(e) => setIdempotency(e.target.value)}
          />
        </label>
        <p>
          Retry the same version and scenario with the same key to recover a lost response. Use a new key for
          a new run.
        </p>
        <ErrorNotice error={start.error}>
          {uncertain
            ? 'Start could not be confirmed. Retry with the same inputs.'
            : start.error instanceof ControlError && start.error.status === 409
              ? 'That key already belongs to a different request.'
              : 'Could not start this run.'}
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={leave} disabled={start.isPending}>
            Close
          </button>
          <button className="primary" disabled={start.isPending || !matched || !validName(idempotency)}>
            {start.isPending ? 'Requesting start…' : uncertain ? 'Retry same request' : 'Start run'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
