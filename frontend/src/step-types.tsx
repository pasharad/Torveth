import { useState } from 'react'
import { type Request, type Workspace, useRead, useWrite, validName } from './control'
import { Badge, Dialog, ErrorNotice, Header, Resource } from './ui'
import './members.css'

type StepType = {
  ref: string
  step_type: string
  name: string
  description: string
  inputs: Record<string, string>
  outputs: Record<string, string>
  schema_name: string
  output_schema: Record<string, unknown>
  enabled: boolean
  builtin: boolean
}

const defaultSchema = JSON.stringify(
  {
    type: 'object',
    required: ['summary'],
    properties: { summary: { type: 'string' } },
  },
  null,
  2,
)

function parsePorts(text: string): Record<string, string> | null {
  const out: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const idx = trimmed.indexOf(':')
    if (idx <= 0) return null
    const name = trimmed.slice(0, idx).trim()
    const type = trimmed.slice(idx + 1).trim()
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(name) || !type || out[name]) return null
    out[name] = type
  }
  return out
}

const formatPorts = (ports: Record<string, string>) =>
  Object.entries(ports)
    .map(([k, v]) => `${k}: ${v}`)
    .join('\n')

export default function StepTypesView({ base, workspace }: { base: string; workspace: Workspace }) {
  const types = useRead<StepType[]>(`${base}/step-types`)
  const [notice, setNotice] = useState('')
  const [creating, setCreating] = useState(false)
  const [editing, setEditing] = useState<StepType>()
  function done(message: string) {
    setNotice(message)
    setCreating(false)
    setEditing(undefined)
    types.refetch()
  }
  return (
    <>
      <Header path={workspace.name} title="Step types">
        <p>
          Step types are the steps workflow editors can place on the canvas. Admins enable or disable built-ins
          and define custom agent-backed step types with a JSON Schema for their output. Disabled types are hidden
          from the palette and rejected in new graph edits; already-published versions keep running.
        </p>
        <div className="actions">
          <button className="primary" onClick={() => setCreating(true)}>
            New step type
          </button>
          <button onClick={() => types.refetch()} disabled={types.isFetching}>
            {types.isFetching ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </Header>
      {notice && (
        <p className="notice wrap" role="status">
          {notice}
        </p>
      )}
      <section className="panel stack" aria-label="Workspace step types">
        <Resource query={types} name="step types">
          {(items) =>
            items.length ? (
              items.map((t) => (
                <StepTypeRow
                  key={t.ref}
                  base={base}
                  stepType={t}
                  done={done}
                  edit={() => setEditing(t)}
                />
              ))
            ) : (
              <p>No step types yet.</p>
            )
          }
        </Resource>
      </section>
      {creating && (
        <StepTypeDialog
          base={base}
          close={() => setCreating(false)}
          done={(name) => done(`Created ${name}.`)}
        />
      )}
      {editing && (
        <StepTypeDialog
          base={base}
          existing={editing}
          close={() => setEditing(undefined)}
          done={(name) => done(`Updated ${name}. Published versions keep their snapshot.`)}
        />
      )}
    </>
  )
}

function StepTypeRow({
  base,
  stepType,
  done,
  edit,
}: {
  base: string
  stepType: StepType
  done: (message: string) => void
  edit: () => void
}) {
  const toggle = useWrite(
    (api) =>
      api(`${base}/step-types/${encodeURIComponent(stepType.ref)}/enabled`, { enabled: !stepType.enabled }, 'PUT'),
    () => done(`${stepType.name} ${stepType.enabled ? 'disabled' : 'enabled'}.`),
  )
  const remove = useWrite(
    (api) => api(`${base}/step-types/${encodeURIComponent(stepType.ref)}`, undefined, 'DELETE'),
    () => done(`Deleted ${stepType.name}. Published versions keep their snapshot.`),
  )
  const inputs = formatPorts(stepType.inputs) || 'none'
  const outputs = formatPorts(stepType.outputs) || 'none'
  return (
    <div className="member-row stack" aria-label={stepType.name}>
      <div className="actions between">
        <strong>{stepType.name}</strong>
        <div className="actions">
          <Badge value={{ label: stepType.builtin ? 'Built-in' : 'Custom', tone: stepType.builtin ? undefined : 'success' }} />
          <Badge value={{ label: stepType.enabled ? 'Enabled' : 'Disabled', tone: stepType.enabled ? 'success' : 'warning' }} />
        </div>
      </div>
      <dl className="member-facts">
        <div>
          <dt>Ref</dt>
          <dd>{stepType.ref}</dd>
        </div>
        <div>
          <dt>Step type</dt>
          <dd>{stepType.step_type}</dd>
        </div>
        <div>
          <dt>Inputs</dt>
          <dd>{inputs}</dd>
        </div>
        <div>
          <dt>Outputs</dt>
          <dd>{outputs}</dd>
        </div>
      </dl>
      {stepType.description && <p>{stepType.description}</p>}
      {!stepType.builtin && (
        <details>
          <summary>Output schema ({stepType.schema_name})</summary>
          <pre>{JSON.stringify(stepType.output_schema, null, 2)}</pre>
        </details>
      )}
      <div className="actions">
        <button disabled={toggle.isPending} onClick={() => toggle.mutate()}>
          {stepType.enabled ? 'Disable' : 'Enable'}
        </button>
        {!stepType.builtin && (
          <>
            <button onClick={edit}>Edit</button>
            <button
              disabled={remove.isPending}
              onClick={() => {
                if (confirm(`Delete step type ${stepType.name}? Published versions keep running.`)) remove.mutate()
              }}
            >
              Delete
            </button>
          </>
        )}
      </div>
      {stepType.builtin && <small>Built-in step types can be disabled but not edited or deleted.</small>}
      <ErrorNotice error={toggle.error ?? remove.error}>Could not save the change.</ErrorNotice>
    </div>
  )
}

function StepTypeDialog({
  base,
  existing,
  close,
  done,
}: {
  base: string
  existing?: StepType
  close: () => void
  done: (name: string) => void
}) {
  const creating = !existing
  const [key, setKey] = useState(existing?.step_type ?? '')
  const [name, setName] = useState(existing?.name ?? '')
  const [description, setDescription] = useState(existing?.description ?? '')
  const [inputs, setInputs] = useState(existing ? formatPorts(existing.inputs) : 'request: TestCase')
  const outputEntries = existing ? Object.entries(existing.outputs) : [['result', 'JSON']]
  const [outputPort, setOutputPort] = useState(outputEntries[0]?.[0] ?? 'result')
  const [outputType, setOutputType] = useState(outputEntries[0]?.[1] ?? 'JSON')
  const [schema, setSchema] = useState(
    existing ? JSON.stringify(existing.output_schema, null, 2) : defaultSchema,
  )
  const [invalid, setInvalid] = useState('')
  const save = useWrite(async (api: Request) => {
    const parsedInputs = parsePorts(inputs)
    const parsedSchema = JSON.parse(schema) as unknown
    const outputs = { [outputPort.trim()]: outputType.trim() }
    const body = {
      ...(creating ? { key: key.trim() } : {}),
      name: name.trim(),
      description: description.trim(),
      inputs: parsedInputs,
      outputs,
      output_schema: parsedSchema,
    }
    return creating
      ? api(`${base}/step-types`, body)
      : api(`${base}/step-types/${encodeURIComponent(existing.ref)}`, body, 'PUT')
  }, () => done(name.trim()))
  function validate(): string {
    if (creating && !/^[a-z][a-z0-9_-]{0,47}$/.test(key.trim()))
      return 'Key must be a lowercase slug starting with a letter (at most 48 characters).'
    if (!validName(name)) return 'Name is required (at most 128 bytes).'
    const parsedInputs = parsePorts(inputs)
    if (!parsedInputs || Object.keys(parsedInputs).length < 1 || Object.keys(parsedInputs).length > 16)
      return 'Inputs need 1–16 lines of the form "port: Type" with lowercase slug names.'
    if (!/^[a-z][a-z0-9_-]{0,31}$/.test(outputPort.trim()) || !outputType.trim())
      return 'Output needs one lowercase port name and a type.'
    try {
      const parsed = JSON.parse(schema) as unknown
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
        return 'Output schema must be a JSON Schema object.'
    } catch {
      return 'Output schema is not valid JSON.'
    }
    return ''
  }
  return (
    <Dialog title={creating ? 'New step type' : `Edit ${existing.name}`} close={close} busy={save.isPending}>
      <p>
        Custom step types run through an agent you select on the workflow node. The agent&apos;s tool grants own
        allowed tools; this step type owns its ports and output JSON Schema.
      </p>
      <small>* Required</small>
      <form
        className="stack"
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          const problem = validate()
          setInvalid(problem)
          if (!problem && !save.isPending) save.mutate()
        }}
      >
        {creating && (
          <label>
            Key *
            <input
              value={key}
              required
              maxLength={48}
              autoComplete="off"
              readOnly={save.isPending}
              onChange={(e) => {
                setKey(e.target.value)
                setInvalid('')
              }}
              placeholder="e.g. contract-check"
            />
          </label>
        )}
        <label>
          Name *
          <input
            value={name}
            required
            maxLength={128}
            autoComplete="off"
            readOnly={save.isPending}
            onChange={(e) => {
              setName(e.target.value)
              setInvalid('')
            }}
          />
        </label>
        <label>
          Description
          <textarea
            value={description}
            rows={2}
            maxLength={500}
            readOnly={save.isPending}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <label>
          Inputs * (one per line, <code>port: Type</code>)
          <textarea
            value={inputs}
            rows={4}
            readOnly={save.isPending}
            onChange={(e) => {
              setInputs(e.target.value)
              setInvalid('')
            }}
          />
        </label>
        <div className="actions">
          <label>
            Output port *
            <input
              value={outputPort}
              required
              maxLength={32}
              readOnly={save.isPending}
              onChange={(e) => {
                setOutputPort(e.target.value)
                setInvalid('')
              }}
            />
          </label>
          <label>
            Output type *
            <input
              value={outputType}
              required
              maxLength={64}
              readOnly={save.isPending}
              onChange={(e) => {
                setOutputType(e.target.value)
                setInvalid('')
              }}
            />
          </label>
        </div>
        <label>
          Output JSON Schema *
          <textarea
            value={schema}
            rows={10}
            spellCheck={false}
            readOnly={save.isPending}
            onChange={(e) => {
              setSchema(e.target.value)
              setInvalid('')
            }}
          />
        </label>
        {invalid && <p role="alert">{invalid}</p>}
        <ErrorNotice error={save.error}>Could not save the step type.</ErrorNotice>
        <div className="actions between">
          <button type="button" onClick={close} disabled={save.isPending}>
            Cancel
          </button>
          <button className="primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : creating ? 'Create step type' : 'Save changes'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
