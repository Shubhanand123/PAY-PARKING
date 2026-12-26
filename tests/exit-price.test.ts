import assert from 'node:assert/strict'
import { test } from 'node:test'
import { billFor, billNow, createEntry, GATE_QR_MS, gateQrOutdated, publishTariff, retireCheckout, seed, takeCash } from '../src/engine.ts'

const MIN = 60_000, HOUR = 60 * MIN

/** Rates on the gate, 26 Dec 2026: two-wheeler ₹10 for the first 4 h, then ₹5 per started hour, 2 min free. */
function parked() {
  const db = seed(false)
  const owner = { ...db.staff[0], role: 'owner' as const }
  publishTariff(db, owner, 2, { ...db.tariffs[0].rates, bike: { firstHours: 4, firstPaise: 1000, perHourPaise: 500, capPaise: 0 } }, '')
  db.tariffs.at(-1)!.createdAt -= 48 * HOUR
  const { ticket } = createEntry(db, db.staff.find(s => s.id === 'ravi')!, 'KL41U6009', 'bike', 0)
  return { db, ticket }
}
const qr = (billedAt: number, amount: number) => ({ orderId: 'qr_Old', amount, currency: 'INR' as const, receipt: 'r', billedAt, totalPaise: amount })

test('a UPI QR made soon after entry does not freeze the price: 15 h = ₹65, 15 h 1 min = ₹70', () => {
  const { db, ticket } = parked()
  const entry = ticket.entryAt
  ticket.onlineCheckout = qr(entry + 10 * MIN, 1000) // the bill was opened 10 minutes after entry, then the bike stayed
  for (const [at, due] of [[15 * HOUR, 6500], [15 * HOUR + MIN, 7000]]) {
    assert.equal(billFor(db, ticket, entry + at).duePaise, due)
    assert.equal(billNow(db, ticket, entry + at).duePaise, due)
    assert.equal(gateQrOutdated(db, ticket, entry + at), true)
  }
})

test('while the QR can be paid its amount holds on the pay screen, but the bill moves on and the QR is replaced', () => {
  const { db, ticket } = parked()
  const made = ticket.entryAt + 3 * HOUR + 50 * MIN
  ticket.onlineCheckout = qr(made, 1000)
  assert.equal(gateQrOutdated(db, ticket, made + 5 * MIN), false)
  const later = made + 15 * MIN // 4 h 5 min: the fifth hour has started
  assert.equal(billFor(db, ticket, later).duePaise, 1000)
  assert.equal(billNow(db, ticket, later).duePaise, 1500)
  assert.equal(gateQrOutdated(db, ticket, later), true)
  assert.equal(billFor(db, ticket, made + GATE_QR_MS).duePaise, 1500)
})

test('cash after closing the old QR collects the full amount', () => {
  const { db, ticket } = parked()
  ticket.entryAt -= 15 * HOUR + MIN
  ticket.onlineCheckout = qr(ticket.entryAt + 10 * MIN, 1000)
  retireCheckout(ticket)
  const paid = takeCash(db, db.staff.find(s => s.id === 'sunil')!, ticket.id, ticket.rev, 7000)
  assert.equal(paid.totalPaise, 7000)
  assert.equal(paid.receipt!.totalPaise, 7000)
})
