import { describe, expect, it } from 'vitest'
import { importManifest, publishChoices, readPluginPackage } from './plugin'
import { starter } from './graph'
import { type Component } from './control'

const manifest = {
  schema: 'torveth.plugin/v1',
  id: 'qa.health',
  name: 'Health agent',
  version: '1.0.0',
  kind: 'agent',
  language: 'go',
  entrypoint: 'triage',
  sdk_compatibility: '1',
  permissions: ['fixture:read'],
  required_features: ['structured-output'],
  extension: { from: 'sdk' },
}
const sdk: Component = {
  id: 'imported',
  component: manifest.id,
  framework: 'sdk-go',
  version: manifest.version,
  manifest,
  digest: 'digest',
  approved: true,
  sdk: true,
}
const bundled: Component = {
  ...sdk,
  id: 'legacy',
  sdk: undefined,
  component: 'triage',
  framework: 'eino',
  manifest: {},
}

describe('SDK manifests', () => {
  it('validates JSON, previews metadata, and keeps fields for the original manifest', () => {
    expect(importManifest(JSON.stringify(manifest))).toEqual(manifest)
    expect(() => importManifest('{bad')).toThrow('not valid JSON')
    expect(() => importManifest(JSON.stringify({ ...manifest, permissions: null }))).toThrow(
      'Choose a torveth.plugin/v1',
    )
    expect(() =>
      importManifest(JSON.stringify({ ...manifest, description: 'x'.repeat(1024 * 1024) })),
    ).toThrow('at most 1 MiB')
  })
  it('round-trips real SDK package envelopes for both runtimes and wraps raw manifests once', () => {
    for (const language of ['go', 'python']) {
      const inner = { ...manifest, language, id: `qa.${language}-summary` }
      const envelope = { manifest: inner }
      const exported = readPluginPackage(envelope)
      expect(exported).toEqual(envelope)
      expect(importManifest(JSON.stringify(exported))).toEqual(inner)
      expect({ manifest: importManifest(JSON.stringify(inner)) }).toEqual(envelope)
    }
    expect(() => importManifest(JSON.stringify({ manifest: { manifest } }))).toThrow(/Choose a torveth/)
  })
  it('binds approved agents to a fixture triage slot while retaining legacy selection', () => {
    const items = [
      bundled,
      sdk,
      { ...sdk, id: 'unapproved', approved: false },
      { ...sdk, id: 'tool', manifest: { ...manifest, kind: 'tool' } },
      { ...sdk, id: 'other-entry', manifest: { ...manifest, entrypoint: 'inspect' } },
    ]
    expect(publishChoices(items, starter).map(({ component }) => component.id)).toEqual([
      'legacy',
      'imported',
    ])
    expect(publishChoices(items, { ...starter, nodes: [] })).toEqual([])
  })
})
