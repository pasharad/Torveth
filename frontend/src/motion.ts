import { useRef } from 'react'

// Approved M5 motion rules live in DESIGN.md "Motion" and .figma-suite/code-rules.md.
// This module holds the pure scheduling logic so it can be unit tested without a DOM.
export const MAX_ENVELOPES = 6
export const ASSEMBLY_STAGGER_LIMIT = 12

export type NodeStates = Record<string, string>
export type MotionEdge = { id: string; from: string; to: string; input?: string }
export type MomentKind = 'success' | 'failure'
export type Moments = { success: string[]; failure: string[] }

// The first 12 nodes in a flow are staggered; everything after them shares the
// last stagger slot and appears together.
export function assemblyIndex(index: number): number {
  return Math.min(Math.max(0, Math.floor(index)), ASSEMBLY_STAGGER_LIMIT)
}

// Returns a map of node id to assembly index. The initial flow is staggered by
// position; nodes added later animate on their own. Existing entries are kept
// so the animation class never drops while a card is still assembling.
export function assignAssembly(existing: ReadonlyMap<string, number>, ids: string[]): Map<string, number> {
  const next = new Map(existing)
  const initial = existing.size === 0
  ids.forEach((id, index) => {
    if (!next.has(id)) next.set(id, initial ? assemblyIndex(index) : 0)
  })
  return next
}

export function useCardAssembly(ids: string[]): ReadonlyMap<string, number> {
  const ref = useRef<Map<string, number>>(new Map())
  if (ids.every((id) => ref.current.has(id))) return ref.current
  ref.current = assignAssembly(ref.current, ids)
  return ref.current
}

export function statesOf(
  nodes: { id: string }[],
  statuses: Record<string, { State?: string }> | undefined,
): NodeStates {
  const states: NodeStates = {}
  for (const node of nodes) states[node.id] = statuses?.[node.id]?.State ?? ''
  return states
}

// A success or failure moment fires once when a node transitions into SUCCEEDED
// or FAILED. `prev` is undefined before the first snapshot is baselined and
// after a reconnect, which suppresses the moment.
export function detectMoments(prev: NodeStates | undefined, next: NodeStates): Moments {
  const success: string[] = []
  const failure: string[] = []
  if (!prev) return { success, failure }
  for (const id of Object.keys(next)) {
    const state = next[id]
    if (state === prev[id]) continue
    if (state === 'SUCCEEDED') success.push(id)
    else if (state === 'FAILED') failure.push(id)
  }
  return { success, failure }
}

// A handover envelope fires when a node enters RUNNING or WAITING_APPROVAL and
// an incoming edge's source is SUCCEEDED in the new snapshot. Nodes that skipped
// straight to SUCCEEDED/FAILED never enter that set, so they never animate.
// At most `limit` envelopes run at once; extra handovers are dropped, not queued.
export function planHandovers(
  prev: NodeStates | undefined,
  next: NodeStates,
  edges: MotionEdge[],
  active: ReadonlySet<string> | readonly string[],
  limit = MAX_ENVELOPES,
): string[] {
  if (!prev) return []
  const activeSet = active instanceof Set ? active : new Set(active)
  const entered = new Set<string>()
  for (const id of Object.keys(next)) {
    const state = next[id]
    if (state !== prev[id] && (state === 'RUNNING' || state === 'WAITING_APPROVAL')) entered.add(id)
  }
  const capacity = Math.max(0, limit - activeSet.size)
  if (!capacity) return []
  const planned: string[] = []
  const seen = new Set<string>()
  for (const edge of edges) {
    if (planned.length >= capacity) break
    if (seen.has(edge.id) || activeSet.has(edge.id)) continue
    if (!entered.has(edge.to)) continue
    if (next[edge.from] !== 'SUCCEEDED') continue
    seen.add(edge.id)
    planned.push(edge.id)
  }
  return planned
}

export function motionEnabled(): boolean {
  return (
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function' ||
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}
