import type { Component } from './control'
import type { Graph } from './graph'

export type PluginManifest = Record<string, unknown> & {
  schema: 'torveth.plugin/v1'
  id: string
  name: string
  version: string
  kind: 'agent' | 'tool'
  language: 'go' | 'python'
  entrypoint: string
  sdk_compatibility: string
  permissions: unknown[]
  required_features: string[]
  config_schema?: unknown
}

export type PluginPackage = { manifest: PluginManifest }

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export function readManifest(value: unknown): PluginManifest | undefined {
  if (!isRecord(value) || value.schema !== 'torveth.plugin/v1') return
  if (value.kind !== 'agent' && value.kind !== 'tool') return
  if (value.language !== 'go' && value.language !== 'python') return
  if (
    !['id', 'name', 'version', 'entrypoint', 'sdk_compatibility'].every(
      (k) => typeof value[k] === 'string' && !!value[k],
    )
  )
    return
  if (
    !Array.isArray(value.permissions) ||
    !Array.isArray(value.required_features) ||
    !value.required_features.every((f) => typeof f === 'string')
  )
    return
  return value as PluginManifest
}

export function readPluginPackage(value: unknown): PluginPackage | undefined {
  const manifest = isRecord(value) && readManifest(value.manifest)
  return manifest ? { manifest } : undefined
}

export const isSdk = (component: Component) =>
  component.sdk === true || ['sdk-go', 'sdk-python'].includes(component.framework)

export function publishChoices(
  components: Component[],
  graph: Graph,
): { component: Component; manifest?: PluginManifest }[] {
  const triage = graph.nodes.some((n) => n.component === 'triage@1.0.0')
  return components.flatMap((component) => {
    if (!component.approved) return []
    if (!isSdk(component))
      return graph.nodes.some((n) => n.component === `${component.component}@${component.version}`)
        ? [{ component }]
        : []
    const manifest = readManifest(component.manifest)
    return triage && manifest?.kind === 'agent' && manifest.entrypoint === 'triage'
      ? [{ component, manifest }]
      : []
  })
}

export function importManifest(text: string): PluginManifest {
  let object: unknown
  try {
    object = JSON.parse(text)
  } catch {
    throw new Error('The file is not valid JSON.')
  }
  const manifest = readPluginPackage(object)?.manifest ?? readManifest(object)
  if (!manifest) throw new Error('Choose a torveth.plugin/v1 agent or tool package, or its raw manifest.')
  if (new TextEncoder().encode(JSON.stringify({ manifest })).length > 1024 * 1024)
    throw new Error('The import request must be at most 1 MiB.')
  return manifest
}

export function downloadJson(value: unknown, filename: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2) + '\n'], { type: 'application/json' }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
