// Publishing on GitHub: sign in through a routed github.com, pick the repository, confirm and see the release; the token
// never reaches the address, localStorage or IndexedDB. A callback with a different state makes no request.
import type { Page, Route } from '@playwright/test'

import { repositoryZip } from '../src/core/export.ts'
import { fixtureContent } from '../test/fixture.ts'
import { corsHeaders, expect, expectNoSideScroll, importZip, keyFromAddress, test } from './help.ts'

const TOKEN = 'gho_test_secret_token_123'
const REPO = 'test-user/made-up-bank'
const RELEASE_URL = `https://github.com/${REPO}/releases/tag/v1.3`
const HEAD = 'a'.repeat(40)
const NEW_COMMIT = 'b'.repeat(40)

const CORS = {
  ...corsHeaders,
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}

async function dumpIndexedDb(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const out: unknown[] = []
    const databases = await indexedDB.databases()
    for (const info of databases) {
      if (!info.name) continue
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(info.name!)
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      for (const storeName of Array.from(db.objectStoreNames)) {
        const tx = db.transaction(storeName, 'readonly')
        const all = await new Promise<unknown[]>((resolve, reject) => {
          const request = tx.objectStore(storeName).getAll()
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        out.push(...all)
      }
      db.close()
    }
    return JSON.stringify(out)
  })
}

async function assertNoToken(page: Page): Promise<void> {
  expect(page.url()).not.toContain(TOKEN)
  const local = await page.evaluate(() => JSON.stringify({ ...localStorage }))
  expect(local).not.toContain(TOKEN)
  const indexed = await dumpIndexedDb(page)
  expect(indexed).not.toContain(TOKEN)
}

test('sign in, choose the repository, confirm and publish a release without leaking the token', async ({ page }) => {
  const authorizeUrls: string[] = []
  const tokenBodies: { code?: string; verifier?: string }[] = []
  const apiCalls: string[] = []
  // the author's repository appears once they have created it and given access, on their way back from GitHub
  let ready = false
  let topics: string[] = []
  let released = false
  let gone = false
  const release: { body: Record<string, unknown> | null } = { body: null }

  const api = async (route: Route) => {
    const request = route.request()
    const url = new URL(request.url())
    const method = request.method()
    apiCalls.push(`${method} ${url.pathname}`)
    if (method === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS })
      return
    }
    const respond = async (value: unknown, status = 200) => {
      await route.fulfill({ status, headers: CORS, contentType: 'application/json', body: JSON.stringify(value) })
    }
    if (method === 'GET' && url.pathname === '/search/repositories') return respond({ items: [] })
    // what anyone can read, signed out
    if (method === 'GET' && url.pathname === `/repos/${REPO}`) {
      // GitHub repeats the old answer to a plain address
      return respond({ topics: url.searchParams.has('t') ? topics : [] })
    }
    if (method === 'GET' && url.pathname === `/repos/${REPO}/releases/latest` && !request.headers().authorization) {
      return released ? respond({ tag_name: 'v1.3' }) : respond({ message: 'Not Found' }, 404)
    }
    if (request.headers().authorization !== `Bearer ${TOKEN}`) {
      await respond({ message: 'Bad credentials' }, 401)
      return
    }
    if (method === 'GET' && url.pathname === '/user') return respond({ login: 'test-user' })
    if (method === 'GET' && url.pathname === '/user/installations') {
      return respond({ total_count: 1, installations: [{ id: 7 }] })
    }
    if (method === 'GET' && url.pathname === '/user/installations/7/repositories') {
      if (!ready) return respond({ total_count: 0, repositories: [] })
      return respond({
        total_count: 1,
        repositories: [{
          full_name: REPO,
          default_branch: 'main',
          private: false,
          archived: false,
          permissions: { push: true },
          topics,
        }],
      })
    }
    if (method === 'GET' && url.pathname === `/repos/${REPO}/releases/latest`) {
      if (gone) return respond({ message: 'Not Found' }, 404)
      return respond({ tag_name: released ? 'v1.3' : 'v1.2', name: 'v1.2', html_url: 'https://github.com/example/release' })
    }
    if (method === 'GET' && url.pathname === `/repos/${REPO}/git/ref/tags/v1.3`) {
      return respond({ message: 'Not Found' }, 404)
    }
    if (method === 'GET' && url.pathname === `/repos/${REPO}/git/ref/heads/main`) {
      return respond({ ref: 'refs/heads/main', object: { sha: HEAD, type: 'commit' } })
    }
    if (method === 'GET' && url.pathname === `/repos/${REPO}/git/commits/${HEAD}`) {
      return respond({ sha: HEAD, tree: { sha: 'tree-initial' } })
    }
    if (method === 'GET' && url.pathname === `/repos/${REPO}/git/trees/tree-initial`) {
      return respond({ sha: 'tree-initial', tree: [], truncated: false })
    }
    if (method === 'POST' && url.pathname === `/repos/${REPO}/git/trees`) {
      return respond({ sha: 'tree-new', tree: [] }, 201)
    }
    if (method === 'POST' && url.pathname === `/repos/${REPO}/git/commits`) {
      return respond({ sha: NEW_COMMIT, tree: { sha: 'tree-new' } }, 201)
    }
    if (method === 'PATCH' && url.pathname === `/repos/${REPO}/git/refs/heads/main`) {
      return respond({ ref: 'refs/heads/main', object: { sha: NEW_COMMIT, type: 'commit' } })
    }
    if (method === 'POST' && url.pathname === `/repos/${REPO}/releases`) {
      release.body = request.postDataJSON() as Record<string, unknown>
      released = true
      return respond({ tag_name: 'v1.3', name: 'v1.3', html_url: RELEASE_URL }, 201)
    }
    if (method === 'GET' && url.pathname === `/repos/${REPO}/releases`) return respond(gone ? [] : [{ id: 9, tag_name: 'v1.3' }])
    if (method === 'DELETE') {
      if (url.pathname === `/repos/${REPO}/releases/9`) gone = true
      return route.fulfill({ status: 204, headers: CORS })
    }
    return respond({ message: 'Not Found' }, 404)
  }

  await page.route('https://api.github.com/**', api)
  await page.context().route('https://api.github.com/**', api)

  await page.route('https://www.footballreborn.com/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (request.method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: CORS })
      return
    }
    if (url.pathname === '/github/token') {
      tokenBodies.push(request.postDataJSON() as { code?: string; verifier?: string })
      await route.fulfill({
        status: 200, headers: CORS, contentType: 'application/json', body: JSON.stringify({ token: TOKEN, expires: 3600 }),
      })
      return
    }
    if (url.pathname === '/github/revoke') {
      await route.fulfill({ status: 204, headers: CORS })
      return
    }
    await route.fulfill({ status: 404, headers: CORS, body: '' })
  })

  await page.route('https://github.com/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname === '/login/oauth/authorize') {
      authorizeUrls.push(url.toString())
      const state = url.searchParams.get('state') ?? ''
      const redirect = url.searchParams.get('redirect_uri') ?? ''
      await route.fulfill({
        status: 302,
        headers: { location: `${redirect}?state=${encodeURIComponent(state)}&code=test-code` },
      })
      return
    }
    await route.fulfill({ status: 404, contentType: 'text/plain', body: 'not found' })
  })

  await page.goto('/')
  await importZip(page, repositoryZip(fixtureContent(), 'made-up-almanac'), 'made-up-almanac.zip')
  const key = keyFromAddress(page)
  await page.getByTestId('tab-export').click()
  await expect(page.getByTestId('export-screen')).toBeVisible()
  await expect(page.getByTestId('btn-github-in')).toBeVisible()
  await expect(page.getByText('Publish by hand', { exact: true })).toBeVisible()
  await expect(page.getByTestId('export-publish-gain')).toBeVisible()
  await expect(page.getByTestId('link-github-signup')).toHaveAttribute('href', 'https://github.com/signup')
  await expectNoSideScroll(page)

  await page.getByTestId('btn-github-in').click()
  await expect(page.getByTestId('export-publish-login')).toHaveText('Signed in as test-user')
  await expect(page.getByTestId('btn-github-out')).toBeVisible()
  expect(authorizeUrls).toHaveLength(1)
  const authorize = new URL(authorizeUrls[0]!)
  expect(authorize.searchParams.get('client_id')).toBe('test-client-id')
  expect(authorize.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:2142/')
  expect(authorize.searchParams.get('code_challenge_method')).toBe('S256')
  expect(authorize.searchParams.get('code_challenge')).not.toBeNull()
  expect(authorizeUrls[0]).not.toContain(TOKEN)
  expect(tokenBodies).toHaveLength(1)
  expect(tokenBodies[0]!.code).toBe('test-code')
  expect((tokenBodies[0]!.verifier ?? '').length).toBeGreaterThanOrEqual(43)
  expect(new URL(page.url()).search).toBe('')
  expect(page.url()).toContain(`#/a/${encodeURIComponent(key)}/export`)
  await assertNoToken(page)

  await expect(page.getByTestId('export-publish-no-repo')).toBeVisible()
  await expect(page.getByTestId('publish-step-create')).toHaveAttribute('data-done', 'false')
  await expect(page.getByTestId('btn-github-publish')).toBeDisabled()
  ready = true
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')) })
  await expect(page.getByTestId('field-github-repo')).toHaveValue(REPO)
  await expect(page.getByTestId('field-github-tag')).toHaveValue('v1.3')
  await expect(page.getByTestId('link-github-new-repo')).toHaveAttribute('href', /^https:\/\/github\.com\/new\?name=[a-z0-9-]+&visibility=public$/)
  await expect(page.getByTestId('link-github-choose-repos')).toHaveAttribute(
    'href', 'https://github.com/apps/test-app-slug/installations/new',
  )
  await expect(page.getByTestId('publish-step-create')).toHaveAttribute('data-done', 'false')
  await expect(page.getByTestId('publish-step-create')).toContainText('Topic missing')
  await expect(page.getByTestId('publish-step-access')).toHaveAttribute('data-done', 'true')
  await expect(page.getByTestId('publish-step-access')).toContainText('✓ Done')
  await expect(page.getByTestId('publish-step-publish')).toHaveAttribute('data-done', 'true')
  await expect(page.getByTestId('export-online')).toHaveText('Online now: v1.2')
  await expect(page.getByTestId('publish-step-create')).toContainText('paste open-football-almanac under Topics')
  await expect(page.getByTestId('btn-github-publish')).toBeEnabled()
  await expectNoSideScroll(page)

  await page.getByTestId('btn-github-publish').click()
  await expect(page.getByTestId('dialog-github')).toBeVisible()
  await expect(page.getByTestId('dialog-github')).toContainText('Publish v1.3?')
  await expect(page.getByTestId('github-text')).toHaveText(
    `${REPO} will hold this DNA bank, public for everyone. Files of people, clubs and nations that are no longer in it are removed.`,
  )
  await page.getByTestId('btn-github-confirm').click()
  await expect(page.getByTestId('export-publish-done')).toBeVisible()
  await expect(page.getByTestId('export-publish-done')).toContainText('Published')
  await expect(page.getByTestId('link-github-release')).toHaveAttribute('href', RELEASE_URL)
  await expect(page.getByTestId('export-publish-topic')).toContainText(
    'Its topic is missing: do the second half of step 1, so that players find it in the game.',
  )
  await expect(page.getByTestId('link-github-repo')).toHaveAttribute('href', `https://github.com/${REPO}`)
  await expect(page.getByTestId('field-github-tag')).toHaveValue('v1.4')
  expect(release.body?.tag_name).toBe('v1.3')
  expect(release.body?.target_commitish).toBe(NEW_COMMIT)
  expect(apiCalls.some((call) => call === 'POST /repos/test-user/made-up-bank/releases')).toBe(true)

  const local = await page.evaluate(() => JSON.stringify({ ...localStorage }))
  expect(local).toContain(REPO)
  expect(local).not.toContain(TOKEN)
  await assertNoToken(page)
  await expectNoSideScroll(page)

  // without the topic the bank is out of the game's list, and the page says so, signed in and signed out
  await expect(page.getByTestId('export-unlisted')).toContainText('One step is missing')
  await page.getByTestId('btn-go-list').click()
  await expect(page.getByTestId('link-github-repo')).toBeInViewport()
  await page.getByTestId('btn-github-out').click()
  await expect(page.getByTestId('export-unlisted')).toContainText(REPO)
  await expect(page.getByTestId('link-github-repo')).toHaveAttribute('href', `https://github.com/${REPO}`)
  await expectNoSideScroll(page)
  topics = ['open-football-almanac']
  await page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')) })
  await expect(page.getByTestId('export-unlisted')).toHaveCount(0)

  // signed in again, step 3 names the release online, and Unpublish deletes it
  await page.getByTestId('btn-github-in').click()
  await expect(page.getByTestId('export-online')).toHaveText('Online now: v1.3')
  await expect(page.getByTestId('publish-step-publish')).toContainText('✓ Done')
  await expect(page.getByTestId('publish-step-create')).toContainText('✓ Done')
  await expect(page.getByTestId('link-github-settings')).toHaveAttribute('href', `https://github.com/${REPO}/settings`)
  await page.getByTestId('btn-github-unpublish').click()
  await expect(page.getByTestId('unpublish-text')).toContainText(`All the releases of ${REPO} are deleted.`)
  await page.getByTestId('btn-unpublish-confirm').click()
  await expect(page.getByTestId('export-unpublished')).toBeVisible()
  await expect(page.getByTestId('export-online')).toHaveCount(0)
  await expect(page.getByTestId('field-github-tag')).toHaveValue('v1.0')
  expect(apiCalls).toContain(`DELETE /repos/${REPO}/releases/9`)
  expect(apiCalls).toContain(`DELETE /repos/${REPO}/git/refs/tags/v1.3`)
  await expectNoSideScroll(page)
})

test('a callback with a different state removes the query, restores the hash and makes no request', async ({ page }) => {
  const requests: string[] = []
  const record = async (route: Route) => {
    requests.push(route.request().url())
    await route.fulfill({ status: 204, headers: CORS })
  }
  await page.route('https://www.footballreborn.com/**', record)
  await page.route('https://api.github.com/**', record)
  await page.context().route('https://api.github.com/**', record)

  await page.goto('/')
  await expect(page.getByTestId('screen-start')).toBeVisible()
  await page.evaluate(() => {
    sessionStorage.setItem(
      'fr-editor-github-login',
      JSON.stringify({ state: 'expected-state', verifier: 'verifier', hash: '#/' }),
    )
  })
  await page.goto('/?state=wrong-state&code=test-code')
  await expect(page.getByTestId('screen-start')).toBeVisible()
  expect(new URL(page.url()).search).toBe('')
  expect(page.url().endsWith('#/')).toBe(true)
  expect(await page.evaluate(() => sessionStorage.getItem('fr-editor-github-login'))).toBeNull()
  expect(requests).toEqual([])
})
