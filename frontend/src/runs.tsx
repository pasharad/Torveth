import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ControlError, type Identified, type Scope, useRead, useWrite, validName } from './control'
import { type Draft, type Version } from './graph'
import { active, date, runStatus, type RunListEntry } from './run-model'
import {
  maxSpecBytes,
  resolveStart,
  specBytes,
  type Environment,
  type Execution,
  type ModelProfile,
  type RunSelection,
  type SpecInput,
  type SpecKind,
  type StartBody,
} from './gateway'
import { ExecutionDetails, ExecutionSelection } from './execution-selection'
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
  const base = `/workspaces/${scope.workspace.id}`
  const [selection, setSelection] = useState<RunSelection>({ mode: 'fixture', scenario: 'healthy' })
  const [modelProfile, setModelProfile] = useState('')
  const [specKind, setSpecKind] = useState<SpecKind | ''>('')
  const [specText, setSpecText] = useState('')
  const [idempotency, setIdempotency] = useState(() => crypto.randomUUID() as string)
  const [attempt, setAttempt] = useState<{
    body: StartBody
    key: string
    execution?: Execution
    profileLabel?: string
  }>()
  const frozen = !!attempt
  const environments = useRead<Environment[]>(
    `${base}/environments`,
    () => 10000,
    !frozen && selection.mode === 'environment',
  )
  const profiles = useRead<ModelProfile[]>(`${base}/model-profiles`, undefined, !frozen)
  const enabledProfiles = profiles.data?.filter((p) => p.enabled) ?? []
  const specSize = specBytes(specText)
  const specError = !specKind
    ? ''
    : !specText.trim()
      ? 'Enter spec text for the selected kind.'
      : specSize > maxSpecBytes
        ? `Spec text must be at most ${maxSpecBytes.toLocaleString()} bytes.`
        : ''
  const spec: SpecInput | undefined = specKind && !specError ? { kind: specKind, text: specText } : undefined
  const specInvalid = !attempt && specError !== ''
  const body =
    attempt?.body ??
    resolveStart(
      version,
      selection,
      environments.isError ? undefined : environments.data,
      modelProfile || undefined,
      spec,
    )
  const key = attempt?.key ?? idempotency.trim()
  const start = useWrite(
    (api) => api<Identified>(`${scope.base}/runs`, body, 'POST', key),
    (r) => started(r.id),
  )
  const matched = versions.data?.find((v) => v.id === version)
  const uncertain =
    frozen &&
    start.error instanceof ControlError &&
    (start.error.status === 0 ||
      start.error.status >= 500 ||
      start.error.status === 200 ||
      start.error.status === 408)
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
        Choose a published workflow version and where to run it. Control records the start request before
        execution.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (start.isPending || !body || (!matched && !frozen) || !validName(key) || specInvalid) return
          if (!attempt) {
            const env =
              'environment' in body ? environments.data?.find((e) => e.id === body.environment) : undefined
            setAttempt({
              body,
              key,
              profileLabel: body.model_profile
                ? profiles.data?.find((p) => p.id === body.model_profile)?.name
                : undefined,
              execution:
                env && 'environment' in body
                  ? { ...body, name: env.name, mode: env.mode, target: env.target }
                  : undefined,
            })
          }
          start.mutate(undefined, {
            onError: (error) => {
              if (
                error instanceof ControlError &&
                error.status >= 400 &&
                error.status < 500 &&
                error.status !== 408
              )
                setAttempt(undefined)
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
        {attempt ? (
          <>
            <p className="notice">
              {attempt.body.model_profile
                ? `Model profile pinned: ${attempt.profileLabel ?? 'the selected profile'}`
                : 'No model profile pinned. This run uses the previous deterministic behaviour.'}
            </p>
            {attempt.body.spec && (
              <p className="notice">
                Spec pinned: {attempt.body.spec.kind} ({specBytes(attempt.body.spec.text).toLocaleString()}{' '}
                bytes)
              </p>
            )}
          </>
        ) : (
          <div className="stack">
            <label>
              Model profile (optional)
              <select
                value={modelProfile}
                disabled={profiles.isPending}
                onChange={(e) => {
                  setModelProfile(e.target.value)
                  start.reset()
                }}
                aria-describedby="model-profile-help"
              >
                <option value="">No model profile</option>
                {enabledProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} / {p.provider} / {p.model}
                  </option>
                ))}
              </select>
            </label>
            <small id="model-profile-help">
              {profiles.isError ? (
                'Model profiles could not be loaded. Starting without one still works.'
              ) : enabledProfiles.length ? (
                'The profile is pinned into the run’s immutable plan. Changing it after a failed start needs a new idempotency key.'
              ) : (
                <>
                  No enabled model profiles. Manage them under{' '}
                  <Link to={`${base}/intelligence`}>Intelligence</Link>.
                </>
              )}
            </small>
          </div>
        )}
        {attempt ? (
          attempt.execution ? (
            <ExecutionDetails execution={attempt.execution} />
          ) : (
            <p className="notice">
              {'scenario' in attempt.body
                ? `Fixture: ${attempt.body.scenario}`
                : 'Environment start pending.'}
            </p>
          )
        ) : (
          <ExecutionSelection
            base={base}
            selection={selection}
            change={(next) => {
              setSelection(next)
              start.reset()
            }}
            environments={environments}
          />
        )}
        {!attempt && (
          <div className="stack">
            <label>
              Spec kind (optional)
              <select
                value={specKind}
                disabled={start.isPending}
                onChange={(e) => {
                  setSpecKind(e.target.value as SpecKind | '')
                  start.reset()
                }}
                aria-describedby="spec-help"
              >
                <option value="">No spec (fixture default)</option>
                <option value="requirements">Requirements text</option>
                <option value="openapi">OpenAPI document</option>
              </select>
            </label>
            {specKind && (
              <>
                <label>
                  Spec text
                  <textarea
                    rows={6}
                    value={specText}
                    disabled={start.isPending}
                    onChange={(e) => {
                      setSpecText(e.target.value)
                      start.reset()
                    }}
                    aria-invalid={!!specError}
                    aria-required={!!specKind}
                    aria-describedby={specError ? 'spec-counter spec-error' : 'spec-counter'}
                  />
                </label>
                <small id="spec-counter">
                  {specSize.toLocaleString()} / {maxSpecBytes.toLocaleString()} bytes
                </small>
                {specError && (
                  <span id="spec-error" role="alert">
                    {specError}
                  </span>
                )}
              </>
            )}
            <small id="spec-help">
              Optional. Requirements bullets or METHOD /path lines, or an OpenAPI 3 / Swagger 2 document.
              Without a spec, the fixture default GET /health is used.
            </small>
          </div>
        )}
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
          Use the same key and execution settings to recover a lost response. Use a new key for a new run.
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
          <button
            className="primary"
            disabled={start.isPending || (!matched && !frozen) || !body || !validName(key) || specInvalid}
          >
            {start.isPending ? 'Requesting start…' : uncertain ? 'Retry same request' : 'Start run'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
