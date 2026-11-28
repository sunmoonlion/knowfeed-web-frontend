import { expect, test } from '@playwright/test'
import { runEventSchema, runSnapshotSchema } from '../../contracts/interaction'
import { applyRunEvent, createRunProjection } from '../../lib/interaction/projection'

test('runtime health endpoint is dynamic and non-cacheable', async ({ request }) => {
  const response = await request.get('/healthz')

  expect(response.status()).toBe(200)
  expect(response.headers()['cache-control']).toContain('no-store')
  expect(response.headers()['x-deployment-id']).toBe('arch-v2-r2-web-e2e')
  expect(await response.json()).toMatchObject({
    status: 'ok',
    surface: 'web',
    deployment_id: 'arch-v2-r2-web-e2e',
  })
})

test('public route is rendered and indexable', async ({ page }) => {
  const response = await page.goto('/en')

  expect(response?.status()).toBe(200)
  await expect(
    page.getByRole('heading', {
      name: 'A dependable foundation for product web applications',
    }),
  ).toBeVisible()
  await expect(page.locator('[data-route-class="public-content"]')).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0)
})

test('anonymous workspace request is redirected by the SSR authorization boundary', async ({
  page,
}) => {
  // Stop at the provider entry: this test covers the real SSR redirect chain,
  // without depending on an external identity provider or its login state.
  await page.route('**/api/auth/web/login?**', (route) =>
    route.fulfill({ contentType: 'text/plain', body: 'SSO authorization started' }),
  )
  await page.goto('/en/dashboard')

  await expect(page).toHaveURL(/\/api\/auth\/web\/login\?return_to=%2Fen%2Fdashboard$/)
  await expect(page.getByText('SSO authorization started')).toBeVisible()
  await expect(page.locator('[data-route-class="login"]')).toHaveCount(0)
})

test('workspace route renders only after the paired backend validates its opaque session', async ({
  context,
  page,
}) => {
  await context.addCookies([
    {
      name: 'sunmoonai_knowfeed_web_sid',
      value: 'e2e-session',
      domain: '127.0.0.1',
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
  const response = await page.goto('/en/dashboard')

  expect(response?.status()).toBe(200)
  expect(response?.headers()['cache-control']).toContain('no-store')
  await expect(page.locator('[data-route-class="authenticated-workspace"]')).toBeVisible()
  await expect(page.getByRole('link', { name: 'My requests' })).toHaveAttribute('href', '/en/supply/demands')
  await expect(page.getByRole('button', { name: 'Logout' })).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
})

test('paired unified Backend contract streams, cites, reconciles and accepts HITL', async ({
  request,
  baseURL,
}) => {
  const headers = { Cookie: 'sunmoonai_knowfeed_web_sid=e2e-session' }
  const path = '/api/web/v1/runs/00000000-0000-5000-8000-000000000001'
  const initial = await request.get(path, { headers })
  expect(initial.ok()).toBe(true)
  let projection = createRunProjection(runSnapshotSchema.parse(await initial.json()))
  const stream = await request.get(path + '/events', { headers })
  expect(stream.headers()['content-type']).toContain('text/event-stream')
  for (const line of (await stream.text()).split('\n').filter(line => line.startsWith('data: '))) {
    const event = runEventSchema.parse(JSON.parse(line.slice(6)))
    projection = applyRunEvent(projection, event).projection
  }
  expect(projection.snapshot.status).toBe('waiting_for_input')
  expect(projection.snapshot.summary).toContain('A streamed FastAPI response fragment.')
  const citation = projection.citations.find(item => item.title === 'FastAPI authorized reference')
  expect(citation).toBeDefined()
  const sourceHref = citation!.source_href
  const anonymousSource = await request.get(sourceHref, { maxRedirects: 0 })
  expect(anonymousSource.status()).toBe(401)
  const sourceResponse = await request.get(sourceHref, {
    headers: { Cookie: 'sunmoonai_knowfeed_web_sid=e2e-session' },
    maxRedirects: 0,
  })
  expect(sourceResponse.status()).toBe(302)
  expect(sourceResponse.headers().location).toContain('/api/web/v1/reference/sources/')

  const session = await request.get('/api/auth/web/me', { headers })
  const action = await request.post(path + '/actions', {
    headers: { ...headers, Origin: baseURL!, 'X-CSRF-Token': (await session.json()).csrf_token },
    data: { contract_version: 1, action_id: projection.snapshot.required_action!.action_id, value: 'confirm' },
  })
  expect(action.ok()).toBe(true)
  expect(runSnapshotSchema.parse(await action.json()).status).toBe('succeeded')
})

test('unknown route renders a not-found boundary', async ({ page }) => {
  const response = await page.goto('/en/route-that-does-not-exist')

  expect(response?.status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

test('sitemap uses the runtime application origin', async ({ request, baseURL }) => {
  const response = await request.get('/sitemap.xml')

  expect(response.status()).toBe(200)
  expect(await response.text()).toContain(`${baseURL}/en`)
})
