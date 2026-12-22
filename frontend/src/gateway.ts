export type Mode = 'local' | 'cloud'
export type Adapter = 'http' | 'pytest'
export type Target = { target: string; mode: Mode; adapters: string[] }
export type Environment = Target & { id: string; name: string; enabled: boolean }
export type Runner = Environment & { online: boolean; last_seen: string | null }
export type Execution = { environment: string; name: string; target: string; mode: Mode; adapter: Adapter }

export function localAdapters(target: Target): Adapter[] {
  if (target.mode !== 'local') return []
  return target.adapters.filter((a): a is Adapter => a === 'http' || a === 'pytest')
}

export function adapterLabel(adapter: string) {
  return adapter === 'http' ? 'HTTP' : adapter
}

export function matchingRunners(runners: Runner[], environment: Environment, adapter: Adapter) {
  return runners.filter(
    (r) =>
      r.enabled &&
      r.mode === environment.mode &&
      r.target === environment.target &&
      r.adapters.includes(adapter),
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
  const adapter = environment && localAdapters(environment).find((a) => a === selection.adapter)
  if (!environment || !adapter) return
  return { version, environment: environment.id, adapter }
}
import type { Scenario } from './run-model'
