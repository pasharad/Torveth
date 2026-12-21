import { describe, expect, it } from 'vitest'
import { connectionIssue, layout, parseGraph, starter, validate } from './graph'

describe('graph editor contract', () => {
  it('loads and validates the original API QA graph', () => {
    expect(parseGraph(starter)).toEqual(starter)
    expect(validate(starter)).toEqual([])
    expect(layout(starter).get('report')!.x).toBeGreaterThan(layout(starter).get('spec')!.x)
  })
  it('refuses to rewrite graph shapes it cannot safely edit', () => {
    expect(parseGraph({ ...starter, nodes: [{ ...starter.nodes[0], config: {} }] })).toBeUndefined()
    expect(parseGraph({ ...starter, nodes: [...starter.nodes, starter.nodes[0]] })).toBeUndefined()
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
