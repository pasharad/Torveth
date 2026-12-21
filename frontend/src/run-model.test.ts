import { expect, it } from 'vitest'
import { starter } from './graph'
import { type Run, type TestCase, testRows, testStatus, runStatus, approvals, terminal } from './run-model'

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
