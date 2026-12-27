import { expect, test, type Page } from '@playwright/test'
import { stepCatalogFixture } from '../src/step-catalog-fixture'

const adminId = '11111111-1111-1111-1111-111111111111'
const ownerMemberId = '22222222-2222-2222-2222-222222222222'
let toggleBody: Record<string, unknown> | null = null
let createBody: Record<string, unknown> | null = null
let editBody: Record<string, unknown> | null = null
let deleted = false
let agentBody: Record<string, unknown> | null = null

const builtin = {
  ref: 'spec@1.0.0',
  step_type: 'spec',
  name: 'API spec',
  description: "Read the run's requirements text or OpenAPI document as a typed spec.",
  inputs: {},
  outputs: { spec: 'Spec' },
  schema_name: 'spec-v1',
  output_schema: { type: 'object' },
  enabled: true,
  builtin: true,
}
const custom = {
  ref: 'contract-check@1.0.0',
  step_type: 'contract-check',
  name: 'Contract check',
  description: 'Checks contracts',
  inputs: { spec: 'Spec' },
  outputs: { spec: 'Spec' },
  schema_name: 'custom-contract-check-v1',
  output_schema: {
    type: 'object',
    required: ['summary'],
    properties: { summary: { type: 'string' } },
  },
  enabled: true,
  builtin: false,
}

async function mockApi(page: Page, role: string) {
  await page.route('**/v1/**', async (route) => {
    const url = new URL(route.request().url())
    const p = decodeURIComponent(url.pathname.replace('/v1', ''))
    const method = route.request().method()
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (p === '/me') return json({ id: adminId })
    if (p === '/workspaces') return json([{ id: 'ws-1', name: 'QA Workspace', role }])
    if (p === '/workspaces/ws-1/projects') return json([{ id: 'pr-1', name: 'API regression' }])
    if (p === '/workspaces/ws-1/step-catalog')
      return json({
        ...stepCatalogFixture,
        steps: [
          ...stepCatalogFixture.steps,
          {
            ref: 'contract-check@1.0.0',
            name: 'Contract check',
            description: 'Checks contracts',
            step_type: 'contract-check',
            inputs: { spec: 'Spec' },
            outputs: { spec: 'Spec' },
            output_schema: 'custom-contract-check-v1',
            agent_capable: true,
            timeout: false,
          },
        ],
      })
    if (p === '/workspaces/ws-1/step-types' && method === 'GET') return json([builtin, custom])
    if (p === '/workspaces/ws-1/step-types' && method === 'POST') {
      createBody = route.request().postDataJSON()
      return json({ ref: 'risk-note@1.0.0' })
    }
    if (p === '/workspaces/ws-1/step-types/contract-check@1.0.0' && method === 'PUT') {
      editBody = route.request().postDataJSON()
      return json({ ref: custom.ref })
    }
    if (p === '/workspaces/ws-1/step-types/contract-check@1.0.0' && method === 'DELETE') {
      deleted = true
      return json({ deleted: true })
    }
    if (p.endsWith('/enabled') && method === 'PUT') {
      toggleBody = route.request().postDataJSON()
      return json({ ref: 'spec@1.0.0', enabled: toggleBody?.enabled })
    }
    if (p === '/workspaces/ws-1/agents' && method === 'GET') return json([])
    if (p === '/workspaces/ws-1/agents' && method === 'POST') {
      agentBody = route.request().postDataJSON()
      return json({ id: 'agent-2', version_id: 'ver-2', version: 1, digest: 'sha256:' + 'b'.repeat(64) })
    }
    if (p === '/workspaces/ws-1/model-profiles') return json([])
    if (p === '/workspaces/ws-1/members')
      return json([
        { actor: adminId, name: 'admin-user', role, disabled: false },
        { actor: ownerMemberId, name: 'owner-user', role: 'owner', disabled: false },
      ])
    if (p === '/workspaces/ws-1/audit') return json([])
    return json([])
  })
}

async function signIn(page: Page) {
  await page.goto('/')
  await page.getByLabel(/Bearer token/).fill('test-token')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('link', { name: /QA Workspace/ }).click()
}

test('admin enables, creates, edits and deletes step types', async ({ page }) => {
  await mockApi(page, 'admin')
  await signIn(page)
  await page.getByRole('link', { name: 'Step types' }).click()
  await expect(page.getByRole('heading', { name: 'Step types' })).toBeVisible()
  await expect(page.getByLabel('API spec')).toBeVisible()
  await expect(page.getByLabel('Contract check')).toBeVisible()

  await page.getByLabel('API spec').getByRole('button', { name: 'Disable' }).click()
  await expect.poll(() => toggleBody).toMatchObject({ enabled: false })

  await page.getByRole('button', { name: 'New step type' }).click()
  const create = page.getByRole('dialog', { name: 'New step type' })
  await create.getByLabel(/Key/).fill('risk-note')
  await create.getByLabel(/^Name/).fill('Risk note')
  await create.getByLabel(/Inputs/).fill('spec: Spec')
  await create.getByLabel(/Output port/).fill('spec')
  await create.getByLabel(/Output type/).fill('Spec')
  await create.getByRole('button', { name: 'Create step type' }).click()
  await expect.poll(() => createBody).toMatchObject({
    key: 'risk-note',
    name: 'Risk note',
    inputs: { spec: 'Spec' },
    outputs: { spec: 'Spec' },
  })
  await expect(page.getByText(/Created Risk note/)).toBeVisible()

  await page.getByLabel('Contract check').getByRole('button', { name: 'Edit' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit Contract check' })
  await edit.getByLabel(/^Name/).fill('Contract check v2')
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect.poll(() => editBody).toMatchObject({
    name: 'Contract check v2',
    inputs: { spec: 'Spec' },
    outputs: { spec: 'Spec' },
  })
  await expect(page.getByText(/Updated Contract check v2/)).toBeVisible()

  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Contract check').getByRole('button', { name: 'Delete' }).click()
  await expect.poll(() => deleted).toBe(true)
  await expect(page.getByText(/Deleted Contract check/)).toBeVisible()
})

test('admin creates an agent with a custom step type', async ({ page }) => {
  await mockApi(page, 'admin')
  await signIn(page)
  await page.getByRole('link', { name: 'Agents' }).click()
  await page.getByRole('button', { name: 'New agent' }).click()
  const dialog = page.getByRole('dialog', { name: 'New agent' })
  await dialog.getByLabel(/Agent name/).fill('contract-agent')
  await dialog.getByLabel(/Step type/).selectOption('contract-check')
  await dialog.getByLabel(/Instructions/).fill('Check the contract.')
  await dialog.getByRole('button', { name: 'Create agent' }).click()
  await expect.poll(() => agentBody).toMatchObject({
    name: 'contract-agent',
    step_type: 'contract-check',
  })
})

test('admins see admin role options in Members', async ({ page }) => {
  await mockApi(page, 'admin')
  await signIn(page)
  await page.getByRole('link', { name: 'Members' }).click()
  await page.getByLabel('Role for owner-user').selectOption('admin')
  await page.getByRole('button', { name: 'Provision teammate' }).click()
  const dialog = page.getByRole('dialog', { name: 'Provision teammate' })
  await expect(dialog.getByRole('option', { name: /Admin/ })).toHaveCount(1)
  await expect(dialog.getByRole('option', { name: /Owner/ })).toHaveCount(1)
})

test('owners do not see the Step types navigation', async ({ page }) => {
  await mockApi(page, 'owner')
  await signIn(page)
  await expect(page.getByRole('link', { name: 'Members' })).toHaveCount(1)
  await expect(page.getByRole('link', { name: 'Step types' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Members' }).click()
  await page.getByRole('button', { name: 'Provision teammate' }).click()
  const dialog = page.getByRole('dialog', { name: 'Provision teammate' })
  await expect(dialog.getByRole('option', { name: /Admin/ })).toHaveCount(0)
})
