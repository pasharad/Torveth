import { expect, test, type Page, type Route } from '@playwright/test'
import { starter } from '../src/graph'
import { stepCatalogFixture } from '../src/step-catalog-fixture'
import { type Job, type Environment, type Runner } from '../src/gateway'
import { type Run } from '../src/run-model'

const base = '/workspaces/qa',
  project = `${base}/projects/p`,
  runs = `${project}/runs`,
  runPath = `${runs}/r`
const environment: Environment = {
  id: 'env-1',
  name: 'Staging',
  target: 'shop-qa',
  mode: 'local',
  adapters: ['http', 'pytest'],
  enabled: true,
}
const runner: Runner = {
  ...environment,
  id: 'runner-1',
  name: 'Build machine',
  online: false,
  last_seen: null,
}
const stamp = '2026-12-20T12:00:00Z'
const job: Job = {
  id: 'job-1',
  runner: null,
  state: 'QUEUED',
  node: 'execute',
  created_at: stamp,
  updated_at: stamp,
  mode: 'local',
  adapter: 'pytest',
  error: null,
}
const run: Run = {
  id: 'r',
  version: 'v',
  state: 'WAITING_APPROVAL',
  created_at: stamp,
  updated_at: stamp,
  digest: 'digest',
  temporal_run: null,
  plan: {
    Target: environment.target,
    Scenario: 'external',
    Graph: starter,
    GraphDigest: 'graph',
    Framework: 'eino',
    Component: 'c',
    Policy: 'qa-get/v1',
    Execution: {
      environment: environment.id,
      name: environment.name,
      target: environment.target,
      mode: environment.mode,
      adapter: 'pytest',
    },
  },
  report: {
    State: 'WAITING_APPROVAL',
    GraphDigest: 'graph',
    Nodes: {
      review: {
        State: 'WAITING_APPROVAL',
        Approval: {
          ID: 'gate',
          Decision: '',
          Test: { Target: environment.target, Method: 'GET', Path: '/ready/qa', Expected: 200 },
        },
      },
    },
  },
}

async function setup(
  page: Page,
  role: string,
  url: string,
  handle: (route: Route, path: string) => Promise<boolean>,
) {
  const data: Record<string, unknown> = {
    '/me': { id: 'user' },
    '/workspaces': [{ id: 'qa', name: 'QA', role }],
    [`${base}/projects`]: [{ id: 'p', name: 'API' }],
    [`${base}/step-catalog`]: stepCatalogFixture,
    [`${base}/environments`]: [
      environment,
      { ...environment, id: 'env-2', name: 'Disabled', enabled: false },
    ],
    [`${base}/runners`]: [runner],
    [`${base}/targets`]: [{ target: environment.target, mode: 'local', adapters: ['http', 'pytest'] }],
    [`${project}/versions`]: [
      { id: 'v', draft: 'd', revision: 1, component: 'c', graph: starter, digest: 'd' },
    ],
    [`${project}/workflows`]: [{ id: 'd', name: 'Checks', revision: 1, graph: starter }],
    [runs]: [],
    [runPath]: run,
    [`${runPath}/events`]: [],
    [`${runPath}/jobs`]: [job],
  }
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.slice(3)
    if (await handle(route, path)) return
    if (route.request().method() === 'GET' && path in data) return route.fulfill({ json: data[path] })
    return route.fulfill({ status: 404, json: { error: 'Unexpected endpoint' } })
  })
  await page.goto(url)
  await page.getByLabel('Bearer token').fill('test-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
}

test('owners create from approved aliases and toggle environment and runner access', async ({ page }) => {
  let environments: Environment[] = []
  let worker = runner
  let attempts = 0
  await setup(page, 'owner', `${base}/environments`, async (route, path) => {
    const req = route.request()
    if (path === `${base}/environments` && req.method() === 'POST') {
      expect(req.postDataJSON()).toEqual({ name: environment.name, target: environment.target })
      if (++attempts === 1) {
        await route.fulfill({
          status: 503,
          json: { error: 'Service unavailable', request_id: 'create-request' },
        })
        return true
      }
      environments = [environment]
      await route.fulfill({ json: { id: environment.id } })
      return true
    }
    if (path === `${base}/environments`) {
      await route.fulfill({ json: environments })
      return true
    }
    if (path === `${base}/runners`) {
      await route.fulfill({ json: [worker] })
      return true
    }
    if (req.method() === 'PUT') {
      expect(req.postDataJSON()).toEqual({ enabled: false })
      if (path === `${base}/environments/${environment.id}`)
        environments = [{ ...environment, enabled: false }]
      else if (path === `${base}/runners/${runner.id}`) worker = { ...worker, enabled: false }
      else return false
      await route.fulfill({ json: { enabled: false } })
      return true
    }
    return false
  })
  await expect(page.getByText(/No environments yet/)).toBeVisible()
  await page.getByRole('button', { name: 'New environment' }).click()
  const dialog = page.getByRole('dialog', { name: 'Create environment' })
  await dialog.getByLabel('Environment name').fill(environment.name)
  await dialog.getByLabel('Approved target').selectOption(environment.target)
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('Request create-request')
  await expect(dialog.getByLabel('Environment name')).toHaveValue(environment.name)
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('button', { name: 'Disable environment' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Disable environment' }).click()
  await expect(page.getByRole('button', { name: 'Enable environment' })).toBeVisible()
  await page.getByRole('navigation').getByRole('link', { name: 'Runners' }).click()
  await expect(page.getByText('Awaiting heartbeat', { exact: true })).toBeVisible()
  await expect(page.getByText('No heartbeat recorded')).toBeVisible()
  await page.getByRole('button', { name: 'Disable runner' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Disable runner' }).click()
  await expect(page.getByRole('button', { name: 'Enable runner' })).toBeVisible()
})

test('viewers can browse runners and environments without management actions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page, 'viewer', `${base}/environments`, async () => false)
  await expect(page.getByRole('region', { name: 'Staging' })).toBeVisible()
  await expect(
    page.getByRole('button', { name: /New environment|Disable environment|Enable environment/ }),
  ).toHaveCount(0)
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('dialog').getByRole('link', { name: 'Runners', exact: true }).click()
  await expect(page.getByRole('region', { name: runner.name })).toBeVisible()
  await expect(page.getByRole('button', { name: /Disable runner|Enable runner/ })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('external run requires selection and reuses identical inputs after a lost response', async ({
  page,
}) => {
  let posts = 0,
    reads = 0,
    approved = false
  let resume!: () => void
  const continueRead = new Promise<void>((resolve) => {
    resume = resolve
  })
  const requests: { body: unknown; key: string }[] = []
  await setup(page, 'editor', runs, async (route, path) => {
    const req = route.request()
    if (path === `${base}/environments` && ++reads === 1) {
      await continueRead
      await route.fulfill({
        status: 503,
        json: { error: 'Temporarily unavailable', request_id: 'env-request' },
      })
      return true
    }
    if (path === runs && req.method() === 'POST') {
      requests.push({ body: req.postDataJSON(), key: req.headers()['idempotency-key'] })
      if (++posts === 1) await route.abort()
      else await route.fulfill({ json: { id: 'r' } })
      return true
    }
    if (path === `${runPath}/decisions`) {
      expect(req.postDataJSON()).toEqual({ id: 'gate', action: 'approve', reason: 'Approved local check' })
      approved = true
      await route.fulfill({ json: { decision: 'approve' } })
      return true
    }
    if (path === runPath && approved) {
      await route.fulfill({ json: { ...run, state: 'RUNNING', report: null } })
      return true
    }
    if (path === `${runPath}/jobs` && !approved) {
      await route.fulfill({ json: [] })
      return true
    }
    return false
  })
  await page.getByRole('button', { name: 'New run' }).click()
  const start = page.getByRole('dialog', { name: 'Start run' })
  const submit = start.getByRole('button', { name: 'Start run', exact: true })
  await start.getByLabel('Published version').selectOption('v')
  await expect(start.getByLabel('Scenario')).toHaveValue('healthy')
  expect(reads).toBe(0)
  await start.getByLabel('Execution mode').selectOption('environment')
  await expect(start.getByText('Loading environments…')).toBeVisible()
  await expect(submit).toBeDisabled()
  resume()
  await expect(start.getByRole('alert')).toContainText('Request env-request')
  await start.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(start.getByRole('option', { name: /Disabled/ })).toBeDisabled()
  await start.getByRole('combobox', { name: 'Environment', exact: true }).selectOption(environment.id)
  await expect(submit).toBeDisabled()
  await start.getByRole('combobox', { name: 'Adapter', exact: true }).selectOption('pytest')
  await expect(start.getByText(/Matching runners are offline/)).toBeVisible()
  await expect(start.getByText('shop-qa', { exact: true })).toBeVisible()
  await expect(start.getByLabel('Scenario')).toHaveCount(0)
  const key = await start.getByLabel('Idempotency key').inputValue()
  await submit.click()
  await expect(start.getByRole('alert')).toContainText('Start could not be confirmed')
  await expect(start.getByText('Staging', { exact: true })).toBeVisible()
  await start.getByRole('button', { name: 'Retry same request' }).click()
  const approvals = page.getByRole('region', { name: 'Approvals' })
  await expect(approvals.getByText('Staging')).toBeVisible()
  await expect(approvals.getByText('pytest', { exact: true })).toBeVisible()
  const request = { body: { version: 'v', environment: environment.id, adapter: 'pytest' }, key }
  expect(requests).toEqual([request, request])
  await approvals.getByRole('button', { name: 'Approve', exact: true }).click()
  const decision = page.getByRole('dialog', { name: 'Approve run' })
  await expect(decision.getByText(/GET \/ready\/qa on shop-qa. Expected HTTP 200/)).toBeVisible()
  for (const value of ['Staging', 'shop-qa', 'pytest'])
    await expect(decision.getByText(value, { exact: true })).toBeVisible()
  await decision.getByLabel('Reason').fill('Approved local check')
  await decision.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(
    page.getByRole('region', { name: 'Execution jobs' }).getByText('Queued', { exact: true }),
  ).toBeVisible()
  expect(approved).toBe(true)
})

test('jobs retry reads without resubmitting and distinguish unknown outcomes from failures', async ({
  page,
}) => {
  let reads = 0,
    writes = 0
  await setup(page, 'viewer', runPath, async (route, path) => {
    if (route.request().method() !== 'GET') writes++
    if (path === `${runPath}/jobs`) {
      if (++reads === 1)
        await route.fulfill({
          status: 503,
          json: { error: 'Job service unavailable', request_id: 'job-request' },
        })
      else
        await route.fulfill({
          json: [{ ...job, state: 'OUTCOME_UNKNOWN', runner: runner.id, error: 'Runner stopped reporting' }],
        })
      return true
    }
    return false
  })
  const jobs = page.getByRole('region', { name: 'Execution jobs' })
  await expect(jobs.getByRole('alert')).toContainText('Request job-request')
  await jobs.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(jobs.getByText('Outcome unknown', { exact: true })).toBeVisible()
  await expect(jobs.getByText('Runner stopped reporting')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)
  expect(writes).toBe(0)
})

test('fixture mode preserves the original body and skips environment and job requests', async ({ page }) => {
  const unexpected: string[] = []
  await setup(page, 'editor', runs, async (route, path) => {
    if (
      path.endsWith('/jobs') ||
      path.endsWith('/environments') ||
      path.endsWith('/runners') ||
      path.includes('/artifacts')
    )
      unexpected.push(path)
    if (path === runs && route.request().method() === 'POST') {
      expect(route.request().postDataJSON()).toEqual({ version: 'v', scenario: 'healthy' })
      await route.fulfill({ json: { id: 'r' } })
      return true
    }
    if (path === runPath) {
      await route.fulfill({
        json: {
          ...run,
          state: 'COMPLETED',
          report: null,
          plan: { ...run.plan, Scenario: 'healthy', Execution: undefined, Target: 'fixture/v1/healthy' },
        },
      })
      return true
    }
    return false
  })
  await page.getByRole('button', { name: 'New run' }).click()
  await page.getByLabel('Published version').selectOption('v')
  await page.getByRole('button', { name: 'Start run', exact: true }).click()
  await expect(page.getByText('Fixture target', { exact: true })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Execution jobs' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Artifacts', exact: true })).toHaveCount(0)
  expect(unexpected).toEqual([])
})
