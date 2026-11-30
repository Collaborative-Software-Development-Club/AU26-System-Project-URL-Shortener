import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';

// Isolate route behavior from Cloudflare's session runtime; production auth is unchanged.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers') return {
      url: 'data:text/javascript,export const env = {KEY:"AAAAAAAAAAAAAAAAAAAAAA=="}', shortCircuit: true
    };
    if (specifier === '../session.ts') return {
      url: 'data:text/javascript,export async function getSessionUserId(c) { return c.req.header("x-test-user") ? 7 : null }', shortCircuit: true
    };
    return next(specifier, context);
  }
});
const { default: routes } = await import('../worker/routes/protected.ts');
const { default: redirects } = await import('../worker/routes/redirects.ts');
hooks.deregister();

function environment(owned = true, fail = false) {
  const queries = [];
  const bindings = {
    ANALYTICS_DATASET: 'test-analytics',
    DB: { prepare() { return { bind(code, owner) {
      assert.equal(owner, 7);
      return { async first() { return owned && code === 'ab' ? { id: 1 } : null; } };
    } }; } },
    ANALYTICS_SQL: { async query(request) {
      queries.push(request);
      if (fail) throw new Error('Analytics unavailable');
      if (request.query.includes(' AS day')) return { data: [{day: Date.parse(request.params.end.slice(0,10)) / 1000, count: 9}] };
      if (request.query.includes('GROUP BY blob2')) {
        assert.doesNotMatch(request.query, /\bbrowser\b/i);
        return { data: [{blob2: 'Firefox', count: 9}] };
      }
      return {data: [{country:'US',city:'Columbus',latitude:39.96,longitude:-83,count:9}]};
    } }
  };
  return { bindings, queries };
}

test('analytics requires authentication and ownership before querying', async () => {
  const { bindings, queries } = environment(false);
  assert.equal((await routes.request('/urls/ab/analytics', {}, bindings)).status, 401);
  assert.equal((await routes.request('/urls/ab/analytics', {headers:{'x-test-user':'1'}}, bindings)).status, 404);
  assert.equal(queries.length, 0);
});

test('analytics returns ordered zero-filled days, browser totals, and locations for one bounded range', async () => {
  const { bindings, queries } = environment();
  const response = await routes.request('/urls/ab/analytics', {headers:{'x-test-user':'1'}}, bindings);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(body.daily.length >= 90 && body.daily.length <= 93);
  assert.equal(body.daily.at(-1).count, 9);
  assert.equal(body.daily[0].count, 0);
  assert.deepEqual(body.browsers, [{browser:'Firefox',count:9}]);
  assert.equal(body.locations[0].city, 'Columbus');
  assert.equal(queries.length, 3);
  for (const query of queries) {
    assert.deepEqual(query.params, {code:'ab', start:body.start, end:body.end});
    assert.match(query.query, /COUNT\(\*\)/);
    assert.match(query.query, /timestamp >= \$start AND timestamp < \$end/);
  }
});

test('analytics failures are retryable service errors, not zero-click charts', async () => {
  const {bindings} = environment(true, true);
  const response = await routes.request('/urls/ab/analytics', {headers:{'x-test-user':'1'}}, bindings);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {error:'Analytics are temporarily unavailable'});
});

test('redirect records a browser name in blob2 and retains the redirect and click counter', async () => {
  const points = [], pending = [];
  let counted = false;
  const bindings = {
    DB: {prepare(sql) {return {bind(code) {
      assert.equal(code, 'ab');
      return {async first() {return {url:'https://example.com/target'};}, async run() {assert.match(sql, /total_clicks = total_clicks \+ 1/); counted = true;}};
    }};}},
    ANALYTICS: {writeDataPoint(point) {points.push(point);}}
  };
  const response = await redirects.request('/ab', {headers:{'User-Agent':'Mozilla/5.0 Chrome/131.0 Safari/537.36 Edg/131.0'}}, bindings, {waitUntil(promise) {pending.push(promise);}});
  await Promise.all(pending);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), 'https://example.com/target');
  assert.equal(points[0].blobs[1], 'Microsoft Edge');
  assert.deepEqual(points[0].indexes, ['ab']);
  assert.equal(counted, true);
});
