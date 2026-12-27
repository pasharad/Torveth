import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { stepCatalogFixture } from '../src/step-catalog-fixture'

const credentialFile = process.env.TORVETH_TEST_CREDENTIAL_FILE

async function layout(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
}

test('provisions a Studio workspace and observes real approvals, outcomes and cancellation', async ({
  page,
}) => {
  test.skip(!credentialFile, 'Set TORVETH_TEST_CREDENTIAL_FILE to run against a disposable Control instance.')
  const principal = JSON.parse(await readFile(credentialFile!, 'utf8')) as { token: string }
  const workspace = `Browser QA ${Date.now()}`
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  await page.getByLabel('Bearer token').evaluate((input: HTMLInputElement, token) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, token)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, principal.token)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await page.getByRole('button', { name: 'New workspace' }).click()
  await page.getByLabel('Workspace name').fill(workspace)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Project name').fill('API regression')
  await page.getByLabel('Description').fill('Fixture coverage from the Studio browser test.')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('link', { name: /API regression.*Fixture coverage/ }).click()
  await page.getByRole('link', { name: 'Components', exact: true }).click()
  await page.getByRole('button', { name: 'Register component' }).click()
  await page.getByRole('button', { name: 'Register', exact: true }).click()
  await page.getByRole('button', { name: 'Approve component' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Approve component' }).click()
  await expect(page.getByText('Component approved.', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Workflows', exact: true }).click()
  await page.getByRole('link', { name: /API regression/ }).click()
  await page.getByRole('button', { name: 'New workflow' }).click()
  await page.getByLabel('Workflow name').fill('Health regression')
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Health regression' })).toBeVisible()
  await page.getByText('Browse nodes (8)', { exact: true }).click()
  const inspectorTrigger = page.getByRole('button', { name: 'Run HTTP test / execute', exact: true })
  await inspectorTrigger.press('Enter')
  await expect(page.getByRole('heading', { name: 'Node settings' })).toBeFocused()
  await page.getByRole('button', { name: 'Discard', exact: true }).click()
  await expect(inspectorTrigger).toBeFocused()
  await layout(page)
  await page.setViewportSize({ width: 768, height: 900 })
  await inspectorTrigger.press('Enter')
  const drawer = page.getByRole('dialog', { name: 'Node settings' })
  await expect(drawer).toBeVisible()
  await layout(page)
  await drawer.getByLabel('Node ID').fill('http-test')
  await drawer.getByRole('button', { name: 'Apply', exact: true }).click()
  await expect(drawer).toHaveCount(0)
  await page.getByText('Connections (9)', { exact: true }).click()
  const wire = page.getByRole('button', { name: 'Remove generate.tests to http-test.tests' })
  await wire.click()
  await page.getByRole('button', { name: 'Validate', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Node settings' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByText('Draft has 1 issue')).toBeVisible()
  await page.getByRole('button', { name: 'Add connection' }).click()
  await page.getByLabel('Source output').selectOption('generate.tests')
  await page.getByLabel('Destination input').selectOption('http-test.tests')
  await page.getByRole('button', { name: 'Apply connection' }).click()
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft revision 2 saved.')).toBeVisible()
  await page.getByRole('button', { name: 'Validate', exact: true }).click()
  await expect(page.getByText('Control validated this graph.')).toBeVisible()
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await page.getByLabel('Approved component').selectOption({ index: 1 })
  await page.getByRole('button', { name: 'Publish revision' }).click()
  await expect(page.getByText('Published revision 2 is available for runs.', { exact: false })).toBeVisible()
  await page.getByRole('link', { name: 'Run published version' }).click()
  const start = page.getByRole('dialog', { name: 'Start run' })
  await start.getByLabel('Scenario').selectOption('unavailable')
  const version = await start.getByLabel('Published version').inputValue()
  const idempotency = await start.getByLabel('Idempotency key').inputValue()
  await start.getByRole('button', { name: 'Start run' }).click()
  await page
    .getByRole('region', { name: 'Approvals' })
    .getByRole('button', { name: 'Approve', exact: true })
    .click()
  const decision = page.getByRole('dialog', { name: 'Approve run' })
  await expect(decision.getByRole('button', { name: 'Approve', exact: true })).toBeDisabled()
  await decision.getByLabel('Reason').fill('Approve the deterministic unavailable fixture.')
  await decision.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.getByText('Reason: Approve the deterministic unavailable fixture.')).toBeVisible()
  await expect(page.locator('header').getByText('Completed', { exact: true })).toBeVisible()
  const approvedUrl = page.url()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Test report' }).click()
  await expect(page.getByText('1 failed', { exact: true })).toBeVisible()
  const row = page.getByRole('button', { name: /GET \/health.*Test failed/ })
  await row.click()
  const evidence = page.getByRole('dialog', { name: 'Test evidence' })
  await expect(evidence.getByText('HTTP 200', { exact: true })).toBeVisible()
  await expect(evidence.getByText('HTTP 503', { exact: true })).toBeVisible()
  await layout(page)
  await page.keyboard.press('Escape')
  await expect(row).toBeFocused()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export report JSON' }).click()
  const exported = JSON.parse(await readFile((await (await download).path())!, 'utf8'))
  expect(exported.version).toBe(version)
  expect(exported.report.Nodes['http-test'].Evidence.Verdict).toBe('FAIL')
  const runs = page.locator('header').getByRole('link', { name: 'Runs', exact: true })
  async function newRun(scenario = 'healthy', key?: string, openList = true) {
    if (openList) await runs.click()
    await page.getByRole('button', { name: 'New run' }).click()
    await start.getByLabel('Published version').selectOption(version)
    await start.getByLabel('Scenario').selectOption(scenario)
    if (key) await start.getByLabel('Idempotency key').fill(key)
    await start.getByRole('button', { name: 'Start run' }).click()
  }
  await newRun('unavailable', idempotency)
  await expect(page).toHaveURL(approvedUrl)
  await newRun('healthy', idempotency)
  await expect(start.getByRole('alert')).toContainText('That key already belongs to a different request.')
  await start.getByRole('button', { name: 'Close' }).click()
  await newRun('healthy', undefined, false)
  await page
    .getByRole('region', { name: 'Approvals' })
    .getByRole('button', { name: 'Reject', exact: true })
    .click()
  const reject = page.getByRole('dialog', { name: 'Reject run' })
  await reject.getByLabel('Reason').fill('Stop this fixture before HTTP execution.')
  await reject.getByRole('button', { name: 'Reject', exact: true }).click()
  await expect(page.getByText('Reason: Stop this fixture before HTTP execution.')).toBeVisible()
  await page.getByRole('button', { name: 'Test report' }).click()
  await expect(
    page.getByRole('region', { name: 'Test report' }).getByText('Skipped', { exact: true }),
  ).toBeVisible()
  await newRun()
  await page.getByRole('button', { name: 'Cancel run', exact: true }).click()
  await page.getByRole('button', { name: 'Confirm cancellation' }).click()
  await expect(page.locator('header').getByText('Cancelled', { exact: true })).toBeVisible()
  await newRun()
  await page
    .getByRole('region', { name: 'Approvals' })
    .getByRole('button', { name: 'Approve', exact: true })
    .click()
  await decision.getByLabel('Reason').fill('Verify the healthy fixture.')
  await decision.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.locator('header').getByText('Completed', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Test report' }).click()
  await expect(page.getByText('1 passed', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Bearer token')).toHaveValue('')
})

test('viewer can browse projects without seeing workspace mutation controls', async ({ page }) => {
  await page.route('**/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    const data: Record<string, unknown> = {
      '/v1/me': { id: 'viewer-id' },
      '/v1/workspaces': [{ id: 'view-space', name: 'Quality', role: 'viewer' }],
      '/v1/workspaces/view-space/projects': [{ id: 'view-project', name: 'API regression' }],
      '/v1/workspaces/view-space/step-catalog': stepCatalogFixture,
      '/v1/workspaces/view-space/components': [
        {
          id: 'component-id',
          framework: 'eino',
          component: 'triage',
          version: '1.0.0',
          digest: 'digest',
          approved: true,
        },
      ],
    }
    await route.fulfill({ status: path in data ? 200 : 404, json: data[path] ?? { error: 'not found' } })
  })
  await page.goto('/workspaces/view-space/projects')
  await page.getByLabel('Bearer token').fill('test-only-viewer')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('link', { name: /API regression/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'New project' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Components', exact: true }).click()
  await expect(page.getByText('triage / eino')).toBeVisible()
  await expect(page.getByRole('button', { name: /Register component|Revoke trust/ })).toHaveCount(0)
})
