import { describe, expect, it } from 'vitest'
import { connectionIssue, layout, moveNode, parseGraph, starter, validate } from './graph'

describe('graph editor contract', () => {
  it('loads and validates the original API QA graph', () => {
    expect(parseGraph(starter)).toEqual(starter)
    expect(validate(starter)).toEqual([])
    expect(layout(starter).get('report')!.x).toBeGreaterThan(layout(starter).get('spec')!.x)
  })
  it('preserves extension fields at every level and rejects duplicate IDs', () => {
    const node = {
      ...starter.nodes[0],
      config: { version: 2, extra: ['future'] },
      position: { x: 14, y: -25, extra: 'keep' },
      extra: 42,
    }
    const graph = {
      ...starter,
      nodes: [node, ...starter.nodes.slice(1)],
      edges: [{ ...starter.edges[0], extra: true }, ...starter.edges.slice(1)],
      extra: 'graph',
    }
    expect(parseGraph(graph)).toBe(graph)
    expect(layout(graph).get('spec')).toMatchObject({ x: 14, y: -25 })
    expect(moveNode(node, { x: 101_000, y: -23.255 })).toEqual({
      ...node,
      position: { x: 100000, y: -23.255, extra: 'keep' },
    })
    expect(parseGraph({ ...starter, nodes: [...starter.nodes, starter.nodes[0]] })).toBeUndefined()
  })
  it('validates bounded positions and version 1 settings on their nodes', () => {
    const nodes = starter.nodes.map((n) =>
      n.id === 'execute'
        ? {
            ...n,
            config: { version: 1, label: '🧪'.repeat(80), timeout_seconds: 30 },
            position: { x: -100000, y: 100000 },
          }
        : n,
    )
    expect(validate({ ...starter, nodes })).toEqual([])
    expect(
      validate({
        ...starter,
        nodes: nodes.map((n) => ({
          ...n,
          config: { version: 1, timeout_seconds: 31 },
          position: { x: 100001, y: 0 },
        })),
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ node: 'execute', message: expect.stringContaining('timeout') }),
        expect.objectContaining({ node: 'execute', message: expect.stringContaining('coordinates') }),
      ]),
    )
    expect(
      validate({
        ...starter,
        nodes: nodes.map((n) =>
          n.id === 'plan' ? { ...n, config: { version: 1, timeout_seconds: 10 } } : n,
        ),
      }),
    ).toEqual([expect.objectContaining({ node: 'plan', message: expect.stringContaining('timeout') })])
  })
  it('blocks incompatible ports, occupied inputs and cycles while allowing edits', () => {
    expect(connectionIssue(starter, { from: 'plan', output: 'plan', to: 'generate', input: 'plan' })).toMatch(
      /cannot connect/,
    )
    expect(connectionIssue(starter, starter.edges[0])).toMatch(/already has/)
    expect(connectionIssue(starter, starter.edges[0], 0)).toBeUndefined()
    const g = { ...starter, nodes: [...starter.nodes, { id: 'filter', component: 'filter@1.0.0' }] }
    expect(connectionIssue(g, { from: 'filter', output: 'context', to: 'filter', input: 'context' })).toMatch(
      /cycle/,
    )
  })
  it('identifies the node with a missing input', () => {
    expect(validate({ ...starter, edges: starter.edges.slice(1) })[0]).toEqual({
      node: 'knowledge',
      message: 'knowledge: connect the required spec input.',
    })
  })
})
