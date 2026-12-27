import type { Graph, Wire } from './graph'
import type { Execution, SpecInput } from './gateway'

export type Scenario = 'healthy' | 'unavailable'
export type DecisionAction = 'approve' | 'reject'
export type TestCase = { Target: string; Method: string; Path: string; Expected: number }
export type Approval = {
  ID: string
  Test: TestCase
  Decision: string
  OutputDigest?: string
  Actor?: string
  Reason?: string
  DecidedAt?: string
}
export type Evidence = { Actual: number; Verdict: string; BodyDigest: string }
export type NodeIntelligence = {
  agent: string
  agent_version?: string
  step_type?: string
  provider: string
  model: string
  summary: string
  input_tokens: number
  output_tokens: number
  digest: string
}
export type NodeStatus = {
  State: string
  Approval?: Approval
  Evidence?: Evidence
  Summary?: string
  ExecutionID?: string
  StartedAt?: string
  FinishedAt?: string
  Intelligence?: NodeIntelligence
}
export type AgentPin = {
  agent: string
  agent_version: string
  agent_digest: string
  step_type: string
  profile?: string
  provider?: string
  model?: string
}
export type Report = { GraphDigest: string; State: string; Nodes: Record<string, NodeStatus> }
// Non-secret model profile reference pinned into the plan at run start
// (Phase 6). Lowercase keys mirror the backend IntelligenceRef JSON tags.
export type IntelligenceRef = { profile: string; provider: string; model: string }
export type Citation = {
  source: string
  document: string
  title: string
  version: string
  chunk: number
  digest: string
  excerpt: string
}
export type RunIntelligenceOutput = {
  summary: string
  target: string
  method: string
  path: string
  expected: number
  actual: number
  verdict: string
  analysis?: string
}
export type RunIntelligence = {
  node: string
  agent: string
  provider: string
  model: string
  output: RunIntelligenceOutput
  citations: Citation[]
  digest: string
  created_at: string
}
export type RunListEntry = { id: string; version: string; state: string; created_at: string }
export type StepOutput = {
  node: string
  step_type: string
  schema: string
  schema_version: number
  digest: string
  size_bytes: number
  agent_version: string
  provider: string
  model: string
  created_at: string
  expires_at: string
  available: boolean
  csv: boolean
  summary: string
}
export type Run = RunListEntry & {
  plan: {
    Graph: Graph
    GraphDigest: string
    Framework: string
    Component: string
    Scenario: Scenario | 'external'
    Execution?: Execution
    Intelligence?: IntelligenceRef
    AgentPins?: Record<string, AgentPin>
    Interpreter?: string
    Target: string
    Policy: string
    Config?: unknown
    Spec?: SpecInput | null
  }
  digest: string
  temporal_run: string | null
  updated_at: string
  report: Report | null
}
export type RunEvent = { seq: number; state: string; report: Report | null; occurred_at: string }
export type TestRow = { id: string; state?: string; evidence?: Evidence; test?: TestCase; summary?: string }

export type EdgeExecution = 'observed' | 'skipped' | 'unconfirmed'

export function nodeStatus(state?: string): { label: string; tone?: string } {
  switch (state) {
    case 'PENDING':
      return { label: 'Pending' }
    case 'RUNNING':
      return { label: 'Running' }
    case 'WAITING_APPROVAL':
      return { label: 'Waiting for approval', tone: 'warning' }
    case 'SUCCEEDED':
      return { label: 'Succeeded', tone: 'success' }
    case 'FAILED':
      return { label: 'Failed', tone: 'error' }
    case 'SKIPPED':
      return { label: 'Skipped' }
    case 'BLOCKED':
      return { label: 'Blocked', tone: 'warning' }
    case 'CANCELLED':
      return { label: 'Cancelled' }
    case undefined:
      return { label: 'No status reported' }
    default:
      return { label: 'Status unknown', tone: 'warning' }
  }
}

// Conditions route the original TestResult. Only traverse outputs consistent
// with the recorded verdict and the projected condition state.
function resultSource(run: Run, consumer: string): string | undefined {
  const { nodes, edges } = run.plan.Graph
  const statuses = run.report?.Nodes
  const resultInput = (id: string) => edges.find((e) => e.to === id && e.input === 'result')
  let wire = resultInput(consumer)
  const visited = new Set<string>()
  const conditions: Wire[] = []
  while (wire && !visited.has(wire.from)) {
    const { from, output } = wire
    visited.add(from)
    const component = nodes.find((n) => n.id === from)?.component
    if (component === 'http@1.0.0' && output === 'result') {
      const verdict = statuses?.[from]?.Evidence?.Verdict
      const selected = verdict === 'PASS' ? 'pass' : verdict === 'FAIL' ? 'fail' : undefined
      return conditions.every((w) => statuses?.[w.from]?.State === 'SUCCEEDED' && selected === w.output)
        ? from
        : undefined
    }
    if (component !== 'condition@1.0.0') return
    conditions.push(wire)
    wire = resultInput(from)
  }
}

export function conditionOutput(run: Run, node: string): 'pass' | 'fail' | undefined {
  const statuses = run.report?.Nodes
  if (statuses?.[node]?.State !== 'SUCCEEDED') return
  const recorded = statuses[node]?.Evidence?.Verdict
  if (recorded === 'PASS') return 'pass'
  if (recorded === 'FAIL') return 'fail'
  const upstream = resultSource(run, node)
  const verdict = upstream && statuses[upstream]?.Evidence?.Verdict
  return verdict === 'PASS' ? 'pass' : verdict === 'FAIL' ? 'fail' : undefined
}

export function wireExecution(run: Run, wire: Wire): EdgeExecution {
  const statuses = run.report?.Nodes
  const source = statuses?.[wire.from]?.State
  const target = statuses?.[wire.to]?.State
  if (source === 'SKIPPED') return 'skipped'
  if (source !== 'SUCCEEDED') return 'unconfirmed'
  if (run.plan.Graph.nodes.some((n) => n.id === wire.from && n.component === 'condition@1.0.0')) {
    const selected = conditionOutput(run, wire.from)
    return selected ? (selected === wire.output ? 'observed' : 'skipped') : 'unconfirmed'
  }
  if (target === 'SKIPPED') return 'skipped'
  if (target && ['RUNNING', 'WAITING_APPROVAL', 'SUCCEEDED', 'FAILED'].includes(target)) return 'observed'
  return 'unconfirmed'
}

export const active = (state: string | undefined) =>
  !!state && ['PENDING_START', 'RUNNING', 'WAITING_APPROVAL', 'CANCELLING'].includes(state)
export const terminal = (state: string | undefined) =>
  !!state && ['COMPLETED', 'CANCELLED', 'FAILED', 'OUTCOME_UNKNOWN'].includes(state)
export const canCancel = (state: string) => ['PENDING_START', 'RUNNING', 'WAITING_APPROVAL'].includes(state)
export function runStatus(state: string | undefined): { label: string; tone?: string } {
  switch (state) {
    case 'PENDING_START':
      return { label: 'Queued' }
    case 'RUNNING':
      return { label: 'Running' }
    case 'WAITING_APPROVAL':
      return { label: 'Waiting for approval', tone: 'warning' }
    case 'CANCELLING':
      return { label: 'Cancelling', tone: 'warning' }
    case 'CANCELLED':
      return { label: 'Cancelled' }
    case 'COMPLETED':
      return { label: 'Completed' }
    case 'FAILED':
      return { label: 'Execution failed', tone: 'error' }
    case 'OUTCOME_UNKNOWN':
      return { label: 'Outcome unknown', tone: 'warning' }
    default:
      return { label: 'Status unknown', tone: 'warning' }
  }
}
export function testStatus(row: TestRow): { label: string; tone?: string } {
  if (row.evidence?.Verdict === 'PASS') return { label: 'Passed', tone: 'success' }
  if (row.evidence?.Verdict === 'FAIL') return { label: 'Test failed', tone: 'error' }
  if (row.state === 'SKIPPED') return { label: 'Skipped' }
  if (row.state === 'PENDING' || row.state === 'RUNNING') return { label: 'Awaiting result' }
  return { label: 'Outcome unknown', tone: 'warning' }
}

// Approval metadata is attributable to a specific HTTP node only if that node
// consumes the generator whose approved plan comes from the recorded gate.
export function testRows(run: Run): TestRow[] {
  const { nodes, edges } = run.plan.Graph
  const status = run.report?.Nodes ?? {}
  const source = (id: string, input: string) => edges.find((e) => e.to === id && e.input === input)?.from
  return nodes
    .filter((n) => n.component === 'http@1.0.0')
    .map((n) => {
      const generator = source(n.id, 'tests')
      const gate = generator && source(generator, 'plan')
      const summaries = nodes
        .filter(
          (step) =>
            step.component === 'triage@1.0.0' &&
            status[step.id]?.State === 'SUCCEEDED' &&
            resultSource(run, step.id) === n.id &&
            status[step.id]?.Summary,
        )
        .map((step) => status[step.id].Summary!)
      return {
        id: n.id,
        state: status[n.id]?.State,
        evidence: status[n.id]?.Evidence,
        test: gate ? status[gate]?.Approval?.Test : undefined,
        summary: summaries.length ? summaries.join('\n') : undefined,
      }
    })
}

export function approvals(run: Run) {
  const statuses = run.report?.Nodes ?? {}
  return run.plan.Graph.nodes.flatMap((n) => {
    const approval = statuses[n.id]?.Approval
    return approval
      ? [{ name: n.id, pending: !approval.Decision && statuses[n.id].State === 'WAITING_APPROVAL', approval }]
      : []
  })
}
export function date(value: string) {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString()
}
