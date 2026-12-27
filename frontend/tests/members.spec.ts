import { expect, test, type Page } from '@playwright/test'
import { stepCatalogFixture } from '../src/step-catalog-fixture'

const ownerId = '11111111-1111-1111-1111-111111111111'
const teammateId = '22222222-2222-2222-2222-222222222222'
let provisionBody: Record<string, unknown> | null = null
let roleBody: Record<string, unknown> | null = null

async function mockApi(page: Page, role: string) {
  let disabled = false
  await page.route('**/v1/**', async (route) => {
    const p = new URL(route.request().url()).pathname.replace('/v1', '')
    const method = route.request().method()
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (p === '/me') return json({ id: ownerId })
    if (p === '/workspaces') return json([{ id: 'ws-1', name: 'QA Workspace', role }])
    if (p === '/workspaces/ws-1/projects') return json([{ id: 'pr-1', name: 'API regression' }])
    if (p === '/workspaces/ws-1/step-catalog') return json(stepCatalogFixture)
    if (p === '/workspaces/ws-1/members')
      return json([
        { actor: ownerId, name: 'owner-user', role: 'owner', disabled: false },
        { actor: teammateId, name: 'teammate', role: 'editor', disabled },
      ])
    if (p === '/workspaces/ws-1/audit')
      return json([
        {
          seq: 3,
          actor: ownerId,
          action: 'member.editor',
          resource: teammateId,
          occurred_at: '2026-12-22T08:00:00Z',
        },
      ])
    if (p === '/workspaces/ws-1/principals' && method === 'POST') {
      const body = route.request().postDataJSON()
      provisionBody = body
      return json({ id: teammateId, token: 't'.repeat(43), name: body.name, role: body.role })
    }
    if (p.startsWith('/workspaces/ws-1/principals/') && method === 'PUT') {
      disabled = route.request().postDataJSON().disabled === true
      return json({ id: teammateId, disabled })
    }
    if (p.startsWith('/workspaces/ws-1/members/') && method === 'PUT') {
      const body = route.request().postDataJSON()
      roleBody = body
      return json({ role: body.role })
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

test('owner provisions a teammate, changes roles, disables access, and sees audit', async ({ page }) => {
  await mockApi(page, 'owner')
  await signIn(page)
  await page.getByRole('link', { name: 'Members' }).click()
  await expect(page.getByRole('heading', { name: 'Members' })).toBeVisible()
  await expect(page.getByText('teammate', { exact: true })).toBeVisible()
  await expect(page.getByText('member.editor')).toBeVisible()

  await page.getByRole('button', { name: 'Provision teammate' }).click()
  const dialog = page.getByRole('dialog', { name: 'Provision teammate' })
  await dialog.getByLabel(/Teammate name/).fill('teammate')
  await dialog.getByLabel(/Workspace role/).selectOption('editor')
  await dialog.getByRole('button', { name: 'Provision', exact: true }).click()
  await expect(page.getByText('t'.repeat(43))).toBeVisible()
  expect(provisionBody).toMatchObject({ name: 'teammate', role: 'editor' })
  await page.getByRole('button', { name: /token saved securely/ }).click()
  await expect(page.getByText('t'.repeat(43))).toHaveCount(0)

  await page.getByLabel('Role for teammate').selectOption('viewer')
  await expect.poll(() => roleBody).toMatchObject({ role: 'viewer' })

  await page.getByRole('button', { name: 'Disable teammate' }).click()
  await expect(page.getByText('Disabled', { exact: true })).toBeVisible()
})

test('non-owners do not see the Members navigation', async ({ page }) => {
  await mockApi(page, 'viewer')
  await signIn(page)
  await expect(page.getByRole('link', { name: 'Members' })).toHaveCount(0)
})
