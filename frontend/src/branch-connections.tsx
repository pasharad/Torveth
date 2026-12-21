import { connectionIssue, descriptor, nodeLabel, type Graph, type Step, type Wire } from './graph'

export function BranchConnections({
  graph,
  node,
  editable,
  change,
}: {
  graph: Graph
  node: Step
  editable: boolean
  change: (edges: Wire[]) => void
}) {
  const conditional = node.component === 'condition@1.0.0'
  if (!conditional && node.component !== 'merge@1.0.0') return null
  const ports = conditional
    ? [
        ['pass', 'On pass'],
        ['fail', 'On fail'],
      ]
    : [
        ['left', 'Left analysis'],
        ['right', 'Right analysis'],
      ]
  function picker(port: string, index: number, key: string) {
    const current = graph.edges[index]
    const options = graph.nodes
      .filter((n) => n.id !== node.id)
      .flatMap((n) =>
        Object.keys(descriptor(n.component)?.[conditional ? 'inputs' : 'outputs'] ?? {}).map((p) => {
          const wire: Wire = conditional
            ? { from: node.id, output: port, to: n.id, input: p }
            : { from: n.id, output: p, to: node.id, input: port }
          return { id: `${n.id}.${p}`, label: `${nodeLabel(n)} / ${n.id}.${p}`, wire }
        }),
      )
      .filter((option) => !connectionIssue(graph, option.wire, index))
    const value = current
      ? conditional
        ? `${current.to}.${current.input}`
        : `${current.from}.${current.output}`
      : ''
    return (
      <select
        key={key}
        aria-label={`${port} ${conditional ? 'destination' : 'source'}${index === -1 && conditional ? ' (add)' : ''}`}
        value={value}
        disabled={!editable}
        onChange={(e) => {
          if (!e.target.value) {
            if (current) change(graph.edges.filter((_, i) => i !== index))
            return
          }
          const next = options.find((o) => o.id === e.target.value)?.wire
          if (next)
            change(
              current
                ? graph.edges.map((w, i) => (i === index ? { ...w, ...next } : w))
                : [...graph.edges, next],
            )
        }}
      >
        <option value="">
          {current ? 'Disconnect' : conditional ? 'Choose a destination' : 'Choose an analysis source'}
        </option>
        {value && !options.some((o) => o.id === value) && (
          <option value={value}>{value} (invalid connection)</option>
        )}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    )
  }
  return (
    <section className="stack branch-settings" aria-label={conditional ? 'Verdict routing' : 'Merge inputs'}>
      <h3>{conditional ? 'Verdict routing' : 'Merge inputs'}</h3>
      <p>
        {conditional
          ? 'The recorded HTTP verdict activates one output. Each branch passes the original test result to its connected steps.'
          : 'The merge waits for both inputs to settle, then joins successful summaries in left-to-right order. With no active inputs, it skips.'}
      </p>
      {ports.map(([port, label]) => {
        const connected = graph.edges.flatMap((w, i) =>
          (conditional ? w.from === node.id && w.output === port : w.to === node.id && w.input === port)
            ? [i]
            : [],
        )
        return (
          <div key={port} className="notice stack">
            <strong>{label}</strong>
            {connected.map((i) => picker(port, i, `wire-${i}`))}
            {editable && (conditional || !connected.length) && picker(port, -1, 'add')}
            {!editable && !connected.length && <p>Unconnected</p>}
          </div>
        )
      })}
      {editable && (
        <small>Connection changes apply to the draft immediately. Save the draft to keep them.</small>
      )}
    </section>
  )
}
