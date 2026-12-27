import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { starter, type Version } from '../src/graph'
import { stepCatalogFixture } from '../src/step-catalog-fixture'
import { type Component } from '../src/control'
import type { Run } from '../src/run-model'

const workspace = '/workspaces/workspace-qa'
const project = `${workspace}/projects/project-qa`
const components = `${workspace}/components`
const workflows = `${project}/workflows`
const draft = `${workflows}/draft-qa`
const runPath = `${project}/runs/run-qa`
const config = { zone: 'iad', strict: false, retries: 0 }
const sdkManifest = {
  schema: 'torveth.plugin/v1',
  id: 'qa.health',
  name: 'Health agent',
  version: '1.0.0',
  kind: 'agent',
  language: 'go',
  entrypoint: 'triage',
  sdk_compatibility: '1',
  permissions: [],
  required_features: ['structured-output'],
  input_schema: 'triage-v1.json#/$defs/input',
  output_schema: 'triage-v1.json#/$defs/output',
  build_digest: `sha256:${'1'.repeat(64)}`,
  config_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['zone', 'strict'],
    properties: {
      zone: { type: 'string', maxLength: 5 },
      strict: { type: 'boolean' },
      retries: { type: 'integer', minimum: 0, maximum: 5 },
      note: { type: 'string' },
    },
  },
}
const toolManifest = {
  ...sdkManifest,
  id: 'qa.lookup',
  name: 'Lookup tool',
  kind: 'tool',
  language: 'python',
  entrypoint: 'triage',
}
const agent: Component = {
  id: 'agent-qa',
  component: sdkManifest.id,
  version: sdkManifest.version,
  framework: 'sdk-go',
  approved: true,
  digest: 'sha256:agent',
  manifest: sdkManifest,
  sdk: true,
}
const tool: Component = {
  ...agent,
  id: 'tool-qa',
  component: toolManifest.id,
  framework: 'sdk-python',
  digest: 'sha256:tool',
  manifest: toolManifest,
  sdk: undefined,
}
const legacy: Component = {
  ...agent,
  id: 'legacy-qa',
  component: 'triage',
  framework: 'eino',
  manifest: {},
  sdk: undefined,
}
const awaiting: Component = {
  ...agent,
  id: 'pending-qa',
  approved: false,
  manifest: { ...sdkManifest, name: 'Pending agent' },
}

async function login(page: Page, path: string) {
  await page.goto(path)
  await page.getByLabel('Bearer token').fill('stubbed-credential')
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('SDK registry viewers can inspect packages without import or trust actions', async ({ page }) => {
  await page.route('**/v1/**', (route) => {
    const path = new URL(route.request().url()).pathname.slice(3)
    const records: Record<string, unknown> = {
      '/me': { id: 'viewer' },
      '/workspaces': [{ id: 'workspace-qa', name: 'QA', role: 'viewer' }],
      [`${workspace}/projects`]: [],
      [`${workspace}/step-catalog`]: stepCatalogFixture,
      [components]: [tool, agent],
    }
    return route.fulfill({
      status: path in records ? 200 : 404,
      json: records[path] ?? { error: 'Unexpected request' },
    })
  })
  await login(page, components)
  await expect(page.getByRole('heading', { name: 'Lookup tool' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Export manifest for Lookup tool' })).toBeVisible()
  await expect(
    page.getByRole('button', {
      name: /Import plugin manifest|Approve component|Revoke trust|Register component/,
    }),
  ).toHaveCount(0)
})

test('validates and imports SDK metadata, changes trust, and exports a re-importable manifest', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  let current = [legacy, tool]
  let imports = 0
  let exports = 0
  await page.route('**/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.slice(3)
    if (path === `${components}/import` && req.method() === 'POST') {
      imports++
      expect(req.postDataJSON()).toEqual({ manifest: sdkManifest })
      if (imports === 1)
        return route.fulfill({
          status: 409,
          json: { error: 'Package conflict', request_id: 'import-request' },
        })
      current = [...current, { ...agent, approved: false }]
      return route.fulfill({ json: { id: agent.id, digest: agent.digest } })
    }
    if (path === `${components}/${agent.id}/trust` && req.method() === 'PUT') {
      expect(req.postDataJSON()).toEqual({ approved: true })
      current = current.map((c) => (c.id === agent.id ? { ...c, approved: true } : c))
      return route.fulfill({ json: { approved: true } })
    }
    if (path === `${components}/${agent.id}/export` && req.method() === 'GET') {
      exports++
      if (exports === 1)
        return route.fulfill({
          status: 503,
          json: { error: 'Export unavailable', request_id: 'export-request' },
        })
      return route.fulfill({ json: { manifest: sdkManifest } })
    }
    const data: Record<string, unknown> = {
      '/me': { id: 'owner' },
      '/workspaces': [{ id: 'workspace-qa', name: 'QA', role: 'owner' }],
      [`${workspace}/projects`]: [],
      [`${workspace}/step-catalog`]: stepCatalogFixture,
      [components]: current,
    }
    return route.fulfill({
      status: path in data ? 200 : 404,
      json: data[path] ?? { error: 'Unexpected request' },
    })
  })
  await login(page, components)
  const launch = page.getByRole('button', { name: 'Import plugin manifest' })
  await launch.click()
  const dialog = page.getByRole('dialog', { name: 'Import plugin manifest' })
  const file = dialog.getByLabel('Manifest JSON file')
  const submit = dialog.getByRole('button', { name: 'Import manifest', exact: true })
  await file.setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('[broken') })
  await expect(dialog.getByRole('alert')).toContainText('not valid JSON')
  await expect(submit).toBeDisabled()
  expect(imports).toBe(0)
  await file.setInputFiles({
    name: 'sdk.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ manifest: sdkManifest })),
  })
  await expect(
    dialog.getByRole('region', { name: 'Manifest preview' }).getByText('None declared'),
  ).toBeVisible()
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('Request import-request')
  await expect(dialog.getByText('Health agent', { exact: true })).toBeVisible()
  await submit.click()
  await expect(dialog).toHaveCount(0)
  await expect(launch).toBeFocused()
  const card = page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: 'Health agent', exact: true }) })
  await expect(card.getByText('Not approved', { exact: true })).toBeVisible()
  await expect(card.getByText('structured-output', { exact: true })).toBeVisible()
  await expect(page.getByText('Available through the SDK and local tools.', { exact: false })).toBeVisible()
  await card.getByRole('button', { name: 'Approve component' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Approve component' }).click()
  await expect(card.getByText('Approved', { exact: true })).toBeVisible()
  const exportButton = card.getByRole('button', { name: 'Export manifest for Health agent' })
  await exportButton.click()
  await expect(card.getByRole('alert')).toContainText('Request export-request')
  const download = page.waitForEvent('download')
  await exportButton.click()
  const fileDownload = await download
  expect(fileDownload.suggestedFilename()).toBe('qa.health-1.0.0.json')
  const exportedPath = (await fileDownload.path())!
  expect(JSON.parse(await readFile(exportedPath, 'utf8'))).toEqual({ manifest: sdkManifest })
  await launch.click()
  await file.setInputFiles(exportedPath)
  await expect(
    dialog.getByRole('region', { name: 'Manifest preview' }).getByText('Health agent'),
  ).toBeVisible()
  await expect(submit).toBeEnabled()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: 'Register component' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('publishes typed agent configuration and displays the saved version and run values', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  let versions: Version[] = []
  let writes = 0
  const time = '2026-10-12T03:00:00Z'
  const run: Run = {
    id: 'run-qa',
    version: 'version-qa',
    created_at: time,
    updated_at: time,
    state: 'COMPLETED',
    report: null,
    temporal_run: null,
    digest: 'sha256:plan',
    plan: {
      Graph: starter,
      GraphDigest: 'sha256:graph',
      Framework: 'sdk-go',
      Component: agent.id,
      Scenario: 'healthy',
      Target: 'fixture/v1/healthy',
      Policy: 'demo-policy/rev1',
      Config: config,
    },
  }
  await page.route('**/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.slice(3)
    if (path === `${workflows}/validate` && req.method() === 'POST')
      return route.fulfill({ json: { workflow: starter } })
    if (path === `${draft}/publish` && req.method() === 'POST') {
      writes++
      expect(req.postDataJSON()).toEqual({ revision: 1, component: agent.id, config })
      if (writes === 1)
        return route.fulfill({
          status: 409,
          json: { error: 'Conflicting publish', request_id: 'publish-request' },
        })
      versions = [
        {
          id: 'version-qa',
          draft: 'draft-qa',
          revision: 1,
          component: agent.id,
          digest: 'sha256:version',
          graph: starter,
          config,
        },
      ]
      return route.fulfill({ json: { id: 'version-qa', digest: 'sha256:version' } })
    }
    const data: Record<string, unknown> = {
      '/me': { id: 'editor' },
      '/workspaces': [{ id: 'workspace-qa', name: 'QA', role: 'editor' }],
      [`${workspace}/projects`]: [{ id: 'project-qa', name: 'Regression' }],
      [`${workspace}/step-catalog`]: stepCatalogFixture,
      [components]: [legacy, agent, tool, awaiting],
      [workflows]: [{ id: 'draft-qa', name: 'QA regression', revision: 1, graph: starter }],
      [`${project}/versions`]: versions,
      [runPath]: run,
      [`${runPath}/events`]: [],
    }
    return route.fulfill({
      status: path in data ? 200 : 404,
      json: data[path] ?? { error: 'Unexpected request' },
    })
  })
  await login(page, draft)
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Publish workflow' })
  const pick = dialog.getByLabel('Approved component')
  await expect(pick.locator('option')).toHaveCount(3)
  await expect(pick.locator('option', { hasText: 'Lookup tool' })).toHaveCount(0)
  await expect(pick.locator('option', { hasText: 'Pending agent' })).toHaveCount(0)
  await pick.selectOption(agent.id)
  const publish = dialog.getByRole('button', { name: 'Publish revision' })
  await publish.click()
  await expect(dialog.getByRole('alert')).toContainText('Check the agent configuration fields')
  const zone = dialog.getByRole('textbox', { name: 'zone *', exact: true })
  await expect(zone).toBeFocused()
  await zone.fill('iad')
  await dialog.getByLabel('strict').selectOption('false')
  await dialog.getByLabel('retries').fill('6')
  await expect(dialog.getByText('Use a value no greater than 5.')).toBeVisible()
  await publish.click()
  expect(writes).toBe(0)
  await dialog.getByLabel('retries').fill('0')
  await pick.selectOption(legacy.id)
  await expect(dialog.getByRole('region', { name: 'Agent configuration' })).toHaveCount(0)
  await pick.selectOption(agent.id)
  await expect(dialog.getByLabel('strict')).toHaveValue('false')
  await publish.click()
  await expect(dialog.getByRole('alert')).toContainText('Request publish-request')
  await expect(zone).toHaveValue('iad')
  await publish.click()
  const history = page.getByRole('region', { name: 'Published versions' })
  await history.getByText('Published revision 1', { exact: true }).click()
  await expect(history.getByText('false', { exact: true })).toBeVisible()
  await expect(history.getByText('iad', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Run published version' }).click()
  const start = page.getByRole('dialog', { name: 'Start run' })
  await start.getByText('Saved agent configuration', { exact: true }).click()
  await expect(start.getByText('iad', { exact: true })).toBeVisible()
  await login(page, runPath)
  const saved = page.getByRole('region', { name: 'Saved agent configuration' })
  await expect(saved.getByText('false', { exact: true })).toBeVisible()
  await expect(saved.getByText('0', { exact: true })).toBeVisible()
})
