import { useEffect, useRef, useState } from 'react'
import { Link, useBlocker, useNavigate } from 'react-router'
import { ControlError, type Identified, type Scope, useRead, useWrite, validName } from './control'
import { Badge, CreateDialog, Dialog, ErrorNotice, Header, Resource } from './ui'
import {
  parseGraph,
  moveNode,
  validate,
  type Draft,
  type Graph,
  type Issue,
  type Step,
  type Version,
  type WorkflowTemplate,
} from './graph'
import { WorkflowCanvas } from './workflow-canvas'
import { NodeInspector } from './node-inspector'
import { Publish } from './publish'
import { AgentConfigSummary } from './agent-config-summary'
import { StepCatalogGate } from './step-catalog'

export default function Workflows({ scope, draftId }: { scope: Scope; draftId?: string }) {
  return (
    <StepCatalogGate workspaceBase={`/workspaces/${scope.workspace.id}`}>
      <WorkflowsContent scope={scope} draftId={draftId} />
    </StepCatalogGate>
  )
}

function WorkflowsContent({ scope, draftId }: { scope: Scope; draftId?: string }) {
  const path = `${scope.base}/workflows`
  const templatesPath = `/workspaces/${scope.workspace.id}/workflow-templates`
  const drafts = useRead<Draft[]>(path)
  const versions = useRead<Version[]>(`${scope.base}/versions`)
  const templates = useRead<WorkflowTemplate[]>(templatesPath)
  const [creating, setCreating] = useState(false)
  const [managing, setManaging] = useState(false)
  const navigate = useNavigate()
  const verified = drafts.data?.find((d) => d.id === draftId)
  if (draftId)
    return (
      <Resource query={drafts} name="workflow drafts">
        {() => {
          if (!verified)
            return (
              <p role="alert">
                Workflow unavailable. <Link to={path}>Return to workflows</Link>
              </p>
            )
          const graph = parseGraph(verified.graph)
          if (!graph)
            return (
              <>
                <Header path={<Link to={path}>Workflows</Link>} title={verified.name} />
                <p role="alert">Studio cannot edit this graph format. Its saved contents are unchanged.</p>
              </>
            )
          return (
            <Builder
              key={draftId}
              scope={scope}
              draft={verified}
              initial={graph}
              revisions={versions.data}
              versionsError={versions.error}
              loadingVersions={versions.isFetching}
              refreshVersions={() => versions.refetch()}
              templatesPath={templatesPath}
              onTemplateSaved={() => templates.refetch()}
              reload={() =>
                drafts.refetch().then((q) => (q.isSuccess ? q.data.find((d) => d.id === draftId) : undefined))
              }
            />
          )
        }}
      </Resource>
    )
  return (
    <>
      <Header path={scope.project.name} title="Workflows">
        <p>Compose QA steps, publish a version and choose where it runs.</p>
        <div className="actions">
          {scope.editable && (
            <button className="primary" onClick={() => setCreating(true)} disabled={templates.isPending}>
              New workflow
            </button>
          )}
          <button onClick={() => setManaging(true)} disabled={templates.isPending}>
            Templates
          </button>
          <button
            onClick={() => {
              drafts.refetch()
              versions.refetch()
              templates.refetch()
            }}
            disabled={drafts.isFetching}
          >
            Refresh
          </button>
        </div>
      </Header>
      <ErrorNotice error={versions.error}>Could not load published versions.</ErrorNotice>
      <ErrorNotice error={templates.error}>Could not load workflow templates.</ErrorNotice>
      <Resource query={drafts} name="workflow drafts">
        {(items) =>
          items.length ? (
            <div className="cards workflows">
              {items.map((d) => {
                const published = versions.data?.filter((v) => v.draft === d.id).at(-1)
                return (
                  <Link className="card" key={d.id} to={`${path}/${d.id}`}>
                    <span className="overline">
                      {published ? 'Published' : 'Draft'} / Revision {d.revision}
                    </span>
                    <strong>{d.name}</strong>
                    <span>
                      {published ? `Published revision ${published.revision}` : 'Open workflow builder'}
                    </span>
                  </Link>
                )
              })}
            </div>
          ) : (
            <p>
              No workflows yet.{' '}
              {scope.editable
                ? 'Create a workflow from a template or a blank canvas.'
                : 'An editor can create the first workflow.'}
            </p>
          )
        }
      </Resource>
      {creating && (
        <CreateDialog
          kind="workflow"
          path={path}
          templates={templates.data ?? []}
          close={() => setCreating(false)}
          created={async (id) => {
            setCreating(false)
            await drafts.refetch()
            navigate(`${path}/${id}`)
          }}
        />
      )}
      {managing && (
        <TemplatesDialog
          templatesPath={templatesPath}
          templates={templates.data ?? []}
          editable={scope.editable}
          changed={() => templates.refetch()}
          close={() => setManaging(false)}
        />
      )}
    </>
  )
}

function TemplatesDialog({
  templatesPath,
  templates,
  editable,
  changed,
  close,
}: {
  templatesPath: string
  templates: WorkflowTemplate[]
  editable: boolean
  changed: () => void
  close: () => void
}) {
  const [editing, setEditing] = useState<string | undefined>()
  const [confirming, setConfirming] = useState<string | undefined>()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const rename = useWrite(
    (api) =>
      api<Identified>(`${templatesPath}/${editing}`, { name: name.trim(), description: description.trim() }, 'PUT'),
    () => {
      setEditing(undefined)
      changed()
    },
  )
  const remove = useWrite(
    (api) => api<{ deleted: boolean }>(`${templatesPath}/${confirming}`, undefined, 'DELETE'),
    () => {
      setConfirming(undefined)
      changed()
    },
  )
  const busy = rename.isPending || remove.isPending
  return (
    <Dialog title="Workflow templates" close={close} busy={busy}>
      <p>Templates appear in the starter workflow list when creating a workflow.</p>
      <ul className="stack templates-list">
        {templates.map((t) => (
          <li key={t.id} className="stack">
            <div className="actions between">
              <span>
                <strong>{t.name}</strong> {t.builtin && <Badge value={{ label: 'Built-in' }} />}
              </span>
              {editable && !t.builtin && !busy && (
                <span className="actions">
                  <button
                    onClick={() => {
                      setConfirming(undefined)
                      rename.reset()
                      setEditing(t.id)
                      setName(t.name)
                      setDescription(t.description)
                    }}
                  >
                    Rename
                  </button>
                  <button
                    onClick={() => {
                      setEditing(undefined)
                      remove.reset()
                      setConfirming(t.id)
                    }}
                  >
                    Delete
                  </button>
                </span>
              )}
            </div>
            {editing === t.id ? (
              <form
                className="stack"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault()
                  if (!validName(name)) return
                  rename.mutate()
                }}
              >
                <label>
                  Template name *
                  <input
                    value={name}
                    maxLength={128}
                    required
                    readOnly={busy}
                    onChange={(e) => setName(e.target.value)}
                  />
                </label>
                <label>
                  Description (optional)
                  <textarea
                    value={description}
                    maxLength={500}
                    readOnly={busy}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </label>
                <ErrorNotice error={rename.error}>Could not save the template.</ErrorNotice>
                <div className="actions between">
                  <button type="button" onClick={() => setEditing(undefined)} disabled={busy}>
                    Cancel
                  </button>
                  <button className="primary" disabled={busy || !validName(name)}>
                    {rename.isPending ? 'Saving template…' : 'Save template'}
                  </button>
                </div>
              </form>
            ) : confirming === t.id ? (
              <div className="stack">
                <p>Delete template “{t.name}”? Workflows already created from it are not affected.</p>
                <ErrorNotice error={remove.error}>Could not delete the template.</ErrorNotice>
                <div className="actions between">
                  <button type="button" onClick={() => setConfirming(undefined)} disabled={busy}>
                    Cancel
                  </button>
                  <button className="primary" onClick={() => remove.mutate()} disabled={busy}>
                    {remove.isPending ? 'Deleting template…' : 'Delete template'}
                  </button>
                </div>
              </div>
            ) : (
              t.description && <small>{t.description}</small>
            )}
          </li>
        ))}
      </ul>
      <div className="actions between">
        <button type="button" onClick={close} disabled={busy}>
          Close
        </button>
      </div>
    </Dialog>
  )
}

function Builder({
  scope,
  draft,
  initial,
  revisions,
  versionsError,
  loadingVersions,
  refreshVersions,
  templatesPath,
  onTemplateSaved,
  reload,
}: {
  scope: Scope
  draft: Draft
  initial: Graph
  revisions?: Version[]
  versionsError: Error | null
  loadingVersions: boolean
  refreshVersions: () => void
  templatesPath: string
  onTemplateSaved: () => void
  reload: () => Promise<Draft | undefined>
}) {
  const path = `${scope.base}/workflows`
  const [saved, setSaved] = useState({ name: draft.name, graph: initial, revision: draft.revision })
  const [name, setName] = useState(saved.name)
  const [graph, setGraph] = useState(initial)
  const [selection, setSelection] = useState<string | undefined>()
  const [issues, setIssues] = useState<Issue[]>([])
  const [note, setNote] = useState('')
  const [showPublish, setShowPublish] = useState(false)
  const [showTemplate, setShowTemplate] = useState(false)
  const [loading, setLoading] = useState(false)
  const returnTo = useRef<HTMLElement | null>(null)
  const issueBox = useRef<HTMLDivElement>(null)
  const nameField = useRef<HTMLInputElement>(null)
  const matches = revisions?.filter((v) => v.draft === draft.id) ?? []
  const latest = matches.at(-1)
  const dirty = graph !== saved.graph || name !== saved.name
  const blocker = useBlocker(dirty)
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  const update = useWrite(
    (api) =>
      api<Identified & { revision: number }>(
        `${path}/${draft.id}`,
        { name: name.trim(), graph, revision: saved.revision },
        'PUT',
      ),
    (r) => {
      setSaved({ name: name.trim(), graph, revision: r.revision })
      setName(name.trim())
      setNote(`Draft revision ${r.revision} saved.`)
    },
  )
  const validation = useWrite(
    (api) => api(`${path}/validate`, graph),
    () => setNote('Control validated this graph.'),
  )
  function inspect(id: string) {
    returnTo.current = document.activeElement as HTMLElement
    setSelection(id)
  }
  function closeInspect() {
    setSelection(undefined)
    requestAnimationFrame(() => {
      if (returnTo.current?.isConnected) returnTo.current.focus()
      else issueBox.current?.focus()
    })
  }
  function focusNode(id?: string) {
    if (id && graph.nodes.some((n) => n.id === id)) {
      const button = document.getElementById(`graph-node-${id}`)
      button?.focus()
      inspect(id)
    } else requestAnimationFrame(() => issueBox.current?.focus())
  }
  async function check() {
    setNote('')
    validation.reset()
    const local = validate(graph)
    setIssues(local)
    if (local.length) {
      focusNode(local[0].node)
      return
    }
    try {
      await validation.mutateAsync()
    } catch (error) {
      focusNode(error instanceof ControlError ? error.node : undefined)
    }
  }
  function change(next: Graph) {
    setGraph(next)
    setIssues([])
    validation.reset()
    setNote('')
  }
  const busy = update.isPending || validation.isPending || loading
  const selected = graph.nodes.find((n) => n.id === selection)
  function apply(step: Step) {
    change({
      ...graph,
      nodes: selected ? graph.nodes.map((n) => (n.id === selected.id ? step : n)) : [...graph.nodes, step],
      edges: !selected
        ? graph.edges
        : selected.component !== step.component
          ? graph.edges.filter((e) => e.from !== selected.id && e.to !== selected.id)
          : graph.edges.map((e) => ({
              ...e,
              from: e.from === selected.id ? step.id : e.from,
              to: e.to === selected.id ? step.id : e.to,
            })),
    })
    closeInspect()
    setNote('Node applied to draft. Save draft to keep the change.')
  }
  return (
    <div className={`builder ${selection !== undefined ? 'with-inspector' : ''}`}>
      <div className="stack">
        <Header
          path={
            <>
              <Link to={path}>Workflows</Link> / {scope.project.name}
            </>
          }
          title={saved.name}
        >
          <p>
            Draft revision {saved.revision}
            {dirty ? ' / Unsaved changes' : ''}.{' '}
            {latest
              ? `Published revision ${latest.revision} is available for runs.`
              : 'Publish a saved, valid draft to start runs.'}
          </p>
          <div className="actions">
            {scope.editable && (
              <>
                <button
                  onClick={() => {
                    if (!validName(name)) {
                      nameField.current?.focus()
                      setNote('Enter a workflow name of at most 128 UTF-8 bytes.')
                      return
                    }
                    update.mutate()
                  }}
                  disabled={!dirty || busy}
                >
                  {update.isPending ? 'Saving draft…' : 'Save draft'}
                </button>
                <button onClick={check} disabled={busy}>
                  {validation.isPending ? 'Validating…' : 'Validate'}
                </button>
                <button onClick={() => setShowTemplate(true)} disabled={busy}>
                  Save as template
                </button>
                <button
                  className="primary"
                  onClick={() => setShowPublish(true)}
                  disabled={
                    dirty ||
                    busy ||
                    !revisions ||
                    !!versionsError ||
                    matches.some((v) => v.revision === saved.revision)
                  }
                >
                  Publish
                </button>
              </>
            )}
            {latest && (
              <Link className="button" to={`${scope.base}/runs?version=${latest.id}`}>
                {scope.editable ? 'Run published version' : 'View runs'}
              </Link>
            )}
          </div>
        </Header>
        {note && (
          <p role="status" className="notice">
            {note}
          </p>
        )}
        <ErrorNotice error={update.error}>
          Could not confirm draft save. Your edits are still here.
        </ErrorNotice>
        {update.error && (
          <div>
            <button
              disabled={busy}
              onClick={async () => {
                if (!confirm('Reload the saved draft and discard local edits?')) return
                setLoading(true)
                try {
                  const fresh = await reload(),
                    next = fresh && parseGraph(fresh.graph)
                  if (!fresh || !next) {
                    setNote('Could not reload this draft. Your edits are still here.')
                    return
                  }
                  update.reset()
                  setSaved({ name: fresh.name, graph: next, revision: fresh.revision })
                  setName(fresh.name)
                  change(next)
                  setNote('Saved draft reloaded.')
                } finally {
                  setLoading(false)
                }
              }}
            >
              {loading ? 'Reloading…' : 'Reload saved draft'}
            </button>
          </div>
        )}
        <div tabIndex={-1} ref={issueBox}>
          <ErrorNotice error={validation.error}>Control could not validate this graph.</ErrorNotice>
          {!!issues.length && (
            <div className="notice error">
              <strong role="alert">
                Draft has {issues.length} {issues.length === 1 ? 'issue' : 'issues'}
              </strong>
              <ul>
                {issues.map((issue, i) => (
                  <li key={i}>
                    {issue.node ? (
                      <button onClick={() => focusNode(issue.node)}>{issue.message}</button>
                    ) : (
                      issue.message
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        {scope.editable && (
          <div className="actions between graph-controls">
            <label>
              Workflow name
              <input
                ref={nameField}
                value={name}
                maxLength={128}
                readOnly={busy}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button disabled={graph.nodes.length >= 128 || busy} onClick={() => inspect('')}>
              Add node
            </button>
          </div>
        )}
        <WorkflowCanvas
          graph={graph}
          editable={scope.editable && !busy}
          selected={selection}
          invalid={[
            ...issues.flatMap((i) => (i.node ? [i.node] : [])),
            ...(validation.error instanceof ControlError && validation.error.node
              ? [validation.error.node]
              : []),
          ]}
          inspect={inspect}
          change={(edges) => change({ ...graph, edges })}
          move={(id, position) =>
            change({ ...graph, nodes: graph.nodes.map((n) => (n.id === id ? moveNode(n, position) : n)) })
          }
        />
        {!!matches.length && (
          <section className="panel stack" aria-label="Published versions">
            <h3>Published versions</h3>
            <p>Each version keeps the selected component and configuration from publication.</p>
            {[...matches].reverse().map((version) => (
              <details key={version.id}>
                <summary>Published revision {version.revision}</summary>
                <div className="stack">
                  <dl className="facts plugin-facts">
                    <div>
                      <dt>Version ID</dt>
                      <dd>{version.id}</dd>
                    </div>
                    <div>
                      <dt>Component ID</dt>
                      <dd>{version.component}</dd>
                    </div>
                  </dl>
                  <h3>Saved agent configuration</h3>
                  <AgentConfigSummary config={version.config} />
                </div>
              </details>
            ))}
          </section>
        )}
      </div>
      {selection !== undefined && (
        <NodeInspector
          key={selection}
          graph={graph}
          node={selected}
          editable={scope.editable && !busy}
          agentsBase={scope.base.split('/projects/')[0]}
          onClose={closeInspect}
          apply={apply}
          connect={(edges) => change({ ...graph, edges })}
          remove={() => {
            change({
              ...graph,
              nodes: graph.nodes.filter((n) => n.id !== selection),
              edges: graph.edges.filter((e) => e.from !== selection && e.to !== selection),
            })
            closeInspect()
          }}
        />
      )}
      {versionsError && (
        <div className="stack">
          <ErrorNotice error={versionsError}>Could not refresh published versions.</ErrorNotice>
          <div>
            <button disabled={loadingVersions} onClick={refreshVersions}>
              Retry published versions
            </button>
          </div>
        </div>
      )}
      {showPublish && (
        <Publish
          scope={scope}
          draftId={draft.id}
          graph={graph}
          revision={saved.revision}
          close={() => setShowPublish(false)}
          published={(id) => {
            setShowPublish(false)
            refreshVersions()
            setNote(`Published revision ${saved.revision} as ${id}.`)
          }}
          invalid={(error) => {
            if (error instanceof ControlError && error.node) {
              setShowPublish(false)
              setIssues([{ node: error.node, message: error.message }])
              requestAnimationFrame(() => focusNode(error.node))
            }
          }}
        />
      )}
      {showTemplate && (
        <SaveTemplateDialog
          templatesPath={templatesPath}
          graph={graph}
          close={() => setShowTemplate(false)}
          saved={(name) => {
            setShowTemplate(false)
            onTemplateSaved()
            setNote(`Saved template “${name}”.`)
          }}
        />
      )}
      {blocker.state === 'blocked' && (
        <Dialog title="Discard unsaved changes?" close={blocker.reset}>
          <p>Save the draft before leaving to keep your changes.</p>
          <div className="actions between">
            <button onClick={blocker.reset}>Keep editing</button>
            <button className="primary" onClick={blocker.proceed}>
              Discard changes
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

function SaveTemplateDialog({
  templatesPath,
  graph,
  close,
  saved,
}: {
  templatesPath: string
  graph: Graph
  close: () => void
  saved: (name: string) => void
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const save = useWrite(
    (api) =>
      api<Identified>(templatesPath, {
        name: name.trim(),
        description: description.trim(),
        graph,
      }),
    () => saved(name.trim()),
  )
  return (
    <Dialog title="Save as template" close={close} busy={save.isPending}>
      <p>Save this draft as a workflow template for this workspace.</p>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          if (!validName(name)) {
            input.current?.focus()
            return
          }
          if (!save.isPending) save.mutate()
        }}
      >
        <label>
          Template name *
          <input
            ref={input}
            value={name}
            required
            maxLength={128}
            readOnly={save.isPending}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Description (optional)
          <textarea
            value={description}
            maxLength={500}
            readOnly={save.isPending}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <ErrorNotice error={save.error}>Could not save the template.</ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={save.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={save.isPending || !validName(name)}>
            {save.isPending ? 'Saving template…' : 'Save template'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
