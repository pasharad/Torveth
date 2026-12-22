import { expect, it } from 'vitest'
import { conditionalStarter, starter } from './graph'
import {
  type Run,
  type TestCase,
  testRows,
  testStatus,
  runStatus,
  approvals,
  terminal,
  conditionOutput,
  wireExecution,
  nodeStatus,
} from './run-model'

const test: TestCase = { Method: 'GET', Path: '/health', Expected: 200, Target: 'fixture/v1/unavailable' }
const evidence = { Actual: 503, Verdict: 'FAIL', BodyDigest: 'digest' }
const run: Run = {
  id: 'test',
  version: 'version',
  state: 'COMPLETED',
  created_at: '',
  updated_at: '',
  digest: '',
  temporal_run: null,
  plan: {
    Graph: starter,
    GraphDigest: '',
    Component: '',
    Framework: 'eino',
    Scenario: 'unavailable',
    Target: test.Target,
    Policy: '',
  },
  report: {
    GraphDigest: '',
    State: 'SUCCEEDED',
    Nodes: {
      review: { State: 'SUCCEEDED', Approval: { ID: 'gate', Decision: 'approve', Test: test } },
      execute: { State: 'SUCCEEDED', Evidence: evidence },
      report: { State: 'SUCCEEDED', Evidence: evidence },
      triage: { State: 'SUCCEEDED', Summary: 'Observed an unavailable HTTP fixture.' },
    },
  },
}

it('renders one outcome per HTTP node and separates execution status from its verdict', () => {
  expect(testRows(run)).toEqual([
    { id: 'execute', state: 'SUCCEEDED', test, evidence, summary: 'Observed an unavailable HTTP fixture.' },
  ])
  expect(runStatus(run.state).label).toBe('Completed')
  expect(testStatus(testRows(run)[0]).label).toBe('Test failed')
})
it('keeps missing and skipped outcomes separate', () => {
  expect(terminal('OUTCOME_UNKNOWN')).toBe(true)
  expect(runStatus('OUTCOME_UNKNOWN').label).toBe('Outcome unknown')
  expect(testStatus(testRows({ ...run, report: null })[0]).label).toBe('Outcome unknown')
  expect(testStatus({ id: 'execute', state: 'SKIPPED' }).label).toBe('Skipped')
})
it('exposes a gate only when its projection is waiting and undecided', () => {
  expect(approvals(run)[0].pending).toBe(false)
  const undecided = {
    ...run,
    report: {
      ...run.report!,
      Nodes: { review: { State: 'WAITING_APPROVAL', Approval: { ID: 'gate', Decision: '', Test: test } } },
    },
  }
  expect(approvals(undecided)[0].pending).toBe(true)
})

it.each(['PASS', 'FAIL'] as const)(
  'shows the %s path and attributes one test result to its HTTP node',
  (verdict) => {
    const active = verdict === 'PASS' ? 'pass' : 'fail'
    const inactive = active === 'pass' ? 'fail' : 'pass'
    const result = { ...evidence, Verdict: verdict }
    const graph = conditionalStarter
    const projected: Run = {
      ...run,
      plan: { ...run.plan, Graph: graph },
      report: {
        ...run.report!,
        Nodes: {
          review: run.report!.Nodes.review,
          execute: { State: 'SUCCEEDED', Evidence: result },
          verdict: { State: 'SUCCEEDED', Evidence: result },
          [`triage-${active}`]: { State: 'SUCCEEDED', Summary: 'Recorded summary' },
          [`triage-${inactive}`]: { State: 'SKIPPED', Summary: 'Unused summary' },
          merge: { State: 'SUCCEEDED', Summary: 'Recorded summary' },
          report: { State: 'SUCCEEDED', Evidence: result },
        },
      },
    }
    const wire = (from: string, output: string) =>
      graph.edges.find((e) => e.from === from && e.output === output)!
    expect(conditionOutput(projected, 'verdict')).toBe(active)
    expect(wireExecution(projected, wire('verdict', active))).toBe('observed')
    expect(wireExecution(projected, wire('verdict', inactive))).toBe('skipped')
    expect(wireExecution(projected, wire(`triage-${inactive}`, 'analysis'))).toBe('skipped')
    expect(wireExecution(projected, wire('merge', 'analysis'))).toBe('observed')
    expect(testRows(projected)).toEqual([
      { id: 'execute', state: 'SUCCEEDED', test, evidence: result, summary: 'Recorded summary' },
    ])
    expect(wireExecution({ ...projected, report: null }, wire('verdict', active))).toBe('unconfirmed')
    expect(nodeStatus(undefined).label).toBe('No status reported')
  },
)
