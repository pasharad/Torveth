import { expect, test, type Page, type Route } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { starter } from '../src/graph'
import { stepCatalogFixture } from '../src/step-catalog-fixture'
import type { Run, StepOutput } from '../src/run-model'

const workspace = '/workspaces/workspace-live'
const project = `${workspace}/projects/project-live`
const runPath = `${project}/runs/run-live`
const time = '2026-12-27T10:00:00.000Z'
const digestA = `sha256:${'a'.repeat(64)}`
const digestB = `sha256:${'b'.repeat(64)}`
const agentVersion = '11111111-1111-1111-1111-111111111111'

function runV4(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-live',
    version: 'v4',
    state: 'RUNNING',
    created_at: time,
    updated_at: time,
    digest: 'sha256:plan',
    temporal_run: null,
    plan: {
      Graph: starter,
      GraphDigest: 'sha256:graph',
      Framework: 'eino',
      Component: 'c',
      Scenario: 'healthy',
      Target: 'fixture/v1/healthy',
      Policy: 'demo-policy/rev1',
      Interpreter: 'RunDAGV4',
      AgentPins: {
        plan: {
          agent: 'test-planner',
          agent_version: agentVersion,
          agent_digest: 'sha256:agent',
          step_type: 'test-plan-creator',
          profile: 'profile-1',
          provider: 'gateway',
          model: 'aion/auto',
        },
      },
    },
    report: { GraphDigest: 'sha256:graph', State: 'RUNNING', Nodes: {} },
    ...overrides,
  }
}

function output(node: string, overrides: Partial<StepOutput> = {}): StepOutput {
  return {
    node,
    step_type: 'spec',
    schema: 'spec-v1',
    schema_version: 1,
    digest: digestA,
    size_bytes: 100,
    agent_version: '',
    provider: '',
    model: '',
    created_at: time,
    expires_at: '2099-01-01T00:00:00Z',
    available: true,
    csv: false,
    summary: '',
    ...overrides,
  }
}

async function mockApi(
  page: Page,
  role: string,
  run: () => Run,
  handle?: (route: Route, path: string) => Promise<boolean> | boolean,
) {
  await page.route('**/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.slice(3)
    if (await handle?.(route, path)) return
    if (path === `${workspace}/step-catalog`) return route.fulfill({ json: stepCatalogFixture })
    if (path === `${runPath}/stream`) return route.fulfill({ status: 404, json: { error: 'Stream unavailable' } })
    if (path === `${runPath}/steps` && req.method() === 'GET') return route.fulfill({ json: [] })
    const records: Record<string, unknown> = {
      '/me': { id: 'user' },
      '/workspaces': [{ id: 'workspace-live', name: 'Quality', role }],
      [`${workspace}/projects`]: [{ id: 'project-live', name: 'Regression' }],
      [runPath]: run(),
      [`${runPath}/events`]: [],
    }
    if (req.method() === 'GET' && path in records) return route.fulfill({ json: records[path] })
    return route.fulfill({ status: 404, json: { error: 'Unknown endpoint' } })
  })
}

async function login(page: Page, path = runPath) {
  await page.goto(path)
  await page.getByLabel('Bearer token').fill('test-only-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const graph = (page: Page) => page.getByRole('region', { name: 'Live run graph' })
const card = (page: Page, node: string) => graph(page).locator(`[data-node="${node}"]`)
const field = (page: Page, node: string, name: string) =>
  card(page, node).locator(`[data-field="${name}"] dd`)

test('graph-first run view shows step type, agent, model, state, elapsed and tokens on cards', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const run = runV4({
    report: {
      GraphDigest: 'sha256:graph',
      State: 'RUNNING',
      Nodes: {
        spec: {
          State: 'SUCCEEDED',
          StartedAt: '2026-12-27T10:00:00.000Z',
          FinishedAt: '2026-12-27T10:00:01.200Z',
          Summary: 'Parsed spec.',
        },
        plan: {
          State: 'SUCCEEDED',
          StartedAt: '2026-12-27T10:00:01.200Z',
          FinishedAt: '2026-12-27T10:00:02.700Z',
          Summary: 'Planned GET /health.',
          Intelligence: {
            agent: 'test-planner',
            agent_version: agentVersion,
            step_type: 'test-plan-creator',
            provider: 'gateway',
            model: 'aion/auto',
            summary: 'Planned GET /health.',
            input_tokens: 800,
            output_tokens: 450,
            digest: digestA,
          },
        },
        review: {
          State: 'RUNNING',
          StartedAt: new Date(Date.now() - 2000).toISOString(),
        },
      },
    },
  })
  await mockApi(page, 'editor', () => run)
  await login(page)

  await expect(graph(page)).toBeVisible()
  await expect(page.getByRole('region', { name: 'Run details' })).toBeVisible()
  const graphBox = await graph(page).boundingBox()
  const detailsBox = await page.getByRole('region', { name: 'Run details' }).boundingBox()
  expect(graphBox!.y).toBeLessThan(detailsBox!.y)
  for (const name of ['Overview', 'Steps', 'Execution path', 'Test report'])
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible()

  await expect(field(page, 'spec', 'step-type')).toHaveText('spec')
  await expect(field(page, 'spec', 'agent')).toHaveText('—')
  await expect(field(page, 'spec', 'model')).toHaveText('Deterministic')
  await expect(field(page, 'spec', 'elapsed')).toHaveText('1.2s')
  await expect(field(page, 'spec', 'tokens')).toHaveText('—')
  await expect(card(page, 'spec').getByText('Succeeded', { exact: true })).toBeVisible()

  await expect(field(page, 'plan', 'step-type')).toHaveText('test-plan-creator')
  await expect(field(page, 'plan', 'agent')).toHaveText('test-planner / 11111111')
  await expect(field(page, 'plan', 'model')).toHaveText('gateway / aion/auto')
  await expect(field(page, 'plan', 'elapsed')).toHaveText('1.5s')
  await expect(field(page, 'plan', 'tokens')).toHaveText((1250).toLocaleString())
  await expect(card(page, 'plan').getByText('Succeeded', { exact: true })).toBeVisible()
  await expect(
    card(page, 'plan').getByRole('button', {
      name: /Open details for Plan tests \(plan\)\. Step type test-plan-creator\. Agent test-planner \/ 11111111\. Model gateway \/ aion\/auto\. State Succeeded\. Elapsed 1\.5s\. Tokens 1,250\./,
    }),
  ).toBeVisible()

  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await expect(graph(page)).toBeVisible()
})

test('legacy runs show not recorded for elapsed time and tokens', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const legacy = runV4({
    state: 'COMPLETED',
    plan: {
      Graph: starter,
      GraphDigest: 'sha256:graph',
      Framework: 'eino',
      Component: 'c',
      Scenario: 'healthy',
      Target: 'fixture/v1/healthy',
      Policy: 'demo-policy/rev1',
    },
    report: {
      GraphDigest: 'sha256:graph',
      State: 'SUCCEEDED',
      Nodes: { spec: { State: 'SUCCEEDED', Summary: 'Parsed spec.' } },
    },
  })
  await mockApi(page, 'viewer', () => legacy)
  await login(page)
  await expect(field(page, 'spec', 'elapsed')).toHaveText('not recorded')
  await expect(field(page, 'spec', 'tokens')).toHaveText('not recorded')
  await expect(field(page, 'spec', 'agent')).toHaveText('—')
  await expect(field(page, 'spec', 'model')).toHaveText('Deterministic')
  await expect(page.getByText('Reconnecting…')).toHaveCount(0)
})

test('waiting card approves with plan preview and the bound output digest', async ({ page }) => {
  const decisionBodies: unknown[] = []
  let approved = false
  let approvedReason = ''
  const pending = runV4({
    state: 'WAITING_APPROVAL',
    report: {
      GraphDigest: 'sha256:graph',
      State: 'WAITING_APPROVAL',
      Nodes: {
        spec: {
          State: 'SUCCEEDED',
          StartedAt: '2026-12-27T10:00:00.000Z',
          FinishedAt: '2026-12-27T10:00:01.200Z',
        },
        plan: {
          State: 'SUCCEEDED',
          StartedAt: '2026-12-27T10:00:01.200Z',
          FinishedAt: '2026-12-27T10:00:02.700Z',
          Summary: 'Planned GET /health.',
        },
        review: {
          State: 'WAITING_APPROVAL',
          StartedAt: '2026-12-27T10:00:02.700Z',
          Approval: {
            ID: 'gate',
            Decision: '',
            Test: { Target: 'fixture/v1/healthy', Method: 'GET', Path: '/health', Expected: 200 },
            OutputDigest: digestA,
          },
        },
      },
    },
  })
  const steps = [
    output('plan', {
      step_type: 'test-plan-creator',
      schema: 'test-plan-v1',
      digest: digestA,
      size_bytes: 123,
      provider: 'gateway',
      model: 'aion/auto',
      summary: 'Planned GET /health.',
    }),
  ]
  const preview = '# Test plan\n\n- GET /health expects HTTP 200\n<script>window.__xss = true</script>\n'
  await mockApi(
    page,
    'editor',
    () => {
      if (!approved) return pending
      const nodes = { ...pending.report!.Nodes }
      nodes.review = {
        ...nodes.review,
        State: 'SUCCEEDED',
        Approval: {
          ...nodes.review.Approval!,
          Decision: 'approve',
          Reason: approvedReason,
        },
      }
      return {
        ...pending,
        state: 'RUNNING',
        report: { ...pending.report!, State: 'RUNNING', Nodes: nodes },
      }
    },
    async (route, path) => {
      const req = route.request()
      if (path === `${runPath}/steps`) {
        await route.fulfill({ json: steps })
        return true
      }
      if (path === `${runPath}/steps/plan/output.md`) {
        expect(req.headers().authorization).toBe('Bearer test-only-token')
        await route.fulfill({ body: preview, contentType: 'text/markdown' })
        return true
      }
      if (path === `${runPath}/decisions` && req.method() === 'POST') {
        const body = req.postDataJSON() as { reason?: string }
        decisionBodies.push(body)
        approvedReason = body.reason ?? ''
        approved = true
        await route.fulfill({ json: { decision: 'approve' } })
        return true
      }
      return false
    },
  )
  await login(page)
  const review = card(page, 'review')
  await expect(review.getByRole('button', { name: 'Approve', exact: true })).toBeVisible()
  await review.getByRole('button', { name: 'Approve', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: 'Approve run' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByText(/GET \/health on fixture\/v1\/healthy\. Expected HTTP 200/)).toBeVisible()
  await expect(dialog.getByText(digestA, { exact: true })).toBeVisible()
  const pre = dialog.locator('pre')
  await expect(pre).toContainText('- GET /health expects HTTP 200')
  await expect(pre).toContainText('<script>window.__xss = true</script>')
  await expect(dialog.locator('script')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { __xss?: boolean }).__xss)).toBeUndefined()

  const submit = dialog.getByRole('button', { name: 'Approve', exact: true })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Reason').fill('Approve planned request')
  await expect(submit).toBeEnabled()
  await submit.click()
  await expect.poll(() => decisionBodies).toEqual([
    { id: 'gate', action: 'approve', reason: 'Approve planned request', digest: digestA },
  ])
  await expect(page.getByRole('dialog', { name: 'Approve run' })).toHaveCount(0)
  await expect(
    page.getByText('Decision recorded. The run projection may take a moment to update.'),
  ).toBeVisible()
})

test('waiting card disables approval when the plan output digest differs', async ({ page }) => {
  let decisions = 0
  const pending = runV4({
    state: 'WAITING_APPROVAL',
    report: {
      GraphDigest: 'sha256:graph',
      State: 'WAITING_APPROVAL',
      Nodes: {
        plan: { State: 'SUCCEEDED', StartedAt: '2026-12-27T10:00:00.000Z' },
        review: {
          State: 'WAITING_APPROVAL',
          StartedAt: '2026-12-27T10:00:00.000Z',
          Approval: {
            ID: 'gate',
            Decision: '',
            Test: { Target: 'fixture/v1/healthy', Method: 'GET', Path: '/health', Expected: 200 },
            OutputDigest: digestA,
          },
        },
      },
    },
  })
  const steps = [
    output('plan', {
      step_type: 'test-plan-creator',
      schema: 'test-plan-v1',
      digest: digestB,
      available: true,
    }),
  ]
  await mockApi(page, 'editor', () => pending, async (route, path) => {
    if (path === `${runPath}/steps`) {
      await route.fulfill({ json: steps })
      return true
    }
    if (path === `${runPath}/steps/plan/output.md`) {
      await route.fulfill({ body: '# Changed plan', contentType: 'text/markdown' })
      return true
    }
    if (path === `${runPath}/decisions`) {
      decisions++
      await route.fulfill({ json: { decision: 'approve' } })
      return true
    }
    return false
  })
  await login(page)
  await card(page, 'review').getByRole('button', { name: 'Approve', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Approve run' })
  await expect(dialog.getByRole('alert')).toContainText(
    'The plan output changed since this gate was created. Refresh the run before deciding.',
  )
  await dialog.getByLabel('Reason').fill('Try anyway')
  await expect(dialog.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled()
  expect(decisions).toBe(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('viewers see no decision controls on the waiting card', async ({ page }) => {
  const pending = runV4({
    state: 'WAITING_APPROVAL',
    report: {
      GraphDigest: 'sha256:graph',
      State: 'WAITING_APPROVAL',
      Nodes: {
        review: {
          State: 'WAITING_APPROVAL',
          Approval: {
            ID: 'gate',
            Decision: '',
            Test: { Target: 'fixture/v1/healthy', Method: 'GET', Path: '/health', Expected: 200 },
            OutputDigest: digestA,
          },
        },
      },
    },
  })
  await mockApi(page, 'viewer', () => pending)
  await login(page)
  const review = card(page, 'review')
  await expect(review.getByText('Waiting for approval', { exact: true })).toBeVisible()
  await expect(review.getByRole('button', { name: /Approve|Reject/ })).toHaveCount(0)
  await expect(review.getByText('An editor or owner can decide this gate.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)
})

test('node drawer shows plain-text previews, downloads and failed or skipped reasons', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const completed = runV4({
    state: 'COMPLETED',
    report: {
      GraphDigest: 'sha256:graph',
      State: 'COMPLETED',
      Nodes: {
        plan: {
          State: 'SUCCEEDED',
          StartedAt: '2026-12-27T10:00:01.200Z',
          FinishedAt: '2026-12-27T10:00:02.700Z',
          Summary: 'Planned GET /health.',
        },
        execute: {
          State: 'FAILED',
          StartedAt: '2026-12-27T10:00:02.700Z',
          FinishedAt: '2026-12-27T10:00:03.000Z',
          Summary: 'HTTP 503 did not match expected 200.',
        },
        generate: { State: 'SKIPPED' },
        report: {
          State: 'SUCCEEDED',
          StartedAt: '2026-12-27T10:00:03.000Z',
          FinishedAt: '2026-12-27T10:00:03.500Z',
          Summary: 'Report written.',
        },
      },
    },
  })
  const steps = [
    output('plan', {
      step_type: 'test-plan-creator',
      schema: 'test-plan-v1',
      schema_version: 1,
      digest: digestA,
      size_bytes: 2048,
      agent_version: agentVersion,
      provider: 'gateway',
      model: 'aion/auto',
      available: true,
      csv: true,
      summary: 'Planned GET /health.',
    }),
    output('report', {
      step_type: 'report-writer',
      schema: 'report-v1',
      digest: digestB,
      available: false,
      expires_at: '2020-01-01T00:00:00Z',
      summary: 'Expired report.',
    }),
  ]
  const md = '# Test plan\n\n<script>alert("xss")</script>\n- GET /health expects HTTP 200\n'
  const json = JSON.stringify({ schema_version: 1, summary: 'Planned GET /health.' })
  const csv = 'id,title,expected\n1,Health,200\n'
  const files: Record<string, { body: string; type: string }> = {
    [`${runPath}/steps/plan/output.md`]: { body: md, type: 'text/markdown' },
    [`${runPath}/steps/plan/output.json`]: { body: json, type: 'application/json' },
    [`${runPath}/steps/plan/cases.csv`]: { body: csv, type: 'text/csv' },
  }
  const fileRequests: { path: string; auth?: string }[] = []
  await mockApi(page, 'editor', () => completed, async (route, path) => {
    const req = route.request()
    if (path === `${runPath}/steps`) {
      await route.fulfill({ json: steps })
      return true
    }
    if (path in files) {
      fileRequests.push({ path, auth: req.headers().authorization })
      await route.fulfill({ body: files[path].body, contentType: files[path].type })
      return true
    }
    return false
  })
  await login(page)

  const executeTrigger = card(page, 'execute').getByRole('button', { name: /Open details for Run HTTP test/ })
  await executeTrigger.click()
  const failedDrawer = page.getByRole('dialog', { name: 'Run HTTP test' })
  await expect(failedDrawer.getByRole('alert')).toContainText('Failed: HTTP 503 did not match expected 200.')
  await page.keyboard.press('Escape')
  await expect(failedDrawer).toHaveCount(0)
  await expect(executeTrigger).toBeFocused()

  await card(page, 'generate').getByRole('button', { name: /Open details for Generate tests/ }).click()
  const skippedDrawer = page.getByRole('dialog', { name: 'Generate tests' })
  await expect(
    skippedDrawer.getByText('Skipped because an upstream step was skipped or rejected.'),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(skippedDrawer).toHaveCount(0)

  await card(page, 'plan').getByRole('button', { name: /Open details for Plan tests/ }).click()
  const planDrawer = page.getByRole('dialog', { name: 'Plan tests' })
  const pre = planDrawer.locator('pre')
  await expect(pre).toContainText('<script>alert("xss")</script>')
  await expect(pre).toContainText('- GET /health expects HTTP 200')
  await expect(planDrawer.locator('script')).toHaveCount(0)
  for (const label of ['JSON', 'Markdown', 'CSV'])
    await expect(planDrawer.getByRole('button', { name: `Download ${label} for plan` })).toBeVisible()

  for (const [label, filename, body] of [
    ['JSON', 'plan.json', json],
    ['Markdown', 'plan.md', md],
    ['CSV', 'plan.csv', csv],
  ] as const) {
    const event = page.waitForEvent('download')
    await planDrawer.getByRole('button', { name: `Download ${label} for plan` }).click()
    const download = await event
    expect(download.suggestedFilename()).toBe(filename)
    expect(await readFile((await download.path())!, 'utf8')).toBe(body)
  }
  expect(fileRequests.map((r) => r.path)).toEqual(
    expect.arrayContaining([
      `${runPath}/steps/plan/output.json`,
      `${runPath}/steps/plan/output.md`,
      `${runPath}/steps/plan/cases.csv`,
    ]),
  )
  expect(fileRequests.every((r) => r.auth === 'Bearer test-only-token')).toBe(true)
  await page.keyboard.press('Escape')
  await expect(planDrawer).toHaveCount(0)

  await card(page, 'report').getByRole('button', { name: /Open details for Summarize results/ }).click()
  const expiredDrawer = page.getByRole('dialog', { name: 'Summarize results' })
  await expect(expiredDrawer.getByText('Expired. Content was removed; provenance is kept.')).toBeVisible()
  await expect(expiredDrawer.getByRole('button', { name: /^Download / })).toHaveCount(0)
  await expect(expiredDrawer.locator('pre')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('SSE updates cards live, reconnects with Last-Event-ID and falls back to polling', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const initial = runV4({
    report: {
      GraphDigest: 'sha256:graph',
      State: 'RUNNING',
      Nodes: {
        spec: { State: 'SUCCEEDED' },
        plan: { State: 'PENDING' },
        review: { State: 'PENDING' },
      },
    },
  })
  const streamed = runV4({
    report: {
      GraphDigest: 'sha256:graph',
      State: 'RUNNING',
      Nodes: {
        spec: { State: 'SUCCEEDED' },
        plan: { State: 'RUNNING', StartedAt: new Date().toISOString() },
        review: { State: 'PENDING' },
      },
    },
  })
  const polled = runV4({
    report: {
      GraphDigest: 'sha256:graph',
      State: 'RUNNING',
      Nodes: {
        spec: { State: 'SUCCEEDED' },
        plan: {
          State: 'SUCCEEDED',
          StartedAt: '2026-12-27T10:00:00.000Z',
          FinishedAt: '2026-12-27T10:00:01.500Z',
          Summary: 'Planned from poll.',
        },
        review: {
          State: 'WAITING_APPROVAL',
          Approval: {
            ID: 'gate',
            Decision: '',
            Test: { Target: 'fixture/v1/healthy', Method: 'GET', Path: '/health', Expected: 200 },
            OutputDigest: digestA,
          },
        },
      },
    },
  })
  const terminalRun = runV4({
    state: 'COMPLETED',
    report: {
      GraphDigest: 'sha256:graph',
      State: 'COMPLETED',
      Nodes: {
        spec: { State: 'SUCCEEDED' },
        plan: {
          State: 'SUCCEEDED',
          StartedAt: '2026-12-27T10:00:00.000Z',
          FinishedAt: '2026-12-27T10:00:01.500Z',
          Summary: 'Planned.',
        },
        review: { State: 'SUCCEEDED' },
      },
    },
  })
  let runGets = 0
  let eventsGets = 0
  let terminal = false
  const streamRequests: (string | undefined)[] = []
  await mockApi(
    page,
    'editor',
    () => {
      if (terminal) return terminalRun
      return runGets === 1 ? initial : polled
    },
    async (route, path) => {
      const req = route.request()
      if (path === runPath && req.method() === 'GET') {
        runGets++
        return false
      }
      if (path === `${runPath}/events`) {
        eventsGets++
        await route.fulfill({ json: [] })
        return true
      }
      if (path === `${runPath}/stream`) {
        streamRequests.push(req.headers()['last-event-id'])
        const index = streamRequests.length
        if (index === 1) {
          await route.fulfill({
            contentType: 'text/event-stream',
            body: `id: 5\nevent: run\ndata: ${JSON.stringify(streamed)}\n\n`,
          })
          return true
        }
        if (index === 2) {
          await route.fulfill({ status: 503, json: { error: 'Stream unavailable' } })
          return true
        }
        if (index === 3) {
          await new Promise((resolve) => setTimeout(resolve, 1000))
          terminal = true
          await route.fulfill({
            contentType: 'text/event-stream',
            body:
              `id: 9\nevent: run\ndata: ${JSON.stringify(terminalRun)}\n\n` +
              'id: 9\nevent: end\ndata: {"seq":9}\n\n',
          })
          return true
        }
        await route.fulfill({ status: 503, json: { error: 'Stream unavailable' } })
        return true
      }
      return false
    },
  )
  await login(page)

  const plan = card(page, 'plan')
  const review = card(page, 'review')
  // The first SSE snapshot replaces the initial PENDING projection.
  await expect(plan.getByText('Running', { exact: true })).toBeVisible()
  // The stream closes; the client shows the reconnect state while polling takes over.
  await expect(page.getByText('Reconnecting…')).toBeVisible()
  await expect(review.getByText('Waiting for approval', { exact: true })).toBeVisible({ timeout: 10000 })
  await expect.poll(() => runGets).toBeGreaterThanOrEqual(2)
  // Reconnects resume from the last event id.
  await expect.poll(() => streamRequests.length, { timeout: 10000 }).toBe(3)
  expect(streamRequests[0]).toBeUndefined()
  expect(streamRequests[1]).toBe('5')
  expect(streamRequests[2]).toBe('5')
  // The resumed stream delivers the terminal snapshot and closes.
  await expect(page.locator('header').getByText('Completed', { exact: true })).toBeVisible()
  await expect(review.getByText('Succeeded', { exact: true })).toBeVisible()
  await expect(plan.getByText('Succeeded', { exact: true })).toBeVisible()
  await expect(page.getByText('Reconnecting…')).toHaveCount(0)
  await expect.poll(() => eventsGets).toBeGreaterThanOrEqual(2)
})
