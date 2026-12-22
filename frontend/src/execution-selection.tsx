import type { UseQueryResult } from '@tanstack/react-query'
import { Link } from 'react-router'
import { useRead } from './control'
import {
  adapterLabel,
  allowedAdapters,
  matchingRunners,
  type Environment,
  type Runner,
  type Execution,
  type RunSelection,
} from './gateway'
import { Resource } from './ui'
import './gateway.css'

export function ExecutionDetails({ execution }: { execution: Execution }) {
  return (
    <>
      <dl className="gateway-facts">
        <div>
          <dt>Environment</dt>
          <dd>{execution.name}</dd>
        </div>
        <div>
          <dt>Target alias</dt>
          <dd>{execution.target}</dd>
        </div>
        <div>
          <dt>Adapter</dt>
          <dd>{adapterLabel(execution.adapter)}</dd>
        </div>
        <div>
          <dt>Mode</dt>
          <dd>{execution.mode}</dd>
        </div>
      </dl>
      {execution.mode === 'cloud' && (
        <p className="notice">
          Cloud HTTP requires a cloud runner for this target alias. There is no local or fixture fallback.
        </p>
      )}
      {execution.adapter === 'playwright' && (
        <p className="notice">
          Playwright checks the approved static page’s HTTP status and captures a screenshot. JavaScript and
          secondary requests are disabled.
        </p>
      )}
    </>
  )
}

export function ExecutionSelection({
  base,
  selection,
  change,
  environments,
}: {
  base: string
  selection: RunSelection
  change: (next: RunSelection) => void
  environments: UseQueryResult<Environment[]>
}) {
  const items = environments.data ?? []
  const current =
    selection.mode === 'environment' ? items.find((e) => e.id === selection.environment) : undefined
  const adapters = current?.enabled ? allowedAdapters(current) : []
  const adapter = selection.mode === 'environment' ? adapters.find((a) => a === selection.adapter) : undefined
  return (
    <>
      <label>
        Execution mode
        <select
          value={selection.mode}
          onChange={(e) =>
            change(
              e.target.value === 'fixture'
                ? { mode: 'fixture', scenario: 'healthy' }
                : { mode: 'environment', environment: '', adapter: '' },
            )
          }
        >
          <option value="fixture">Local fixture</option>
          <option value="environment">Authorized environment</option>
        </select>
      </label>
      {selection.mode === 'fixture' ? (
        <label>
          Scenario
          <select
            value={selection.scenario}
            onChange={(e) =>
              change({ mode: 'fixture', scenario: e.target.value === 'healthy' ? 'healthy' : 'unavailable' })
            }
          >
            <option value="healthy">Healthy fixture</option>
            <option value="unavailable">Unavailable fixture</option>
          </select>
        </label>
      ) : (
        <>
          <p>
            Choose an enabled environment and an approved adapter. This run will use the target alias below.
            It cannot fall back to a fixture.
          </p>
          <Resource query={environments} name="environments">
            {() =>
              items.length ? (
                <>
                  <label>
                    Environment
                    <select
                      value={current?.id ?? ''}
                      disabled={environments.isError}
                      required
                      onChange={(e) => change({ ...selection, environment: e.target.value, adapter: '' })}
                    >
                      <option value="">Select an environment</option>
                      {items.map((env) => (
                        <option
                          key={env.id}
                          value={env.id}
                          disabled={!env.enabled || !allowedAdapters(env).length}
                        >
                          {env.name} / {env.target} / {env.mode}
                          {!env.enabled
                            ? ' (disabled)'
                            : !allowedAdapters(env).length
                              ? ' (no supported adapters)'
                              : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                  {current && (
                    <label>
                      Adapter
                      <select
                        value={adapter ?? ''}
                        disabled={!current.enabled || environments.isError}
                        required
                        onChange={(e) => change({ ...selection, adapter: e.target.value })}
                      >
                        <option value="">Select an adapter</option>
                        {adapters.map((a) => (
                          <option key={a} value={a}>
                            {adapterLabel(a)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {selection.environment && (!current?.enabled || !adapters.length) && (
                    <p role="alert">This environment is unavailable. Choose another enabled environment.</p>
                  )}
                  {current && adapter && (
                    <>
                      <ExecutionDetails execution={{ ...current, environment: current.id, adapter }} />
                      <RunnerAvailability base={base} environment={current} adapter={adapter} />
                    </>
                  )}
                  {!items.some((env) => env.enabled && allowedAdapters(env).length > 0) && (
                    <p>No enabled environments have a supported adapter. Contact a workspace owner.</p>
                  )}
                </>
              ) : (
                <p>
                  No environments available. A workspace owner can{' '}
                  <Link to={`${base}/environments`}>create an environment</Link>.
                </p>
              )
            }
          </Resource>
          {environments.isRefetchError && (
            <button type="button" disabled={environments.isFetching} onClick={() => environments.refetch()}>
              Retry environments
            </button>
          )}
        </>
      )}
    </>
  )
}

function RunnerAvailability({
  base,
  environment,
  adapter,
}: {
  base: string
  environment: Environment
  adapter: Execution['adapter']
}) {
  const runners = useRead<Runner[]>(`${base}/runners`, () => 10000)
  const matches = matchingRunners(runners.data ?? [], environment, adapter)
  if (runners.isPending) return <p role="status">Checking runner availability…</p>
  if (runners.isError)
    return (
      <div className="notice warning" role="alert">
        Could not verify runner availability. Jobs may wait for a matching runner.{' '}
        <button type="button" disabled={runners.isFetching} onClick={() => runners.refetch()}>
          Retry runners
        </button>
      </div>
    )
  return (
    <p role="status" className={`notice ${matches.some((r) => r.online) ? '' : 'warning'}`}>
      {matches.some((r) => r.online)
        ? 'A matching runner is online.'
        : matches.length
          ? 'Matching runners are offline. Jobs may remain queued.'
          : 'No enabled runner matches this target and adapter. Jobs may remain queued.'}
    </p>
  )
}
