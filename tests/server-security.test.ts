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
