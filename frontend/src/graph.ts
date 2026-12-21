import example from '../../examples/api-qa.json'

export type Step = { id: string; component: string }
export type Wire = { from: string; output: string; to: string; input: string }
export type Graph = { version: string; nodes: Step[]; edges: Wire[] }
export type Draft = { id: string; name: string; revision: number; graph: unknown }
export type Version = {
  id: string
  draft: string
  revision: number
  component: string
  digest: string
  graph: Graph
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
  'triage@1.0.0': {
    name: 'Triage result',
    inputs: { result: 'TestResult' },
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
export const validId = (id: string) => /^[a-z][a-z0-9_-]{0,63}$/.test(id)

export function parseGraph(input: unknown): Graph | undefined {
  const matches = (value: unknown, keys: string[]) =>
    !!value &&
    typeof value === 'object' &&
    Object.keys(value).length === keys.length &&
    keys.every((k) => Object.hasOwn(value, k) && typeof (value as Record<string, unknown>)[k] === 'string')
  const g = input as Graph | undefined
  if (
    !g ||
    typeof g.version !== 'string' ||
    Object.keys(g).length !== 3 ||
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
    positions.set(n.id, { x: level * 270, y: row * 190 })
    rows.set(level, row + 1)
  }
  return positions
}
