import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { catalog, descriptor, validId, type Graph, type Step } from './graph'
import { Dialog } from './ui'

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
}: {
  graph: Graph
  node?: Step
  editable: boolean
  onClose: () => void
  apply: (step: Step) => void
  remove: () => void
}) {
  const compact = useSyncExternalStore(subscribe, () => matchMedia(media).matches)
  const [id, setId] = useState(node?.id ?? '')
  const [component, setComponent] = useState(node?.component ?? 'spec@1.0.0')
  const heading = useRef<HTMLHeadingElement>(null)
  const step = descriptor(component)
  const title = node ? 'Node settings' : 'Add node'
  const duplicate = graph.nodes.some((n) => n.id === id && n.id !== node?.id)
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
        if (editable && validId(id) && !duplicate && step) apply({ id, component })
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
      <section>
        <h3>Required inputs</h3>
        {portList('inputs').length ? <ul>{portList('inputs')}</ul> : <p>None</p>}
      </section>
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
          <button className="primary" disabled={!validId(id) || duplicate || !step}>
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
  return compact ? (
    <Dialog variant="inspector" title={title} close={close}>
      {content}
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
    </aside>
  )
}
