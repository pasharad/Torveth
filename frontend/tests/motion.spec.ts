import { expect, test, type Page, type Route } from '@playwright/test'
import { starter, type Graph } from '../src/graph'
import { stepCatalogFixture } from '../src/step-catalog-fixture'
import type { NodeStatus, Run } from '../src/run-model'

const workspace = '/workspaces/workspace-motion'
const project = `${workspace}/projects/project-motion`
const workflows = `${project}/workflows`
const draftId = 'draft-motion'
const runPath = `${project}/runs/run-motion`
const time = '2026-12-27T10:00:00.000Z'
const digestA = `sha256:${'a'.repeat(64)}`

function runV4(overrides: Partial<Run> = {}): Run {
  return {
    id: 'run-motion',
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
    },
    report: { GraphDigest: 'sha256:graph', State: 'RUNNING', Nodes: {} },
    ...overrides,
  }
}

function snapshot(nodes: Record<string, NodeStatus>, state = 'RUNNING', graph?: Graph): Run {
  const base = runV4()
  return {
    ...base,
    state,
    plan: graph ? { ...base.plan, Graph: graph } : base.plan,
    report: { GraphDigest: 'sha256:graph', State: state, Nodes: nodes },
  }
}

const pendingApproval: NodeStatus = {
  State: 'WAITING_APPROVAL',
  StartedAt: time,
  Approval: {
    ID: 'gate',
    Decision: '',
    Test: { Target: 'fixture/v1/healthy', Method: 'GET', Path: '/health', Expected: 200 },
    OutputDigest: digestA,
  },
}

function graph50(): Graph {
  return {
    version: 'torveth.graph/v0.1',
    nodes: Array.from({ length: 50 }, (_, i) => ({
      id: `n${String(i).padStart(2, '0')}`,
      component: 'spec@1.0.0',
      config: { version: 1, label: `Node ${i}` },
      position: { x: (i % 10) * 280, y: Math.floor(i / 10) * 200 },
    })),
    edges: [],
  }
}

type StreamHandle = { push(text: string): void; close(): void }
type HarnessWindow = {
  __motionLog: string[]
  __envelopePaths: string[]
  __streams: StreamHandle[]
}

// Records transient motion classes as they appear (some last under 200ms) and
// replaces the SSE stream with a controllable ReadableStream so tests can push
// one snapshot per chunk over a single live connection.
async function installHarness(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as HarnessWindow
    w.__motionLog = []
    w.__envelopePaths = []
    w.__streams = []
    const seen = new WeakSet<Element>()
    const note = (element: Element | null, kind: string) => {
      if (!element || seen.has(element)) return
      seen.add(element)
      const style = getComputedStyle(element)
      const animations = typeof element.getAnimations === 'function' ? element.getAnimations() : []
      const name = (animations[0] as CSSAnimation | undefined)?.animationName || style.animationName
      const pointer = kind === 'ghost' ? `:${style.pointerEvents}` : ''
      w.__motionLog.push(`${kind}:${name}:${style.animationDuration}${pointer}`)
      if (kind === 'envelope') w.__envelopePaths.push((element as SVGElement).style.offsetPath)
    }
    const inspect = (node: Node) => {
      if (!(node instanceof Element)) return
      const check = (el: Element) => {
        if (el.classList.contains('handover-envelope')) note(el, 'envelope')
        if (el.classList.contains('moment-success')) note(el, 'moment-success')
        if (el.classList.contains('moment-failure')) note(el, 'moment-failure')
        if (el.classList.contains('dialog-ghost')) note(el, 'ghost')
        if (el.classList.contains('card-assemble')) note(el, 'assemble')
      }
      check(node)
      node
        .querySelectorAll(
          '.handover-envelope, .moment-success, .moment-failure, .dialog-ghost, .card-assemble',
        )
        .forEach(check)
    }
    new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === 'attributes') inspect(record.target)
        else record.addedNodes.forEach(inspect)
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] })
    const original = window.fetch.bind(window)
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
      if (url.endsWith('/stream')) {
        const encoder = new TextEncoder()
        let controller: ReadableStreamDefaultController<Uint8Array> | undefined
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            controller = c
          },
        })
        w.__streams.push({
          push(text: string) {
            controller?.enqueue(encoder.encode(text))
          },
          close() {
            controller?.close()
          },
        })
        return new Response(body, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
      }
      return original(input as RequestInfo, init)
    }) as typeof fetch
  })
}

async function mockApi(
  page: Page,
  role: string,
  run: () => Run,
  extra: { draft?: Graph; handle?: (route: Route, path: string) => Promise<boolean> | boolean } = {},
) {
  await page.route('**/v1/**', async (route) => {
    const req = route.request()
    const path = new URL(req.url()).pathname.slice(3)
    if (await extra.handle?.(route, path)) return
    if (path === `${workspace}/step-catalog`) return route.fulfill({ json: stepCatalogFixture })
    if (path === `${runPath}/steps` && req.method() === 'GET') return route.fulfill({ json: [] })
    if (path === `${workspace}/agents` || path === `${workspace}/model-profiles`)
      return route.fulfill({ json: [] })
    const records: Record<string, unknown> = {
      '/me': { id: 'principal-motion' },
      '/workspaces': [{ id: 'workspace-motion', name: 'Quality', role }],
      [`${workspace}/projects`]: [{ id: 'project-motion', name: 'Regression' }],
      [workflows]: extra.draft
        ? [{ id: draftId, name: 'Motion draft', revision: 1, graph: extra.draft }]
        : [],
      [`${project}/versions`]: [],
      [runPath]: run(),
      [`${runPath}/events`]: [],
    }
    if (req.method() === 'GET' && path in records) return route.fulfill({ json: records[path] })
    return route.fulfill({ status: 404, json: { error: 'Unknown endpoint' } })
  })
}

async function login(page: Page, path: string) {
  await page.goto(path)
  await page.getByLabel('Bearer token').fill('test-only-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
}

const graph = (page: Page) => page.getByRole('region', { name: 'Live run graph' })
const card = (page: Page, node: string) => graph(page).locator(`[data-node="${node}"]`)

async function waitForStream(page: Page, index: number) {
  await page.waitForFunction((i) => (window as unknown as HarnessWindow).__streams.length > i, index)
}

async function pushSnapshot(page: Page, index: number, value: Run, id: number) {
  await page.evaluate(
    ({ index, frame }) => {
      const streams = (window as unknown as HarnessWindow).__streams
      streams[index].push(frame)
    },
    { index, frame: `id: ${id}\nevent: run\ndata: ${JSON.stringify(value)}\n\n` },
  )
}

async function closeStream(page: Page, index: number) {
  await page.evaluate((i) => {
    ;(window as unknown as HarnessWindow).__streams[i].close()
  }, index)
}

async function motionLog(page: Page) {
  return page.evaluate(() => (window as unknown as HarnessWindow).__motionLog)
}

async function motionEntries(page: Page, kind: string) {
  return (await motionLog(page)).filter((entry) => entry.startsWith(`${kind}:`))
}

const animationOf = (locator: ReturnType<Page['locator']>) =>
  locator.evaluate((element) => {
    const style = getComputedStyle(element)
    return { name: style.animationName, duration: style.animationDuration }
  })

const noHorizontalScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test('builder cards assemble with capped stagger and a newly added node animates on its own', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHarness(page)
  await mockApi(page, 'owner', () => runV4(), { draft: starter })
  await login(page, `${workflows}/${draftId}`)
  await expect(page.getByRole('heading', { name: 'Motion draft' })).toBeVisible()
  const canvas = page.getByRole('region', { name: 'Workflow canvas' })
  const cards = canvas.locator('.node-card')
  await expect(cards).toHaveCount(8)
  const assembly = await cards.evaluateAll((elements) =>
    elements.map((element) => ({
      name: getComputedStyle(element).animationName,
      duration: getComputedStyle(element).animationDuration,
      index: element.getAttribute('data-assembly-index'),
    })),
  )
  expect(assembly.every((item) => item.name === 'card-assemble')).toBe(true)
  expect(assembly.every((item) => item.duration === '0.22s')).toBe(true)
  expect(assembly.map((item) => Number(item.index)).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
  await expect(canvas.getByText('API spec', { exact: true }).first()).toBeVisible()

  await page.getByRole('button', { name: 'Add node', exact: true }).click()
  const inspector = page.getByRole('complementary', { name: 'Add node' })
  await expect(inspector).toBeVisible()
  await inspector.getByLabel('Node ID').fill('extra')
  await inspector.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(cards).toHaveCount(9)
  const added = canvas.locator('.node-card').filter({ hasText: 'extra' })
  await expect(added).toHaveCount(1)
  expect(await added.getAttribute('data-assembly-index')).toBe('0')
  expect(await animationOf(added)).toEqual({ name: 'card-assemble', duration: '0.22s' })
  // Existing cards keep their stagger slots and do not restart as new nodes.
  expect(await cards.nth(0).getAttribute('data-assembly-index')).toBe('0')
  expect(await cards.nth(7).getAttribute('data-assembly-index')).toBe('7')
  await expect(canvas.getByText('extra', { exact: true })).toBeVisible()
})

test('live run animates handovers and success or failure moments only for observed transitions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHarness(page)
  const initial = snapshot({
    spec: { State: 'PENDING' },
    knowledge: { State: 'PENDING' },
    plan: { State: 'PENDING' },
    review: { State: 'PENDING' },
    execute: { State: 'PENDING' },
  })
  await mockApi(page, 'editor', () => initial)
  await login(page, runPath)
  await expect(graph(page)).toBeVisible()
  await waitForStream(page, 0)
  await expect(card(page, 'spec')).toHaveAttribute('data-state', 'PENDING')
  expect(await motionEntries(page, 'envelope')).toEqual([])
  expect(await motionEntries(page, 'moment-success')).toEqual([])
  expect(await motionEntries(page, 'moment-failure')).toEqual([])
  // Card assembly still ran for the flow that opened.
  expect((await motionEntries(page, 'assemble')).length).toBe(8)

  await pushSnapshot(
    page,
    0,
    snapshot({
      spec: { State: 'SUCCEEDED' },
      knowledge: { State: 'PENDING' },
      plan: { State: 'RUNNING', StartedAt: time },
      review: { State: 'PENDING' },
      execute: { State: 'PENDING' },
    }),
    1,
  )
  await expect.poll(async () => (await motionEntries(page, 'envelope')).length).toBe(1)
  await expect.poll(async () => (await motionEntries(page, 'moment-success')).length).toBe(1)
  expect(await motionEntries(page, 'envelope')).toEqual(['envelope:envelope-travel:0.6s'])
  expect(await motionEntries(page, 'moment-success')).toEqual(['moment-success:moment-success:0.36s'])
  const envelopePaths = await page.evaluate(() => (window as unknown as HarnessWindow).__envelopePaths)
  expect(envelopePaths.length).toBe(1)
  expect(envelopePaths[0]).toMatch(/^path\("M [^"]+"\)$/)
  const runningHalo = card(page, 'plan').locator('.halo-running')
  await expect(runningHalo).toHaveCount(1)
  expect(await animationOf(runningHalo)).toEqual({ name: 'halo-breathe', duration: '1.8s' })
  await expect(card(page, 'plan').getByText('Running', { exact: true })).toBeVisible()

  await pushSnapshot(
    page,
    0,
    snapshot({
      spec: { State: 'SUCCEEDED' },
      knowledge: { State: 'PENDING' },
      plan: { State: 'SUCCEEDED', StartedAt: time, FinishedAt: time },
      review: pendingApproval,
      execute: { State: 'PENDING' },
    }),
    2,
  )
  await expect.poll(async () => (await motionEntries(page, 'envelope')).length).toBe(2)
  await expect.poll(async () => (await motionEntries(page, 'moment-success')).length).toBe(2)
  const waitingHalo = card(page, 'review').locator('.halo-waiting')
  await expect(waitingHalo).toHaveCount(1)
  expect(await animationOf(waitingHalo)).toEqual({ name: 'halo-attention', duration: '2.6s' })
  const actions = card(page, 'review').locator('.live-actions-enter')
  await expect(actions).toHaveCount(1)
  expect(await animationOf(actions)).toEqual({ name: 'approve-row-enter', duration: '0.22s' })
  await expect(card(page, 'review').getByRole('button', { name: 'Approve', exact: true })).toBeVisible()
  await expect(card(page, 'review').getByRole('button', { name: 'Reject', exact: true })).toBeVisible()

  // A node that skips straight to FAILED gets its failure moment but no envelope.
  await pushSnapshot(
    page,
    0,
    snapshot({
      spec: { State: 'SUCCEEDED' },
      knowledge: { State: 'PENDING' },
      plan: { State: 'SUCCEEDED', StartedAt: time, FinishedAt: time },
      review: pendingApproval,
      execute: { State: 'FAILED', Summary: 'HTTP 503 did not match expected 200.' },
    }),
    3,
  )
  await expect.poll(async () => (await motionEntries(page, 'moment-failure')).length).toBe(1)
  expect(await motionEntries(page, 'moment-failure')).toEqual(['moment-failure:moment-failure:0.32s'])
  expect((await motionEntries(page, 'envelope')).length).toBe(2)
  await expect(card(page, 'execute').getByText('Failed', { exact: true })).toBeVisible()

  // Repeating the same snapshot does not replay anything.
  await pushSnapshot(
    page,
    0,
    snapshot({
      spec: { State: 'SUCCEEDED' },
      knowledge: { State: 'PENDING' },
      plan: { State: 'SUCCEEDED', StartedAt: time, FinishedAt: time },
      review: pendingApproval,
      execute: { State: 'FAILED', Summary: 'HTTP 503 did not match expected 200.' },
    }),
    4,
  )
  await page.waitForTimeout(300)
  expect((await motionEntries(page, 'envelope')).length).toBe(2)
  expect((await motionEntries(page, 'moment-success')).length).toBe(2)
  expect((await motionEntries(page, 'moment-failure')).length).toBe(1)
})

test('first snapshot and the first snapshot after a reconnect never animate', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHarness(page)
  const initial = snapshot({
    spec: { State: 'SUCCEEDED' },
    plan: { State: 'RUNNING', StartedAt: time },
    review: { State: 'PENDING' },
    generate: { State: 'PENDING' },
    execute: { State: 'PENDING' },
  })
  await mockApi(page, 'editor', () => initial)
  await login(page, runPath)
  await expect(card(page, 'plan')).toHaveAttribute('data-state', 'RUNNING')
  await waitForStream(page, 0)
  await page.waitForTimeout(700)
  expect(await motionEntries(page, 'envelope')).toEqual([])
  expect(await motionEntries(page, 'moment-success')).toEqual([])
  expect(await motionEntries(page, 'moment-failure')).toEqual([])

  // Drop the stream and let the client reconnect; its first snapshot may have skipped states.
  await closeStream(page, 0)
  await waitForStream(page, 1)
  await pushSnapshot(
    page,
    1,
    snapshot({
      spec: { State: 'SUCCEEDED' },
      plan: { State: 'SUCCEEDED', StartedAt: time, FinishedAt: time },
      review: pendingApproval,
      generate: { State: 'SUCCEEDED' },
      execute: { State: 'PENDING' },
    }),
    2,
  )
  await page.waitForTimeout(800)
  expect(await motionEntries(page, 'envelope')).toEqual([])
  expect(await motionEntries(page, 'moment-success')).toEqual([])

  // The next snapshot on the resumed stream is observed live and animates again.
  await pushSnapshot(
    page,
    1,
    snapshot({
      spec: { State: 'SUCCEEDED' },
      plan: { State: 'SUCCEEDED', StartedAt: time, FinishedAt: time },
      review: { State: 'SUCCEEDED' },
      generate: { State: 'SUCCEEDED' },
      execute: { State: 'PENDING' },
    }),
    3,
  )
  await expect
    .poll(async () => (await motionEntries(page, 'moment-success')).length)
    .toBeGreaterThanOrEqual(1)
  await pushSnapshot(
    page,
    1,
    snapshot({
      spec: { State: 'SUCCEEDED' },
      plan: { State: 'SUCCEEDED', StartedAt: time, FinishedAt: time },
      review: { State: 'SUCCEEDED' },
      generate: { State: 'SUCCEEDED' },
      execute: { State: 'RUNNING', StartedAt: time },
    }),
    4,
  )
  await expect.poll(async () => (await motionEntries(page, 'envelope')).length).toBe(1)
})

test('dialogs and drawers animate open and close with focus return', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHarness(page)
  const pending = snapshot({
    spec: { State: 'SUCCEEDED' },
    plan: { State: 'SUCCEEDED' },
    review: pendingApproval,
    execute: { State: 'PENDING' },
  })
  await mockApi(page, 'editor', () => pending)
  await login(page, runPath)
  await waitForStream(page, 0)
  const review = card(page, 'review')
  const approve = review.getByRole('button', { name: 'Approve', exact: true })
  await expect(approve).toBeVisible()

  await approve.click()
  const dialog = page.getByRole('dialog', { name: 'Approve run' })
  await expect(dialog).toBeVisible()
  expect(await animationOf(dialog)).toEqual({ name: 'dialog-enter', duration: '0.18s' })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(approve).toBeFocused()
  await expect.poll(async () => (await motionEntries(page, 'ghost')).length).toBe(1)
  expect(await motionEntries(page, 'ghost')).toEqual(['ghost:dialog-exit:0.14s:none'])
  await expect(page.locator('.dialog-ghost')).toHaveCount(0)

  const inspect = card(page, 'spec').getByRole('button', { name: /Open details for API spec/ })
  await inspect.click()
  const drawer = page.getByRole('dialog', { name: 'API spec' })
  await expect(drawer).toBeVisible()
  expect(await animationOf(drawer)).toEqual({ name: 'drawer-enter', duration: '0.2s' })
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveCount(0)
  await expect(inspect).toBeFocused()
  await expect.poll(async () => (await motionEntries(page, 'ghost')).length).toBe(2)
  expect((await motionEntries(page, 'ghost')).at(-1)).toBe('ghost:drawer-exit:0.14s:none')

  await page.setViewportSize({ width: 390, height: 844 })
  const mobileInspect = card(page, 'plan').getByRole('button', { name: /Open details for Plan tests/ })
  await mobileInspect.click()
  const mobileDrawer = page.getByRole('dialog', { name: 'Plan tests' })
  await expect(mobileDrawer).toBeVisible()
  expect(await animationOf(mobileDrawer)).toEqual({ name: 'drawer-enter-mobile', duration: '0.2s' })
  await page.keyboard.press('Escape')
  await expect(mobileDrawer).toHaveCount(0)
  await expect(mobileInspect).toBeFocused()
  await expect.poll(async () => (await motionEntries(page, 'ghost')).length).toBe(3)
  expect((await motionEntries(page, 'ghost')).at(-1)).toBe('ghost:drawer-exit-mobile:0.14s:none')
  expect(await noHorizontalScroll(page)).toBe(true)
})

test('switching run view tabs animates the new panel and button presses scale', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHarness(page)
  const completed = snapshot(
    {
      spec: { State: 'SUCCEEDED' },
      plan: { State: 'SUCCEEDED' },
      review: { State: 'SUCCEEDED' },
      execute: { State: 'SUCCEEDED' },
    },
    'COMPLETED',
  )
  await mockApi(page, 'viewer', () => completed)
  await login(page, runPath)
  await expect(graph(page)).toBeVisible()
  const panel = page.locator('.view-panel')
  await expect(panel).toHaveCount(1)
  expect(await animationOf(panel)).toEqual({ name: 'view-enter', duration: '0.16s' })
  await page.getByRole('button', { name: 'Steps', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Run steps' })).toBeVisible()
  expect(await animationOf(page.locator('.view-panel'))).toEqual({
    name: 'view-enter',
    duration: '0.16s',
  })
  await page.getByRole('button', { name: 'Overview', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Run details' })).toBeVisible()
  expect(await animationOf(page.locator('.view-panel'))).toEqual({
    name: 'view-enter',
    duration: '0.16s',
  })

  const fit = page.getByRole('button', { name: 'Fit graph', exact: true })
  const pressStyle = await fit.evaluate((element) => {
    const style = getComputedStyle(element)
    return { property: style.transitionProperty, duration: style.transitionDuration }
  })
  expect(pressStyle).toEqual({ property: 'transform', duration: '0.09s' })
  await fit.hover()
  await page.mouse.down()
  await expect
    .poll(() => fit.evaluate((element) => getComputedStyle(element).transform))
    .toBe('matrix(0.98, 0, 0, 0.98, 0, 0)')
  await page.mouse.up()
  await expect.poll(() => fit.evaluate((element) => getComputedStyle(element).transform)).toBe('none')
})

test('reduced motion keeps live state readable with static rings and no envelopes or moments', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await installHarness(page)
  const initial = snapshot({
    spec: { State: 'SUCCEEDED' },
    plan: { State: 'RUNNING', StartedAt: time },
    review: pendingApproval,
    execute: { State: 'PENDING' },
  })
  await mockApi(page, 'editor', () => initial)
  await login(page, runPath)
  await waitForStream(page, 0)
  await expect(card(page, 'review')).toHaveAttribute('data-state', 'WAITING_APPROVAL')
  const runningHalo = card(page, 'plan').locator('.halo-running')
  const waitingHalo = card(page, 'review').locator('.halo-waiting')
  await expect(runningHalo).toHaveCount(1)
  await expect(waitingHalo).toHaveCount(1)
  expect(await animationOf(runningHalo)).toEqual({ name: 'none', duration: '0s' })
  expect(await animationOf(waitingHalo)).toEqual({ name: 'none', duration: '0s' })
  const ring = await runningHalo.evaluate((element) => {
    const style = getComputedStyle(element)
    return { border: style.borderTopWidth, opacity: style.opacity }
  })
  expect(ring).toEqual({ border: '2px', opacity: '0.45' })
  const waitingRing = await waitingHalo.evaluate((element) => {
    const style = getComputedStyle(element)
    return { border: style.borderTopWidth, opacity: style.opacity }
  })
  expect(waitingRing).toEqual({ border: '2px', opacity: '0.55' })
  await expect(card(page, 'plan').getByText('Running', { exact: true })).toBeVisible()
  await expect(card(page, 'review').getByText('Waiting for approval', { exact: true })).toBeVisible()
  const actions = card(page, 'review').locator('.live-actions-enter')
  expect(await animationOf(actions)).toEqual({ name: 'none', duration: '0s' })
  const approve = card(page, 'review').getByRole('button', { name: 'Approve', exact: true })
  await expect(approve).toBeVisible()
  await expect(card(page, 'review').getByRole('button', { name: 'Reject', exact: true })).toBeVisible()

  await approve.click()
  const dialog = page.getByRole('dialog', { name: 'Approve run' })
  await expect(dialog).toBeVisible()
  expect(await animationOf(dialog)).toEqual({ name: 'none', duration: '0s' })
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(approve).toBeFocused()
  await page.waitForTimeout(200)
  expect(await motionEntries(page, 'ghost')).toEqual([])

  await pushSnapshot(
    page,
    0,
    snapshot({
      spec: { State: 'SUCCEEDED' },
      plan: { State: 'SUCCEEDED', StartedAt: time, FinishedAt: time },
      review: { State: 'SUCCEEDED' },
      execute: { State: 'FAILED', Summary: 'HTTP 503 did not match expected 200.' },
    }),
    2,
  )
  await expect(card(page, 'review')).toHaveAttribute('data-state', 'SUCCEEDED')
  await expect(card(page, 'execute')).toHaveAttribute('data-state', 'FAILED')
  await page.waitForTimeout(400)
  expect(await motionEntries(page, 'envelope')).toEqual([])
  expect(await motionEntries(page, 'moment-success')).toEqual([])
  expect(await motionEntries(page, 'moment-failure')).toEqual([])
  await expect(card(page, 'review').getByText('Succeeded', { exact: true })).toBeVisible()
  await expect(card(page, 'execute').getByText('Failed', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Steps', exact: true }).click()
  const panel = page.locator('.view-panel')
  expect(await animationOf(panel)).toEqual({ name: 'none', duration: '0s' })
  const refresh = page.getByRole('button', { name: 'Refresh status', exact: true })
  expect(await refresh.evaluate((element) => getComputedStyle(element).transitionDuration)).toBe('0s')
  const box = (await refresh.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(120)
  expect(await refresh.evaluate((element) => getComputedStyle(element).transform)).toBe('none')
  await page.mouse.up()
})

test('reduced motion assembles builder cards instantly and keeps labels readable', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await installHarness(page)
  await mockApi(page, 'owner', () => runV4(), { draft: starter })
  await login(page, `${workflows}/${draftId}`)
  await expect(page.getByRole('heading', { name: 'Motion draft' })).toBeVisible()
  const canvas = page.getByRole('region', { name: 'Workflow canvas' })
  const cards = canvas.locator('.node-card')
  await expect(cards).toHaveCount(8)
  const styles = await cards.evaluateAll((elements) =>
    elements.map((element) => {
      const style = getComputedStyle(element)
      return {
        name: style.animationName,
        duration: style.animationDuration,
        opacity: style.opacity,
        label: element.querySelector('strong')?.textContent,
      }
    }),
  )
  expect(styles.every((item) => item.name === 'none')).toBe(true)
  expect(styles.every((item) => item.duration === '0s')).toBe(true)
  expect(styles.every((item) => item.opacity === '1')).toBe(true)
  expect(styles.some((item) => item.label === 'API spec')).toBe(true)

  await page.getByRole('button', { name: 'Add node', exact: true }).click()
  const inspector = page.getByRole('complementary', { name: 'Add node' })
  await inspector.getByLabel('Node ID').fill('extra')
  await inspector.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(cards).toHaveCount(9)
  const added = canvas.locator('.node-card').filter({ hasText: 'extra' })
  expect(await animationOf(added)).toEqual({ name: 'none', duration: '0s' })
  expect(await added.evaluate((element) => getComputedStyle(element).opacity)).toBe('1')
  await expect(canvas.getByText('extra', { exact: true })).toBeVisible()
})

test('fifty-node builder and run graph cap stagger at 12, animate only active cards and fit mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await installHarness(page)
  const large = graph50()
  const largeRun = snapshot(
    {
      n00: { State: 'SUCCEEDED' },
      n01: { State: 'RUNNING', StartedAt: time },
      n02: pendingApproval,
    },
    'RUNNING',
    large,
  )
  await mockApi(page, 'owner', () => largeRun, { draft: large })
  await login(page, `${workflows}/${draftId}`)
  await expect(page.getByRole('heading', { name: 'Motion draft' })).toBeVisible()
  const canvas = page.getByRole('region', { name: 'Workflow canvas' })
  const cards = canvas.locator('.node-card')
  await expect(cards).toHaveCount(50)
  const indexes = await cards.evaluateAll((elements) =>
    elements.map((element) => Number(element.getAttribute('data-assembly-index'))),
  )
  expect(indexes.filter((index) => index === 0).length).toBeGreaterThanOrEqual(1)
  expect(Math.max(...indexes)).toBe(12)
  expect(indexes.filter((index) => index === 12).length).toBe(38)
  expect(await noHorizontalScroll(page)).toBe(true)
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await noHorizontalScroll(page)).toBe(true)
  await expect(canvas).toBeVisible()

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(runPath)
  await page.getByLabel('Bearer token').fill('test-only-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(graph(page)).toBeVisible()
  await waitForStream(page, 0)
  await expect(graph(page).locator('[data-node]')).toHaveCount(50)
  await expect(graph(page).locator('.halo-running')).toHaveCount(1)
  await expect(graph(page).locator('.halo-waiting')).toHaveCount(1)
  expect(await card(page, 'n49').getAttribute('data-assembly-index')).toBe('12')
  await page.waitForTimeout(500)
  expect(await motionEntries(page, 'envelope')).toEqual([])
  expect(await motionEntries(page, 'moment-success')).toEqual([])
  expect(await motionEntries(page, 'moment-failure')).toEqual([])
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await noHorizontalScroll(page)).toBe(true)
  await expect(graph(page)).toBeVisible()
})
