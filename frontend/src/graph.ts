import example from '../../examples/api-qa.json' with { type: 'json' }

type Extensions = Record<string, unknown>
export type GraphPosition = { x: number; y: number } & Extensions
export type NodeConfig = { version: unknown; label?: unknown; timeout_seconds?: unknown } & Extensions
export type Step = { id: string; component: string; config?: unknown; position?: unknown } & Extensions
export type Wire = { from: string; output: string; to: string; input: string } & Extensions
export type Graph = { version: string; nodes: Step[]; edges: Wire[] } & Extensions
export type Draft = { id: string; name: string; revision: number; graph: unknown }
export type Version = {
  id: string
  draft: string
  revision: number
  component: string
  digest: string
  graph: Graph
  config?: unknown
}
export type Issue = { message: string; node?: string }
type Ports = Record<string, string>
type Descriptor = { name: string; inputs: Ports; outputs: Ports }

// Mirrors the closed fixture catalog in internal/graph/graph.go. Control is authoritative.
export const catalog: Readonly<Record<string, Descriptor>> = {
  'spec@1.0.0': { name: 'API spec', inputs: {}, outputs: { spec: 'Spec' } },
  'retrieve@1.0.0': { name: 'Retrieve context', inputs: { spec: 'Spec' }, outputs: { context: 'Context' } },
  'filter@1.0.0': { name: 'Filter context', inputs: { context: 'Context' }, outputs: { context: 'Context' } },
  'planner@1.0.0': {
    name: 'Plan tests',
    inputs: { spec: 'Spec', context: 'Context' },
    outputs: { plan: 'TestPlan' },
  },
  'approval@1.0.0': {
    name: 'Review plan',
    inputs: { plan: 'TestPlan' },
    outputs: { approved: 'ApprovedPlan' },
  },
  'generate@1.0.0': {
    name: 'Generate tests',
    inputs: { plan: 'ApprovedPlan' },
    outputs: { tests: 'TestSuite' },
  },
  'http@1.0.0': { name: 'Run HTTP test', inputs: { tests: 'TestSuite' }, outputs: { result: 'TestResult' } },
  'condition@1.0.0': {
    name: 'Branch on test verdict',
    inputs: { result: 'TestResult' },
    outputs: { pass: 'TestResult', fail: 'TestResult' },
  },
  'triage@1.0.0': {
    name: 'Triage result',
    inputs: { result: 'TestResult' },
    outputs: { analysis: 'Analysis' },
  },
  'merge@1.0.0': {
    name: 'Merge analyses',
    inputs: { left: 'Analysis', right: 'Analysis' },
    outputs: { analysis: 'Analysis' },
  },
  'report@1.0.0': {
    name: 'Summarize results',
    inputs: { result: 'TestResult', analysis: 'Analysis' },
    outputs: {},
  },
}
export const descriptor = (ref: string) => (Object.hasOwn(catalog, ref) ? catalog[ref] : undefined)
export const starter: Graph = example
export const conditionalStarter: Graph = {
  ...starter,
  nodes: starter.nodes.flatMap((n) =>
    n.component === 'triage@1.0.0'
      ? [
          { id: 'verdict', component: 'condition@1.0.0' },
          {
            id: 'triage-pass',
            component: 'triage@1.0.0',
            config: { version: 1, label: 'Triage passing test' },
          },
          {
            id: 'triage-fail',
            component: 'triage@1.0.0',
            config: { version: 1, label: 'Triage failing test' },
          },
          { id: 'merge', component: 'merge@1.0.0' },
        ]
      : [n],
  ),
  edges: [
    ...starter.edges.filter((e) => e.from !== 'triage' && e.to !== 'triage'),
    { from: 'execute', output: 'result', to: 'verdict', input: 'result' },
    { from: 'verdict', output: 'pass', to: 'triage-pass', input: 'result' },
    { from: 'verdict', output: 'fail', to: 'triage-fail', input: 'result' },
    { from: 'triage-pass', output: 'analysis', to: 'merge', input: 'left' },
    { from: 'triage-fail', output: 'analysis', to: 'merge', input: 'right' },
    { from: 'merge', output: 'analysis', to: 'report', input: 'analysis' },
  ],
}
export const validId = (id: string) => /^[a-z][a-z0-9_-]{0,63}$/.test(id)
export const positionLimit = 100_000
export const supportsTimeout = (component: string) => ['http@1.0.0', 'triage@1.0.0'].includes(component)
// Agent step type served by each agent-capable component (mirrors the
// control plane's publish-time pinning rules).
export const stepTypeByComponent: Readonly<Record<string, string>> = {
  'retrieve@1.0.0': 'knowledge-retrieval',
  'planner@1.0.0': 'test-plan-creator',
  'generate@1.0.0': 'test-case-creator',
  'triage@1.0.0': 'failure-analyzer',
  'report@1.0.0': 'report-writer',
  'http@1.0.0': 'test-executor',
}
export const agentCapable = (component: string) => component in stepTypeByComponent
export const validUuid = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
const record = (value: unknown): value is Extensions =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const coordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= positionLimit
export const readPosition = (value: unknown): GraphPosition | undefined =>
  record(value) && coordinate(value.x) && coordinate(value.y) ? (value as GraphPosition) : undefined
export const readConfig = (value: unknown): NodeConfig | undefined =>
  record(value) && value.version === 1 ? (value as NodeConfig) : undefined
export const nodeLabel = (node: Step) => {
  const label = readConfig(node.config)?.label
  return (typeof label === 'string' && label.trim()) || descriptor(node.component)?.name || node.component
}
export const validLabel = (value: unknown): value is string =>
  typeof value === 'string' && !!value.trim() && [...value].length <= 80
export const validTimeout = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 30

export function reviseSettings(
  node: Step,
  label: string | undefined,
  timeout: number | undefined,
  agentVersion: string | undefined = undefined,
  modelProfile: string | undefined = undefined,
): Step {
  const current = readConfig(node.config)
  if (node.config != null && !current) return node
  if (!current && label === undefined && timeout === undefined && !agentVersion && !modelProfile) return node
  const config: NodeConfig = { ...current, version: 1 }
  if (label === undefined) delete config.label
  else config.label = label
  if (timeout === undefined) delete config.timeout_seconds
  else config.timeout_seconds = timeout
  if (!agentVersion) delete config.agent_version
  else config.agent_version = agentVersion
  if (!modelProfile) delete config.model_profile
  else config.model_profile = modelProfile
  return { ...node, config }
}

export function moveNode(node: Step, position: { x: number; y: number }): Step {
  const limit = (v: number) => Math.min(positionLimit, Math.max(-positionLimit, v))
  return {
    ...node,
    position: { ...(record(node.position) ? node.position : {}), x: limit(position.x), y: limit(position.y) },
  }
}

export function parseGraph(input: unknown): Graph | undefined {
  const matches = (value: unknown, keys: string[]) =>
    record(value) && keys.every((k) => Object.hasOwn(value, k) && typeof value[k] === 'string')
  const g = input as Graph | undefined
  if (
    !record(input) ||
    !g ||
    typeof g.version !== 'string' ||
    !Array.isArray(g.nodes) ||
    !Array.isArray(g.edges) ||
    !g.nodes.every((n) => matches(n, ['id', 'component'])) ||
    !g.edges.every((e) => matches(e, ['from', 'output', 'to', 'input'])) ||
    new Set(g.nodes.map((n) => n.id)).size !== g.nodes.length
  )
    return undefined
  return g
}

function wireIssue(g: Graph, w: Wire) {
  const node = (id: string) => g.nodes.find((n) => n.id === id)
  const from = node(w.from),
    to = node(w.to)
  const output = from && descriptor(from.component)?.outputs
  const input = to && descriptor(to.component)?.inputs
  if (!output || !input || !Object.hasOwn(output, w.output) || !Object.hasOwn(input, w.input))
    return 'Connection refers to a missing node or port.'
  if (output[w.output] !== input[w.input]) return `${output[w.output]} cannot connect to ${input[w.input]}.`
}

export function connectionIssue(g: Graph, w: Wire, replace = -1) {
  const issue = wireIssue(g, w)
  if (issue) return issue
  const existing = g.edges.filter((_, i) => i !== replace)
  if (existing.some((e) => e.to === w.to && e.input === w.input))
    return `Input ${w.to}.${w.input} already has a connection.`
  const pending = [w.to],
    seen = new Set<string>()
  while (pending.length) {
    const id = pending.pop()!
    if (id === w.from) return 'This connection would create a cycle.'
    if (seen.has(id)) continue
    seen.add(id)
    for (const e of existing) if (e.from === id) pending.push(e.to)
  }
}

export function validate(g: Graph): Issue[] {
  const issues: Issue[] = []
  if (g.version !== starter.version) issues.push({ message: 'Unsupported graph version.' })
  if (g.nodes.length > 128) issues.push({ message: 'Use at most 128 nodes.' })
  for (const n of g.nodes) {
    if (!validId(n.id))
      issues.push({
        node: n.id,
        message: `${n.id}: use a lowercase letter followed by lowercase letters, digits, underscores or hyphens.`,
      })
    if (!descriptor(n.component))
      issues.push({ node: n.id, message: `${n.id}: unknown component ${n.component}.` })
    if (n.position != null && !readPosition(n.position))
      issues.push({ node: n.id, message: `${n.id}: set both coordinates between −100,000 and 100,000.` })
    if (n.config != null) {
      const config = readConfig(n.config)
      if (!config) issues.push({ node: n.id, message: `${n.id}: unsupported node settings version.` })
      else {
        if (config.label != null && !validLabel(config.label))
          issues.push({ node: n.id, message: `${n.id}: use a label between 1 and 80 characters.` })
        if (
          config.timeout_seconds != null &&
          (!supportsTimeout(n.component) || !validTimeout(config.timeout_seconds))
        )
          issues.push({
            node: n.id,
            message: `${n.id}: only HTTP and triage nodes accept a timeout of 1 to 30 whole seconds.`,
          })
      }
    }
  }
  const entries = g.nodes.filter(
    (n) => descriptor(n.component) && Object.keys(descriptor(n.component)!.inputs).length === 0,
  )
  if (!entries.length) issues.push({ message: 'Add one API spec entry node.' })
  if (entries.length > 1) issues.push({ node: entries[1].id, message: 'Use one API spec entry node.' })
  const validEdges: Wire[] = []
  for (const w of g.edges) {
    const issue = connectionIssue({ ...g, edges: validEdges }, w)
    if (issue)
      issues.push({
        node: g.nodes.find((n) => n.id === w.to)?.id,
        message: `${w.from}.${w.output} to ${w.to}.${w.input}: ${issue}`,
      })
    else validEdges.push(w)
  }
  for (const n of g.nodes)
    for (const port of Object.keys(descriptor(n.component)?.inputs ?? {})) {
      if (!validEdges.some((e) => e.to === n.id && e.input === port))
        issues.push({ node: n.id, message: `${n.id}: connect the required ${port} input.` })
    }
  return issues
}

export function layout(g: Graph) {
  const depth = new Map<string, number>(),
    positions = new Map<string, { x: number; y: number }>(),
    rows = new Map<number, number>()
  const known = new Set(g.nodes.map((n) => n.id))
  for (let pass = 0; pass < g.nodes.length; pass++) {
    let changed = false
    for (const n of g.nodes) {
      if (depth.has(n.id)) continue
      const parents = g.edges.filter((e) => e.to === n.id && known.has(e.from)).map((e) => depth.get(e.from))
      if (parents.some((d) => d === undefined)) continue
      depth.set(n.id, Math.max(-1, ...parents.map((d) => d!)) + 1)
      changed = true
    }
    if (!changed) break
  }
  for (const n of g.nodes) {
    const level = depth.get(n.id) ?? 0,
      row = rows.get(level) ?? 0
    positions.set(n.id, readPosition(n.position) ?? { x: level * 280, y: row * 200 })
    rows.set(level, row + 1)
  }
  return positions
}
