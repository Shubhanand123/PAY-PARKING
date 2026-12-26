import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkedUpiText } from '../supabase/functions/parking/razorpay.ts'
import { billFor, createEntry, gateQrExpired, runAction, seed, type DB } from '../src/engine.ts'

test('gate UPI QR: reason shown when refused; an expired one gives the phone payment back to the customer', async () => {
  const env: Record<string, string> = {
    SUPABASE_URL: 'https://parking.test', PARKING_DEVICE_CACHE_MS: '0', SUPABASE_SERVICE_ROLE_KEY: 'local-service',
    RAZORPAY_KEY_ID: 'rzp_live_fixture', RAZORPAY_KEY_SECRET: 'local-fixture-secret',
  }
  const db = seed(false)
  const ticket = runAction(db, 'ravi', createEntry, 'GA01VA1234', 'car', 0).ticket
  ticket.entryAt -= 25 * 60_000
  let snapshot = { db, version: 1 } as { db: DB; version: number }
  let refuse = true
  let qrPayments: object[] = []
  const closed: string[] = []
  let handler!: (request: Request) => Promise<Response>
  const runtime = globalThis as typeof globalThis & { Deno?: unknown }
  const before = runtime.Deno, originalFetch = globalThis.fetch
  runtime.Deno = { env: { get: (key: string) => env[key] }, serve: (callback: typeof handler) => { handler = callback } }
  globalThis.fetch = async (resource, options) => {
    const url = new URL(String(resource))
    const payload = options?.body ? JSON.parse(String(options.body)) : undefined
    if (url.pathname === '/v1/payments/qr_codes') return refuse
      ? Response.json({ error: { description: 'QR codes are not enabled for this account' } }, { status: 400 })
      : Response.json({ id: 'qr_Gate', status: 'active', payment_amount: payload.payment_amount, image_url: 'https://rzp.io/rzp/x' })
    if (url.pathname === '/v1/payments/qr_codes/qr_Gate/close') { closed.push('qr_Gate'); return Response.json({}) }
    if (url.pathname === '/v1/payments/qr_codes/qr_Gate/payments') return Response.json({ items: qrPayments })
    if (url.hostname === 'rzp.io') return new Response('', { status: 404 }) // picture not readable: the gate still gets the picture link
    if (url.pathname === '/v1/orders') return Response.json({ ...payload, id: 'order_Phone' })
    if (url.pathname === '/rest/v1/parking_devices') return Response.json([{ role: 'exit' }])
    if (url.pathname === '/rest/v1/parking_runtime') {
      if (options?.method === 'PATCH') snapshot = payload
      return Response.json([structuredClone(snapshot)])
    }
    throw new Error('Unexpected fixture request: ' + url.pathname)
  }
  const invoke = (payload: object, gate: boolean) => handler(new Request('https://parking.test/functions/v1/parking/create-order', {
    method: 'POST', body: JSON.stringify(payload), headers: { 'Content-Type': 'application/json', ...(gate ? { 'X-Device-Key': 'a'.repeat(64) } : {}) },
  }))
  const due = () => billFor(snapshot.db, { ...snapshot.db.tickets[0], onlineCheckout: undefined }, Date.now()).duePaise
  const gate = () => invoke({ ticket_id: ticket.id, receipt: ticket.id, amount: due(), currency: 'INR', upi_qr: true }, true)
  const phone = () => invoke({ ticket_token: ticket.token, receipt: ticket.id, amount: due(), currency: 'INR' }, false)
  try {
    await import('../supabase/functions/parking/index.ts')
    const refused = await gate()
    assert.equal(refused.status, 502)
    assert.match((await refused.json()).error, /not enabled for this account/)

    refuse = false
    assert.equal((await (await gate()).json()).qr_image, 'https://rzp.io/rzp/x')
    assert.equal((await phone()).status, 409) // still payable at the counter: no second payment
    assert.deepEqual(closed, [])

    // 3 hours later the QR is long dead and the bill is higher.
    const open = snapshot.db.tickets[0]
    open.entryAt -= 3 * 3600_000
    open.onlineCheckout!.billedAt -= 3 * 3600_000
    assert.equal(gateQrExpired(open, Date.now()), true)
    qrPayments = [{ id: 'pay_Gate', order_id: 'order_G', status: 'captured', amount: open.onlineCheckout!.amount, currency: 'INR' }]
    assert.equal((await phone()).status, 409) // money did arrive on it: never charge twice
    assert.equal(snapshot.db.tickets[0].onlineCheckout!.orderId, 'qr_Gate')
    qrPayments = []
    const paid = await phone()
    assert.equal(paid.status, 200)
    assert.equal((await paid.json()).order_id, 'order_Phone')
    assert.equal(snapshot.db.tickets[0].onlineCheckout!.byCustomer, true)
    assert.equal(snapshot.db.tickets[0].oldCheckouts![0].orderId, 'qr_Gate')
  } finally { globalThis.fetch = originalFetch; runtime.Deno = before }
})

test('the QR text is used only when it matches this QR and amount', () => {
  const text = 'upi://pay?am=10.00&cu=INR&mc=7523&mode=22&pa=shop.rzp@bank&pn=Shop&tr=AbCdEf12345678qrv2'
  assert.equal(checkedUpiText(text, 1000), text) // exactly as Razorpay wrote it, merchant code included
  assert.equal(checkedUpiText(text, 2000), undefined)
  // As seen live: Razorpay's number in the QR is not the QR's id. It must still be used, or the gate loses the plain QR.
  const live = 'upi://pay?am=260.00&cu=INR&mc=7523&mode=22&pa=shop.rzp@rxairtel&pn=Shop&tn=Payment&tr=UGe8tPo2Tao9D4qrv2'
  assert.equal(checkedUpiText(live, 26000), live)
  assert.equal(checkedUpiText('upi://pay?am=10.00&pa=shop@bank', 1000), undefined) // no number: Razorpay could not match the payment
  assert.equal(checkedUpiText('https://rzp.io/x', 1000), undefined)
  assert.equal(checkedUpiText(undefined, 1000), undefined)
})
