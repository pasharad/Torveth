import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const {
  TORVETH_TEST_CREDENTIAL_FILE: credentials,
  TORVETH_TEST_WORKSPACE: workspace,
  TORVETH_TEST_PROJECT: project,
  TORVETH_TEST_ENVIRONMENT: environment,
} = process.env

test('runs the authorized local Playwright adapter and downloads its screenshot', async ({ page }) => {
  test.skip(
    !credentials || !workspace || !project || !environment,
    'Requires a dedicated workspace, project, credentials and an approved Playwright environment.',
  )
  if (!/^[a-f0-9-]{36}$/i.test(workspace!))
    throw new Error('TORVETH_TEST_WORKSPACE must contain the dedicated workspace UUID.')
  const { token } = JSON.parse(await readFile(credentials!, 'utf8')) as { token: string }
  if (typeof token !== 'string' || !token.trim()) throw new Error('Provisioning file must contain a token.')
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`/workspaces/${workspace}/projects`)
  await page.getByLabel('Bearer token').evaluate((input: HTMLInputElement, secret) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, secret)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, token)
  await page.getByRole('button', { name: 'Sign in' }).click()
  const projectCard = page.getByRole('link').filter({ has: page.getByText(project!, { exact: true }) })
  await expect(projectCard).toHaveCount(1)
  await projectCard.click()
  await page.getByRole('button', { name: 'New workflow' }).click()
  await page.getByLabel('Workflow name').fill(`Static page check ${Date.now()}`)
  await page.getByRole('button', { name: 'Create', exact: true }).click()
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  const publish = page.getByRole('dialog', { name: 'Publish workflow' })
  const component = publish.getByLabel('Approved component')
  const eino = component.getByRole('option', { name: /^eino\s*\//i })
  await expect(eino).toHaveCount(1)
  await component.selectOption((await eino.getAttribute('value'))!)
  await publish.getByRole('button', { name: 'Publish revision' }).click()
  await page.getByRole('link', { name: 'Run published version' }).click()
  const start = page.getByRole('dialog', { name: 'Start run' })
  await start.getByLabel('Execution mode').selectOption('environment')
  const picker = start.getByRole('combobox', { name: 'Environment', exact: true })
  const alias = environment!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const option = picker.getByRole('option', { name: new RegExp(`^${alias} / .+ / local$`) })
  await expect(option).toHaveCount(1)
  await picker.selectOption((await option.getAttribute('value'))!)
  await start.getByRole('combobox', { name: 'Adapter', exact: true }).selectOption('playwright')
  await expect(start.getByText('A matching runner is online.')).toBeVisible()
  await start.getByRole('button', { name: 'Start run', exact: true }).click()
  await page
    .getByRole('region', { name: 'Approvals' })
    .getByRole('button', { name: 'Approve', exact: true })
    .click()
  const decision = page.getByRole('dialog', { name: 'Approve run' })
  await expect(decision.getByText(environment!, { exact: true })).toBeVisible()
  await expect(decision.getByText('Playwright', { exact: true })).toBeVisible()
  await expect(decision.getByText(/JavaScript and secondary requests are disabled/)).toBeVisible()
  await decision.getByLabel('Reason').fill('Verify the approved static page and capture its screenshot.')
  await decision.getByRole('button', { name: 'Approve', exact: true }).click()
  await expect(page.locator('header').getByText('Completed', { exact: true })).toBeVisible({ timeout: 60000 })
  await page.getByRole('button', { name: 'Test report', exact: true }).click()
  await expect(page.getByText('1 passed', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Artifacts', exact: true }).click()
  const files = page.getByRole('region', { name: 'Run artifacts' })
  await expect(files.getByRole('button', { name: /Log \/ execute/ })).toBeVisible()
  await expect(files.getByRole('button', { name: /Report \/ execute/ })).toBeVisible()
  await files.getByRole('button', { name: /Screenshot \/ execute/ }).click()
  const drawer = page.getByRole('dialog', { name: 'Screenshot details' })
  await expect(drawer.getByText('image/png', { exact: true })).toBeVisible()
  await expect(drawer.getByRole('img')).toBeVisible()
  await expect
    .poll(() => drawer.getByRole('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)
  const download = page.waitForEvent('download')
  await drawer.getByRole('link', { name: 'Download screenshot' }).click()
  const bytes = await readFile((await (await download).path())!)
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
})
