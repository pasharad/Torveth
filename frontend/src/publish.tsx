import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { type Component, type Identified, type Scope, useRead, useWrite } from './control'
import { publishIssue, validate, type Graph } from './graph'
import { Dialog, ErrorNotice, Resource } from './ui'
import { configFields, compileConfig, type ConfigInput } from './agent-config'
import { AgentConfigFields } from './agent-config-fields'
import { publishChoices } from './plugin'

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
  const [inputs, setInputs] = useState<Map<string, ConfigInput>>(() => new Map())
  const [checked, setChecked] = useState(false)
  const form = useRef<HTMLFormElement>(null)
  const choices = publishChoices(components.data ?? [], graph)
  const selected = choices.find((c) => c.component.id === component)
  const values = inputs.get(component) ?? {}
  const fields = selected?.manifest ? configFields(selected.manifest.config_schema) : []
  const config = fields ? compileConfig(fields, values) : undefined
  const issues = validate(graph)
  const rule = publishIssue(graph)
  const publish = useWrite(
    async (api) => {
      await api(`${scope.base}/workflows/validate`, graph)
      return api<Identified>(`${scope.base}/workflows/${draftId}/publish`, {
        revision,
        component,
        ...(selected?.manifest && { config: config?.config ?? {} }),
      })
    },
    (r) => published(r.id),
  )
  return (
    <Dialog title="Publish workflow" close={close} busy={publish.isPending}>
      <p>Control will validate saved revision {revision} and pin it to the selected approved component.</p>
      {rule && (
        <p className="notice error" role="alert">
          {rule}
        </p>
      )}
      {issues.length > 0 && (
        <p className="notice error" role="alert">
          The draft has {issues.length} validation {issues.length === 1 ? 'issue' : 'issues'}. Close this
          dialog and select Validate to locate them.
        </p>
      )}
      <form
        className="stack"
        noValidate
        ref={form}
        onSubmit={(e) => {
          e.preventDefault()
          if (!selected || !config || issues.length || rule || publish.isPending || components.isError) return
          if (config.errors.size || config.tooLarge) {
            setChecked(true)
            requestAnimationFrame(() =>
              form.current
                ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-config-summary-error]')
                ?.focus(),
            )
            return
          }
          publish.mutate(undefined, { onError: invalid })
        }}
      >
        <Resource query={components} name="approved components">
          {() =>
            choices.length ? (
              <label>
                Approved component
                <select
                  value={component}
                  disabled={publish.isPending}
                  onChange={(e) => {
                    setComponent(e.target.value)
                    setChecked(false)
                    publish.reset()
                  }}
                >
                  <option value="">Select a component</option>
                  {choices.map(({ component: c, manifest }) => (
                    <option key={c.id} value={c.id}>
                      {c.framework} / {manifest?.name ?? c.component} {c.version} / {c.id}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>
                No approved component is available for this graph. Check the graph nodes and{' '}
                <Link to={`${workspace}/components`}>component registry</Link>.
              </p>
            )
          }
        </Resource>
        {components.isRefetchError && (
          <button type="button" onClick={() => components.refetch()} disabled={components.isFetching}>
            Retry approved components
          </button>
        )}
        {selected?.manifest &&
          (fields && config ? (
            <AgentConfigFields
              fields={fields}
              values={values}
              change={(key, value) => {
                setInputs((previous) =>
                  new Map(previous).set(component, { ...previous.get(component), [key]: value }),
                )
              }}
              errors={checked ? config.errors : new Map()}
              busy={publish.isPending}
            />
          ) : (
            <p className="notice error" role="alert">
              Studio cannot edit this agent’s configuration schema. Select a compatible agent.
            </p>
          ))}
        {checked && !!config?.errors.size && (
          <p role="alert" className="notice error">
            Check the agent configuration fields before publishing.
          </p>
        )}
        {checked && config?.tooLarge && (
          <p role="alert" tabIndex={-1} data-config-summary-error className="notice error">
            Configuration exceeds 4 KiB. Shorten or omit values before publishing.
          </p>
        )}
        <ErrorNotice error={publish.error}>
          Could not confirm publication. Refresh the workflow list and component trust before retrying.
        </ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={publish.isPending}>
            Cancel
          </button>
          <button
            className="primary"
            disabled={
              !selected || !config || publish.isPending || components.isError || issues.length > 0 || !!rule
            }
          >
            {publish.isPending ? 'Publishing…' : 'Publish revision'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
