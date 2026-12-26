import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEntry, runAction, seed, type DB } from '../src/engine.ts'

// One copy of the server for this file, with gates open to devices without a key (as on the live site today).
const db = seed(false)
const ticket = runAction(db, 'ravi', createEntry, 'GA07AB1234', 'car', 0).ticket
let snapshot = { db, version: 1 } as { db: DB; version: number }
let handler!: (request: Request) => Promise<Response>
const env: Record<string, string> = { SUPABASE_URL: 'https://parking.test', SUPABASE_SERVICE_ROLE_KEY: 'local-service', PARKING_OPEN_ACCESS: 'true' }
const runtime = globalThis as typeof globalThis & { Deno?: unknown }
runtime.Deno = { env: { get: (key: string) => env[key] }, serve: (callback: typeof handler) => { handler = callback } }
const stored: string[] = []
globalThis.fetch = async (resource, options) => {
  const url = new URL(String(resource))
  if (url.pathname === '/rest/v1/parking_runtime') {
    if (options?.method === 'PATCH') {
      if (url.searchParams.get('version') !== 'eq.' + snapshot.version) return Response.json([])
      snapshot = { ...JSON.parse(String(options.body)), version: snapshot.version + 1 }
    }
    return Response.json([snapshot])
  }
  if (url.pathname.startsWith('/storage/')) stored.push(url.pathname)
  return Response.json([])
}
await import('../supabase/functions/parking/index.ts')

let ip = 0
type Call = { origin?: string; method?: string; from?: string; contentType?: string }
async function call(action: string, args: unknown[] = [], { origin = 'https://pay-parking-ekb.pages.dev', method = 'POST', from, contentType = 'application/json' }: Call = {}) {
  const headers: Record<string, string> = { 'Content-Type': contentType, 'cf-connecting-ip': from ?? '10.0.0.' + (++ip % 250) }
  if (origin) headers.Origin = origin
  const response = await handler(new Request('https://parking.test/functions/v1/parking', { method, headers, body: method === 'POST' ? JSON.stringify({ action, args }) : undefined }))
  const text = await response.text()
  return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : undefined }
}

test('a gate without a device key gets the gate view only', async () => {
  const response = await call('snapshot')
  assert.equal(response.status, 200)
  assert.equal(response.body.snapshot.role, 'open')
  assert.deepEqual(response.body.snapshot.db.audit, [], 'no activity log')
  assert.equal(response.body.snapshot.db.complaints, undefined)
  assert.equal(response.body.snapshot.db.offlineIssues, undefined)
  assert.ok(response.body.snapshot.db.tickets.some((t: { id: string }) => t.id === ticket.id), 'cars parked now are still there')
})

test('scan pictures are kept only from approved POS machines', async () => {
  const picture = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64')
  const response = await call('saveScan', [ticket.id, 'GA07AB1234', picture])
  assert.equal(response.status, 403)
  assert.equal(stored.length, 0, 'nothing stored')
})

test('only our own pages may call the server from a browser', async () => {
  for (const origin of ['https://pay-parking-ekb.pages.dev', 'https://a1b2c3d4.pay-parking-ekb.pages.dev', 'https://localhost', 'http://localhost:5173']) {
    const response = await call('snapshot', [], { origin })
    assert.equal(response.status, 200, origin)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), origin, 'echoes ' + origin)
    assert.match(response.headers.get('Vary') ?? '', /Origin/)
  }
  for (const origin of ['https://evil.example', 'https://pay-parking-ekb.pages.dev.evil.example', 'http://pay-parking-ekb.pages.dev', 'null', 'capacitor://evil']) {
    const response = await call('snapshot', [], { origin })
    assert.equal(response.status, 403, origin)
    assert.equal(response.headers.get('Access-Control-Allow-Origin'), null, 'no permission for ' + origin)
    assert.equal(response.body.snapshot, undefined, 'no records for ' + origin)
  }
  const before = snapshot.version
  const write = await call('recordExit', [ticket.id], { origin: 'https://evil.example', contentType: 'text/plain' })
  assert.equal(write.status, 403, 'a plain form-style post from another site changes nothing')
  assert.equal(snapshot.version, before)
})

test('browser permission check (preflight)', async () => {
  const ok = await call('', [], { method: 'OPTIONS' })
  assert.equal(ok.status, 204)
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://pay-parking-ekb.pages.dev')
  assert.match(ok.headers.get('Access-Control-Allow-Headers') ?? '', /x-device-key/)
  const bad = await call('', [], { method: 'OPTIONS', origin: 'https://evil.example' })
  assert.equal(bad.status, 403)
  assert.equal(bad.headers.get('Access-Control-Allow-Origin'), null)
})

test('calls without an Origin (Razorpay, scheduled jobs) still work, without a browser permission header', async () => {
  const response = await call('snapshot', [], { origin: '' })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), null)
})

test('limits: sign-in codes and ticket-page messages are slowed down per caller', async () => {
  const from = '203.0.113.7'
  const tries = []
  for (let i = 0; i < 12; i++) tries.push((await call('ownerPinKey', ['+919800000000', '1234'], { from })).status)
  assert.ok(tries.slice(0, 10).every(s => s !== 429), 'the first 10 tries are answered normally')
  assert.equal(tries.at(-1), 429, 'then: wait a minute')
  const other = await call('ownerPinKey', ['+919800000000', '1234'], { from: '203.0.113.8' })
  assert.notEqual(other.status, 429, 'another caller is not affected')
  const limited = await call('ownerPinKey', ['+919800000000', '1234'], { from })
  assert.equal(limited.headers.get('Retry-After'), '60')
  assert.equal(limited.headers.get('Access-Control-Allow-Origin'), 'https://pay-parking-ekb.pages.dev', 'the page can still read the message')
})

test('limits: a busy site behind one Wi-Fi is never slowed down', async () => {
  // 5 POS polling every 5 s and the Owner every 2 s for a minute, plus 40 gate actions: about 130 requests.
  const from = '198.51.100.20'
  for (let i = 0; i < 130; i++) assert.equal((await call('snapshot', [], { from })).status, 200)
})

test('limits: one caller flooding the server is told to wait, and Razorpay is never limited', async () => {
  const statuses: number[] = []
  for (let i = 0; i < 620; i++) statuses.push((await call('snapshot', [], { from: '192.0.2.51' })).status)
  assert.equal(statuses.indexOf(429), 600, 'request 601 in the same minute waits')
  const hook = await handler(new Request('https://parking.test/functions/v1/parking/razorpay-webhook', { method: 'POST', headers: { 'cf-connecting-ip': '192.0.2.51' }, body: '{}' }))
  assert.notEqual(hook.status, 429, 'payment news from Razorpay is always read')
})

test('calls without a device key are counted in the log, without the caller IP', async () => {
  const lines: string[] = []
  const info = console.info
  console.info = (...parts: unknown[]) => { lines.push(parts.join(' ')) }
  try { await call('snapshot', [], { from: '100.64.1.2' }) } finally { console.info = info }
  assert.equal(lines.length, 1)
  assert.match(lines[0], /^open-access snapshot [0-9a-f]{8}$/)
  assert.ok(!lines[0].includes('100.64.1.2'))
})

test('the customer website may call the server, a look-alike may not, and complaint numbers cannot be guessed fast', async () => {
  for (const origin of ['https://parkerparking.com', 'https://www.parkerparking.com']) {
    const r = await call('siteInfo', [], { origin }); assert.equal(r.status, 200); assert.equal(r.headers.get('Access-Control-Allow-Origin'), origin)
  }
  assert.equal((await call('siteInfo', [], { origin: 'https://parkerparking.com.example.com' })).status, 403)
  const seen = []; for (let i = 0; i < 11; i++) seen.push((await call('findComplaint', ['SKC-C-2612-001', '9876543210'], { from: '10.9.9.9' })).status)
  assert.ok(!seen.slice(0, 10).includes(429)); assert.equal(seen[10], 429)
})
