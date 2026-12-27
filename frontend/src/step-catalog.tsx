import { useContext, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { API } from './control'
import { Resource } from './ui'

export type StepComponent = {
  ref: string
  name: string
  description: string
  step_type: string
  inputs: Record<string, string>
  outputs: Record<string, string>
  output_schema: string
  agent_capable: boolean
  timeout: boolean
}
export type StepCatalogData = {
  catalog_version: string
  steps: StepComponent[]
  schemas: Record<string, unknown>
}
export type Descriptor = {
  name: string
  description: string
  step_type: string
  inputs: Record<string, string>
  outputs: Record<string, string>
  output_schema: string
  agent_capable: boolean
  timeout: boolean
}

// Control's step catalog is authoritative; the synchronous helpers in
// graph.ts read this live copy once a workspace catalog has loaded.
export const catalog: Record<string, Descriptor> = {}
export function setCatalog(steps: StepComponent[]) {
  for (const ref of Object.keys(catalog)) delete catalog[ref]
  for (const step of steps) {
    catalog[step.ref] = {
      name: step.name,
      description: step.description ?? '',
      step_type: step.step_type,
      inputs: step.inputs ?? {},
      outputs: step.outputs ?? {},
      output_schema: step.output_schema,
      agent_capable: step.agent_capable === true,
      timeout: step.timeout === true,
    }
  }
}
export const descriptor = (ref: string) => (Object.hasOwn(catalog, ref) ? catalog[ref] : undefined)

export function useStepCatalog(workspaceBase: string) {
  const request = useContext(API)!
  return useQuery<StepCatalogData>({
    queryKey: [`${workspaceBase}/step-catalog`],
    queryFn: ({ signal }) =>
      request<StepCatalogData>(`${workspaceBase}/step-catalog`, undefined, undefined, undefined, signal),
  })
}

export function StepCatalogGate({ workspaceBase, children }: { workspaceBase: string; children: ReactNode }) {
  const query = useStepCatalog(workspaceBase)
  if (query.data && Array.isArray(query.data.steps)) setCatalog(query.data.steps)
  return (
    <Resource query={query} name="step catalog">
      {() => children}
    </Resource>
  )
}
