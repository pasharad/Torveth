import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { type Workspace, type Identified, useRead, useWrite, validName } from './control'
import { adapterLabel, allowedAdapters, type Environment, type Runner, type Target } from './gateway'
import { date } from './run-model'
import { Badge, Dialog, ErrorNotice, Header, Resource } from './ui'
import './gateway.css'

type RegistryProps = { base: string; workspace: Workspace; kind: 'environments' | 'runners' }

export default function GatewayRegistry({ base, workspace, kind }: RegistryProps) {
  const runnerView = kind === 'runners'
  const path = `${base}/${kind}`
  const registry = useRead<(Environment | Runner)[]>(path, () => (runnerView ? 10000 : false))
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState<Environment>()
  const [notice, setNotice] = useState('')
  const owner = ['owner', 'admin'].includes(workspace.role)
  const noun = runnerView ? 'runner' : 'environment'
  function done(message: string) {
    setNotice(message)
    setCreating(false)
    setSelected(undefined)
    registry.refetch()
  }
  return (
    <>
      <Header path={workspace.name} title={runnerView ? 'Runners' : 'Environments'}>
        {runnerView ? (
          <p>
            Monitor which runners can receive jobs. An operator enrolls runners using the CLI. Status
            refreshes every 10 seconds.
          </p>
        ) : (
          <p>
            Each environment points to a target approved by the operator. Check{' '}
            <Link to={`${base}/runners`}>runners</Link> for availability.
          </p>
        )}
        <div className="actions">
          {!runnerView && owner && (
            <button className="primary" onClick={() => setCreating(true)}>
              New environment
            </button>
          )}
          <button onClick={() => registry.refetch()} disabled={registry.isFetching}>
            {registry.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </Header>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <Resource name={kind} query={registry}>
        {(items) =>
          items.length ? (
            <div className="stack">
              {items.map((item) => {
                const runner = 'online' in item ? item : undefined
                return (
                  <section className="panel stack" key={item.id} aria-label={item.name}>
                    <div className="actions between">
                      <h3>{item.name}</h3>
                      <div className="actions">
                        {runner && (
                          <Badge
                            value={
                              registry.isError
                                ? { label: 'Availability unknown', tone: 'warning' }
                                : runner.online
                                  ? { label: 'Online', tone: 'success' }
                                  : runner.last_seen
                                    ? { label: 'Offline', tone: 'warning' }
                                    : { label: 'Awaiting heartbeat', tone: 'warning' }
                            }
                          />
                        )}
                        <Badge
                          value={
                            item.enabled
                              ? { label: 'Enabled', tone: runner ? undefined : 'success' }
                              : { label: 'Disabled' }
                          }
                        />
                      </div>
                    </div>
                    <dl className="gateway-facts">
                      <div>
                        <dt>Target alias</dt>
                        <dd>{item.target}</dd>
                      </div>
                      <div>
                        <dt>Mode</dt>
                        <dd>{item.mode}</dd>
                      </div>
                      <div>
                        <dt>Adapters</dt>
                        <dd>{allowedAdapters(item).map(adapterLabel).join(', ') || 'None available'}</dd>
                      </div>
                      {runner && (
                        <div>
                          <dt>Last seen</dt>
                          <dd>
                            {runner.last_seen
                              ? date(runner.last_seen)
                              : 'No heartbeat recorded yet — a newly enrolled runner appears online within a few seconds of starting. Refresh this list if it persists.'}
                          </dd>
                        </div>
                      )}
                    </dl>
                    <div className="actions between">
                      <small>
                        {runner ? 'Runner' : 'Environment'} ID: {item.id}
                      </small>
                      {owner && (
                        <button disabled={registry.isError} onClick={() => setSelected(item)}>
                          {item.enabled ? 'Disable' : 'Enable'} {noun}
                        </button>
                      )}
                    </div>
                  </section>
                )
              })}
            </div>
          ) : (
            <p>
              {runnerView
                ? 'No runners enrolled. An operator enrolls one from the CLI: make enroll WORKSPACE=<id> TARGET=<alias> ENDPOINT=<approved endpoint>.'
                : owner
                  ? 'No environments yet. Create one from an approved target — if no target is listed, an operator must enroll a runner first (make enroll …), then refresh.'
                  : 'No environments yet. A workspace owner can create one once an operator has enrolled a runner.'}
            </p>
          )
        }
      </Resource>
      {creating && (
        <CreateEnvironment
          base={base}
          close={() => setCreating(false)}
          done={() => done('Environment created.')}
        />
      )}
      {selected && (
        <ToggleAccess
          item={selected}
          path={path}
          noun={noun}
          close={() => setSelected(undefined)}
          done={() => done(`${selected.name} ${selected.enabled ? 'disabled' : 'enabled'}.`)}
        />
      )}
    </>
  )
}

function CreateEnvironment({ base, close, done }: { base: string; close: () => void; done: () => void }) {
  const targets = useRead<Target[]>(`${base}/targets`)
  const allowed = targets.data?.filter((t) => allowedAdapters(t).length) ?? []
  const [name, setName] = useState('')
  const [target, setTarget] = useState('')
  const [invalid, setInvalid] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const selected = allowed.find((t) => t.target === target)
  const create = useWrite(
    (api) => api<Identified>(`${base}/environments`, { name: name.trim(), target }),
    done,
  )
  return (
    <Dialog title="Create environment" close={close} busy={create.isPending}>
      <p>
        Select an operator-approved local or cloud target. The operator manages addresses and credentials
        outside Studio.
      </p>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!validName(name)) {
            setInvalid(true)
            input.current?.focus()
            return
          }
          if (selected && !targets.isError && !create.isPending) create.mutate()
        }}
      >
        <label>
          Environment name *
          <input
            ref={input}
            required
            maxLength={128}
            autoComplete="off"
            readOnly={create.isPending}
            value={name}
            onChange={(e) => {
              setName(e.target.value)
              setInvalid(false)
            }}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'name-error' : undefined}
          />
        </label>
        {invalid && (
          <p role="alert" id="name-error">
            {name.trim() ? 'Use at most 128 UTF-8 bytes.' : 'Enter an environment name.'}
          </p>
        )}
        <Resource name="approved targets" query={targets}>
          {() =>
            allowed.length ? (
              <label>
                Approved target *
                <select
                  required
                  disabled={create.isPending || targets.isError}
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                >
                  <option value="">Select a target alias</option>
                  {allowed.map((t) => (
                    <option key={t.target} value={t.target}>
                      {t.target} / {t.mode} / {allowedAdapters(t).map(adapterLabel).join(', ')}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>
                No approved targets available. An operator must enroll a runner first (make enroll
                WORKSPACE=&lt;id&gt; TARGET=&lt;alias&gt; ENDPOINT=&lt;approved endpoint&gt;), then refresh this dialog.
              </p>
            )
          }
        </Resource>
        <ErrorNotice error={create.error}>
          Could not confirm creation. Check the environment list before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" disabled={create.isPending} onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={!selected || targets.isError || create.isPending}>
            {create.isPending ? 'Creating environment…' : 'Create'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function ToggleAccess({
  item,
  path,
  noun,
  close,
  done,
}: {
  item: Environment
  path: string
  noun: string
  close: () => void
  done: () => void
}) {
  const action = `${item.enabled ? 'Disable' : 'Enable'} ${noun}`
  const save = useWrite((api) => api(`${path}/${item.id}`, { enabled: !item.enabled }, 'PUT'), done)
  return (
    <Dialog title={action} close={close} busy={save.isPending}>
      <p>
        <strong>{item.name}</strong> targets {item.target} ({item.mode}).
      </p>
      <p>
        {item.enabled ? `Disable this ${noun} for new work?` : `Allow this ${noun} to be used for new work?`}
      </p>
      <ErrorNotice error={save.error}>
        Could not confirm the change. Refresh the registry before retrying.
      </ErrorNotice>
      <div className="actions between">
        <button onClick={close} disabled={save.isPending}>
          Cancel
        </button>
        <button className="primary" disabled={save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? 'Updating…' : action}
        </button>
      </div>
    </Dialog>
  )
}
