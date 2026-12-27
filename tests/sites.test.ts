import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEntry, runAction, seed, type DB } from '../src/engine.ts'
import { goodMap, newSite, spacesOf, summary } from '../src/sites.ts'
import { siteInTicket } from '../src/numbers.ts'
import { sitesInfo } from '../src/customer/account.ts'

const areas = [['Ground floor', 87], ['1st floor', 85], ['2nd floor', 85], ['3rd floor', 85], ['Terrace', 87], ['Inside the compound', 22], ['Along the road', 11]].map(([name, spaces]) => ({ name: String(name), spaces: Number(spaces), kind: 'car' as const }))
const input = { name: 'MLCP', address: '', areas: [...areas, { name: 'Open bus parking', kind: 'bus' as const, spaces: 20 }], types: ['car', 'truck'] }
const boss = (db: DB) => db.staff.find(s => s.role === 'owner')!

test('sites: a new site copies the rates once, has its own numbers, and is hidden until shown', () => {
  const home = seed(false), db = newSite(home, boss(home), 'GA2', input, 1)
  assert.equal(spacesOf(db.settings.areas, 'car'), 462); assert.equal(spacesOf(db.settings.areas, 'bus'), 20)
  assert.equal(db.passPrices, undefined); assert.equal(db.bookingOpen, undefined)
  assert.deepEqual(db.tariffs[0].rates, home.tariffs.at(-1)!.rates)
  db.tariffs[0].rates.car.firstPaise += 1000; assert.notEqual(db.tariffs[0].rates.car.firstPaise, home.tariffs.at(-1)!.rates.car.firstPaise, 'rates are apart')
  const a = runAction(home, 'ravi', createEntry, 'GA07AB1234', 'car', 0).ticket, b = runAction(db, 'ravi', createEntry, 'GA07AB1234', 'car', 0).ticket
  assert.equal(a.siteCode, undefined); assert.equal(b.siteCode, 'GA2'); assert.match(b.id, /GA2/); assert.equal(siteInTicket(b.id), 'GA2')
  assert.equal(summary(db, 'GA2', Date.now()).cars, 1)
  assert.deepEqual(sitesInfo([home, db], Date.now()).sites.map(s => s.code), ['GA1'])
  db.settings.hidden = false; const shown = sitesInfo([home, db], Date.now())
  assert.deepEqual(shown.sites.map(s => [s.code, s.carSpaces]), [['GA1', home.settings.capacity], ['GA2', 462]]); assert.equal(shown.code, 'GA1')
  assert.deepEqual(shown.sites[1].rates.map(r => r.id), ['car', 'truck'])
})

test('sites: only the Owner adds one, and wrong input is refused', () => {
  const home = seed(false), add = (over = {}, code = 'GA2', who = boss(home)) => () => newSite(home, who, code, { ...input, ...over }, 1)
  assert.throws(add({}, 'GA2', home.staff.find(s => s.role !== 'owner')!), /Only the Owner/)
  assert.throws(add({}, 'GA1'), /No more sites/); assert.throws(add({ name: ' ' }), /name/); assert.throws(add({ types: [] }), /vehicle type/)
  assert.throws(add({ areas: [{ name: 'x', kind: 'car', spaces: -1 }] }), /spaces/); assert.throws(add({ mapUrl: 'https://evil.example/maps' }), /Google Maps/)
  assert.ok(goodMap('https://maps.app.goo.gl/abc')); assert.ok(!goodMap('https://google.com.evil.example/maps'))
})

test('server: a pass and a booking at the second site stay there, and each POS works on its own site', async () => {
  const home = seed(false), mlcp = newSite(home, boss(home), 'GA2', input, 1); mlcp.settings.hidden = false
  for (const db of [home, mlcp]) { db.passPrices = { m: { car: 199900 } }; db.settings.areas ??= [{ name: 'Yard', kind: 'car', spaces: 10 }]; db.bookingOpen = ['car'] }
  mlcp.tariffs[0].rates.car.firstPaise += 1000; mlcp.passPrices!.m.car = 249900
  const store: Record<string, { db: DB; version: number }> = { GA1: { db: home, version: 1 }, GA2: { db: mlcp, version: 1 } }
  type Row = Record<string, any>
  const orders: Row[] = [], pays: Row[] = [], user = '11111111-1111-4111-8111-111111111111'
  const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('')
  const key = 'a1'.repeat(32), devices = [{ role: 'both', label: 'MLCP gate', site: 'GA2', enabled: true, key_hash: await hash(key) }]
  let handler!: (request: Request) => Promise<Response>
  const env: Record<string, string> = { SUPABASE_URL: 'https://parking.test', SUPABASE_SERVICE_ROLE_KEY: 'local-service', PARKING_OPEN_ACCESS: 'true', RAZORPAY_KEY_ID: 'rzp_test_1', RAZORPAY_KEY_SECRET: 'x' }
  ;(globalThis as typeof globalThis & { Deno?: unknown }).Deno = { env: { get: (k: string) => env[k] }, serve: (f: typeof handler) => { handler = f } }
  globalThis.fetch = async (resource, options) => {
    const url = new URL(String(resource)), path = url.pathname, method = options?.method ?? 'GET', q = (k: string) => url.searchParams.get(k)?.replace('eq.', ''), body = options?.body ? JSON.parse(String(options.body)) : undefined
    if (path === '/rest/v1/parking_runtime' || path === '/rest/v1/parking_site_runtime') {
      const code = path.endsWith('site_runtime') ? q('site') : 'GA1'
      if (!code) return Response.json([{ site: 'GA2' }])
      if (method === 'PATCH') { if (q('version') !== String(store[code].version)) return Response.json([]); store[code] = structuredClone(body) }
      return Response.json([structuredClone(store[code])])
    }
    if (path === '/rest/v1/rpc/parking_site_of') return Response.json(JSON.stringify(mlcp.tickets).includes('zzz') ? 'GA2' : null)
    if (path === '/rest/v1/parking_devices' && method === 'PATCH') { devices.filter(d => d.key_hash === q('key_hash')).forEach(d => Object.assign(d, body)); return Response.json([{}]) }
    if (path === '/rest/v1/parking_devices' && !q('key_hash')) return Response.json(devices.filter(d => d.site === q('site')))
    if (path === '/rest/v1/parking_devices') return Response.json(devices.filter(d => d.key_hash === q('key_hash')))
    if (path === '/auth/v1/user') return new Headers(options?.headers).get('Authorization') === 'Bearer asha' ? Response.json({ id: user, app_metadata: {} }) : new Response('{}', { status: 401 })
    if (path === '/rest/v1/customer_cars') return Response.json([{ user_id: user, plate: 'GA07AB1234', category: 'car', state: 'typed', since: 0 }])
    if (path === '/rest/v1/customer_orders') {
      if (method === 'POST') { orders.push({ status: 'open', payment_id: null, ...body }); return Response.json([body]) }
      const found = orders.filter(o => !q('order_id') || o.order_id === q('order_id')); if (method === 'PATCH') found.forEach(o => Object.assign(o, body)); return Response.json(found)
    }
    if (url.hostname === 'api.razorpay.com') {
      if (path === '/v1/orders') return Response.json({ id: 'order_' + (orders.length + 1) + 'A', amount: body.amount, currency: 'INR', status: 'created' })
      const [, , kind, id] = path.split('/')
      return kind === 'orders' ? Response.json({ items: pays.filter(p => p.order_id === id) }) : Response.json(pays.find(p => p.id === id))
    }
    return Response.json([])
  }
  await import('../supabase/functions/parking/index.ts?sites')
  const send = async (headers: Record<string, string>, body: Row) => { const r = await handler(new Request('https://parking.test/functions/v1/parking', { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() } }
  const asha = (action: string, ...args: unknown[]) => send({ Authorization: 'Bearer asha' }, { action, args })
  assert.deepEqual((await send({}, { action: 'siteInfo', args: [] })).body.result.sites.map((s: Row) => s.code), ['GA1', 'GA2'])

  assert.equal((await asha('myBuy', 'GA07AB1234', 'm', 'tyre', 199900, 'GA2')).status, 409, "Calangute's price does not buy a pass at MLCP")
  assert.ok((await asha('myBuy', 'GA07AB1234', 'm', 'tyre', 199900, 'GA7')).status >= 400, 'no such site')
  const buy = await asha('myBuy', 'GA07AB1234', 'm', 'tyre', 249900, 'GA2'); assert.equal(buy.status, 200, JSON.stringify(buy.body))
  pays.push({ id: 'pay_1', order_id: buy.body.result.order.id, amount: 249900, currency: 'INR', status: 'captured', amount_refunded: 0 })
  const paid = await asha('myPaid', buy.body.result.order.id, 'pay_1'); assert.equal(paid.status, 200, JSON.stringify(paid.body))
  assert.equal(paid.body.result.plans.passes[0].site, 'MLCP')
  assert.equal(store.GA1.db.passes?.length ?? 0, 0); assert.equal(store.GA2.db.passes!.length, 1); assert.match(store.GA2.db.passes![0].no, /^SKC-P2-/)

  // Spaces left to book: half of the free ones, for each site. A POS calling makes the site "connected".
  const now = Date.now(), ask = (site: string, at: number) => send({}, { action: 'bookingLeft', args: [site, 'car', at, 4] })
  assert.deepEqual((await ask('GA2', now + 9 * 3600_000)).body.result, { left: 115 }, 'no POS yet: a quarter of 462')
  assert.deepEqual((await ask('GA2', now + 3600_000)).body.result, { left: 0, why: 'blind' })
  assert.equal((await ask('GA9', now)).status, 400); assert.equal((await send({}, { action: 'bookingLeft', args: ['GA2', 'truck', now, 4] })).status, 409)
  await send({ 'X-Device-Key': key }, { action: 'snapshot', args: [] }); assert.ok((devices[0] as Row).last_seen, 'the POS is remembered')

  store.GA2.db.settings.hidden = true
  assert.ok((await asha('myBuy', 'GA07AB1234', 'm', 'tyre', 249900, 'GA2')).status >= 400, 'a hidden site sells nothing')
  // The POS linked to MLCP sees and writes MLCP only, whatever it asks for.
  const gate = await send({ 'X-Device-Key': key }, { action: 'snapshot', args: [], site: 'GA1' })
  assert.equal(gate.status, 200, JSON.stringify(gate.body)); assert.equal(gate.body.site ?? gate.body.snapshot?.site, 'GA2')
})
