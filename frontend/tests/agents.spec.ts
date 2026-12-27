import { expect, test, type Page } from '@playwright/test'
import { stepCatalogFixture } from '../src/step-catalog-fixture'

const ownerId = '11111111-1111-1111-1111-111111111111'
const plannerVersionId = '33333333-3333-3333-3333-333333333333'
let createBody: Record<string, unknown> | null = null
let versionBody: Record<string, unknown> | null = null
let duplicateBody: Record<string, unknown> | null = null

async function mockApi(page: Page, role: string) {
  const agents = [
    {
      id: 'agent-1',
      name: 'test-planner',
      step_type: 'test-plan-creator',
      builtin: true,
      versions: [
        {
          id: plannerVersionId,
          version: 1,
          instructions: 'Plan tests from the spec.',
          model_profile: '',
          tools: ['knowledge.query', 'model.complete'],
          output_schema: {},
          digest: 'sha256:' + 'a'.repeat(64),
          created_at: '2026-12-20T08:00:00Z',
        },
      ],
    },
  ]
  await page.route('**/v1/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace('/v1', '')
    const method = route.request().method()
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (p === '/me') return json({ id: ownerId })
    if (p === '/workspaces') return json([{ id: 'ws-1', name: 'QA Workspace', role }])
    if (p === '/workspaces/ws-1/projects') return json([{ id: 'pr-1', name: 'API regression' }])
    if (p === '/workspaces/ws-1/step-catalog') return json(stepCatalogFixture)
    if (p === '/workspaces/ws-1/model-profiles')
      return json([
        {
          id: 'profile-1',
          name: 'Remote default',
          model: 'aion/auto',
          token_budget: 100000,
          enabled: true,
          created_at: '2026-12-20T08:00:00Z',
          provider: 'gateway',
          credential: 'key',
          used_tokens: 0,
        },
      ])
    if (p === '/workspaces/ws-1/agents' && method === 'GET') return json(agents)
    if (p === '/workspaces/ws-1/agents' && method === 'POST') {
      createBody = route.request().postDataJSON()
      return json({ id: 'agent-2', version_id: 'ver-2', version: 1, digest: 'sha256:' + 'b'.repeat(64) })
    }
    if (p === '/workspaces/ws-1/agents/agent-1/versions' && method === 'POST') {
      versionBody = route.request().postDataJSON()
      return json({ id: 'ver-3', version: 2, digest: 'sha256:' + 'c'.repeat(64) })
    }
    if (p === '/workspaces/ws-1/agents/agent-1/duplicate' && method === 'POST') {
      duplicateBody = route.request().postDataJSON()
      return json({ id: 'agent-3', version_id: 'ver-4', version: 1, digest: 'sha256:' + 'd'.repeat(64) })
    }
    return json([])
  })
}

async function signIn(page: Page) {
  await page.goto('/')
  await page.getByLabel(/Bearer token/).fill('test-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: /QA Workspace/ }).click()
}

test('owner lists built-ins, creates an agent, edits a version, and duplicates', async ({ page }) => {
  await mockApi(page, 'owner')
  await signIn(page)
  await page.getByRole('link', { name: 'Agents' }).click()
  await expect(page.getByRole('heading', { name: 'Agents' })).toBeVisible()
  await expect(page.getByText('test-planner', { exact: true })).toBeVisible()
  await expect(page.getByText('Built-in', { exact: true })).toBeVisible()

  const row = page.getByRole('region', { name: 'test-planner' }).or(page.locator('[aria-label="test-planner"]'))
  await row.getByRole('button', { name: 'Duplicate' }).click()
  const dup = page.getByRole('dialog', { name: 'Duplicate test-planner' })
  await dup.getByLabel(/New agent name/).fill('test-planner-copy')
  await dup.getByRole('button', { name: 'Duplicate agent' }).click()
  await expect.poll(() => duplicateBody).toMatchObject({ name: 'test-planner-copy' })
  await expect(page.getByText(/Duplicated test-planner/)).toBeVisible()

  await row.getByRole('button', { name: 'New version' }).click()
  const edit = page.getByRole('dialog', { name: 'New version of test-planner' })
  await edit.getByLabel(/Instructions/).fill('Plan tests carefully.')
  await edit.getByRole('button', { name: 'Create new version' }).click()
  await expect.poll(() => versionBody).toMatchObject({ instructions: 'Plan tests carefully.' })
  await expect(page.getByText(/New version created for test-planner/)).toBeVisible()

  await page.getByRole('button', { name: 'New agent' }).click()
  const create = page.getByRole('dialog', { name: 'New agent' })
  await create.getByLabel(/Agent name/).fill('strict-planner')
  await create.getByLabel(/Step type/).selectOption('test-plan-creator')
  await create.getByLabel(/Instructions/).fill('Be strict about coverage.')
  await create.getByLabel(/Default model profile/).selectOption('profile-1')
  await create.getByRole('button', { name: 'Create agent' }).click()
  await expect.poll(() => createBody).toMatchObject({
    name: 'strict-planner',
    step_type: 'test-plan-creator',
    model_profile: 'profile-1',
  })
  await expect(page.getByText(/Agent created at version 1/)).toBeVisible()
})

test('viewers see no agent management actions', async ({ page }) => {
  await mockApi(page, 'viewer')
  await signIn(page)
  await page.getByRole('link', { name: 'Agents' }).click()
  await expect(page.getByRole('heading', { name: 'Agents' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New agent' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Duplicate' })).toHaveCount(0)
})
