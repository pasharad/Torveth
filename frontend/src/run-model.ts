import type { Graph } from './graph'

export type Scenario = 'healthy' | 'unavailable'
export type DecisionAction = 'approve' | 'reject'
export type TestCase = { Target: string; Method: string; Path: string; Expected: number }
export type Approval = {
  ID: string
  Test: TestCase
  Decision: string
  Actor?: string
  Reason?: string
  DecidedAt?: string
}
export type Evidence = { Actual: number; Verdict: string; BodyDigest: string }
export type NodeStatus = {
  State: string
  Approval?: Approval
  Evidence?: Evidence
  Summary?: string
  ExecutionID?: string
}
export type Report = { GraphDigest: string; State: string; Nodes: Record<string, NodeStatus> }
export type RunListEntry = { id: string; version: string; state: string; created_at: string }
export type Run = RunListEntry & {
  plan: {
    Graph: Graph
    GraphDigest: string
    Framework: string
    Component: string
    Scenario: Scenario
    Target: string
    Policy: string
  }
  digest: string
  temporal_run: string | null
  updated_at: string
  report: Report | null
}
export type RunEvent = { seq: number; state: string; report: Report | null; occurred_at: string }
export type TestRow = { id: string; state?: string; evidence?: Evidence; test?: TestCase; summary?: string }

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
      const triage = nodes.find(
        (step) =>
          step.component === 'triage@1.0.0' && source(step.id, 'result') === n.id && status[step.id]?.Summary,
      )
      return {
        id: n.id,
        state: status[n.id]?.State,
        evidence: status[n.id]?.Evidence,
        test: gate ? status[gate]?.Approval?.Test : undefined,
        summary: triage ? status[triage.id]?.Summary : undefined,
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
