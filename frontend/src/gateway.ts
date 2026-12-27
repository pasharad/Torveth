import type { Scenario } from './run-model'

export type Mode = 'local' | 'cloud'
export type Adapter = 'http' | 'pytest' | 'playwright'
export type Target = { target: string; mode: Mode; adapters: string[] }
export type Environment = Target & { id: string; name: string; enabled: boolean }
export type Runner = Environment & { online: boolean; last_seen: string | null }
export type Execution = { environment: string; name: string; target: string; mode: Mode; adapter: Adapter }

export function allowedAdapters(target: Target): Adapter[] {
  if (target.mode === 'cloud') return target.adapters.includes('http') ? ['http'] : []
  if (target.mode !== 'local') return []
  return target.adapters.filter((a): a is Adapter => a === 'http' || a === 'pytest' || a === 'playwright')
}

export function adapterLabel(adapter: string) {
  return adapter === 'http' ? 'HTTP' : adapter === 'playwright' ? 'Playwright' : adapter
}

export function matchingRunners(runners: Runner[], environment: Environment, adapter: Adapter) {
  return runners.filter(
    (r) =>
      r.enabled &&
      r.mode === environment.mode &&
      r.target === environment.target &&
      allowedAdapters(r).includes(adapter),
  )
}

export type RunSelection =
  { mode: 'fixture'; scenario: Scenario } | { mode: 'environment'; environment: string; adapter: string }
export type SpecKind = 'requirements' | 'openapi'
export type SpecInput = { kind: SpecKind; text: string }
export const maxSpecBytes = 65536
export const specBytes = (text: string) => new TextEncoder().encode(text).length
export type StartBody =
  | { version: string; scenario: Scenario; model_profile?: string; spec?: SpecInput }
  | { version: string; environment: string; adapter: Adapter; model_profile?: string; spec?: SpecInput }

// A model profile pins provider + model + optional credential + token budget
// (Phase 6). Only the profile id crosses to run start; the server resolves
// and pins the non-secret reference into the immutable plan.
export type ModelProfile = {
  id: string
  name: string
  model: string
  token_budget: number
  enabled: boolean
  created_at: string
  provider: string
  credential: string | null
  used_tokens: number
}

export function resolveStart(
  version: string,
  selection: RunSelection,
  environments: Environment[] | undefined,
  modelProfile?: string,
  spec?: SpecInput,
): StartBody | undefined {
  if (!version) return
  const pinned = modelProfile ? { model_profile: modelProfile } : {}
  const supplied = spec && spec.text ? { spec } : {}
  if (selection.mode === 'fixture') return { version, scenario: selection.scenario, ...pinned, ...supplied }
  const environment = environments?.find((e) => e.enabled && e.id === selection.environment)
  const adapter = environment && allowedAdapters(environment).find((a) => a === selection.adapter)
  if (!environment || !adapter) return
  return { version, environment: environment.id, adapter, ...pinned, ...supplied }
}
export type JobState = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | 'OUTCOME_UNKNOWN'
export type Job = {
  id: string
  node: string
  runner: string | null
  state: JobState
  adapter: Adapter
  mode: Mode
  created_at: string
  updated_at: string
  error: string | null
}
export function jobStatus(state: JobState) {
  switch (state) {
    case 'QUEUED':
      return { label: 'Queued', tone: 'warning' }
    case 'RUNNING':
      return { label: 'Running' }
    case 'COMPLETED':
      return { label: 'Completed', tone: 'success' }
    case 'FAILED':
      return { label: 'Execution failed', tone: 'error' }
    case 'CANCELLED':
      return { label: 'Cancelled' }
    case 'OUTCOME_UNKNOWN':
      return { label: 'Outcome unknown', tone: 'warning' }
    default:
      return { label: 'Status unknown', tone: 'warning' }
  }
}
