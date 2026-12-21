import { useState } from 'react'
import { Link } from 'react-router'
import { type Component, type Identified, type Scope, useRead, useWrite } from './control'
import { validate, type Graph } from './graph'
import { Dialog, ErrorNotice, Resource } from './ui'

export function Publish({
  scope,
  draftId,
  graph,
  revision,
  close,
  published,
  invalid,
}: {
  scope: Scope
  draftId: string
  graph: Graph
  revision: number
  close: () => void
  published: (id: string) => void
  invalid: (error: unknown) => void
}) {
  const workspace = `/workspaces/${scope.workspace.id}`
  const components = useRead<Component[]>(`${workspace}/components`)
  const [component, setComponent] = useState('')
  const choices =
    components.data?.filter(
      (c) => c.approved && graph.nodes.some((n) => n.component === `${c.component}@${c.version}`),
    ) ?? []
  const selected = choices.some((c) => c.id === component)
  const issues = validate(graph)
  const publish = useWrite(
    async (api) => {
      await api(`${scope.base}/workflows/validate`, graph)
      return api<Identified>(`${scope.base}/workflows/${draftId}/publish`, { revision, component })
    },
    (r) => published(r.id),
  )
  return (
    <Dialog title="Publish workflow" close={close} busy={publish.isPending}>
      <p>
        Control will validate saved revision {revision} and pin it to the selected approved triage component.
      </p>
      {issues.length > 0 && (
        <p className="notice error" role="alert">
          The draft has {issues.length} validation {issues.length === 1 ? 'issue' : 'issues'}. Close this
          dialog and select Validate to locate them.
        </p>
      )}
      <Resource query={components} name="approved components">
        {() =>
          choices.length ? (
            <label>
              Approved component
              <select
                value={component}
                disabled={publish.isPending}
                onChange={(e) => setComponent(e.target.value)}
              >
                <option value="">Select a component</option>
                {choices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.framework} / {c.component} {c.version} / {c.id}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p>
              No approved component matches a node in this graph. Check the triage node and{' '}
              <Link to={`${workspace}/components`}>component registry</Link>.
            </p>
          )
        }
      </Resource>
      <ErrorNotice error={publish.error}>
        Could not confirm publication. Refresh the workflow list and component trust before retrying.
      </ErrorNotice>
      <div className="actions between">
        <button onClick={close} disabled={publish.isPending}>
          Cancel
        </button>
        <button
          className="primary"
          onClick={() => publish.mutate(undefined, { onError: invalid })}
          disabled={!selected || publish.isPending || issues.length > 0}
        >
          {publish.isPending ? 'Publishing…' : 'Publish revision'}
        </button>
      </div>
    </Dialog>
  )
}
