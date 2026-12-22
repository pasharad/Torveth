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
export type StartBody =
  { version: string; scenario: Scenario } | { version: string; environment: string; adapter: Adapter }

export function resolveStart(
  version: string,
  selection: RunSelection,
  environments: Environment[] | undefined,
): StartBody | undefined {
  if (!version) return
  if (selection.mode === 'fixture') return { version, scenario: selection.scenario }
  const environment = environments?.find((e) => e.enabled && e.id === selection.environment)
  const adapter = environment && allowedAdapters(environment).find((a) => a === selection.adapter)
  if (!environment || !adapter) return
  return { version, environment: environment.id, adapter }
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
