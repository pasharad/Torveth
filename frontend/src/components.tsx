import { useState } from 'react'
import { type Component, type Identified, type Workspace, useRead, useWrite } from './control'
import { Dialog, ErrorNotice, Header, Resource } from './ui'

export function Components({ workspace, base }: { workspace: Workspace; base: string }) {
  const path = `${base}/components`
  const components = useRead<Component[]>(path)
  const [registering, setRegistering] = useState(false)
  const [selected, setSelected] = useState<Component>()
  const [notice, setNotice] = useState('')
  const refresh = (message: string) => {
    setNotice(message)
    components.refetch()
  }
  return (
    <>
      <Header path={workspace.name} title="Components">
        <p>Register an installed triage build and review which components are approved for publication.</p>
        <div className="actions">
          {workspace.role !== 'viewer' && (
            <button className="primary" onClick={() => setRegistering(true)}>
              Register component
            </button>
          )}
          <button onClick={() => components.refetch()} disabled={components.isFetching}>
            Refresh
          </button>
        </div>
      </Header>
      {notice && <p role="status">{notice}</p>}
      <Resource query={components} name="components">
        {(items) =>
          items.length ? (
            <div className="stack">
              {items.map((c) => (
                <section key={c.id} className="panel stack">
                  <div className="actions between">
                    <h3>
                      {c.component} / {c.framework}
                    </h3>
                    <span className={`pill ${c.approved ? 'success' : 'warning'}`}>
                      {c.approved ? 'Approved' : 'Not approved'}
                    </span>
                  </div>
                  <dl>
                    <dt>Version</dt>
                    <dd>{c.version}</dd>
                    <dt>Component ID</dt>
                    <dd>{c.id}</dd>
                    <dt>Descriptor digest</dt>
                    <dd>{c.digest}</dd>
                  </dl>
                  {workspace.role === 'owner' && (
                    <div>
                      <button onClick={() => setSelected(c)}>
                        {c.approved ? 'Revoke trust' : 'Approve component'}
                      </button>
                    </div>
                  )}
                </section>
              ))}
            </div>
          ) : (
            <p>
              No components registered.{' '}
              {workspace.role !== 'viewer'
                ? 'Register a bundled triage build to get started.'
                : 'An editor can register a triage build.'}
            </p>
          )
        }
      </Resource>
      {registering && (
        <Register
          path={path}
          close={() => setRegistering(false)}
          done={() => {
            setRegistering(false)
            refresh('Component registered. A workspace owner can approve it.')
          }}
        />
      )}
      {selected && (
        <Trust
          path={`${path}/${selected.id}/trust`}
          component={selected}
          close={() => setSelected(undefined)}
          done={() => {
            setSelected(undefined)
            refresh(selected.approved ? 'Component trust revoked.' : 'Component approved.')
          }}
        />
      )}
    </>
  )
}

function Register({ path, close, done }: { path: string; close: () => void; done: () => void }) {
  const [framework, setFramework] = useState('eino')
  const registration = useWrite((api) => api<Identified>(path, { framework }), done)
  return (
    <Dialog title="Register component" close={close} busy={registration.isPending}>
      <p>
        Register the descriptor for an installed deterministic triage build. Execution requires its worker to
        be configured.
      </p>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (!registration.isPending) registration.mutate()
        }}
      >
        <label>
          Framework
          <select
            value={framework}
            disabled={registration.isPending}
            onChange={(e) => setFramework(e.target.value)}
          >
            <option value="eino">Eino</option>
            <option value="langgraph">LangGraph</option>
          </select>
        </label>
        <ErrorNotice error={registration.error}>
          Could not confirm registration. Refresh the registry before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" disabled={registration.isPending} onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={registration.isPending}>
            {registration.isPending ? 'Registering…' : 'Register'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function Trust({
  path,
  component,
  close,
  done,
}: {
  path: string
  component: Component
  close: () => void
  done: () => void
}) {
  const trust = useWrite((api) => api(path, { approved: !component.approved }, 'PUT'), done)
  const action = component.approved ? 'Revoke trust' : 'Approve component'
  return (
    <Dialog title={action} close={close} busy={trust.isPending}>
      <p>
        {component.approved
          ? 'Revocation blocks new runs, approvals and future triage calls. Calls already admitted may finish.'
          : 'Approval allows this build to be used when publishing and running workflows.'}
      </p>
      <p>
        <strong>
          {component.component} / {component.framework}
        </strong>
        <small>{component.id}</small>
      </p>
      <ErrorNotice error={trust.error}>Could not update component trust.</ErrorNotice>
      <div className="actions between">
        <button onClick={close} disabled={trust.isPending}>
          Cancel
        </button>
        <button className="primary" onClick={() => trust.mutate()} disabled={trust.isPending}>
          {trust.isPending ? 'Updating trust…' : action}
        </button>
      </div>
    </Dialog>
  )
}
