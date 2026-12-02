import assert from 'node:assert/strict'
import { pbkdf2Sync, randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'

const port = process.argv[2]
if (!/^\d+$/.test(port ?? '') || +port < 1 || +port > 65535) throw new Error('Usage: node tests/account.test.mjs <port>')
const origin = `http://localhost:${port}`
const hash = (password, salt) => pbkdf2Sync(password, Buffer.from(salt, 'base64'), 500000, 32, 'sha256').toString('base64')
const salt = () => randomBytes(16).toString('base64')
async function request(path, cookie = '', body) {
  const response = await fetch(origin + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000)
  })
  assert.ok(response.status < 500, `${path}: ${response.status}`)
  return response
}
async function signup() {
  const credentials = { username: `account-${randomUUID()}`, salt: salt() }
  credentials.hash = hash('old password', credentials.salt)
  const response = await request('create-account', '', credentials)
  assert.equal(response.status, 204)
  const cookie = response.headers.getSetCookie().find(value => value.startsWith('__Host-session='))?.split(';')[0]
  assert.ok(cookie)
  return { credentials, cookie }
}

test('account and password changes require authentication', async () => {
  assert.equal((await request('account')).status, 401)
  assert.equal((await request('change-password', '', { currentHash: randomBytes(32).toString('base64'), hash: randomBytes(32).toString('base64'), salt: salt() })).status, 401)
})

test('password changes verify the old password, validate input, and preserve account identity', async () => {
  const { credentials, cookie } = await signup()
  const other = await signup()
  const profile = await request('account', cookie)
  assert.equal(profile.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await profile.json(), { username: credentials.username, salt: credentials.salt })
  const newSalt = salt()
  const newHash = hash('new password', newSalt)
  const update = { currentHash: credentials.hash, hash: newHash, salt: newSalt }
  assert.equal((await request('change-password', cookie, { ...update, currentHash: hash('wrong password', credentials.salt) })).status, 403)
  for (const invalid of [{ hash: '' }, { currentHash: 'not-base64' }, { salt: randomBytes(15).toString('base64') }]) {
    assert.equal((await request('change-password', cookie, { ...update, ...invalid })).status, 400)
  }
  assert.equal((await request('login', '', credentials)).status, 204)
  // A supplied username cannot redirect the update to another account.
  assert.equal((await request('change-password', cookie, { ...update, username: other.credentials.username })).status, 204)
  assert.deepEqual(await (await request('account', cookie)).json(), { username: credentials.username, salt: newSalt })
  assert.equal((await request('login', '', credentials)).status, 401)
  assert.equal((await request('login', '', { username: credentials.username, hash: newHash })).status, 204)
  assert.equal((await request('login', '', other.credentials)).status, 204)
  assert.equal((await request('change-password', cookie, update)).status, 403)
  const finalSalt = salt()
  const finalHash = hash('third password', finalSalt)
  assert.equal((await request('change-password', cookie, { currentHash: newHash, hash: finalHash, salt: finalSalt })).status, 204)
  assert.equal((await request('login', '', { username: credentials.username, hash: finalHash })).status, 204)
})
