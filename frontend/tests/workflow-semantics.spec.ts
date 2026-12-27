import { expect, test, type Page } from '@playwright/test'
import { conditionalStarter, starter, type Graph } from '../src/graph'
import { stepCatalogFixture } from '../src/step-catalog-fixture'
import type { Run } from '../src/run-model'

const workspace = '/workspaces/workspace-qa'
const project = `${workspace}/projects/project-qa`
const workflows = `${project}/workflows`
const templatesPath = `${workspace}/workflow-templates`
const draftId = 'draft-qa'
const runPath = `${project}/runs/run-qa`
const builtinTemplates = [
  {
    id: 'tpl-api',
    name: 'API QA',
    description: 'Run an HTTP check, then triage and summarize the result.',
    graph: starter,
    builtin: true,
  },
  {
    id: 'tpl-branches',
    name: 'API QA with pass/fail branches',
    description: 'Route each verdict to its own triage node and merge the analyses for the report.',
    graph: conditionalStarter,
    builtin: true,
  },
]

async function login(page: Page, path: string) {
  await page.goto(path)
  await page.getByLabel('Bearer token').fill('test-only-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('creates and edits a branched draft, preserving positions, settings and extensions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  let draft: { id: string; name: string; revision: number; graph: Graph } | undefined
  let validated: Graph | undefined
  await page.route('**/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === `/v1${workflows}` && request.method() === 'POST') {
      const { name, graph } = request.postDataJSON() as { name: string; graph: Graph }
      expect(graph).toEqual(conditionalStarter)
      draft = {
        id: draftId,
        name,
        revision: 1,
        graph: {
          ...graph,
          handoff: 'preserved',
          nodes: graph.nodes.map((n) =>
            n.id === 'execute' ? { ...n, custom: 'preserved', config: { version: 1, custom: true } } : n,
          ),
          edges: graph.edges.map((w) =>
            w.to === 'merge' && w.input === 'left' ? { ...w, custom: 'preserved' } : w,
          ),
        },
      }
      return route.fulfill({ json: { id: draftId, revision: 1 } })
    }
    if (path === `/v1${workflows}/${draftId}` && request.method() === 'PUT') {
      const { name, revision, graph } = request.postDataJSON() as {
        name: string
        revision: number
        graph: Graph
      }
      expect(revision).toBe(1)
      draft = { id: draftId, name, revision: revision + 1, graph }
      return route.fulfill({ json: { id: draftId, revision: draft.revision } })
    }
    if (path === `/v1${workflows}/validate`) {
      validated = request.postDataJSON() as Graph
      return route.fulfill({ json: { workflow: validated } })
    }
    const records: Record<string, unknown> = {
      '/v1/me': { id: 'principal-qa' },
      '/v1/workspaces': [{ id: 'workspace-qa', name: 'Quality', role: 'owner' }],
      [`/v1${workspace}/projects`]: [{ id: 'project-qa', name: 'Regression' }],
      [`/v1${workspace}/step-catalog`]: stepCatalogFixture,
      [`/v1${templatesPath}`]: builtinTemplates,
      [`/v1${workflows}`]: draft ? [draft] : [],
      [`/v1${project}/versions`]: [],
    }
    return route.fulfill({
      status: path in records ? 200 : 404,
      json: records[path] ?? { error: 'Unknown endpoint' },
    })
  })
  await login(page, workflows)
  await page.getByRole('button', { name: 'New workflow' }).click()
  await page.getByLabel('Workflow name').fill('Regression with branches')
  await page.getByLabel('Starter workflow').selectOption({ label: 'API QA with pass/fail branches' })
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Regression with branches' })).toBeVisible()
  const canvas = page.getByRole('region', { name: 'Workflow canvas' })
  const item = canvas.locator('.react-flow__node[data-id="spec"] .node-step')
  await item.hover()
  const bounds = (await item.boundingBox())!
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width / 2 + 36, bounds.y + bounds.height / 2 - 24, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeEnabled()
  await page.getByText('Browse nodes (11)', { exact: true }).click()
  await page.getByRole('button', { name: 'Run HTTP test / execute', exact: true }).press('Enter')
  const inspector = page.getByRole('complementary', { name: 'Node settings' })
  await inspector.getByLabel('Node label').fill('Checkout health')
  await inspector.getByLabel('Timeout in seconds').fill('31')
  await expect(inspector.getByRole('button', { name: 'Apply', exact: true })).toBeDisabled()
  await inspector.getByLabel('Timeout in seconds').fill('12')
  await inspector.getByText('Canvas position', { exact: true }).click()
  await inspector.getByLabel('X coordinate').fill('1120.5')
  await inspector.getByLabel('Y coordinate').fill('17')
  await inspector.getByRole('button', { name: 'Apply', exact: true }).click()
  await page.getByRole('button', { name: 'Branch on test verdict / verdict', exact: true }).click()
  const routes = inspector.getByRole('region', { name: 'Verdict routing' })
  await expect(routes.getByLabel('pass destination', { exact: true })).toHaveValue('triage-pass.result')
  await routes.getByLabel('fail destination', { exact: true }).selectOption('')
  await routes.getByLabel('fail destination (add)', { exact: true }).selectOption('triage-fail.result')
  await inspector.getByRole('button', { name: 'Discard' }).click()
  await page.getByRole('button', { name: 'Merge analyses / merge', exact: true }).click()
  const merge = inspector.getByRole('region', { name: 'Merge inputs' })
  await expect(merge.getByLabel('left source')).toHaveValue('triage-pass.analysis')
  await expect(merge.getByLabel('right source')).toHaveValue('triage-fail.analysis')
  await inspector.getByRole('button', { name: 'Discard' }).click()
  await page.getByText('Connections (13)', { exact: true }).click()
  await page.getByRole('button', { name: 'Edit triage-pass.analysis to merge.left' }).click()
  await page.getByRole('button', { name: 'Apply connection' }).click()
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft revision 2 saved.')).toBeVisible()
  expect(draft?.graph).toMatchObject({ version: 'torveth.graph/v0.1', handoff: 'preserved' })
  expect(draft?.graph.nodes.find((n) => n.id === 'spec')?.position).toEqual({
    x: expect.any(Number),
    y: expect.any(Number),
  })
  expect(draft?.graph.nodes.find((n) => n.id === 'execute')).toMatchObject({
    custom: 'preserved',
    config: { version: 1, label: 'Checkout health', timeout_seconds: 12, custom: true },
    position: { x: 1120.5, y: 17 },
  })
  expect(draft?.graph.edges.find((w) => w.to === 'merge' && w.input === 'left')).toMatchObject({
    custom: 'preserved',
  })
  await page.getByRole('button', { name: 'Validate', exact: true }).click()
  await expect(page.getByText('Control validated this graph.')).toBeVisible()
  expect(validated).toEqual(draft?.graph)
  await page.reload()
  await page.getByLabel('Bearer token').fill('test-only-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByText('Browse nodes (11)', { exact: true }).click()
  await page.getByRole('button', { name: 'Checkout health / execute', exact: true }).click()
  await expect(inspector.getByLabel('Timeout in seconds')).toHaveValue('12')
  await inspector.getByText('Canvas position', { exact: true }).click()
  await expect(inspector.getByLabel('X coordinate')).toHaveValue('1120.5')
})

test('saves a draft as a template, creates from it, and manages custom templates', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  let templates: { id: string; name: string; description: string; graph: Graph; builtin: boolean }[] =
    [...builtinTemplates]
  const drafts: { id: string; name: string; revision: number; graph: Graph }[] = [
    { id: draftId, name: 'Checkout flow', revision: 1, graph: conditionalStarter },
  ]
  const createdGraphs: Graph[] = []
  let nextDraft = 0
  await page.route('**/v1/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    if (path === `/v1${templatesPath}` && request.method() === 'POST') {
      const body = request.postDataJSON() as { name: string; description: string; graph: Graph }
      expect(body.graph).toEqual(conditionalStarter)
      templates = [...templates, { id: 'tpl-custom', ...body, builtin: false }]
      return route.fulfill({ json: { id: 'tpl-custom' } })
    }
    if (path === `/v1${templatesPath}/tpl-custom` && request.method() === 'PUT') {
      const body = request.postDataJSON() as { name: string; description: string }
      templates = templates.map((t) => (t.id === 'tpl-custom' ? { ...t, ...body } : t))
      return route.fulfill({ json: { id: 'tpl-custom', ...body } })
    }
    if (path === `/v1${templatesPath}/tpl-custom` && request.method() === 'DELETE') {
      templates = templates.filter((t) => t.id !== 'tpl-custom')
      return route.fulfill({ json: { deleted: true } })
    }
    if (path === `/v1${workflows}` && request.method() === 'POST') {
      const body = request.postDataJSON() as { name: string; graph: Graph }
      createdGraphs.push(body.graph)
      const id = `draft-new-${++nextDraft}`
      drafts.push({ id, name: body.name, revision: 1, graph: body.graph })
      return route.fulfill({ json: { id, revision: 1 } })
    }
    const records: Record<string, unknown> = {
      '/v1/me': { id: 'principal-qa' },
      '/v1/workspaces': [{ id: 'workspace-qa', name: 'Quality', role: 'owner' }],
      [`/v1${workspace}/projects`]: [{ id: 'project-qa', name: 'Regression' }],
      [`/v1${workspace}/step-catalog`]: stepCatalogFixture,
      [`/v1${templatesPath}`]: templates,
      [`/v1${workflows}`]: drafts,
      [`/v1${project}/versions`]: [],
      [`/v1${workflows}/${draftId}`]: drafts[0],
    }
    return route.fulfill({
      status: path in records ? 200 : 404,
      json: records[path] ?? { error: 'Unknown endpoint' },
    })
  })
  await login(page, `${workflows}/${draftId}`)
  await page.getByRole('button', { name: 'Save as template' }).click()
  const saveDialog = page.getByRole('dialog', { name: 'Save as template' })
  await saveDialog.getByLabel('Template name').fill('Checkout regression')
  await saveDialog.getByLabel('Description').fill('Branching checkout flow')
  await saveDialog.getByRole('button', { name: 'Save template' }).click()
  await expect(saveDialog).toHaveCount(0)
  await expect(page.getByText('Saved template “Checkout regression”.', { exact: true })).toBeVisible()
  expect(templates.at(-1)).toMatchObject({ name: 'Checkout regression', builtin: false })

  await page.getByRole('link', { name: 'Workflows', exact: true }).first().click()
  await page.getByRole('button', { name: 'New workflow' }).click()
  await page.getByLabel('Workflow name').fill('Checkout run')
  await page.getByLabel('Starter workflow').selectOption({ label: 'Checkout regression' })
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Checkout run' })).toBeVisible()
  expect(createdGraphs[0]).toEqual(conditionalStarter)

  await page.getByRole('link', { name: 'Workflows', exact: true }).first().click()
  await page.getByRole('button', { name: 'Templates' }).click()
  const manager = page.getByRole('dialog', { name: 'Workflow templates' })
  const row = manager.locator('li').filter({ hasText: 'Checkout regression' })
  await row.getByRole('button', { name: 'Rename' }).click()
  await manager.getByLabel('Template name').fill('Checkout regression v2')
  await manager.getByRole('button', { name: 'Save template' }).click()
  await expect(manager.getByText('Checkout regression v2', { exact: true })).toBeVisible()
  await expect(manager.locator('li').filter({ hasText: 'API QA with pass/fail branches' }).getByRole('button', { name: 'Rename' })).toHaveCount(0)
  await manager.locator('li').filter({ hasText: 'Checkout regression v2' }).getByRole('button', { name: 'Delete' }).click()
  await manager.getByRole('button', { name: 'Delete template' }).click()
  await expect(manager.getByText('Checkout regression', { exact: true })).toHaveCount(0)
  await manager.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'New workflow' }).click()
  await page.getByLabel('Workflow name').fill('Empty flow')
  await page.getByLabel('Starter workflow').selectOption({ label: 'Blank workflow' })
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Empty flow' })).toBeVisible()
  expect(createdGraphs[1]).toEqual({ version: 'torveth.graph/v0.1', nodes: [], edges: [] })
})

test('displays observed and skipped branches from a run projection without duplicating HTTP evidence', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const result = { Actual: 503, Verdict: 'FAIL', BodyDigest: 'sha256:body' }
  const timestamp = '2026-10-12T01:00:00Z'
  const run: Run = {
    id: 'run-qa',
    version: 'version-qa',
    state: 'COMPLETED',
    created_at: timestamp,
    updated_at: timestamp,
    temporal_run: 'temporal-qa',
    digest: 'sha256:plan',
    plan: {
      Graph: conditionalStarter,
      GraphDigest: 'sha256:graph',
      Framework: 'eino',
      Component: 'qa',
      Scenario: 'unavailable',
      Target: 'fixture/v1/unavailable',
      Policy: 'demo-policy/rev1',
    },
    report: {
      State: 'SUCCEEDED',
      GraphDigest: 'sha256:graph',
      Nodes: {
        review: {
          State: 'SUCCEEDED',
          Approval: {
            ID: 'gate',
            Decision: 'approve',
            Test: { Method: 'GET', Path: '/health', Target: 'fixture/v1/unavailable', Expected: 200 },
          },
        },
        execute: { State: 'SUCCEEDED', Evidence: result },
        verdict: { State: 'SUCCEEDED', Evidence: result },
        'triage-pass': { State: 'SKIPPED' },
        'triage-fail': { State: 'SUCCEEDED', Summary: 'Confirmed unavailable' },
        merge: { State: 'SUCCEEDED', Summary: 'Confirmed unavailable' },
        report: { State: 'SUCCEEDED', Evidence: result },
      },
    },
  }
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const records: Record<string, unknown> = {
      '/v1/me': { id: 'principal-qa' },
      '/v1/workspaces': [{ id: 'workspace-qa', name: 'Quality', role: 'viewer' }],
      [`/v1${workspace}/projects`]: [{ id: 'project-qa', name: 'Regression' }],
      [`/v1${workspace}/step-catalog`]: stepCatalogFixture,
      [`/v1${runPath}`]: run,
      [`/v1${runPath}/events`]: [],
    }
    return route.fulfill({
      status: path in records ? 200 : 404,
      json: records[path] ?? { error: 'Unknown endpoint' },
    })
  })
  await login(page, runPath)
  await page.getByRole('button', { name: 'Execution path', exact: true }).click()
  const section = page.getByRole('region', { name: 'Execution path' })
  await section.getByText('Browse nodes (11)', { exact: true }).click()
  await expect(
    section.getByRole('button', { name: /Triage passing test \/ triage-pass Skipped/ }),
  ).toBeVisible()
  await section.getByRole('button', { name: /Branch on test verdict \/ verdict Succeeded/ }).click()
  const details = page.getByRole('dialog', { name: 'Branch on test verdict' })
  await expect(details.getByText('Fail', { exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await section.getByText('Connections (13)', { exact: true }).click()
  await expect(
    section.locator('.wire').filter({ hasText: 'verdict.fail to triage-fail.result' }),
  ).toContainText('Observed path')
  await expect(
    section.locator('.wire').filter({ hasText: 'verdict.pass to triage-pass.result' }),
  ).toContainText('Skipped path')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Test report', exact: true }).click()
  const report = page.getByRole('region', { name: 'Test report' })
  await expect(report.getByText('1 failed', { exact: true })).toBeVisible()
  await expect(report.getByRole('button', { name: /GET \/health.*Test failed/ })).toHaveCount(1)
  await report.getByRole('button', { name: /GET \/health.*Test failed/ }).click()
  await expect(
    page.getByRole('dialog', { name: 'Test evidence' }).getByText('Confirmed unavailable'),
  ).toBeVisible()
})
