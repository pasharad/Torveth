import { useEffect, useState, type CSSProperties } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Handle,
  Position,
  Background,
  MarkerType,
  useReactFlow,
  useUpdateNodeInternals,
  type Connection,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import { connectionIssue, descriptor, layout, nodeLabel, positionLimit, type Graph, type Wire } from './graph'
import { useCardAssembly } from './motion'
import '@xyflow/react/dist/style.css'
import './workflow.css'

type NodeState = { label: string; tone?: string }
type ExecutionInfo = {
  node: (id: string) => NodeState
  wire: (wire: Wire) => { state: 'observed' | 'skipped' | 'unconfirmed'; label: string }
}
type FlowNode = Node<
  {
    component: string
    label: string
    invalid: boolean
    selected: boolean
    index: number
    assembleIndex: number
    status?: NodeState
    inspect: () => void
  },
  'step'
>
const arc = (c: Connection): Wire => ({
  from: c.source,
  output: c.sourceHandle ?? '',
  to: c.target,
  input: c.targetHandle ?? '',
})
function NodeCard({ id, data }: NodeProps<FlowNode>) {
  const step = descriptor(data.component)
  const showPorts = ['condition@1.0.0', 'merge@1.0.0'].includes(data.component)
  const updateInternals = useUpdateNodeInternals()
  useEffect(() => updateInternals(id), [data.component, id, updateInternals])
  return (
    <div
      className={`node-card card-assemble ${data.selected ? 'selected' : ''} ${data.invalid ? 'invalid' : ''}`}
      style={{ '--assemble-index': data.assembleIndex } as CSSProperties}
      data-assembly-index={data.assembleIndex}
    >
      <div className="node-step overline">
        Step {String(data.index + 1).padStart(2, '0')}
        {data.invalid ? ' / Invalid' : ''}
      </div>
      <button
        className="node-inspect nodrag"
        id={`graph-node-${id}`}
        onClick={data.inspect}
        aria-label={`Inspect ${id}, ${data.label}${data.status ? `, ${data.status.label}` : ''}`}
        aria-pressed={data.selected}
      >
        <strong>{data.label}</strong>
        <small>{id}</small>
        {data.status && <span className={`pill ${data.status.tone ?? ''}`}>{data.status.label}</span>}
      </button>
      <div className={showPorts ? 'node-ports' : 'node-ports node-ports-overlay'}>
        {(['inputs', 'outputs'] as const).map((direction) => (
          <div key={direction} className={`ports-${direction}`}>
            {Object.entries(step?.[direction] ?? {}).map(([name, type]) => (
              <div key={name} className="node-port">
                {showPorts && <span>{name}</span>}
                <Handle
                  id={name}
                  type={direction === 'inputs' ? 'target' : 'source'}
                  position={direction === 'inputs' ? Position.Left : Position.Right}
                  title={`${name}: ${type}`}
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
const nodeTypes = { step: NodeCard }

type CanvasProps = {
  graph: Graph
  editable: boolean
  selected?: string
  invalid: string[]
  inspect: (id: string) => void
  change?: (edges: Wire[]) => void
  move?: (id: string, position: { x: number; y: number }) => void
  execution?: ExecutionInfo
}
export function WorkflowCanvas(props: CanvasProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  )
}
function Canvas({ graph, editable, selected, invalid, inspect, change, move, execution }: CanvasProps) {
  const [positions, setPositions] = useState(() => new Map<string, { x: number; y: number }>())
  const [wire, setWire] = useState<number>()
  const [feedback, setFeedback] = useState('')
  const flow = useReactFlow()
  const defaults = layout(graph)
  const assembly = useCardAssembly(graph.nodes.map((n) => n.id))
  const nodes: FlowNode[] = graph.nodes.map((n, i) => ({
    id: n.id,
    type: 'step',
    dragHandle: '.node-step',
    position: positions.get(n.id) ?? defaults.get(n.id)!,
    data: {
      component: n.component,
      label: nodeLabel(n),
      invalid: invalid.includes(n.id),
      selected: selected === n.id,
      index: i,
      assembleIndex: assembly.get(n.id) ?? 0,
      status: execution?.node(n.id),
      inspect: () => inspect(n.id),
    },
  }))
  const update = (connection: Wire, index?: number) => {
    const error = connectionIssue(graph, connection, index)
    if (error) {
      setFeedback(error)
      return
    }
    change?.(
      index === undefined
        ? [...graph.edges, connection]
        : graph.edges.map((e, i) => (i === index ? { ...e, ...connection } : e)),
    )
    setWire(undefined)
    setFeedback('Connection applied. Save the draft to keep it.')
  }
  return (
    <section className="panel stack" aria-label={execution ? 'Execution path' : 'Workflow canvas'}>
      <div className="actions between">
        <h3>{execution ? 'Execution path' : 'Workflow canvas'}</h3>
        <button onClick={() => flow.fitView({ padding: 0.2 })} disabled={!nodes.length}>
          Fit graph
        </button>
      </div>
      {execution && (
        <p>
          Solid lines show observed paths. Dashed lines show skipped paths; dotted lines are unconfirmed.
          Browse nodes and connections for their latest status.
        </p>
      )}
      {nodes.length ? (
        <>
          <div className="flow">
            <ReactFlow
              nodes={nodes}
              nodeTypes={nodeTypes}
              minZoom={0.002}
              maxZoom={1.5}
              nodeExtent={[
                [-positionLimit, -positionLimit],
                [positionLimit + 220, positionLimit + 160],
              ]}
              fitView
              fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
              nodesDraggable={editable}
              nodesConnectable={editable}
              nodesFocusable={false}
              edgesFocusable={false}
              selectionKeyCode={null}
              multiSelectionKeyCode={null}
              deleteKeyCode={null}
              zoomOnScroll={false}
              onNodesChange={(changes) => {
                for (const c of changes)
                  if (c.type === 'position' && c.position && c.dragging) {
                    const position = c.position
                    setPositions((p) => new Map(p).set(c.id, position))
                  }
              }}
              onNodeDragStop={(_, node) => {
                if (editable) move?.(node.id, node.position)
                setPositions(new Map())
              }}
              onConnect={(c) => update(arc(c))}
              isValidConnection={(c) => !connectionIssue(graph, arc(c as Connection))}
              edges={graph.edges.map((e, i) => ({
                id: `wire-${i}`,
                source: e.from,
                sourceHandle: e.output,
                target: e.to,
                targetHandle: e.input,
                markerEnd: { type: MarkerType.ArrowClosed },
                selectable: editable,
                className: execution ? `wire-${execution.wire(e).state}` : undefined,
              }))}
              onEdgeClick={(_, e) => {
                if (editable) setWire(Number(e.id.slice(5)))
              }}
              proOptions={{ hideAttribution: true }}
            >
              <Background color="var(--color-border)" gap={20} />
            </ReactFlow>
          </div>
          <div className="actions">
            <button onClick={() => flow.zoomIn()}>Zoom in</button>
            <button onClick={() => flow.zoomOut()}>Zoom out</button>
          </div>
          <details className="node-index">
            <summary>Browse nodes ({nodes.length})</summary>
            <div className="stack">
              {nodes.map((n) => (
                <button
                  key={n.id}
                  id={`list-node-${n.id}`}
                  aria-pressed={n.data.selected}
                  onClick={() => inspect(n.id)}
                >
                  {n.data.label} / {n.id}
                  {n.data.invalid ? ' / Invalid' : ''}
                  {n.data.status && (
                    <span className={`pill ${n.data.status.tone ?? ''}`}>{n.data.status.label}</span>
                  )}
                </button>
              ))}
            </div>
          </details>
        </>
      ) : (
        <p>No nodes. {editable ? 'Add an API spec node to start.' : ''}</p>
      )}
      <details open={wire !== undefined ? true : undefined} className="connections">
        <summary>Connections ({graph.edges.length})</summary>
        <div className="stack">
          {editable && wire === undefined && (
            <div>
              <button onClick={() => setWire(-1)}>Add connection</button>
            </div>
          )}
          {wire !== undefined && editable && (
            <ConnectionForm
              key={wire}
              graph={graph}
              index={wire}
              close={() => {
                setWire(undefined)
                setFeedback('')
              }}
              save={(w) => update(w, wire < 0 ? undefined : wire)}
            />
          )}
          {feedback && <p role="status">{feedback}</p>}
          {graph.edges.map((e, i) => (
            <div key={i} className="wire actions between">
              <span>
                {e.from}.{e.output} to {e.to}.{e.input}
              </span>
              {execution && <span className="pill">{execution.wire(e).label}</span>}
              {editable && (
                <div className="actions">
                  <button
                    onClick={() => setWire(i)}
                    aria-label={`Edit ${e.from}.${e.output} to ${e.to}.${e.input}`}
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => {
                      setWire(undefined)
                      change?.(graph.edges.filter((_, k) => k !== i))
                      setFeedback('Connection removed from draft.')
                    }}
                    aria-label={`Remove ${e.from}.${e.output} to ${e.to}.${e.input}`}
                  >
                    Remove
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </details>
    </section>
  )
}

function ConnectionForm({
  graph,
  index,
  close,
  save,
}: {
  graph: Graph
  index: number
  close: () => void
  save: (wire: Wire) => void
}) {
  const initial = graph.edges[index]
  const [out, setOut] = useState(initial ? `${initial.from}.${initial.output}` : '')
  const [input, setInput] = useState(initial ? `${initial.to}.${initial.input}` : '')
  const [from, output] = out.split('.')
  const [to, port] = input.split('.')
  const selections = { from, output, to, input: port }
  const issue = out && input ? connectionIssue(graph, selections, index) : ''
  const ports = (direction: 'inputs' | 'outputs') =>
    graph.nodes.flatMap((n) =>
      Object.entries(descriptor(n.component)?.[direction] ?? {}).map(([p, t]) => ({
        value: `${n.id}.${p}`,
        type: t,
      })),
    )
  return (
    <form
      className="stack notice"
      onSubmit={(e) => {
        e.preventDefault()
        if (!issue && out && input) save(selections)
      }}
    >
      <label>
        Source output
        <select autoFocus value={out} onChange={(e) => setOut(e.target.value)} required>
          <option value="">Select an output</option>
          {ports('outputs').map((p) => (
            <option key={p.value} value={p.value}>
              {p.value} ({p.type})
            </option>
          ))}
        </select>
      </label>
      <label>
        Destination input
        <select value={input} onChange={(e) => setInput(e.target.value)} required>
          <option value="">Select an input</option>
          {ports('inputs').map((p) => (
            <option key={p.value} value={p.value}>
              {p.value} ({p.type})
            </option>
          ))}
        </select>
      </label>
      {issue && <p role="alert">{issue}</p>}
      <div className="actions">
        <button type="button" onClick={close}>
          Cancel
        </button>
        <button className="primary" disabled={!out || !input || !!issue}>
          Apply connection
        </button>
      </div>
    </form>
  )
}
