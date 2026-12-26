import assert from 'node:assert/strict'
import { test } from 'node:test'
import { billFor, billNow, charge, createEntry, dur, GATE_QR_MS, gateQrOutdated, publishTariff, retireCheckout, seed, takeCash } from '../src/engine.ts'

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

test('every minute of 3 days: free time, first 4 h once, then each started hour', () => {
  const rate = { firstHours: 4, firstPaise: 1000, perHourPaise: 500, capPaise: 0 }
  for (let m = 0; m <= 72 * 60; m++) {
    let due = m <= 2 ? 0 : 1000
    for (let from = 4 * 60; from < m; from += 60) due += 500 // a new hour starts one minute after 4:00, 5:00, ...
    assert.equal(charge(m, rate, 2).total, due, `${m} min`)
  }
})

test('the stay shown on screen is the stay that is billed, to the second', () => {
  const { db, ticket } = parked()
  for (const [seconds, shown, due] of [[2 * 60 + 59, '2m', 0], [3 * 60, '3m', 1000], [4 * 3600 + 59, '4h 0m', 1000], [4 * 3600 + 60, '4h 1m', 1500], [15 * 3600 + 59, '15h 0m', 6500], [15 * 3600 + 60, '15h 1m', 7000]] as const) {
    assert.equal(dur(seconds * 1000), shown)
    assert.equal(billNow(db, ticket, ticket.entryAt + seconds * 1000).duePaise, due, shown)
  }
})

test('after 24 hours the hourly charge goes on; a daily maximum still counts per 24 hours', () => {
  const rate = { firstHours: 4, firstPaise: 1000, perHourPaise: 500, capPaise: 0 }
  for (const [h, rupees] of [[24, 110], [25, 115], [28, 130], [48, 230]]) assert.equal(charge(h * 60, rate, 2).total, rupees * 100, `${h} h`)
  const capped = { ...rate, capPaise: 8000 }
  for (const [h, rupees] of [[20, 80], [24, 80], [25, 90], [48, 160]]) assert.equal(charge(h * 60, capped, 2).total, rupees * 100, `${h} h capped`)
})
