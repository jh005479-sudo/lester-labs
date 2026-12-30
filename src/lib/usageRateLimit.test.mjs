import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { GET, POST } from '../app/api/usage/route.ts'
import { configuredClientSource, consumeUsageRateLimit, createUsageRateLimitState } from './usageRateLimit.ts'

test('device, source and process budgets share a bounded window and discard rejected keys', () => {
  const state = createUsageRateLimitState()
  const take = (device, source, now = 1) => consumeUsageRateLimit(state, { device, source, now })
  const first = '192.0.2.1'
  const second = '192.0.2.2'
  for (let i = 0; i < 30; i++) assert.equal(take('device-a', first).allowed, true)
  assert.deepEqual(take('DEVICE-A', second, 59_999), { allowed: false, retryAfterSeconds: 1 })
  assert.equal(state.sources.size, 1)
  for (let i = 0; i < 30; i++) assert.equal(take('device-b', first).allowed, true)
  for (let i = 0; i < 2100; i++) assert.equal(take('rotated-' + i, first).allowed, false)
  assert.equal(state.devices.size, 2)
  assert.equal(state.count, 60)
  assert.equal(take('device-c', second).allowed, true)
  assert.equal(state.sources.has(first), false)
  assert.equal(state.devices.has('device-a'), false)
  for (let i = 61; i < 300; i++) assert.equal(take('rotated-' + i, null).allowed, true)
  assert.deepEqual(take('next', null), { allowed: false, retryAfterSeconds: 60 })
  assert.equal(state.devices.size, 242)
  const oldKey = [...state.devices.keys()][0]
  assert.equal(take('device-a', first, 60_001).allowed, true)
  assert.equal(state.devices.size, 1)
  assert.equal(state.sources.size, 1)
  assert.equal(state.devices.has(oldKey), false)
})

test('only configured single-source IP headers are accepted and equivalent addresses normalize', () => {
  const source = value => configuredClientSource(new Headers({ 'fly-client-ip': value }), 'Fly-Client-IP')
  const headers = new Headers({ 'x-forwarded-for': '192.0.2.1', 'cf-connecting-ip': '192.0.2.2' })
  assert.equal(configuredClientSource(headers, undefined), null)
  assert.equal(configuredClientSource(headers, 'cf-connecting-ip'), '192.0.2.2')
  assert.throws(() => configuredClientSource(headers, 'x-forwarded-for'))
  assert.throws(() => configuredClientSource(headers, 'x-vercel-forwarded-for'))
  for (const value of ['deadbeef', '192.0.2.1, 192.0.2.2', 'fe80::1%eth0', '192.0.2.1:80']) {
    assert.throws(() => source(value))
  }
  assert.equal(source('2001:DB8:0:0:0:0:0:1'), source('2001:db8::1'))
  assert.equal(source('::ffff:c000:0201'), source('192.0.2.1'))
})

test('usage route enforces same-origin JSON, protects the sink and distinguishes outages', async t => {
  const origin = 'https://example.test'
  const event = {
    id: randomUUID(), device: randomUUID(), session: randomUUID(),
    kind: 'task_started', surface: 'projects', traffic: 'browser',
  }
  const request = (headers = {}, body = JSON.stringify(event)) => new Request(origin + '/api/usage', {
    method: 'POST', body, headers: { origin, 'content-type': 'application/json', ...headers },
  })
  const ingest = {
    LESTER_METRICS_INGEST_URL: 'https://sink.example.test/events',
    LESTER_METRICS_INGEST_TOKEN: randomUUID(),
    LESTER_METRICS_CLIENT_IP_HEADER: 'cf-connecting-ip',
  }
  const previous = new Map(Object.keys(ingest).map(key => [key, process.env[key]]))
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })
  const sink = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 204 }))
  Object.assign(process.env, ingest)
  const source = { 'cf-connecting-ip': '192.0.2.1' }
  const post = async (expected, headers, body) => {
    const response = await POST(request({ ...source, ...headers }, body))
    assert.equal(response.status, expected)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return response
  }
  assert.deepEqual(await GET(request()).json(), { available: false })
  assert.deepEqual(await GET(request(source)).json(), { available: true })
  await post(503, { 'cf-connecting-ip': '' })
  await post(403, { origin: 'https://different.example.test' })
  await post(415, { 'content-type': 'application/jsonp' })
  await post(415, { 'content-type': 'application/json, text/plain' })
  await post(400, {}, JSON.stringify({ ...event, extra: true }))
  await post(400, {}, ' '.repeat(1024) + JSON.stringify(event))
  process.env.LESTER_METRICS_INGEST_URL = 'invalid'
  await post(503)
  process.env.LESTER_METRICS_INGEST_URL = ingest.LESTER_METRICS_INGEST_URL
  assert.equal(sink.mock.callCount(), 0)

  await post(204, { 'content-type': 'Application/JSON; charset="UTF-8"' }, JSON.stringify({
    ...event, device: event.device.toUpperCase(), id: event.id.toUpperCase(), session: event.session.toUpperCase(),
  }))
  const [url, init] = sink.mock.calls[0].arguments
  assert.equal(url.href, ingest.LESTER_METRICS_INGEST_URL)
  assert.equal(init.redirect, 'error')
  assert.deepEqual(JSON.parse(init.body), event)
  assert.deepEqual(Object.keys(init.headers).sort(), ['Authorization', 'Content-Type'])
  sink.mock.mockImplementationOnce(async () => { throw new Error('private sink error') })
  assert.equal(await (await post(503)).text(), '')
  sink.mock.mockImplementationOnce(async () => new Response(null, { status: 500 }))
  await post(503)
  for (let i = 3; i < 30; i++) await post(204)
  const denied = await post(429)
  assert.ok(Number(denied.headers.get('retry-after')) > 0)
  assert.equal(sink.mock.callCount(), 30)
})
