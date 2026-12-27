import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  Handle,
  Position,
  Background,
  MarkerType,
  BaseEdge,
  ViewportPortal,
  getBezierPath,
  useReactFlow,
  useUpdateNodeInternals,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import './workflow.css'
import './live-run.css'
import type { Scope } from './control'
import { descriptor, layout, nodeLabel, parseGraph, type Step } from './graph'
import { active, nodeStatus, wireExecution, type Approval, type DecisionAction, type Run } from './run-model'
import { approvalBlockReason, elapsedFor, isLegacyRun, nodeAgent, nodeModel, tokenLabel } from './run-live'
import { DecisionDialog } from './run-decision'
import { NodeDrawer } from './run-node-drawer'
import {
  detectMoments,
  motionEnabled,
  planHandovers,
  statesOf,
  useCardAssembly,
  type MomentKind,
  type MotionEdge,
} from './motion'
import type { LiveStatus } from './run-stream'

type LiveMoment = { kind: MomentKind; seq: number }
type LiveEnvelope = { key: string; edgeId: string }
type LiveNodeData = {
  index: number
  label: string
  component: string
  stepType: string
  agent: string
  model: string
  elapsed: string
  tokens: string
  state: { label: string; tone?: string }
  stateCode: string
  approvalPending: boolean
  editable: boolean
  stale: boolean
  blockReason?: string
  assembleIndex: number
  moment?: LiveMoment
  momentDone: (seq: number) => void
  open: (trigger: HTMLElement) => void
  decide: (action: DecisionAction, trigger: HTMLElement) => void
}
type LiveFlowNode = Node<LiveNodeData, 'live'>
const liveNodeTypes = { live: LiveNodeCard }

type LiveEdgeData = { envelope?: LiveEnvelope; envelopeDone: (key: string) => void }
type LiveFlowEdge = Edge<LiveEdgeData, 'live'>
const liveEdgeTypes = { live: LiveEdge }

function LiveEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<LiveFlowEdge>) {
  const [path] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition })
  const envelope = data?.envelope
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} interactionWidth={0} />
      {envelope && (
        <ViewportPortal>
          <svg className="envelope-layer" aria-hidden="true">
            <g
              key={envelope.key}
              className="handover-envelope"
              data-envelope-edge={envelope.edgeId}
              style={{ offsetPath: `path("${path}")` }}
              onAnimationEnd={(event) => {
                if (event.target === event.currentTarget) data?.envelopeDone(envelope.key)
              }}
            >
              <rect className="envelope-body" x="-10" y="-7" width="20" height="14" rx="2" />
              <path className="envelope-flap" d="M -9 -5 L 0 2 L 9 -5" />
            </g>
          </svg>
        </ViewportPortal>
      )}
    </>
  )
}

function LiveNodeCard({ id, data }: NodeProps<LiveFlowNode>) {
  const step = descriptor(data.component)
  const showPorts = ['condition@1.0.0', 'merge@1.0.0'].includes(data.component)
  const updateInternals = useUpdateNodeInternals()
  useEffect(() => updateInternals(id), [data.component, id, updateInternals])
  const aria = `Open details for ${data.label} (${id}). Step type ${data.stepType}. Agent ${data.agent}. Model ${data.model}. State ${data.state.label}. Elapsed ${data.elapsed}. Tokens ${data.tokens}.`
  const moment = data.moment
  return (
    <div
      className={`node-moment ${moment ? `moment-${moment.kind}` : ''}`}
      onAnimationEnd={(event) => {
        if (event.target !== event.currentTarget || !moment) return
        data.momentDone(moment.seq)
      }}
    >
      <div
        className="node-card live-node-card card-assemble"
        data-node={id}
        data-state={data.stateCode}
        style={{ '--assemble-index': data.assembleIndex } as CSSProperties}
        data-assembly-index={data.assembleIndex}
      >
        {data.stateCode === 'RUNNING' && <span className="state-halo halo-running" aria-hidden="true" />}
        {data.approvalPending && <span className="state-halo halo-waiting" aria-hidden="true" />}
        {moment && <span className={`state-overlay overlay-${moment.kind}`} aria-hidden="true" />}
        <div className="node-step overline">Step {String(data.index + 1).padStart(2, '0')}</div>
        <button
          className="node-inspect nodrag"
          id={`live-node-${id}`}
          aria-label={aria}
          onClick={(event) => data.open(event.currentTarget)}
        >
          <strong>{data.label}</strong>
          <small>{id}</small>
          <span className={`pill ${data.state.tone ?? ''}`}>{data.state.label}</span>
        </button>
        <dl className="live-facts">
          <div data-field="step-type">
            <dt>Step type</dt>
            <dd>{data.stepType}</dd>
          </div>
          <div data-field="agent">
            <dt>Agent</dt>
            <dd>{data.agent}</dd>
          </div>
          <div data-field="model">
            <dt>Model</dt>
            <dd>{data.model}</dd>
          </div>
          <div data-field="elapsed">
            <dt>Elapsed</dt>
            <dd>{data.elapsed}</dd>
          </div>
          <div data-field="tokens">
            <dt>Tokens</dt>
            <dd>{data.tokens}</dd>
          </div>
        </dl>
        {data.approvalPending && data.editable && (
          <div className="live-actions live-actions-enter nodrag">
            <button
              type="button"
              className="primary"
              disabled={data.stale || !!data.blockReason}
              onClick={(event) => data.decide('approve', event.currentTarget)}
            >
              Approve
            </button>
            <button
              type="button"
              disabled={data.stale}
              onClick={(event) => data.decide('reject', event.currentTarget)}
            >
              Reject
            </button>
          </div>
        )}
        {data.approvalPending && data.blockReason && (
          <p role="alert" className="live-note notice warning">
            {data.blockReason}
          </p>
        )}
        {data.approvalPending && data.editable && data.stale && (
          <p role="status" className="live-note notice warning">
            Run data may be stale. Refresh status before deciding.
          </p>
        )}
        {data.approvalPending && !data.editable && (
          <p className="live-note">An editor or owner can decide this gate.</p>
        )}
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
    </div>
  )
}

type DecisionTarget = { node: string; gate: Approval; action: DecisionAction }

type RunGraphProps = {
  scope: Scope
  run: Run
  path: string
  stale: boolean
  refresh: () => Promise<Run | undefined>
  stream?: LiveStatus
  reconnects?: number
}

export function RunGraph(props: RunGraphProps) {
  return (
    <ReactFlowProvider>
      <LiveCanvas {...props} />
    </ReactFlowProvider>
  )
}

function LiveCanvas({ scope, run, path, stale, refresh, stream = 'idle', reconnects = 0 }: RunGraphProps) {
  const graph = useMemo(() => parseGraph(run.plan.Graph), [run.plan.Graph])
  const [drawer, setDrawer] = useState<string>()
  const [decision, setDecision] = useState<DecisionTarget>()
  const [notice, setNotice] = useState('')
  const [now, setNow] = useState(() => Date.now())
  // The graph rebuilds its node objects on every live update. React Flow
  // resets a node's measured size whenever the object identity changes, which
  // hides the card until the next resize; carry the measured size forward.
  const measured = useRef(new Map<string, { width: number; height: number }>())
  const flow = useReactFlow()
  const assembly = useCardAssembly(graph ? graph.nodes.map((node) => node.id) : [])
  const [envelopes, setEnvelopes] = useState<LiveEnvelope[]>([])
  const envelopesRef = useRef<LiveEnvelope[]>([])
  const envelopeSeq = useRef(0)
  const [moments, setMoments] = useState<Record<string, LiveMoment>>({})
  const momentsRef = useRef<Record<string, LiveMoment>>({})
  const momentSeq = useRef(0)
  // Motion only fires for transitions between consecutive snapshots observed
  // while the run stream is continuously live. The first snapshot after mount
  // or after a reconnect is baselined and never animates.
  const baseline = useRef<{
    run?: Run
    states?: Record<string, string>
    awaiting: boolean
    reconnects: number
  }>({ awaiting: false, reconnects })
  useEffect(() => {
    if (!active(run.state)) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [run.state])
  const finishEnvelope = (key: string) => {
    const updated = envelopesRef.current.filter((item) => item.key !== key)
    if (updated.length === envelopesRef.current.length) return
    envelopesRef.current = updated
    setEnvelopes(updated)
  }
  const finishMoment = (nodeId: string, seq: number) => {
    const current = momentsRef.current[nodeId]
    if (!current || current.seq !== seq) return
    const updated = { ...momentsRef.current }
    delete updated[nodeId]
    momentsRef.current = updated
    setMoments(updated)
  }
  useEffect(() => {
    if (!graph) return
    const state = baseline.current
    if (reconnects !== state.reconnects) {
      state.reconnects = reconnects
      state.awaiting = true
    }
    const next = statesOf(graph.nodes, run.report?.Nodes)
    const continuous = stream === 'live' || stream === 'ended'
    if (!continuous) {
      if (stream === 'reconnecting') state.awaiting = true
      if (state.run !== run) {
        state.run = run
        state.states = next
      }
      return
    }
    if (state.run === run) return
    const prev = state.awaiting ? undefined : state.states
    state.run = run
    state.states = next
    state.awaiting = false
    if (!prev || !motionEnabled()) return
    const edges: MotionEdge[] = graph.edges.map((wire, index) => ({
      id: `live-wire-${index}`,
      from: wire.from,
      to: wire.to,
      input: wire.input,
    }))
    const activeIds = new Set(envelopesRef.current.map((item) => item.edgeId))
    const planned = planHandovers(prev, next, edges, activeIds)
    if (planned.length) {
      const added = planned.map((edgeId) => ({
        key: `${edgeId}:${++envelopeSeq.current}`,
        edgeId,
      }))
      const updated = [...envelopesRef.current, ...added]
      envelopesRef.current = updated
      setEnvelopes(updated)
      // Safety net when the animation is cancelled (for example the motion
      // preference changes mid-flight) and animationend never fires.
      for (const item of added) window.setTimeout(() => finishEnvelope(item.key), 700)
    }
    const { success, failure } = detectMoments(prev, next)
    if (success.length || failure.length) {
      const updated = { ...momentsRef.current }
      for (const id of success) {
        const seq = ++momentSeq.current
        updated[id] = { kind: 'success', seq }
        window.setTimeout(() => finishMoment(id, seq), 450)
      }
      for (const id of failure) {
        const seq = ++momentSeq.current
        updated[id] = { kind: 'failure', seq }
        window.setTimeout(() => finishMoment(id, seq), 400)
      }
      momentsRef.current = updated
      setMoments(updated)
    }
  }, [graph, run, stream, reconnects])

  if (!graph) {
    return (
      <section className="panel stack live-graph" aria-label="Live run graph">
        <h3>Run graph</h3>
        <p role="alert" className="notice">
          This published graph format is unavailable in the live run view.
        </p>
      </section>
    )
  }
  const legacy = isLegacyRun(run)
  const decidable = ['RUNNING', 'WAITING_APPROVAL'].includes(run.state)
  const statuses = run.report?.Nodes ?? {}
  const defaults = layout(graph)
  const nodes: LiveFlowNode[] = graph.nodes.map((node, index) => {
    const status = statuses[node.id]
    const pending = status?.State === 'WAITING_APPROVAL' && !!status.Approval && !status.Approval.Decision
    const canDecide = pending && decidable
    const size = measured.current.get(node.id)
    return {
      id: node.id,
      type: 'live',
      // React Flow disables pointer events on wrappers that are neither
      // draggable nor selectable; the card buttons still need clicks.
      selectable: true,
      position: defaults.get(node.id)!,
      measured: size ? { ...size } : undefined,
      data: {
        index,
        label: nodeLabel(node),
        component: node.component,
        stepType: descriptor(node.component)?.step_type || status?.Intelligence?.step_type || '—',
        agent: nodeAgent(run, node.id, status),
        model: nodeModel(run, node.id, status),
        elapsed: elapsedFor(status, now),
        tokens: tokenLabel(status, legacy),
        state: nodeStatus(status?.State),
        stateCode: status?.State ?? '',
        approvalPending: canDecide,
        editable: scope.editable,
        stale,
        blockReason: canDecide && status?.Approval ? approvalBlockReason(run, status.Approval) : undefined,
        assembleIndex: assembly.get(node.id) ?? 0,
        moment: moments[node.id],
        momentDone: (seq) => finishMoment(node.id, seq),
        open: (trigger) => {
          // Mouse clicks do not focus buttons on every platform; focus first so
          // the drawer returns focus to this card when it closes.
          trigger.focus()
          setDrawer(node.id)
        },
        decide: (action, trigger) => {
          if (!status?.Approval) return
          trigger.focus()
          setDecision({ node: node.id, gate: status.Approval, action })
        },
      },
    }
  })
  const envelopeByEdge = new Map(envelopes.map((item) => [item.edgeId, item]))
  const edges: LiveFlowEdge[] = graph.edges.map((wire, index) => {
    const id = `live-wire-${index}`
    return {
      id,
      type: 'live',
      source: wire.from,
      sourceHandle: wire.output,
      target: wire.to,
      targetHandle: wire.input,
      markerEnd: { type: MarkerType.ArrowClosed },
      selectable: false,
      className: `wire-${wireExecution(run, wire)}`,
      data: { envelope: envelopeByEdge.get(id), envelopeDone: finishEnvelope },
    }
  })
  const drawerNode: Step | undefined = drawer ? graph.nodes.find((node) => node.id === drawer) : undefined
  const decisionNode = decision ? graph.nodes.find((node) => node.id === decision.node) : undefined
  const decisionStatus = decision ? statuses[decision.node] : undefined
  const currentGate =
    decisionStatus?.Approval && decisionStatus.Approval.ID === decision?.gate.ID
      ? decisionStatus.Approval
      : decision?.gate
  const decisionStale =
    stale ||
    !decision ||
    !decisionStatus ||
    decisionStatus.State !== 'WAITING_APPROVAL' ||
    !!decisionStatus.Approval?.Decision ||
    !['RUNNING', 'WAITING_APPROVAL'].includes(run.state)
  return (
    <section className="panel stack live-graph" aria-label="Live run graph">
      <div className="actions between">
        <h3>Run graph</h3>
        <button type="button" onClick={() => flow.fitView({ padding: 0.2 })} disabled={!nodes.length}>
          Fit graph
        </button>
      </div>
      <p>Node cards show live state, elapsed time and token use. Open a node for its output and approval.</p>
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {nodes.length ? (
        <>
          <div className="flow live-flow">
            <ReactFlow
              nodes={nodes}
              nodeTypes={liveNodeTypes}
              edgeTypes={liveEdgeTypes}
              edges={edges}
              minZoom={0.2}
              maxZoom={1.5}
              fitView
              fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
              nodesDraggable={false}
              nodesConnectable={false}
              nodesFocusable={false}
              edgesFocusable={false}
              elementsSelectable={false}
              selectionKeyCode={null}
              multiSelectionKeyCode={null}
              deleteKeyCode={null}
              zoomOnScroll={false}
              onNodesChange={(changes) => {
                for (const change of changes) {
                  if (change.type === 'dimensions' && change.dimensions?.width && change.dimensions?.height) {
                    measured.current.set(change.id, {
                      width: change.dimensions.width,
                      height: change.dimensions.height,
                    })
                  }
                }
              }}
              proOptions={{ hideAttribution: true }}
            >
              <Background color="var(--color-border)" gap={20} />
            </ReactFlow>
          </div>
          <div className="actions">
            <button type="button" onClick={() => flow.zoomIn()}>
              Zoom in
            </button>
            <button type="button" onClick={() => flow.zoomOut()}>
              Zoom out
            </button>
          </div>
        </>
      ) : (
        <p>This run has no workflow nodes.</p>
      )}
      {drawerNode && (
        <NodeDrawer path={path} run={run} node={drawerNode} now={now} close={() => setDrawer(undefined)} />
      )}
      {decision && decisionNode && currentGate && (
        <DecisionDialog
          path={path}
          run={run}
          node={decision.node}
          gate={currentGate}
          action={decision.action}
          stale={decisionStale}
          close={() => setDecision(undefined)}
          refresh={refresh}
          done={(label) => {
            setNotice(label)
            setDecision(undefined)
          }}
        />
      )}
    </section>
  )
}
