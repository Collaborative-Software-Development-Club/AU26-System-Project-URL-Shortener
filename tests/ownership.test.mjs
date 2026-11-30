import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'

const port = process.argv[2]
if (!/^\d+$/.test(port ?? '') || +port < 1 || +port > 65535) throw new Error('Usage: node tests/ownership.test.mjs <port>')
const origin = `http://localhost:${port}`
const credentials = () => ({ username: `claim-${randomUUID()}`, hash: randomBytes(32).toString('base64'), salt: randomBytes(16).toString('base64') })
async function request(path, cookie = '', body) {
  const response = await fetch(origin + path, {
    method: body ? 'POST' : 'GET',
    headers: { Cookie: cookie, ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000), redirect: 'manual'
  })
  assert.ok(response.status < 500, `${path}: ${response.status} ${response.status >= 500 ? await response.text() : ''}`)
  return response
}
const cookieFrom = (response, name) => response.headers.getSetCookie().find(value => value.startsWith(`${name}=`))?.split(';')[0]
async function shorten(cookie = '') {
  const url = `https://example.com/${randomUUID()}`
  const form = new FormData()
  form.set('url', url)
  const response = await request('/api/shorten', cookie, form)
  assert.equal(response.status, 200)
  return { url, response }
}
async function signup(cookie = '', value = credentials()) {
  return request('/api/create-account', cookie, value)
}
async function urls(response) {
  const result = await request('/api/user/urls?page=0', cookieFrom(response, '__Host-session'))
  assert.equal(result.status, 200)
  return (await result.json()).urls.map(row => row.url).sort()
}

test('claims all matching URLs, isolates browsers, clears cookie, and preserves ownership', async () => {
  const first = await shorten()
  const cookie = cookieFrom(first.response, '__Host-browser')
  assert.ok(cookie)
  const header = first.response.headers.getSetCookie().find(value => value.startsWith('__Host-browser='))
  for (const attribute of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/', 'Max-Age=31536000']) assert.ok(header.includes(attribute))
  assert.match(cookie, /^__Host-browser=[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  const second = await shorten(cookie)
  assert.equal(cookieFrom(second.response, '__Host-browser'), undefined)
  const other = await shorten()
  const account = await signup(cookie)
  assert.equal(account.status, 204)
  assert.equal(cookieFrom(account, '__Host-browser'), '__Host-browser=')
  assert.deepEqual(await urls(account), [first.url, second.url].sort())
  const otherAccount = await signup(cookieFrom(other.response, '__Host-browser'))
  assert.deepEqual(await urls(otherAccount), [other.url])
  const replay = await signup(cookie)
  assert.deepEqual(await urls(replay), [])
  const loggedIn = await shorten(cookieFrom(account, '__Host-session'))
  assert.equal(cookieFrom(loggedIn.response, '__Host-browser'), undefined)
  assert.deepEqual(await urls(account), [first.url, second.url, loggedIn.url].sort())
})

test('missing and unmatched cookies cannot claim links; duplicate signup preserves a retry', async () => {
  const first = await shorten()
  const cookie = cookieFrom(first.response, '__Host-browser')
  assert.deepEqual(await urls(await signup()), [])
  assert.deepEqual(await urls(await signup(cookie + 'tampered')), [])
  const value = credentials()
  assert.equal((await signup('', value)).status, 204)
  const failed = await signup(cookie, value)
  assert.equal(failed.status, 409)
  assert.equal(cookieFrom(failed, '__Host-browser'), undefined)
  assert.equal(cookieFrom(failed, '__Host-session'), undefined)
  assert.deepEqual(await urls(await signup(cookie)), [first.url])
})

test('concurrent duplicate signups commit exactly one account and claim', async () => {
  const first = await shorten()
  const cookie = cookieFrom(first.response, '__Host-browser')
  const value = credentials()
  const responses = await Promise.all([signup(cookie, value), signup(cookie, value)])
  assert.deepEqual(responses.map(response => response.status).sort(), [204, 409])
  assert.deepEqual(await urls(responses.find(response => response.status === 204)), [first.url])
})
