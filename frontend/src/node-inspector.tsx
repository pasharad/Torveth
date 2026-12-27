import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  catalog,
  descriptor,
  moveNode,
  positionLimit,
  readConfig,
  readPosition,
  reviseSettings,
  supportsTimeout,
  validId,
  validLabel,
  validTimeout,
  validUuid,
  type Graph,
  type Step,
} from './graph'
import type { Agent } from './agents'
import type { ModelProfile } from './gateway'
import { useRead } from './control'
import { Dialog } from './ui'
import { BranchConnections } from './branch-connections'
import type { Wire } from './graph'

const media = '(width < 1200px)'
function subscribe(fn: () => void) {
  const m = matchMedia(media)
  m.addEventListener('change', fn)
  return () => m.removeEventListener('change', fn)
}
export function NodeInspector({
  graph,
  node,
  editable,
  onClose,
  apply,
  remove,
  connect,
  agentsBase,
}: {
  graph: Graph
  node?: Step
  editable: boolean
  onClose: () => void
  apply: (step: Step) => void
  remove: () => void
  connect: (edges: Wire[]) => void
  agentsBase?: string
}) {
  const compact = useSyncExternalStore(subscribe, () => matchMedia(media).matches)
  const [id, setId] = useState(node?.id ?? '')
  const [component, setComponent] = useState(node?.component ?? 'spec@1.0.0')
  const config = readConfig(node?.config)
  const configLocked = node?.config != null && !config
  const position = readPosition(node?.position)
  const [label, setLabel] = useState(typeof config?.label === 'string' ? config.label : '')
  const [timeout, setTimeout] = useState(
    config?.timeout_seconds == null ? '' : String(config.timeout_seconds),
  )
  const [draftPosition, setDraftPosition] = useState<{ x: string; y: string }>()
  const x = draftPosition?.x ?? (position ? String(position.x) : '')
  const y = draftPosition?.y ?? (position ? String(position.y) : '')
  const heading = useRef<HTMLHeadingElement>(null)
  const step = descriptor(component)
  const stepType = step?.step_type
  // The HTTP executor is not pinnable to a model agent in this release, even
  // though the catalog lists it as agent-capable.
  const showsAgent = !!step?.agent_capable && component !== 'http@1.0.0'
  const agentsEnabled = !!agentsBase && showsAgent
  const agentList = useRead<Agent[]>(agentsBase ? `${agentsBase}/agents` : '', undefined, agentsEnabled)
  const profileList = useRead<ModelProfile[]>(
    agentsBase ? `${agentsBase}/model-profiles` : '',
    undefined,
    agentsEnabled,
  )
  const [agentVersion, setAgentVersion] = useState(
    validUuid(config?.agent_version) ? config.agent_version : '',
  )
  const [modelOverride, setModelOverride] = useState(
    validUuid(config?.model_profile) ? config.model_profile : '',
  )
  const agentOptions = (agentList.data ?? [])
    .filter((a) => a.step_type === stepType)
    .flatMap((a) => a.versions.map((v) => ({ agent: a, version: v })))
  const title = node ? 'Node settings' : 'Add node'
  const duplicate = graph.nodes.some((n) => n.id === id && n.id !== node?.id)
  const allowsTimeout = supportsTimeout(component)
  const customPosition = !!(x || y)
  const coordinate = (value: string) =>
    !!value && Number.isFinite(Number(value)) && Math.abs(Number(value)) <= positionLimit
  const positionInvalid =
    (customPosition && (!coordinate(x) || !coordinate(y))) ||
    (node?.position != null && !position && !customPosition)
  const settingsInvalid =
    !configLocked &&
    ((!!label && !validLabel(label.trim())) || (allowsTimeout && !!timeout && !validTimeout(Number(timeout))))
  const canApply = editable && validId(id) && !duplicate && !!step && !settingsInvalid && !positionInvalid
  useEffect(() => {
    if (!compact) heading.current?.focus()
  }, [compact])
  function close() {
    onClose()
  }
  const portList = (direction: 'inputs' | 'outputs') =>
    Object.entries(step?.[direction] ?? {}).map(([name, type]) => (
      <li key={name}>
        {name}: {type}
      </li>
    ))
  const content = (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        if (!canApply) return
        const current = { ...node, id, component }
        let next = reviseSettings(
          current,
          label.trim() || undefined,
          allowsTimeout && timeout ? Number(timeout) : undefined,
          showsAgent && agentVersion ? agentVersion : undefined,
          showsAgent && modelOverride ? modelOverride : undefined,
        )
        if (
          draftPosition &&
          customPosition &&
          (!position || Number(x) !== position.x || Number(y) !== position.y)
        )
          next = moveNode(next, { x: Number(x), y: Number(y) })
        if (draftPosition && !customPosition && position) {
          const extraKeys = Object.keys(position).filter((k) => !['x', 'y'].includes(k))
          if (!extraKeys.length) delete next.position
        }
        apply(next)
      }}
    >
      <p>Inspect the fixture component and the data it passes between steps.</p>
      <label>
        Node ID
        <input
          value={id}
          maxLength={64}
          required
          pattern="[a-z][a-z0-9_\-]{0,63}"
          readOnly={!editable}
          onChange={(e) => setId(e.target.value)}
          aria-invalid={duplicate}
        />
      </label>
      {configLocked ? (
        <p className="notice warning">
          This settings version is unavailable in Studio. Its saved fields are preserved.
        </p>
      ) : (
        <>
          <label>
            Node label (optional)
            <input
              value={label}
              placeholder={step?.name}
              onChange={(e) => setLabel(e.target.value)}
              readOnly={!editable}
              aria-invalid={!!label && !validLabel(label.trim())}
            />
          </label>
          {allowsTimeout && (
            <label>
              Timeout in seconds (optional)
              <input
                type="number"
                min={1}
                max={30}
                step={1}
                value={timeout}
                onChange={(e) => setTimeout(e.target.value)}
                readOnly={!editable}
                aria-describedby="node-timeout-hint"
              />
              <small id="node-timeout-hint">
                Use 1 to 30 whole seconds. Leave blank for the fixture default.
              </small>
            </label>
          )}
          {!allowsTimeout && config?.timeout_seconds !== undefined && (
            <p className="notice warning">
              Applying these settings clears the timeout, which this step does not accept.
            </p>
          )}
          {showsAgent && (
            <>
              <label>
                Agent version
                <select
                  value={agentVersion}
                  disabled={!editable || agentList.isPending || agentList.isError}
                  onChange={(e) => setAgentVersion(e.target.value)}
                  aria-describedby="agent-pin-hint"
                >
                  <option value="">Built-in default (resolved at publish)</option>
                  {agentOptions.map(({ agent, version }) => (
                    <option key={version.id} value={version.id}>
                      {agent.name} v{version.version}
                      {agent.builtin ? ' (built-in)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Model override
                <select
                  value={modelOverride}
                  disabled={!editable || profileList.isPending || profileList.isError}
                  onChange={(e) => setModelOverride(e.target.value)}
                >
                  <option value="">Agent default, then run profile</option>
                  {(profileList.data ?? [])
                    .filter((p) => p.enabled)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.provider} / {p.model})
                      </option>
                    ))}
                </select>
              </label>
              <small id="agent-pin-hint">
                Publishing pins the agent version and the resolved model into the plan. Resolution: this
                override first, then the agent version's default model.
              </small>
              {(agentList.isError || profileList.isError) && (
                <p className="notice warning">
                  Agents or model profiles unavailable — defaults will be used.
                </p>
              )}
            </>
          )}
          {settingsInvalid && (
            <p role="alert">Use a label of 1 to 80 characters and a timeout of 1 to 30 whole seconds.</p>
          )}
          {config && <small>Settings version 1</small>}
        </>
      )}
      {duplicate && <p role="alert">Choose a unique node ID.</p>}
      {editable && <small>Start with a lowercase letter. Use letters, digits, underscores or hyphens.</small>}
      <label>
        Component
        <select value={component} disabled={!editable} onChange={(e) => setComponent(e.target.value)}>
          {!step && <option>{component}</option>}
          {Object.entries(catalog).map(([ref, d]) => (
            <option key={ref} value={ref}>
              {d.name} ({ref})
            </option>
          ))}
        </select>
      </label>
      {step && (
        <section className="stack">
          <h3>Step contract</h3>
          <p>
            Step type: <strong>{step.step_type}</strong>
          </p>
          <p>
            Output schema: <strong>{step.output_schema}</strong>
          </p>
          {step.description && <small>{step.description}</small>}
        </section>
      )}
      <section>
        <h3>Required inputs</h3>
        {portList('inputs').length ? <ul>{portList('inputs')}</ul> : <p>None</p>}
      </section>
      <details open={positionInvalid || undefined}>
        <summary>Canvas position</summary>
        <div className="stack">
          <p>
            Drag the node on the canvas or enter both coordinates. Use values between −100,000 and 100,000.
          </p>
          {position && Object.keys(position).some((k) => !['x', 'y'].includes(k)) && (
            <small>
              This position has additional saved fields. Enter both coordinates to move it without clearing
              those fields.
            </small>
          )}
          <label>
            X coordinate
            <input
              type="number"
              min={-positionLimit}
              max={positionLimit}
              step="any"
              value={x}
              onChange={(e) => setDraftPosition({ x: e.target.value, y })}
              readOnly={!editable}
            />
          </label>
          <label>
            Y coordinate
            <input
              type="number"
              min={-positionLimit}
              max={positionLimit}
              step="any"
              value={y}
              onChange={(e) => setDraftPosition({ x, y: e.target.value })}
              readOnly={!editable}
            />
          </label>
          {positionInvalid && <p role="alert">Enter two valid coordinates.</p>}
        </div>
      </details>
      <section>
        <h3>Outputs</h3>
        {portList('outputs').length ? <ul>{portList('outputs')}</ul> : <p>None</p>}
      </section>
      {editable && node?.component !== component && node && (
        <p className="notice warning">This change removes the node’s existing connections.</p>
      )}
      <div className="actions between">
        <button type="button" onClick={close}>
          {editable ? 'Discard' : 'Close'}
        </button>
        {editable && (
          <button className="primary" disabled={!canApply}>
            Apply
          </button>
        )}
      </div>
      {editable && node && (
        <button
          type="button"
          onClick={() => {
            if (confirm(`Remove ${node.id} and its connections?`)) remove()
          }}
        >
          Remove node
        </button>
      )}
    </form>
  )
  const wiring = node && <BranchConnections graph={graph} node={node} editable={editable} change={connect} />
  return compact ? (
    <Dialog variant="inspector" title={title} close={close}>
      {content}
      {wiring}
    </Dialog>
  ) : (
    <aside
      aria-label={title}
      className="inspector stack"
      onKeyDown={(e) => {
        if (e.key === 'Escape') close()
      }}
    >
      <h2 ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {content}
      {wiring}
    </aside>
  )
}
