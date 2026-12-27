import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink, useLocation, useMatch, useNavigate } from 'react-router'
import { type Workspace, type Project, useRead } from './control'
import { CreateDialog, Dialog, Header, Resource } from './ui'
import { Components } from './components'

const Workflows = lazy(() => import('./workflows'))
const Runs = lazy(() => import('./runs'))
const GatewayRegistry = lazy(() => import('./gateway-registry'))
const IntelligenceView = lazy(() => import('./intelligence'))
const AgentsView = lazy(() => import('./agents'))
const MembersView = lazy(() => import('./members'))
const StepTypesView = lazy(() => import('./step-types'))

export function Studio({ actor, logout }: { actor: string; logout: () => void }) {
  const spaces = useRead<Workspace[]>('/workspaces')
  const match = useMatch('/workspaces/:workspace/*')
  const workspace = spaces.data?.find((w) => w.id === match?.params.workspace)
  const [creating, setCreating] = useState(false)
  const [menu, setMenu] = useState(false)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const base = workspace ? `/workspaces/${workspace.id}` : ''
  const project = useMatch('/workspaces/:workspace/projects/:project/*')?.params.project
  const projectBase = project ? `${base}/projects/${project}` : base
  useEffect(() => {
    setMenu(false)
    window.scrollTo(0, 0)
  }, [pathname])
  const nav = (
    <>
      <Link className="brand" to="/">
        Torveth
      </Link>
      {workspace && (
        <>
          <Link className="overline" to="/">
            {workspace.name}
          </Link>
          <nav aria-label="Workspace">
            <NavLink to={`${base}/projects`} end>
              Projects
            </NavLink>
            <NavLink to={`${projectBase}/workflows`}>Workflows</NavLink>
            <NavLink to={`${base}/components`}>Components</NavLink>
            <NavLink to={`${base}/environments`}>Environments</NavLink>
            <NavLink to={`${base}/runners`}>Runners</NavLink>
            <NavLink to={`${base}/intelligence`}>Intelligence</NavLink>
            <NavLink to={`${base}/agents`}>Agents</NavLink>
            {['owner', 'admin'].includes(workspace.role) && <NavLink to={`${base}/members`}>Members</NavLink>}
            {workspace.role === 'admin' && <NavLink to={`${base}/step-types`}>Step types</NavLink>}
            <NavLink to={`${projectBase}/runs`}>Runs</NavLink>
          </nav>
        </>
      )}
      <footer className="stack">
        <small title={actor}>
          {workspace?.role ?? 'Principal'} / {actor.slice(0, 8)}
        </small>
        {workspace && <Link to="/">Switch workspace</Link>}
        <button
          onClick={() => {
            if (confirm('Sign out and discard any unsaved changes?')) logout()
          }}
        >
          Sign out
        </button>
      </footer>
    </>
  )
  return (
    <div className="shell">
      <aside className="rail">{nav}</aside>
      <div className="compact">
        <Link className="brand" to="/">
          Torveth
        </Link>
        <button onClick={() => setMenu(true)}>Menu</button>
      </div>
      {menu && (
        <Dialog title="Navigation" variant="menu" close={() => setMenu(false)}>
          <div
            className="rail"
            onClick={(e) => {
              if ((e.target as HTMLElement).closest('a')) setMenu(false)
            }}
          >
            {nav}
          </div>
          <button onClick={() => setMenu(false)}>Close</button>
        </Dialog>
      )}
      <main>
        <Resource query={spaces} name="workspaces">
          {(items) =>
            workspace ? (
              <WorkspaceView key={workspace.id} workspace={workspace} base={base} actor={actor} />
            ) : (
              <>
                <Header path="Studio" title="Workspaces">
                  <p>Select a workspace to manage QA projects and runs.</p>
                  <button className="primary" onClick={() => setCreating(true)}>
                    New workspace
                  </button>
                </Header>
                {match && <p role="alert">Workspace unavailable. Check your membership.</p>}
                {!items.length && <p>No workspaces yet. Create one to get started.</p>}
                <div className="cards">
                  {items.map((w) => (
                    <Link className="card" key={w.id} to={`/workspaces/${w.id}/projects`}>
                      <span className="overline">{w.role}</span>
                      <strong>{w.name}</strong>
                      <small>{w.id}</small>
                    </Link>
                  ))}
                </div>
                {creating && (
                  <CreateDialog
                    kind="workspace"
                    path="/workspaces"
                    close={() => setCreating(false)}
                    created={async (id) => {
                      setCreating(false)
                      await spaces.refetch()
                      navigate(`/workspaces/${id}/projects`)
                    }}
                  />
                )}
              </>
            )
          }
        </Resource>
      </main>
    </div>
  )
}

function WorkspaceView({
  workspace,
  base,
  actor,
}: {
  workspace: Workspace
  base: string
  actor: string
}) {
  const { pathname } = useLocation()
  if (pathname === `${base}/components`) return <Components workspace={workspace} base={base} />
  if (pathname === `${base}/agents`)
    return (
      <Suspense fallback={<p role="status">Loading agents…</p>}>
        <AgentsView key={workspace.id} workspace={workspace} base={base} />
      </Suspense>
    )
  if (pathname === `${base}/step-types`)
    return (
      <Suspense fallback={<p role="status">Loading step types…</p>}>
        <StepTypesView key={workspace.id} workspace={workspace} base={base} />
      </Suspense>
    )
  if (pathname === `${base}/members`)
    return (
      <Suspense fallback={<p role="status">Loading members…</p>}>
        <MembersView key={workspace.id} workspace={workspace} base={base} actor={actor} />
      </Suspense>
    )
  if (pathname === `${base}/intelligence`)
    return (
      <Suspense fallback={<p role="status">Loading intelligence…</p>}>
        <IntelligenceView key={workspace.id} workspace={workspace} base={base} />
      </Suspense>
    )
  for (const kind of ['environments', 'runners'] as const) {
    if (pathname === `${base}/${kind}`)
      return (
        <Suspense fallback={<p role="status">Loading {kind}…</p>}>
          <GatewayRegistry key={kind} base={base} workspace={workspace} kind={kind} />
        </Suspense>
      )
  }
  return <Projects workspace={workspace} base={base} />
}

function Projects({ workspace, base }: { workspace: Workspace; base: string }) {
  const projects = useRead<Project[]>(`${base}/projects`)
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState(false)
  const editable = ['owner', 'editor', 'admin'].includes(workspace.role)
  const { pathname } = useLocation()
  const target = pathname === `${base}/runs` ? 'runs' : 'workflows'
  const selecting = pathname === `${base}/${target}`
  const projectId = useMatch('/workspaces/:workspace/projects/:project/*')?.params.project
  const draftId = useMatch('/workspaces/:workspace/projects/:project/workflows/:draft')?.params.draft
  const runsMatch = useMatch('/workspaces/:workspace/projects/:project/runs/*')
  const runId = useMatch('/workspaces/:workspace/projects/:project/runs/:run')?.params.run
  function content(items: Project[]): ReactNode {
    if (projectId) {
      const project = items.find((p) => p.id === projectId)
      if (!project)
        return (
          <p role="alert">
            Project unavailable. <Link to={`${base}/projects`}>Return to projects</Link>
          </p>
        )
      const scope = { workspace, project, editable, base: `${base}/projects/${project.id}` }
      return (
        <Suspense fallback={<p role="status">Loading workflow studio…</p>}>
          {runsMatch ? (
            <Runs key={project.id} scope={scope} id={runId} />
          ) : (
            <Workflows key={project.id} scope={scope} draftId={draftId} />
          )}
        </Suspense>
      )
    }
    return (
      <>
        <Header path={workspace.name} title={selecting ? `Select a project for ${target}` : 'Projects'}>
          <p>Choose a project to review its workflows and recent runs.</p>
          <div className="actions">
            {editable && (
              <button className="primary" onClick={() => setCreating(true)}>
                New project
              </button>
            )}
            <button onClick={() => projects.refetch()} disabled={projects.isFetching}>
              Refresh
            </button>
          </div>
        </Header>
        {created && <p role="status">Project created.</p>}
        {!items.length && (
          <p>
            No projects yet.{' '}
            {editable ? 'Create a project to add workflows.' : 'An editor can create the first project.'}
          </p>
        )}
        <div className="cards">
          {items.map((p) => (
            <Link className="card" key={p.id} to={`${base}/projects/${p.id}/${target}`}>
              <span className="overline">QA project</span>
              <strong>{p.name}</strong>
              <span>{p.description || `Open ${target}`}</span>
            </Link>
          ))}
        </div>
        {creating && (
          <CreateDialog
            kind="project"
            path={`${base}/projects`}
            close={() => setCreating(false)}
            created={() => {
              setCreating(false)
              setCreated(true)
              projects.refetch()
            }}
          />
        )}
      </>
    )
  }
  return (
    <Resource query={projects} name="projects">
      {content}
    </Resource>
  )
}
