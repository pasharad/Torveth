import { useState } from 'react'
import { type Request, type Workspace, useRead, useWrite, validName } from './control'
import type { ModelProfile } from './gateway'
import { Badge, Dialog, ErrorNotice, Header, Resource } from './ui'
import { useStepCatalog } from './step-catalog'
import './intelligence.css'

export type AgentVersion = {
  id: string
  version: number
  instructions: string
  model_profile: string
  model_profile_name?: string
  provider_name?: string
  tools: string[]
  output_schema: Record<string, unknown>
  digest: string
  created_at: string
}
export type Agent = {
  id: string
  name: string
  step_type: string
  builtin: boolean
  versions: AgentVersion[]
}

export const AGENT_STEP_TYPES: { value: string; label: string }[] = [
  { value: 'knowledge-retrieval', label: 'Knowledge retrieval' },
  { value: 'test-plan-creator', label: 'Test Plan Creator' },
  { value: 'test-case-creator', label: 'Test Case Creator' },
  { value: 'test-executor', label: 'Test Executor' },
  { value: 'failure-analyzer', label: 'Failure Analyzer' },
  { value: 'report-writer', label: 'Report Writer' },
]
export const AGENT_TOOLS = ['knowledge.query', 'model.complete', 'evidence.read']
type StepTypeOption = { value: string; label: string }
const builtinStepValues = new Set(AGENT_STEP_TYPES.map((s) => s.value))
const labelOf = (options: StepTypeOption[], value: string) =>
  options.find((s) => s.value === value)?.label ?? value

export default function AgentsView({ base, workspace }: { base: string; workspace: Workspace }) {
  const editor = ['owner', 'editor', 'admin'].includes(workspace.role)
  const agents = useRead<Agent[]>(`${base}/agents`)
  const catalog = useStepCatalog(base)
  const customTypes: StepTypeOption[] = []
  for (const step of catalog.data?.steps ?? []) {
    if (!step.agent_capable || builtinStepValues.has(step.step_type)) continue
    if (!customTypes.some((t) => t.value === step.step_type))
      customTypes.push({ value: step.step_type, label: `${step.name} (custom)` })
  }
  const stepTypes: StepTypeOption[] = [...AGENT_STEP_TYPES, ...customTypes]
  const profiles = useRead<ModelProfile[]>(`${base}/model-profiles`)
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<Agent>()
  const [duplicating, setDuplicating] = useState<Agent>()
  function done(message: string) {
    setNotice(message)
    setCreating(false)
    setEditing(undefined)
    setDuplicating(undefined)
    agents.refetch()
  }
  return (
    <>
      <Header path={workspace.name} title="Agents">
        <p>
          Agents are versioned data — instructions, a default model, and tool grants — never executable code.
          Built-ins can be used as they are, duplicated, or edited (editing creates a new immutable version).
          Workflow nodes select an agent version and may override the model; publishing pins both.
        </p>
        <div className="actions">
          {editor && (
            <button className="primary" onClick={() => setCreating(true)}>
              New agent
            </button>
          )}
          <button onClick={() => agents.refetch()} disabled={agents.isFetching}>
            {agents.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </Header>
      {notice && (
        <p className="notice wrap" role="status">
          {notice}
        </p>
      )}
      <section className="panel stack" aria-label="Workspace agents">
        <Resource query={agents} name="agents">
          {(items) =>
            items.length ? (
              items.map((agent) => {
                const latest = agent.versions[agent.versions.length - 1]
                return (
                  <div className="intel-row stack" key={agent.id} aria-label={agent.name}>
                    <div className="actions between">
                      <strong>{agent.name}</strong>
                      <div className="actions">
                        <Badge value={{ label: labelOf(stepTypes, agent.step_type) }} />
                        {agent.builtin && <Badge value={{ label: 'Built-in', tone: 'success' }} />}
                      </div>
                    </div>
                    <dl className="intel-facts">
                      <div>
                        <dt>Latest version</dt>
                        <dd>v{latest?.version ?? 0} ({agent.versions.length} total)</dd>
                      </div>
                      <div>
                        <dt>Default model</dt>
                        <dd>
                          {latest?.model_profile_name
                            ? `${latest.provider_name ?? ''} / ${latest.model_profile_name}`
                            : 'None — uses the run profile or stays deterministic'}
                        </dd>
                      </div>
                      <div>
                        <dt>Tools</dt>
                        <dd>{latest?.tools?.length ? latest.tools.join(', ') : 'None'}</dd>
                      </div>
                      <div>
                        <dt>Instructions</dt>
                        <dd>{latest ? truncate(latest.instructions, 160) : '—'}</dd>
                      </div>
                    </dl>
                    {editor && (
                      <div className="actions">
                        <button onClick={() => setEditing(agent)}>New version</button>
                        <button onClick={() => setDuplicating(agent)}>Duplicate</button>
                      </div>
                    )}
                  </div>
                )
              })
            ) : (
              <p>No agents yet. Create one to get started.</p>
            )
          }
        </Resource>
      </section>
      {creating && (
        <AgentFormDialog
          title="New agent"
          profiles={profiles.data ?? []}
          stepTypes={stepTypes}
          close={() => setCreating(false)}
          submit={(api, body) => api(`${base}/agents`, body)}
          done={() => done('Agent created at version 1.')}
        />
      )}
      {editing && latestOf(editing) && (
        <AgentFormDialog
          title={`New version of ${editing.name}`}
          profiles={profiles.data ?? []}
          initial={latestOf(editing)}
          stepType={editing.step_type}
          stepTypes={stepTypes}
          close={() => setEditing(undefined)}
          submit={(api, body) => api(`${base}/agents/${editing.id}/versions`, body)}
          done={() => done(`New version created for ${editing.name}. Published workflows keep their pinned version.`)}
        />
      )}
      {duplicating && (
        <DuplicateDialog
          base={base}
          agent={duplicating}
          label={labelOf(stepTypes, duplicating.step_type)}
          close={() => setDuplicating(undefined)}
          done={() => done(`Duplicated ${duplicating.name}.`)}
        />
      )}
    </>
  )
}

const truncate = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const latestOf = (a: Agent) => a.versions[a.versions.length - 1]

type ProfileOption = Pick<ModelProfile, 'id' | 'name' | 'provider' | 'model' | 'enabled'>

function AgentFormDialog({
  title,
  profiles,
  initial,
  stepType,
  stepTypes,
  close,
  submit,
  done,
}: {
  title: string
  profiles: ProfileOption[]
  initial?: AgentVersion
  stepType?: string
  stepTypes: StepTypeOption[]
  close: () => void
  submit: (api: Request, body: Record<string, unknown>) => Promise<unknown>
  done: () => void
}) {
  const creating = !initial
  const [name, setName] = useState('')
  const [step, setStep] = useState(stepType ?? 'test-plan-creator')
  const [instructions, setInstructions] = useState(initial?.instructions ?? '')
  const [profile, setProfile] = useState(initial?.model_profile ?? '')
  const [tools, setTools] = useState<string[]>(initial?.tools ?? [])
  const [invalid, setInvalid] = useState(false)
  const save = useWrite((api) => submit(api, {
    ...(creating ? { name: name.trim(), step_type: step } : {}),
    instructions: instructions.trim(),
    model_profile: profile || null,
    tools,
    output_schema: initial?.output_schema ?? {},
  }), done)
  const toggleTool = (tool: string) =>
    setTools((prev) => (prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool]))
  return (
    <Dialog title={title} close={close} busy={save.isPending}>
      <p>
        {creating
          ? 'Agent instructions are data sent to the model you pin — they never execute code or grant tools beyond the checkboxes below.'
          : 'Saving creates a new immutable version. Already-published workflows keep the version they pinned.'}
      </p>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const ok = validInstructions(instructions) && (!creating || validName(name))
          setInvalid(!ok)
          if (ok && !save.isPending) save.mutate()
        }}
      >
        {creating && (
          <>
            <label>
              Agent name *
              <input
                value={name}
                required
                maxLength={128}
                autoComplete="off"
                readOnly={save.isPending}
                onChange={(e) => setName(e.target.value)}
                aria-invalid={invalid && !validName(name)}
                placeholder="e.g. strict-planner"
              />
            </label>
            <label>
              Step type *
              <select value={step} disabled={save.isPending} onChange={(e) => setStep(e.target.value)}>
                {stepTypes.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <label>
          Instructions *
          <textarea
            value={instructions}
            required
            rows={5}
            maxLength={4000}
            readOnly={save.isPending}
            onChange={(e) => {
              setInstructions(e.target.value)
              setInvalid(false)
            }}
            aria-invalid={invalid && !validInstructions(instructions)}
            placeholder="Tell the model how to do this step. Its output is data; tools still come from the grants below."
          />
        </label>
        <label>
          Default model profile
          <select value={profile} disabled={save.isPending} onChange={(e) => setProfile(e.target.value)}>
            <option value="">None — no model call unless a node or run supplies one</option>
            {profiles.filter((p) => p.enabled).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.provider} / {p.model})
              </option>
            ))}
          </select>
        </label>
        <fieldset className="stack">
          <legend>Tool grants</legend>
          {AGENT_TOOLS.map((tool) => (
            <label key={tool}>
              <input
                type="checkbox"
                checked={tools.includes(tool)}
                disabled={save.isPending}
                onChange={() => toggleTool(tool)}
              />{' '}
              {tool}
            </label>
          ))}
          <small>Required tools for the step must be granted, or runs using this version fail visibly.</small>
        </fieldset>
        {invalid && <p role="alert">A name{creating ? ' and step type' : ''} and instructions (up to 4000 characters) are required.</p>}
        <ErrorNotice error={save.error}>Could not save the agent. Check the list before retrying.</ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={save.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : creating ? 'Create agent' : 'Create new version'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

function DuplicateDialog({
  base,
  agent,
  label,
  close,
  done,
}: {
  base: string
  agent: Agent
  label: string
  close: () => void
  done: () => void
}) {
  const [name, setName] = useState(`${agent.name}-copy`)
  const [invalid, setInvalid] = useState(false)
  const duplicate = useWrite(
    (api) => api(`${base}/agents/${agent.id}/duplicate`, { name: name.trim() }),
    done,
  )
  return (
    <Dialog title={`Duplicate ${agent.name}`} close={close} busy={duplicate.isPending}>
      <p>Copies the latest version ({label}) into a new agent at version 1.</p>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const ok = validName(name)
          setInvalid(!ok)
          if (ok && !duplicate.isPending) duplicate.mutate()
        }}
      >
        <label>
          New agent name *
          <input
            value={name}
            required
            maxLength={128}
            autoComplete="off"
            readOnly={duplicate.isPending}
            onChange={(e) => {
              setName(e.target.value)
              setInvalid(false)
            }}
            aria-invalid={invalid}
          />
        </label>
        {invalid && <p role="alert">Enter a valid name (at most 128 UTF-8 bytes).</p>}
        <ErrorNotice error={duplicate.error}>Could not duplicate. That name may already exist.</ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={duplicate.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={duplicate.isPending}>
            {duplicate.isPending ? 'Duplicating…' : 'Duplicate agent'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}

const validInstructions = (s: string) => {
  const n = [...s.trim()].length
  return n >= 1 && n <= 4000
}
