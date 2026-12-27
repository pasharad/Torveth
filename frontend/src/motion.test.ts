import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ASSEMBLY_STAGGER_LIMIT,
  MAX_ENVELOPES,
  assignAssembly,
  assemblyIndex,
  detectMoments,
  motionEnabled,
  planHandovers,
  statesOf,
  type MotionEdge,
} from './motion'

describe('card assembly scheduling', () => {
  it('caps the stagger index at 12 nodes so the rest animate together', () => {
    expect(assemblyIndex(0)).toBe(0)
    expect(assemblyIndex(11)).toBe(11)
    expect(assemblyIndex(12)).toBe(ASSEMBLY_STAGGER_LIMIT)
    expect(assemblyIndex(49)).toBe(ASSEMBLY_STAGGER_LIMIT)
    expect(assemblyIndex(-3)).toBe(0)
  })

  it('staggers the initial flow and animates later additions on their own', () => {
    const ids = Array.from({ length: 15 }, (_, i) => `n${i}`)
    const initial = assignAssembly(new Map(), ids)
    expect([...initial.keys()]).toEqual(ids)
    expect(initial.get('n0')).toBe(0)
    expect(initial.get('n11')).toBe(11)
    expect(initial.get('n12')).toBe(12)
    expect(initial.get('n14')).toBe(12)

    const added = assignAssembly(initial, [...ids, 'added'])
    expect(added.get('added')).toBe(0)
    expect(added.get('n5')).toBe(5)
    expect(initial.has('added')).toBe(false)
  })

  it('keeps existing assembly indexes when a node is removed and the flow rerenders', () => {
    const first = assignAssembly(new Map(), ['a', 'b', 'c'])
    const next = assignAssembly(first, ['a', 'c'])
    expect(next.get('a')).toBe(0)
    expect(next.get('c')).toBe(2)
    expect(next.has('b')).toBe(true)
  })
})

describe('node state snapshots', () => {
  it('maps graph nodes to their reported state and treats missing status as unknown', () => {
    const nodes = [{ id: 'spec' }, { id: 'plan' }, { id: 'review' }]
    expect(statesOf(nodes, { spec: { State: 'SUCCEEDED' }, plan: { State: 'RUNNING' } })).toEqual({
      spec: 'SUCCEEDED',
      plan: 'RUNNING',
      review: '',
    })
    expect(statesOf(nodes, undefined)).toEqual({ spec: '', plan: '', review: '' })
  })

  it('reads legacy node projections without per-node timestamps or intelligence', () => {
    const legacyNodes = { spec: { State: 'SUCCEEDED', Summary: 'Parsed.' }, report: { State: 'SUCCEEDED' } }
    expect(statesOf([{ id: 'spec' }, { id: 'report' }], legacyNodes)).toEqual({
      spec: 'SUCCEEDED',
      report: 'SUCCEEDED',
    })
  })
})

describe('success and failure moments', () => {
  it('never fires on the first snapshot', () => {
    expect(detectMoments(undefined, { spec: 'SUCCEEDED', execute: 'FAILED' })).toEqual({
      success: [],
      failure: [],
    })
  })

  it('fires once when a node transitions into SUCCEEDED or FAILED', () => {
    expect(
      detectMoments(
        { spec: 'RUNNING', execute: 'RUNNING', plan: 'PENDING' },
        { spec: 'SUCCEEDED', execute: 'FAILED', plan: 'PENDING' },
      ),
    ).toEqual({ success: ['spec'], failure: ['execute'] })
    const settled = { spec: 'SUCCEEDED', execute: 'FAILED' }
    expect(detectMoments(settled, settled)).toEqual({ success: [], failure: [] })
  })

  it('counts a node that skipped intermediate states as a transition into its final state', () => {
    expect(detectMoments({ spec: '' }, { spec: 'SUCCEEDED' })).toEqual({
      success: ['spec'],
      failure: [],
    })
    expect(detectMoments({ spec: 'PENDING' }, { spec: 'SUCCEEDED' })).toEqual({
      success: ['spec'],
      failure: [],
    })
  })
})

const edges: MotionEdge[] = [
  { id: 'e-spec-plan', from: 'spec', to: 'plan', input: 'spec' },
  { id: 'e-knowledge-plan', from: 'knowledge', to: 'plan', input: 'context' },
  { id: 'e-plan-review', from: 'plan', to: 'review', input: 'plan' },
  { id: 'e-review-generate', from: 'review', to: 'generate', input: 'plan' },
  { id: 'e-generate-execute', from: 'generate', to: 'execute', input: 'tests' },
]

describe('output envelope scheduling', () => {
  it('never fires on the first snapshot', () => {
    const next = { spec: 'SUCCEEDED', knowledge: 'SUCCEEDED', plan: 'RUNNING' }
    expect(planHandovers(undefined, next, edges, [])).toEqual([])
  })

  it('fires for an edge whose target enters RUNNING and whose source SUCCEEDED', () => {
    const prev = { spec: 'SUCCEEDED', knowledge: 'SUCCEEDED', plan: 'PENDING' }
    const next = { spec: 'SUCCEEDED', knowledge: 'SUCCEEDED', plan: 'RUNNING' }
    expect(planHandovers(prev, next, edges, [])).toEqual(['e-spec-plan', 'e-knowledge-plan'])
  })

  it('fires for an approval gate entering WAITING_APPROVAL from a SUCCEEDED plan source', () => {
    const prev = { plan: 'SUCCEEDED', review: 'PENDING' }
    const next = { plan: 'SUCCEEDED', review: 'WAITING_APPROVAL' }
    expect(planHandovers(prev, next, edges, [])).toEqual(['e-plan-review'])
  })

  it('does not fire when the target skipped past RUNNING or WAITING_APPROVAL', () => {
    const prev = { spec: 'SUCCEEDED', plan: 'PENDING' }
    const next = { spec: 'SUCCEEDED', plan: 'SUCCEEDED' }
    expect(planHandovers(prev, next, edges, [])).toEqual([])
  })

  it('does not fire for a node that was already running or whose source has not succeeded', () => {
    const running = { spec: 'SUCCEEDED', plan: 'RUNNING' }
    expect(planHandovers(running, running, edges, [])).toEqual([])
    expect(
      planHandovers({ spec: 'RUNNING', plan: 'PENDING' }, { spec: 'RUNNING', plan: 'RUNNING' }, edges, []),
    ).toEqual([])
    expect(
      planHandovers({ spec: 'FAILED', plan: 'PENDING' }, { spec: 'FAILED', plan: 'RUNNING' }, edges, []),
    ).toEqual([])
  })

  it('animates once per edge per transition and skips edges already carrying an envelope', () => {
    const prev = { spec: 'SUCCEEDED', knowledge: 'SUCCEEDED', plan: 'PENDING' }
    const next = { spec: 'SUCCEEDED', knowledge: 'SUCCEEDED', plan: 'RUNNING' }
    expect(planHandovers(prev, next, edges, ['e-spec-plan'])).toEqual(['e-knowledge-plan'])
    expect(planHandovers(prev, next, edges, ['e-spec-plan', 'e-knowledge-plan'])).toEqual([])
  })

  it('caps concurrent envelopes at 6 and skips extras instead of queueing them', () => {
    const many: MotionEdge[] = Array.from({ length: 8 }, (_, i) => ({
      id: `e${i}`,
      from: `s${i}`,
      to: 'target',
    }))
    const prev: Record<string, string> = { target: 'PENDING' }
    const next: Record<string, string> = { target: 'RUNNING' }
    for (let i = 0; i < 8; i++) {
      prev[`s${i}`] = 'SUCCEEDED'
      next[`s${i}`] = 'SUCCEEDED'
    }
    expect(MAX_ENVELOPES).toBe(6)
    expect(planHandovers(prev, next, many, [])).toEqual(['e0', 'e1', 'e2', 'e3', 'e4', 'e5'])
    expect(planHandovers(prev, next, many, ['e0', 'e1'])).toEqual(['e2', 'e3', 'e4', 'e5'])
    expect(planHandovers(prev, next, many, ['e0', 'e1', 'e2', 'e3', 'e4', 'e5'])).toEqual([])
  })

  it('handles legacy snapshots without statuses', () => {
    expect(planHandovers({ spec: '' }, { spec: 'SUCCEEDED' }, edges, [])).toEqual([])
    expect(planHandovers({ spec: 'SUCCEEDED' }, { spec: 'SUCCEEDED' }, [], [])).toEqual([])
  })
})

describe('reduced motion detection', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('allows motion when no preference is expressed or matchMedia is unavailable', () => {
    expect(motionEnabled()).toBe(true)
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
    expect(motionEnabled()).toBe(true)
  })

  it('disables motion when the OS prefers reduced motion', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true }) })
    expect(motionEnabled()).toBe(false)
  })
})
