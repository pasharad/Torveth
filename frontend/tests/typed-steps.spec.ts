import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { starter } from '../src/graph'
import { stepCatalogFixture } from '../src/step-catalog-fixture'
import type { Run, StepOutput } from '../src/run-model'

const workspace = '/workspaces/workspace-qa'
const project = `${workspace}/projects/project-qa`
const workflows = `${project}/workflows`
const draftId = 'draft-qa'
const runPath = `${project}/runs/run-qa`

async function login(page: Page, path: string) {
  await page.goto(path)
  await page.getByLabel('Bearer token').fill('test-only-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('workflow builder renders components and contracts from the Control step catalog', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  let catalogRequests = 0
  const customCatalog = {
    ...stepCatalogFixture,
    steps: stepCatalogFixture.steps.map((step) =>
      step.ref === 'spec@1.0.0'
        ? { ...step, name: 'Control spec source' }
        : step.ref === 'http@1.0.0'
          ? { ...step, name: 'Control HTTP runner' }
          : step,
    ),
  }
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.slice(3)
    if (path === `${workspace}/step-catalog`) {
      catalogRequests++
      return route.fulfill({ json: customCatalog })
    }
    const records: Record<string, unknown> = {
      '/me': { id: 'principal-qa' },
      '/workspaces': [{ id: 'workspace-qa', name: 'Quality', role: 'owner' }],
      [`${workspace}/projects`]: [{ id: 'project-qa', name: 'Regression' }],
      [workflows]: [{ id: draftId, name: 'Catalog draft', revision: 1, graph: starter }],
      [`${project}/versions`]: [],
    }
    return route.fulfill({
      status: path in records ? 200 : 404,
      json: records[path] ?? { error: 'Unknown endpoint' },
    })
  })
  await login(page, `${workflows}/${draftId}`)
  await expect(page.getByRole('heading', { name: 'Catalog draft' })).toBeVisible()
  expect(catalogRequests).toBeGreaterThanOrEqual(1)
  await page.getByText('Browse nodes (8)', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Control spec source / spec', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Control HTTP runner / execute', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Control HTTP runner / execute', exact: true }).click()
  const inspector = page.getByRole('complementary', { name: 'Node settings' })
  await expect(inspector.getByText(/Step type:/)).toContainText('test-executor')
  await expect(inspector.getByText(/Output schema:/)).toContainText('execution-v1')
  await expect(inspector.getByLabel('Timeout in seconds')).toBeVisible()
})

test('start run sends a requirements spec and validates its text', async ({ page }) => {
  let startBody: Record<string, unknown> | null = null
  await page.route('**/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.slice(3)
    if (path === `${project}/runs` && req.method() === 'POST') {
      startBody = req.postDataJSON() as Record<string, unknown>
      return route.fulfill({
        status: 400,
        json: { error: 'invalid spec: test rejection', request_id: 'req-spec' },
      })
    }
    if (path === `${workspace}/step-catalog`) return route.fulfill({ json: stepCatalogFixture })
    const records: Record<string, unknown> = {
      '/me': { id: 'editor' },
      '/workspaces': [{ id: 'workspace-qa', name: 'Quality', role: 'editor' }],
      [`${workspace}/projects`]: [{ id: 'project-qa', name: 'Regression' }],
      [`${project}/versions`]: [
        { id: 'version-qa', draft: draftId, revision: 1, component: 'c', digest: 'd', graph: starter },
      ],
      [`${project}/workflows`]: [{ id: draftId, name: 'Health', revision: 1, graph: starter }],
      [`${project}/runs`]: [],
      [`${workspace}/model-profiles`]: [],
    }
    return route.fulfill({
      status: path in records ? 200 : 404,
      json: records[path] ?? { error: 'Unknown endpoint' },
    })
  })
  await login(page, `${project}/runs`)
  await page.getByRole('button', { name: 'New run' }).click()
  const dialog = page.getByRole('dialog', { name: 'Start run' })
  await dialog.getByLabel('Published version').selectOption('version-qa')
  await dialog.getByLabel('Spec kind (optional)').selectOption('requirements')
  const submit = dialog.getByRole('button', { name: 'Start run', exact: true })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Spec text').fill('a'.repeat(65537))
  await expect(dialog.getByText('Spec text must be at most 65,536 bytes.')).toBeVisible()
  await expect(submit).toBeDisabled()
  const text = '- GET /health returns 200\n- Checkout must stay healthy'
  await dialog.getByLabel('Spec text').fill(text)
  await expect(dialog.getByText(`${new TextEncoder().encode(text).length} / 65,536 bytes`)).toBeVisible()
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect
    .poll(() => startBody)
    .toEqual({
      version: 'version-qa',
      scenario: 'healthy',
      spec: { kind: 'requirements', text },
    })
  await expect(dialog.getByRole('alert')).toContainText('invalid spec: test rejection')
})

test('run monitor steps tab shows live status, provenance, downloads and expiry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const time = '2026-12-22T08:00:00Z'
  const expires = '2026-12-29T08:00:00Z'
  const expired = '2026-12-01T08:00:00Z'
  const agentVersion = '11111111-1111-1111-1111-111111111111'
  const digestA = `sha256:${'a'.repeat(64)}`
  const digestB = `sha256:${'b'.repeat(64)}`
  const zip = Buffer.from('PK-test-zip')
  const run: Run = {
    id: 'run-qa',
    version: 'version-qa',
    state: 'RUNNING',
    created_at: time,
    updated_at: time,
    temporal_run: null,
    digest: 'sha256:plan',
    plan: {
      Graph: starter,
      GraphDigest: 'sha256:graph',
      Framework: 'eino',
      Component: 'c',
      Scenario: 'healthy',
      Target: 'fixture/v1/healthy',
      Policy: 'demo-policy/rev1',
      Spec: {
        kind: 'requirements',
        text: '- GET /health returns 200\n- Checkout must stay healthy\n- Report failures\n- Extra line',
      },
    },
    report: {
      State: 'RUNNING',
      GraphDigest: 'sha256:graph',
      Nodes: {
        spec: { State: 'SUCCEEDED', Summary: 'Parsed spec.' },
        review: {
          State: 'WAITING_APPROVAL',
          Approval: {
            ID: 'gate',
            Decision: 'approve',
            Reason: 'Approved by reviewer',
            Test: { Target: 'fixture/v1/healthy', Method: 'GET', Path: '/health', Expected: 200 },
          },
        },
        generate: { State: 'RUNNING' },
        triage: { State: 'FAILED', Summary: 'Provider returned an invalid analysis.' },
      },
    },
  }
  const steps: StepOutput[] = [
    {
      node: 'spec',
      step_type: 'spec',
      schema: 'spec-v1',
      schema_version: 1,
      digest: digestA,
      size_bytes: 1234,
      agent_version: '',
      provider: '',
      model: '',
      created_at: time,
      expires_at: expires,
      available: true,
      csv: false,
      summary: 'Parsed requirements: GET /health.',
    },
    {
      node: 'generate',
      step_type: 'test-case-creator',
      schema: 'test-suite-v1',
      schema_version: 1,
      digest: digestB,
      size_bytes: 2048,
      agent_version: agentVersion,
      provider: 'gateway',
      model: 'aion/auto',
      created_at: time,
      expires_at: expires,
      available: true,
      csv: true,
      summary: 'Generated 2 cases.',
    },
    {
      node: 'report',
      step_type: 'report-writer',
      schema: 'report-v1',
      schema_version: 1,
      digest: digestA,
      size_bytes: 512,
      agent_version: '',
      provider: '',
      model: '',
      created_at: time,
      expires_at: expired,
      available: false,
      csv: false,
      summary: 'Expired report.',
    },
  ]
  const files: Record<string, { body: string; type: string }> = {
    [`${runPath}/steps/spec/output.json`]: {
      body: JSON.stringify({ schema_version: 1, kind: 'requirements' }),
      type: 'application/json',
    },
    [`${runPath}/steps/spec/output.md`]: { body: '# Spec\n\nGET /health\n', type: 'text/markdown' },
    [`${runPath}/steps/generate/cases.csv`]: {
      body: 'id,title,steps,expected,priority,source_node,agent_version\n1,Health,GET /health,200,P1,generate,11111111\n',
      type: 'text/csv',
    },
  }
  let stepsRequests = 0
  const downloads: string[] = []
  await page.route('**/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.slice(3)
    if (path === `${workspace}/step-catalog`) return route.fulfill({ json: stepCatalogFixture })
    if (path === `${runPath}/steps`) {
      stepsRequests++
      return route.fulfill({ json: steps })
    }
    if (path.startsWith(`${runPath}/steps/`) || path === `${runPath}/download.zip`) {
      expect(req.method()).toBe('GET')
      expect(req.headers().authorization).toBe('Bearer test-only-token')
      downloads.push(path)
      if (path === `${runPath}/download.zip`)
        return route.fulfill({ body: zip, contentType: 'application/zip' })
      const file = files[path]
      if (!file) return route.fulfill({ status: 404, json: { error: 'Unknown step file' } })
      return route.fulfill({ body: file.body, contentType: file.type })
    }
    const records: Record<string, unknown> = {
      '/me': { id: 'viewer-id' },
      '/workspaces': [{ id: 'workspace-qa', name: 'Quality', role: 'viewer' }],
      [`${workspace}/projects`]: [{ id: 'project-qa', name: 'Regression' }],
      [`${project}/runs`]: [{ id: 'run-qa', version: 'version-qa', state: 'RUNNING', created_at: time }],
      [runPath]: run,
      [`${runPath}/events`]: [],
    }
    return route.fulfill({
      status: path in records ? 200 : 404,
      json: records[path] ?? { error: 'Unknown endpoint' },
    })
  })
  await login(page, runPath)
  const specRegion = page.getByRole('region', { name: 'Spec' })
  await expect(specRegion).toBeVisible()
  await expect(specRegion.getByText('requirements', { exact: true })).toBeVisible()
  await expect(specRegion.getByText(/- GET \/health returns 200/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Steps', exact: true }).click()
  const section = page.getByRole('region', { name: 'Run steps' })
  await expect(section).toBeVisible()
  expect(stepsRequests).toBeGreaterThanOrEqual(1)
  const specCard = section.locator('[data-step="spec"]')
  await expect(specCard.getByRole('heading', { name: 'API spec' })).toBeVisible()
  await expect(specCard.getByText('Node spec / spec@1.0.0', { exact: true })).toBeVisible()
  await expect(specCard.getByText('spec-v1', { exact: true })).toBeVisible()
  await expect(specCard.getByText('Parsed requirements: GET /health.', { exact: true })).toBeVisible()
  await expect(specCard.getByText('Deterministic', { exact: true })).toBeVisible()
  await expect(specCard.getByText('sha256:aaaaaaaa…', { exact: true })).toBeVisible()
  await expect(specCard.getByText('1,234 bytes', { exact: true })).toBeVisible()
  await expect(specCard.getByRole('button', { name: 'Download JSON for spec' })).toBeVisible()
  await expect(specCard.getByRole('button', { name: 'Download Markdown for spec' })).toBeVisible()
  await expect(specCard.getByRole('button', { name: /CSV/ })).toHaveCount(0)

  const generateCard = section.locator('[data-step="generate"]')
  await expect(generateCard.getByText('test-suite-v1', { exact: true })).toBeVisible()
  await expect(generateCard.getByText('gateway / aion/auto', { exact: true })).toBeVisible()
  await expect(generateCard.getByText('11111111', { exact: true })).toBeVisible()
  await expect(generateCard.getByText('sha256:bbbbbbbb…', { exact: true })).toBeVisible()
  await expect(generateCard.getByText('2,048 bytes', { exact: true })).toBeVisible()
  await expect(generateCard.getByText('Running…', { exact: true })).toBeVisible()
  await expect(generateCard.getByRole('button', { name: 'Download CSV for generate' })).toBeVisible()

  const reviewCard = section.locator('[data-step="review"]')
  await expect(
    reviewCard.getByText('Waiting for approval — Approved. Reason: Approved by reviewer', { exact: true }),
  ).toBeVisible()
  const triageCard = section.locator('[data-step="triage"]')
  await expect(
    triageCard.getByText('Failed: Provider returned an invalid analysis.', { exact: true }),
  ).toBeVisible()

  const reportCard = section.locator('[data-step="report"]')
  await expect(reportCard.getByText('Expired', { exact: true })).toBeVisible()
  await expect(
    reportCard.getByText('Expired. Content was removed; provenance is kept.', { exact: true }),
  ).toBeVisible()
  await expect(reportCard.getByRole('button', { name: /^Download / })).toHaveCount(0)

  let event = page.waitForEvent('download')
  await specCard.getByRole('button', { name: 'Download JSON for spec' }).click()
  let download = await event
  expect(download.suggestedFilename()).toBe('spec.json')
  expect(await readFile((await download.path())!, 'utf8')).toBe(
    files[`${runPath}/steps/spec/output.json`].body,
  )

  event = page.waitForEvent('download')
  await specCard.getByRole('button', { name: 'Download Markdown for spec' }).click()
  download = await event
  expect(await readFile((await download.path())!, 'utf8')).toBe(files[`${runPath}/steps/spec/output.md`].body)

  event = page.waitForEvent('download')
  await generateCard.getByRole('button', { name: 'Download CSV for generate' }).click()
  download = await event
  expect(await readFile((await download.path())!, 'utf8')).toBe(
    files[`${runPath}/steps/generate/cases.csv`].body,
  )

  event = page.waitForEvent('download')
  await section.getByRole('button', { name: 'Download ZIP' }).click()
  download = await event
  expect(await readFile((await download.path())!)).toEqual(zip)

  expect(downloads).toEqual([
    `${runPath}/steps/spec/output.json`,
    `${runPath}/steps/spec/output.md`,
    `${runPath}/steps/generate/cases.csv`,
    `${runPath}/download.zip`,
  ])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
