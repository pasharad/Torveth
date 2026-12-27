import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { starter } from '../src/graph'
import { stepCatalogFixture } from '../src/step-catalog-fixture'
import { type Artifact } from '../src/artifact'
import type { Run } from '../src/run-model'

const base = '/workspaces/qa',
  project = `${base}/projects/shop`,
  runs = `${project}/runs`,
  runPath = `${runs}/external`
const time = '2026-12-19T12:00:00Z'
const run: Run = {
  id: 'external',
  version: 'v',
  created_at: time,
  updated_at: time,
  state: 'COMPLETED',
  report: null,
  temporal_run: null,
  digest: 'digest',
  plan: {
    Target: 'shop-qa',
    Scenario: 'external',
    Graph: starter,
    GraphDigest: 'graph',
    Framework: 'eino',
    Component: 'c',
    Policy: 'qa-get/v1',
    Execution: {
      environment: 'env-local',
      name: 'QA local',
      target: 'shop-qa',
      mode: 'local',
      adapter: 'playwright',
    },
  },
}

async function setup(page: Page, url: string, role: string, detail: Run = run) {
  const env = { target: 'shop-qa', enabled: true, adapters: ['http', 'pytest', 'playwright'] }
  const local = { ...env, id: 'env-local', mode: 'local', name: 'QA local' }
  const cloud = { ...env, id: 'env-cloud', mode: 'cloud', name: 'QA cloud' }
  const records: Record<string, unknown> = {
    '/me': { id: 'viewer-id' },
    '/workspaces': [{ id: 'qa', name: 'QA', role }],
    [`${base}/projects`]: [{ id: 'shop', name: 'Store' }],
    [`${base}/step-catalog`]: stepCatalogFixture,
    [`${base}/environments`]: [local, cloud],
    [`${base}/runners`]: [
      { ...local, id: 'runner-1', name: 'Local machine', last_seen: time, online: true },
      {
        ...cloud,
        id: 'runner-2',
        name: 'Other cloud',
        target: 'unrelated-alias',
        last_seen: time,
        online: true,
      },
    ],
    [`${project}/workflows`]: [{ id: 'draft', name: 'Checks', revision: 1, graph: starter }],
    [`${project}/versions`]: [
      { id: 'v', draft: 'draft', component: 'c', revision: 1, graph: starter, digest: 'digest' },
    ],
    [runs]: [],
    [runPath]: detail,
    [`${runPath}/events`]: [],
    [`${runPath}/jobs`]: [],
  }
  await page.route('**/v1/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname.slice(3)
    if (req.method() === 'GET' && path in records) return route.fulfill({ json: records[path] })
    // Terminal handler: abort unknown API calls instead of falling back to the
    // network, where a reachable real Control would 401 the fake token and
    // expire the mocked session (control.ts treats any 401 as token expiry).
    return route.abort()
  })
  await page.goto(url)
  await page.getByLabel('Bearer token').fill('test-only')
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('only local Playwright and cloud HTTP can use their matching targets', async ({ page }) => {
  const starts: unknown[] = []
  await setup(page, runs, 'editor')
  await page.route(`**/v1${runs}`, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback()
    starts.push(route.request().postDataJSON())
    return route.fulfill({ status: 400, json: { error: 'Rejected for test' } })
  })
  await page.getByRole('button', { name: 'New run' }).click()
  const dialog = page.getByRole('dialog', { name: 'Start run' })
  await dialog.getByLabel('Published version').selectOption('v')
  await dialog.getByLabel('Execution mode').selectOption('environment')
  const environment = dialog.getByRole('combobox', { name: 'Environment', exact: true })
  const adapter = dialog.getByRole('combobox', { name: 'Adapter', exact: true })
  const submit = dialog.getByRole('button', { name: 'Start run', exact: true })
  await environment.selectOption('env-cloud')
  await expect(adapter.locator('option')).toHaveCount(2)
  await adapter.selectOption('http')
  await expect(dialog.getByText(/No enabled runner matches/)).toBeVisible()
  await expect(dialog.getByText(/no local or fixture fallback/)).toBeVisible()
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('Rejected for test')
  await environment.selectOption('env-local')
  await expect(submit).toBeDisabled()
  await adapter.selectOption('playwright')
  await expect(dialog.getByText(/JavaScript and secondary requests are disabled/)).toBeVisible()
  await expect(dialog.getByText('A matching runner is online.')).toBeVisible()
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('Rejected for test')
  expect(starts).toEqual([
    { version: 'v', environment: 'env-cloud', adapter: 'http' },
    { version: 'v', environment: 'env-local', adapter: 'playwright' },
  ])
})

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
)
const text = '<script>blocked()</script> GET /shop was successful'
const report = '{"target":"shop-qa","state":"COMPLETED"}'
const meta: Artifact = {
  id: 'screenshot-1',
  job: 'job-1',
  node: 'execute',
  kind: 'screenshot',
  media_type: 'image/png',
  size_bytes: png.byteLength,
  digest: 'sha256:screen',
  created_at: time,
  expires_at: '2099-01-01T00:00:00Z',
  available: true,
  adapter: 'playwright',
  target: 'shop-qa',
  mode: 'local',
  runner: 'runner-1',
}
const files: Artifact[] = [
  meta,
  { ...meta, id: 'log-1', kind: 'log', media_type: 'text/plain', size_bytes: text.length },
  { ...meta, id: 'report-1', kind: 'report', media_type: 'application/json', size_bytes: report.length },
]

test('workspace readers preview authenticated PNG, log, and JSON files with provenance and downloads', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page, runPath, 'viewer')
  const gets: string[] = []
  await page.route(`**/v1${runPath}/artifacts**`, async (route) => {
    const req = route.request()
    expect(req.method()).toBe('GET')
    expect(req.headers().authorization).toBe('Bearer test-only')
    const id = new URL(req.url()).pathname.split('/').at(-1)!
    gets.push(id)
    if (id === 'artifacts') return route.fulfill({ json: files })
    const item = files.find((f) => f.id === id)!
    return route.fulfill({
      body: item.kind === 'screenshot' ? png : item.kind === 'report' ? report : text,
      contentType: item.media_type,
    })
  })
  await page.getByRole('button', { name: 'Artifacts', exact: true }).click()
  const list = page.getByRole('region', { name: 'Run artifacts' })
  const screenshot = list.getByRole('button', { name: /Screenshot \/ execute/ })
  await screenshot.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Screenshot details' })
  await expect(dialog.getByRole('img')).toHaveJSProperty('naturalWidth', 1)
  await expect(dialog.getByRole('img')).toHaveAttribute('src', /^blob:/)
  for (const value of ['runner-1', 'job-1', 'sha256:screen', 'shop-qa', 'Playwright', 'Expires'])
    await expect(dialog.getByText(value, { exact: true })).toBeVisible()
  const download = page.waitForEvent('download')
  await dialog.getByRole('link', { name: 'Download screenshot' }).click()
  expect(await readFile((await (await download).path())!)).toEqual(png)
  await page.keyboard.press('Escape')
  await expect(screenshot).toBeFocused()
  await list.getByRole('button', { name: /Log \/ execute/ }).click()
  await expect(page.getByRole('dialog').locator('pre')).toHaveText(text)
  await expect(page.getByRole('dialog').locator('script')).toHaveCount(0)
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await list.getByRole('button', { name: /Report \/ execute/ }).click()
  await expect(page.getByRole('dialog').locator('pre')).toHaveText(
    JSON.stringify(JSON.parse(report), null, 2),
  )
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  expect(gets).toEqual(['artifacts', 'screenshot-1', 'log-1', 'report-1'])
})

test('expired files keep metadata, and missing and removed files show their request IDs', async ({
  page,
}) => {
  await setup(page, runPath, 'viewer')
  const reads: string[] = []
  await page.route(`**/v1${runPath}/artifacts**`, async (route) => {
    const id = new URL(route.request().url()).pathname.split('/').at(-1)!
    if (id === 'artifacts')
      return route.fulfill({
        json: [{ ...meta, available: false, expires_at: '2001-01-01T00:00:00Z' }, ...files.slice(1)],
      })
    reads.push(id)
    return route.fulfill({
      status: id === 'log-1' ? 410 : 404,
      headers: { 'X-Request-ID': `id-${id}` },
      json: { error: 'Unavailable' },
    })
  })
  await page.getByRole('button', { name: 'Artifacts', exact: true }).click()
  await page.getByRole('button', { name: /Screenshot \/ execute/ }).click()
  const drawer = page.getByRole('dialog')
  await expect(drawer.getByText(/Expired. Preview and download are unavailable/)).toBeVisible()
  await expect(drawer.getByText('runner-1', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('link')).toHaveCount(0)
  await page.keyboard.press('Escape')
  for (const [kind, id, message] of [
    ['Log', 'log-1', 'expired or was removed'],
    ['Report', 'report-1', 'Artifact not found'],
  ]) {
    await page.getByRole('button', { name: new RegExp(`${kind} / execute`) }).click()
    await expect(drawer.getByRole('alert')).toContainText(message)
    await expect(drawer.getByRole('alert')).toContainText(`Request id-${id}`)
    await expect(drawer.getByRole('link')).toHaveCount(0)
    await page.keyboard.press('Escape')
  }
  expect(reads).toEqual(['log-1', 'report-1'])
})

test('active runs refresh the artifact list and recover from a failed read without a write', async ({
  page,
}) => {
  await setup(page, runPath, 'viewer', { ...run, state: 'RUNNING' })
  let reads = 0
  await page.route(`**/v1${runPath}/artifacts`, (route) => {
    expect(route.request().method()).toBe('GET')
    reads++
    if (reads === 1)
      return route.fulfill({ status: 503, json: { error: 'Read failed', request_id: 'id-list' } })
    return route.fulfill({ json: reads === 2 ? [] : files })
  })
  await page.getByRole('button', { name: 'Artifacts', exact: true }).click()
  const list = page.getByRole('region', { name: 'Run artifacts' })
  await expect(list.getByRole('alert')).toContainText('Request id-list')
  await list.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(list.getByText(/No artifacts yet/)).toBeVisible()
  await expect(list.getByRole('button', { name: /Screenshot \/ execute/ })).toBeVisible()
  expect(reads).toBeGreaterThanOrEqual(3)
})
