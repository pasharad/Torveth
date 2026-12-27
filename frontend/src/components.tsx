import { useState } from 'react'
import { type Component, type Identified, type Workspace, useRead, useWrite } from './control'
import { Dialog, ErrorNotice, Header, Resource } from './ui'
import { isSdk, readManifest } from './plugin'
import { ExportPlugin, ImportPlugin, PluginMetadata } from './plugin-package'
import './plugins.css'

export function Components({ workspace, base }: { workspace: Workspace; base: string }) {
  const path = `${base}/components`
  const components = useRead<Component[]>(path)
  const [registering, setRegistering] = useState(false)
  const [importing, setImporting] = useState(false)
  const [selected, setSelected] = useState<Component>()
  const [notice, setNotice] = useState('')
  const refresh = (message: string) => {
    setNotice(message)
    components.refetch()
  }
  return (
    <>
      <Header path={workspace.name} title="Components">
        <p>Register a bundled triage build, import SDK package metadata, or review component trust.</p>
        <div className="actions">
          {workspace.role !== 'viewer' && (
            <button className="primary" onClick={() => setRegistering(true)}>
              Register component
            </button>
          )}
          {workspace.role !== 'viewer' && (
            <button onClick={() => setImporting(true)}>Import plugin manifest</button>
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
              {items.map((c) => {
                const sdk = isSdk(c)
                const manifest = sdk ? readManifest(c.manifest) : undefined
                return (
                  <section key={c.id} className="panel stack">
                    <div className="actions between">
                      <h3>{manifest?.name ?? `${c.component} / ${c.framework}`}</h3>
                      <span className={`pill ${c.approved ? 'success' : 'warning'}`}>
                        {c.approved ? 'Approved' : 'Not approved'}
                      </span>
                    </div>
                    {manifest && (
                      <>
                        <p>
                          {manifest.kind === 'agent' ? 'SDK agent' : 'SDK tool'} / {c.framework}
                        </p>
                        {manifest.kind === 'tool' && (
                          <p>
                            Available through the SDK and local tools. Workflow publication requires an agent.
                          </p>
                        )}
                        <PluginMetadata manifest={manifest} />
                      </>
                    )}
                    {sdk && !manifest && (
                      <p className="notice warning">
                        Package metadata is unavailable for this SDK component.
                      </p>
                    )}
                    <dl>
                      <dt>Version</dt>
                      <dd>{c.version}</dd>
                      <dt>Component ID</dt>
                      <dd>{c.id}</dd>
                      <dt>Descriptor digest</dt>
                      <dd>{c.digest}</dd>
                    </dl>
                    <div className="actions">
                      {['owner', 'admin'].includes(workspace.role) && (
                        <button onClick={() => setSelected(c)}>
                          {c.approved ? 'Revoke trust' : 'Approve component'}
                        </button>
                      )}
                      {sdk && <ExportPlugin path={path} component={c} />}
                    </div>
                  </section>
                )
              })}
            </div>
          ) : (
            <p>
              No components registered.{' '}
              {workspace.role !== 'viewer'
                ? 'Register a bundled triage build or import a plugin manifest to get started.'
                : 'An editor can register or import a component.'}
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
      {importing && (
        <ImportPlugin
          path={path}
          close={() => setImporting(false)}
          done={() => {
            setImporting(false)
            refresh('Plugin manifest imported. Review its trust status in the registry.')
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
        {readManifest(component.manifest)?.kind === 'tool'
          ? 'This changes the workspace trust record. SDK tools remain available only through the SDK or local tools.'
          : component.approved
            ? 'Revocation blocks new runs, approvals and future triage calls. Calls already admitted may finish.'
            : isSdk(component)
              ? 'Approval makes this agent eligible for publication. Execution requires its operator-installed worker.'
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
