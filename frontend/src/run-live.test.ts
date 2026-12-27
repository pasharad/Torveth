import { describe, expect, it } from 'vitest'
import { starter } from './graph'
import {
  approvalBlockReason,
  checkApprovalDigest,
  createSseParser,
  decisionBody,
  elapsedFor,
  formatElapsed,
  isLegacyRun,
  nodeAgent,
  nodeModel,
  nodeReason,
  planNodeFor,
  tokenLabel,
  tokenTotal,
  type SseFrame,
} from './run-live'
import type { Approval, Run } from './run-model'

const approval: Approval = {
  ID: 'gate',
  Decision: '',
  Test: { Target: 'fixture/v1/healthy', Method: 'GET', Path: '/health', Expected: 200 },
  OutputDigest: 'sha256:' + 'a'.repeat(64),
}

const run: Run = {
  id: 'run-1',
  version: 'v',
  state: 'RUNNING',
  created_at: '',
  updated_at: '',
  digest: '',
  temporal_run: null,
  plan: {
    Graph: starter,
    GraphDigest: '',
    Framework: 'eino',
    Component: 'c',
    Scenario: 'healthy',
    Target: 'fixture/v1/healthy',
    Policy: 'demo-policy/rev1',
    Interpreter: 'RunDAGV4',
  },
  report: { GraphDigest: '', State: 'RUNNING', Nodes: {} },
}

describe('formatElapsed', () => {
  it('formats compact durations', () => {
    expect(formatElapsed(0)).toBe('0.0s')
    expect(formatElapsed(1200)).toBe('1.2s')
    expect(formatElapsed(59_949)).toBe('59.9s')
    expect(formatElapsed(59_999)).toBe('1m 00s')
    expect(formatElapsed(65_000)).toBe('1m 05s')
    expect(formatElapsed(3_600_000)).toBe('1h 00m')
    expect(formatElapsed(3_661_000)).toBe('1h 01m')
  })

  it('clamps invalid and negative values', () => {
    expect(formatElapsed(-50)).toBe('0.0s')
    expect(formatElapsed(Number.NaN)).toBe('0.0s')
    expect(formatElapsed(Number.POSITIVE_INFINITY)).toBe('0.0s')
  })
})

describe('elapsedFor', () => {
  const start = '2026-12-27T10:00:00.000Z'
  it('uses the finished timestamp when present', () => {
    expect(
      elapsedFor({ State: 'SUCCEEDED', StartedAt: start, FinishedAt: '2026-12-27T10:00:01.200Z' }, 0),
    ).toBe('1.2s')
  })
  it('ticks while running or waiting for approval', () => {
    const now = Date.parse('2026-12-27T10:00:05.000Z')
    expect(elapsedFor({ State: 'RUNNING', StartedAt: start }, now)).toBe('5.0s')
    expect(elapsedFor({ State: 'WAITING_APPROVAL', StartedAt: start }, now)).toBe('5.0s')
  })
  it('reports not recorded when timestamps are absent or incomplete', () => {
    expect(elapsedFor(undefined, 0)).toBe('not recorded')
    expect(elapsedFor({ State: 'SUCCEEDED' }, 0)).toBe('not recorded')
    expect(elapsedFor({ State: 'SUCCEEDED', StartedAt: 'not-a-date' }, 0)).toBe('not recorded')
    expect(elapsedFor({ State: 'PENDING', StartedAt: start }, 0)).toBe('not recorded')
  })
})

describe('token helpers', () => {
  const intelligence = {
    agent: 'test-planner',
    provider: 'gateway',
    model: 'aion/auto',
    summary: '',
    input_tokens: 800,
    output_tokens: 450,
    digest: '',
  }
  it('sums input and output tokens when present', () => {
    expect(tokenTotal({ State: 'SUCCEEDED', Intelligence: intelligence })).toBe(1250)
    expect(tokenTotal({ State: 'SUCCEEDED' })).toBeUndefined()
  })
  it('distinguishes deterministic nodes from legacy runs', () => {
    const total = (1250).toLocaleString()
    expect(tokenLabel({ State: 'SUCCEEDED', Intelligence: intelligence }, false)).toBe(total)
    expect(tokenLabel({ State: 'SUCCEEDED' }, false)).toBe('—')
    expect(tokenLabel({ State: 'SUCCEEDED' }, true)).toBe('not recorded')
  })
  it('detects legacy runs by interpreter or by missing per-node metadata', () => {
    expect(isLegacyRun(run)).toBe(false)
    expect(isLegacyRun({ ...run, plan: { ...run.plan, Interpreter: 'RunDAGV3' } })).toBe(true)
    const withoutInterpreter = { ...run, plan: { ...run.plan, Interpreter: undefined } }
    expect(
      isLegacyRun({
        ...withoutInterpreter,
        report: { GraphDigest: '', State: 'COMPLETED', Nodes: { spec: { State: 'SUCCEEDED' } } },
      }),
    ).toBe(true)
    expect(
      isLegacyRun({
        ...withoutInterpreter,
        report: {
          GraphDigest: '',
          State: 'COMPLETED',
          Nodes: { spec: { State: 'SUCCEEDED', StartedAt: '2026-12-27T10:00:00Z' } },
        },
      }),
    ).toBe(false)
  })
})

describe('node agent and model labels', () => {
  const pinned: Run = {
    ...run,
    plan: {
      ...run.plan,
      AgentPins: {
        plan: {
          agent: 'test-planner',
          agent_version: '11111111-1111-1111-1111-111111111111',
          agent_digest: 'sha256:agent',
          step_type: 'test-plan-creator',
          profile: 'profile-1',
          provider: 'gateway',
          model: 'aion/auto',
        },
      },
    },
  }
  it('prefers per-node intelligence and falls back to the agent pin', () => {
    expect(nodeAgent(pinned, 'plan')).toBe('test-planner / 11111111')
    expect(nodeModel(pinned, 'plan')).toBe('gateway / aion/auto')
    expect(
      nodeAgent(pinned, 'plan', {
        State: 'SUCCEEDED',
        Intelligence: {
          agent: 'planner-custom',
          agent_version: '22222222-2222-2222-2222-222222222222',
          provider: 'offline',
          model: 'local-model',
          summary: '',
          input_tokens: 1,
          output_tokens: 1,
          digest: '',
        },
      }),
    ).toBe('planner-custom / 22222222')
    expect(
      nodeModel(pinned, 'plan', {
        State: 'SUCCEEDED',
        Intelligence: {
          agent: 'planner-custom',
          provider: 'offline',
          model: 'local-model',
          summary: '',
          input_tokens: 1,
          output_tokens: 1,
          digest: '',
        },
      }),
    ).toBe('offline / local-model')
  })
  it('shows placeholders when nothing is pinned', () => {
    expect(nodeAgent(run, 'plan')).toBe('—')
    expect(nodeModel(run, 'plan')).toBe('Deterministic')
  })
})

describe('approval digest and decision body', () => {
  it('checks the plan output digest against the approval binding', () => {
    expect(checkApprovalDigest(undefined, undefined)).toBe('legacy')
    expect(checkApprovalDigest('sha256:a', undefined)).toBe('missing')
    expect(checkApprovalDigest('sha256:a', { digest: 'sha256:a', available: false })).toBe('unavailable')
    expect(checkApprovalDigest('sha256:a', { digest: 'sha256:b', available: true })).toBe('mismatch')
    expect(checkApprovalDigest('sha256:a', { digest: 'sha256:a', available: true })).toBe('match')
  })
  it('includes digest only when the approval has one', () => {
    expect(decisionBody(approval, 'approve', '  Looks right  ')).toEqual({
      id: 'gate',
      action: 'approve',
      reason: 'Looks right',
      digest: approval.OutputDigest,
    })
    const legacy = { ...approval, OutputDigest: undefined }
    const body = decisionBody(legacy, 'reject', 'Stop')
    expect(body).toEqual({ id: 'gate', action: 'reject', reason: 'Stop' })
    expect('digest' in body).toBe(false)
  })
  it('finds the upstream plan node and keeps the external target guard', () => {
    expect(planNodeFor(run, 'review')).toBe('plan')
    expect(planNodeFor({ ...run, plan: { ...run.plan, Graph: { ...starter, edges: [] } } }, 'review')).toBe(
      undefined,
    )
    expect(approvalBlockReason(run, approval)).toBeUndefined()
    expect(
      approvalBlockReason(
        { ...run, plan: { ...run.plan, Execution: { environment: 'e', name: 'n', target: 'other', mode: 'local', adapter: 'http' } } },
        approval,
      ),
    ).toContain('differs from the pinned execution target')
    expect(
      approvalBlockReason({ ...run, plan: { ...run.plan, Scenario: 'external' } }, approval),
    ).toContain('Execution details are missing')
  })
})

describe('nodeReason', () => {
  it('describes failed and not-executed states in plain words', () => {
    expect(nodeReason({ State: 'FAILED', Summary: 'HTTP 503 was not expected.' })).toBe(
      'Failed: HTTP 503 was not expected.',
    )
    expect(nodeReason({ State: 'FAILED' })).toBe('Failed. No reason was recorded.')
    expect(nodeReason({ State: 'SKIPPED' })).toBe(
      'Skipped because an upstream step was skipped or rejected.',
    )
    expect(nodeReason({ State: 'BLOCKED' })).toContain('Blocked')
    expect(nodeReason({ State: 'SUCCEEDED' })).toBeUndefined()
  })
})

describe('SSE parser', () => {
  it('parses a complete frame and keeps the event id', () => {
    const frames: SseFrame[] = []
    const parser = createSseParser((frame) => frames.push(frame))
    parser.push('id: 7\nevent: run\ndata: {"state":"RUNNING"}\n\n')
    expect(frames).toEqual([{ id: '7', event: 'run', data: '{"state":"RUNNING"}' }])
  })

  it('handles chunks split mid-line and mid-CRLF, comments and multi-line data', () => {
    const frames: SseFrame[] = []
    const parser = createSseParser((frame) => frames.push(frame))
    const raw =
      ': keepalive\r\n\r\n' +
      'id: 3\r\nevent: run\r\ndata: line one\r\ndata: line two\r\n\r\n' +
      'event: end\ndata: {"seq":3}\n\n'
    for (let i = 0; i < raw.length; i += 5) parser.push(raw.slice(i, i + 5))
    parser.flush()
    expect(frames).toEqual([
      { id: '3', event: 'run', data: 'line one\nline two' },
      { id: '3', event: 'end', data: '{"seq":3}' },
    ])
  })

  it('dispatches multiple frames in one chunk and flushes a trailing frame', () => {
    const frames: SseFrame[] = []
    const parser = createSseParser((frame) => frames.push(frame))
    parser.push('data: first\n\ndata: second\n\n')
    parser.push('id: 9\nevent: run\ndata: tail')
    parser.flush()
    expect(frames.map((frame) => frame.data)).toEqual(['first', 'second', 'tail'])
    expect(frames[2]).toEqual({ id: '9', event: 'run', data: 'tail' })
  })

  it('ignores comments and empty keepalive blocks', () => {
    const frames: SseFrame[] = []
    const parser = createSseParser((frame) => frames.push(frame))
    parser.push(': keepalive\n\n: another\n\n')
    parser.flush()
    expect(frames).toEqual([])
  })
})
