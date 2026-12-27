import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEntry, runAction, seed, type DB } from '../src/engine.ts'

// Passes and bookings bought on the website: price from the server, money checked with Razorpay, given once.
test('server: buy a pass, book, cancel with refund, and settle a payment whose page was closed', async () => {
  let state = { db: seed(false), version: 1 } as { db: DB; version: number }
  type Row = Record<string, any>
  const orders: Row[] = [], cars: Row[] = [{ user_id: '11111111-1111-4111-8111-111111111111', plate: 'GA07AB1234', category: 'car', state: 'typed', since: 0 }]
  const pays: Row[] = [], refunds: Row[] = []
  let refundWorks = true, handler!: (request: Request) => Promise<Response>
  const env: Record<string, string> = { SUPABASE_URL: 'https://parking.test', SUPABASE_SERVICE_ROLE_KEY: 'local-service', PARKING_OPEN_ACCESS: 'true', RAZORPAY_KEY_ID: 'rzp_test_1', RAZORPAY_KEY_SECRET: 'x' }
  ;(globalThis as typeof globalThis & { Deno?: unknown }).Deno = { env: { get: (k: string) => env[k] }, serve: (f: typeof handler) => { handler = f } }
  globalThis.fetch = async (resource, options) => {
    const url = new URL(String(resource)), path = url.pathname, method = options?.method ?? 'GET', body = options?.body ? JSON.parse(String(options.body)) : undefined
    if (path === '/rest/v1/parking_runtime') {
      if (method === 'PATCH') { if (url.searchParams.get('version') !== 'eq.' + state.version) return Response.json([]); state = structuredClone(body) }
      return Response.json([structuredClone(state)])
    }
    if (path === '/auth/v1/user') { const id = { asha: '11111111-1111-4111-8111-111111111111', rohan: '22222222-2222-4222-8222-222222222222' }[new Headers(options?.headers).get('Authorization')?.slice(7) ?? '']; return id ? Response.json({ id, app_metadata: {} }) : new Response('{}', { status: 401 }) }
    const match = (r: Row) => [...url.searchParams].every(([k, v]) => !v.startsWith('eq.') || String(r[k]) === v.slice(3))
    if (path === '/rest/v1/customer_cars') return Response.json(cars.filter(match))
    if (path === '/rest/v1/customer_orders') {
      if (method === 'POST') { orders.push({ status: 'open', payment_id: null, ...body }); return Response.json([body]) }
      const found = orders.filter(match); if (method === 'PATCH') found.forEach(o => Object.assign(o, body)); return Response.json(found)
    }
    if (url.hostname === 'api.razorpay.com') {
      if (path === '/v1/orders') return Response.json({ id: 'order_' + (orders.length + 1) + 'A', amount: body.amount, currency: 'INR', status: 'created' })
      const [, , kind, id, act] = path.split('/')
      if (kind === 'orders') return Response.json({ items: pays.filter(p => p.order_id === id) })
      if (act === 'refund') { refunds.push({ id, ...body }); return refundWorks ? Response.json({ id: 'rfnd_1', amount: body.amount, status: 'processed' }) : Response.json({ error: { description: 'no' } }, { status: 400 }) }
      const p = pays.find(p => p.id === id); return p ? Response.json(p) : Response.json({ error: {} }, { status: 400 })
    }
    return Response.json([])
  }
  await import('../supabase/functions/parking/index.ts')
  const call = async (who: string, action: string, ...args: unknown[]) => {
    const r = await handler(new Request('https://parking.test/functions/v1/parking', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: 'Bearer ' + who } : {}) }, body: JSON.stringify({ action, args }) }))
    return { status: r.status, body: await r.json() }
  }
  const pay = (order: Row, id: string, over = {}) => pays.push({ id, order_id: order.id, amount: order.amount, currency: 'INR', status: 'captured', amount_refunded: 0, ...over })

  assert.equal((await call('asha', 'myBuy', 'GA07AB1234', 'm', 'tyre', 0)).status, 409, 'not on sale yet')
  assert.equal((await call('', 'setPassPrices', { m: { car: 100 } })).status, 403, 'only the signed-in Owner sets prices')
  state.db.passPrices = { m: { car: 199900 } }; state.db.settings.areas = [{ name: 'Yard', kind: 'car', spaces: 10 }]; state.db.bookingOpen = ['car']
  assert.equal((await call('', 'myPlans')).status, 401)
  assert.equal((await call('asha', 'myBuy', 'GA07AB1234', 'm', 'tyre', 100)).status, 409, 'a price made up in the browser is refused')
  assert.equal((await call('asha', 'myBuy', 'GA01ZZ9999', 'm', 'tyre', 199900)).status, 409, 'not their car')
  const buy = await call('asha', 'myBuy', 'GA07AB1234', 'm', 'tyre', 199900)
  assert.equal(buy.status, 200, JSON.stringify(buy.body)); const order = buy.body.result.order; assert.equal(order.amount, 199900)
  assert.equal((await call('asha', 'myPaid', order.id, null)).status, 409, 'no money, no pass')
  pay(order, 'pay_low1', { amount: 100 }); assert.equal((await call('asha', 'myPaid', order.id, 'pay_low1')).status, 409, 'a smaller payment is not enough')
  pay(order, 'pay_good1')
  assert.equal((await call('rohan', 'myPaid', order.id, 'pay_good1')).status, 404, "another person's order")
  const paid = await call('asha', 'myPaid', order.id, 'pay_good1')
  assert.equal(paid.status, 200); assert.equal(paid.body.result.plans.passes.length, 1); assert.equal(paid.body.result.id, state.db.passes![0].id)
  await call('asha', 'myPaid', order.id, 'pay_good1'); assert.equal(state.db.passes!.length, 1, 'given once')
  assert.equal((await call('rohan', 'myPlans')).body.result.plans.passes.length, 0)
  assert.equal((await call('asha', 'myDesign', paid.body.result.id, 'gate')).body.result.plans.passes[0].design, 'gate')
  assert.equal((await call('rohan', 'myDesign', paid.body.result.id, 'bay')).status, 409)

  // The customer's bill page: masked, and no other pass or price list.
  const t = runAction(state.db, 'ravi', createEntry, 'GA07AB1234', 'car', 0).ticket
  const page = JSON.stringify((await call('', 'customer', t.token)).body)
  for (const secret of ['GA07AB1234', 'pay_good1', order.id, 'passPrices', state.db.passes![0].no]) assert.ok(!page.includes(secret), secret)
  assert.match(page, /1 month/)

  // A booking for a car without a pass, paid with the page closed: the ping finds the money.
  state.db.passes = []; const at = Date.now() + 5 * 3600_000, price = (await call('asha', 'myBook', 'GA07AB1234', at, 4, 1)).body.error.match(/₹([\d,.]+)/)[1]
  const paise = Math.round(Number(price.replace(/,/g, '').replace(/\.$/, '')) * 100)
  const booked = await call('asha', 'myBook', 'GA07AB1234', at, 4, paise); assert.equal(booked.status, 200, JSON.stringify(booked.body))
  pay(booked.body.result.order, 'pay_book1'); assert.equal((await call('', 'ping')).status, 200)
  assert.equal(state.db.bookings!.length, 1); assert.equal(state.db.bookings![0].paymentId, 'pay_book1')
  const id = state.db.bookings![0].id
  assert.equal((await call('rohan', 'myCancel', id)).status, 409)
  refundWorks = false
  assert.equal((await call('asha', 'myCancel', id)).body.result.plans.bookings.length, 0)
  assert.deepEqual([refunds.length, refunds[0].id, refunds[0].amount], [1, 'pay_book1', paise]); assert.match(state.db.offlineIssues!.at(-1)!.text, /Refund Razorpay payment pay_book1/)
  assert.equal((await call('asha', 'myCancel', id)).status, 409); assert.equal(refunds.length, 1, 'refunded once')
})
