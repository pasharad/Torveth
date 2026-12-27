import { expect, test, type Page } from '@playwright/test'
import { stepCatalogFixture } from '../src/step-catalog-fixture'

const FP = 'sha256:' + 'a'.repeat(64)
const DIG = 'sha256:' + 'b'.repeat(64)
let startBody: Record<string, unknown> | null = null
let providerBody: Record<string, unknown> | null = null
let testBody: Record<string, unknown> | null = null
let modelsBody: Record<string, unknown> | null = null

async function mockApi(page: Page) {
  await page.route('**/v1/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace('/v1', '')
    const method = route.request().method()
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (p === '/me') return json({ id: 'actor-1234' })
    if (p === '/workspaces') return json([{ id: 'ws-1', name: 'QA Workspace', role: 'owner' }])
    if (p === '/workspaces/ws-1/projects')
      return json([{ id: 'pr-1', name: 'API regression', description: 'Fixture coverage' }])
    if (p === '/workspaces/ws-1/step-catalog') return json(stepCatalogFixture)
    if (p.endsWith('/credentials') && method === 'GET')
      return json([
        {
          id: 'cred-1',
          name: 'Local provider key',
          kind: 'api-key',
          fingerprint: FP,
          revoked: false,
          created_at: '2026-12-20T08:00:00Z',
        },
      ])
    if (p.endsWith('/credentials') && method === 'POST')
      return json({ id: 'cred-2', fingerprint: 'sha256:' + 'c'.repeat(64) })
    if (p.endsWith('/model-providers/prov-1/test') && method === 'POST') {
      testBody = route.request().postDataJSON()
      return json({ ok: true, model: 'model-a1', latency_ms: 123 })
    }
    if (p.endsWith('/model-providers/prov-1/models') && method === 'POST') {
      modelsBody = route.request().postDataJSON()
      return json({ models: ['model-a1', 'model-b2'] })
    }
    if (p.endsWith('/model-providers/prov-1') && method === 'DELETE')
      return json(
        {
          error: 'provider is referenced by 1 model profile(s); disable or delete those profiles first',
          request_id: 'req-del-1',
        },
        409,
      )
    if (p.endsWith('/model-providers') && method === 'POST') {
      providerBody = route.request().postDataJSON()
      return json({ id: 'prov-2' })
    }
    if (p.endsWith('/model-providers'))
      return json([
        {
          id: 'prov-1',
          name: 'offline-local',
          kind: 'offline',
          base_url: '',
          enabled: true,
          created_at: '2026-12-20T08:00:00Z',
        },
      ])
    if (p.endsWith('/model-profiles'))
      return json([
        {
          id: 'profile-1',
          name: 'Local deterministic',
          model: 'offline-v1',
          token_budget: 100000,
          enabled: true,
          created_at: '2026-12-20T08:00:00Z',
          provider: 'offline-local',
          credential: 'Local provider key',
          used_tokens: 42,
        },
      ])
    if (p.endsWith('/model-usage')) return json([])
    if (p.endsWith('/knowledge-sources'))
      return json([
        {
          id: 'src-1',
          name: 'Service contracts',
          kind: 'documents',
          enabled: true,
          created_at: '2026-12-20T08:00:00Z',
        },
      ])
    if (p.endsWith('/knowledge-documents'))
      return json([
        {
          id: 'doc-1',
          source: 'src-1',
          title: 'Checkout health contract',
          version: '1.2.0',
          digest: DIG,
          body_chars: 4200,
          chunks: 8,
          created_at: '2026-12-21T08:00:00Z',
        },
      ])
    if (p.endsWith('/knowledge/query'))
      return json({
        agent: 'test-planner',
        count: 1,
        citations: [
          {
            source: 'src-1',
            document: 'doc-1',
            title: 'Checkout health contract',
            version: '1.2.0',
            chunk: 2,
            digest: DIG,
            excerpt: 'GET /health must return HTTP 200.',
          },
        ],
      })
    if (p.endsWith('/tool-grants'))
      return json([
        {
          id: 'g-1',
          agent: 'test-planner',
          tool: 'knowledge.query',
          enabled: true,
          created_at: '2026-12-20T08:00:00Z',
        },
      ])
    if (p.endsWith('/projects/pr-1/versions')) return json([{ id: 'ver-1', draft: 'wf-1', revision: 2 }])
    if (p.endsWith('/projects/pr-1/workflows')) return json([{ id: 'wf-1', name: 'Health regression' }])
    if (p.endsWith('/projects/pr-1/runs') && method === 'GET')
      return json([{ id: 'run-1', version: 'ver-1', state: 'COMPLETED', created_at: '2026-12-22T08:00:00Z' }])
    if (p.endsWith('/projects/pr-1/runs') && method === 'POST') {
      startBody = route.request().postDataJSON()
      return json({ id: 'run-1' }, 201)
    }
    if (p.endsWith('/runs/run-1'))
      return json({
        id: 'run-1',
        version: 'ver-1',
        state: 'COMPLETED',
        created_at: '2026-12-22T08:00:00Z',
        updated_at: '2026-12-22T08:05:00Z',
        digest: DIG,
        temporal_run: 'tr-1',
        report: null,
        plan: {
          Graph: { nodes: [], edges: [] },
          GraphDigest: DIG,
          Framework: 'fixture',
          Component: 'http@1.0.0',
          Scenario: 'healthy',
          Target: 'fixture-target',
          Policy: 'default',
          Intelligence: { profile: 'profile-1', provider: 'offline-local', model: 'offline-v1' },
        },
      })
    if (p.endsWith('/runs/run-1/events')) return json([])
    if (p.endsWith('/runs/run-1/intelligence'))
      return json([
        {
          node: 'planner-1',
          agent: 'test-planner',
          provider: 'offline-local',
          model: 'offline-v1',
          created_at: '2026-12-22T08:01:00Z',
          digest: DIG,
          citations: [],
          output: {
            summary: 'Planned GET /health expecting HTTP 200.',
            target: 'fixture-target',
            method: 'GET',
            path: '/health',
            expected: 200,
            actual: 200,
            verdict: 'PASS',
          },
        },
      ])
    return json([])
  })
}

async function signIn(page: Page) {
  await page.goto('/')
  await page.getByLabel(/Bearer token/).fill('test-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: /QA Workspace/ }).click()
}

async function clickNav(page: Page, label: string) {
  const link = page.getByRole('link', { name: label, exact: true }).first()
  await link.waitFor({ state: 'visible', timeout: 3000 }).catch(() => {})
  if (await link.isVisible().catch(() => false)) await link.click()
  else {
    await page.getByRole('button', { name: 'Menu' }).click()
    await page
      .getByRole('dialog', { name: 'Navigation' })
      .getByRole('link', { name: label, exact: true })
      .click()
  }
}

test('intelligence surface lists fingerprints only, queries knowledge, and fits 390px', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await clickNav(page, 'Intelligence')
  await expect(page.getByRole('heading', { name: 'Intelligence' })).toBeVisible()
  await expect(page.getByText(FP)).toBeVisible()
  await expect(page.getByText('Local deterministic')).toBeVisible()

  await page.getByRole('button', { name: 'New credential' }).click()
  await page.getByLabel(/Credential name/).fill('Browser key')
  await page.getByLabel(/Secret/).fill('super-secret-value')
  await page.getByRole('dialog').getByRole('button', { name: 'Create credential' }).click()
  await expect(page.getByText(/Credential created/)).toBeVisible()
  await expect(page.getByText('super-secret-value')).toHaveCount(0)

  await page.getByLabel('Query *').fill('checkout health')
  await page.getByRole('button', { name: 'Query knowledge' }).click()
  await expect(page.getByText('GET /health must return HTTP 200.')).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('start run pins the selected model profile and the run shows intelligence', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await page.getByRole('link', { name: /API regression/ }).click()
  await clickNav(page, 'Runs')
  await page.getByRole('button', { name: 'New run' }).click()
  const dialog = page.getByRole('dialog', { name: 'Start run' })
  await dialog.getByLabel(/Published version/).selectOption('ver-1')
  await dialog.getByLabel(/Model profile/).selectOption('profile-1')
  await dialog.getByRole('button', { name: 'Start run' }).click()
  await expect(page.getByRole('button', { name: 'Intelligence' })).toBeVisible()
  expect(startBody).toMatchObject({ version: 'ver-1', scenario: 'healthy', model_profile: 'profile-1' })
  await page.getByRole('button', { name: 'Intelligence' }).click()
  await expect(page.getByText(/Planned GET \/health expecting HTTP 200/)).toBeVisible()
  await expect(page.getByText('test-planner on planner-1')).toBeVisible()
})

test('owner creates an anthropic-compatible provider with a base URL', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await clickNav(page, 'Intelligence')
  await page.getByRole('button', { name: 'New provider' }).click()
  const dialog = page.getByRole('dialog', { name: 'New model provider' })
  await dialog.getByLabel(/Provider name/).fill('gateway')
  await dialog.getByLabel(/Kind/).selectOption('anthropic')
  await dialog.getByLabel(/Base URL/).fill('https://ai.snapp.tech/anthropic')
  await dialog.getByRole('button', { name: 'Create provider' }).click()
  await expect.poll(() => providerBody).toMatchObject({
    name: 'gateway',
    kind: 'anthropic',
    base_url: 'https://ai.snapp.tech/anthropic',
  })
})

test('test connection sends credential and model and shows latency', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await clickNav(page, 'Intelligence')
  await page.getByRole('button', { name: 'Test connection' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Test connection' })
  await expect(dialog.getByLabel(/Credential/)).toHaveValue('cred-1')
  await dialog.getByLabel(/Model/).fill('model-a1')
  await dialog.getByRole('button', { name: 'Test connection' }).click()
  await expect(page.getByText(/Connected in 123 ms/)).toBeVisible()
  expect(testBody).toMatchObject({ credential: 'cred-1', model: 'model-a1' })
})

test('fetch models populates the datalist for manual model entry', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await clickNav(page, 'Intelligence')
  await page.getByRole('button', { name: 'Test connection' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Test connection' })
  await dialog.getByRole('button', { name: 'Fetch models' }).click()
  await expect(dialog.getByText(/Fetched 2 models/)).toBeVisible()
  const options = dialog.locator('datalist option')
  await expect(options).toHaveCount(2)
  expect(await options.nth(0).getAttribute('value')).toBe('model-a1')
  expect(await options.nth(1).getAttribute('value')).toBe('model-b2')
  await dialog.getByLabel(/Model/).fill('typed-manually')
  await expect(dialog.getByLabel(/Model/)).toHaveValue('typed-manually')
  expect(modelsBody).toMatchObject({ credential: 'cred-1' })
})

test('deleting a referenced provider surfaces the 409 server message in the dialog', async ({ page }) => {
  await mockApi(page)
  await signIn(page)
  await clickNav(page, 'Intelligence')
  await page.getByRole('button', { name: 'Delete provider' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Delete provider' })
  await expect(dialog.getByText('offline-local')).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete provider' }).click()
  await expect(
    dialog.getByText(/provider is referenced by 1 model profile\(s\)/),
  ).toBeVisible()
  await expect(dialog).toBeVisible()
  await expect(
    page.getByRole('region', { name: 'Model providers' }).getByText('offline-local'),
  ).toBeVisible()
})
