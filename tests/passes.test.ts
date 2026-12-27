import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addFreeVehicle, billFor, billNow, cancelTicket, createEntry, recordExit, runAction, seed, takeCash, type DB } from '../src/engine.ts'
import { addBooking, addPass, bookingFor, cancelBooking, forGates, quoteBooking, quotePass, setBookingOpen, setPassPrices } from '../src/passes.ts'
import { gateView } from '../src/gate-view.ts'
import { myPlans, siteInfo } from '../src/customer/account.ts'

const HOUR = 3600_000, DAY = 24 * HOUR, P = 'GA07AB1234'
const open = () => { const db = seed(false); runAction(db, 'owner', setPassPrices, { m: { car: 199900 }, w: { car: 79900 } }); db.settings.areas = [{ name: 'Yard', kind: 'car', spaces: 2 }]; runAction(db, 'owner', setBookingOpen, ['car']); return db }
const boss = (db: DB) => db.staff.find(s => s.role === 'owner')!
const pass = (db: DB, now: number, extra = {}) => addPass(db, boss(db), { user: 'u1', plate: P, category: 'car', plan: 'm', design: 'tyre', paise: 199900, orderId: 'order_1', paymentId: 'pay_1', ...extra }, now)
const enter = (db: DB, category = 'car', plate = P) => runAction(db, 'ravi', createEntry, plate, category, 0).ticket

test('pass: nothing is sold until the Owner sets a price, and only the Owner can', () => {
  const db = seed(false)
  assert.throws(() => quotePass(db, 'u1', P, 'car', 'm', Date.now()), /not sold/)
  assert.deepEqual(siteInfo(db, Date.now()).passes, []); assert.deepEqual(siteInfo(db, Date.now()).booking, [])
  assert.throws(() => runAction(db, 'ravi', setPassPrices, { m: { car: 1 } }), /Only the Owner/)
  const sold = siteInfo(open(), Date.now())
  assert.deepEqual(sold.passes.map(p => [p.id, p.prices]), [['w', { car: 79900 }], ['m', { car: 199900 }]]); assert.deepEqual(sold.booking, ['car'])
  assert.deepEqual(siteInfo(open(), Date.now(), false).passes, [], 'no payment, no sale')
})

test('pass: covered time is free, time outside is charged, another vehicle type pays', () => {
  const db = open(), now = Date.now(), p = pass(db, now), t = enter(db)
  const free = billFor(db, t, now + 6 * HOUR)
  assert.equal(free.duePaise, 0); assert.equal(free.free?.pass, true); assert.match(free.lines.at(-1)!.label, /^Pass · 1 month/)
  t.entryAt = p.till + 1 - 10 * HOUR // leaves 3 hours after the pass ended
  const over = billFor(db, t, p.till + 1 + 3 * HOUR), three = billFor({ ...db, passes: [] }, { ...t, entryAt: now }, now + 3 * HOUR)
  assert.equal(over.duePaise, three.duePaise); assert.equal(over.lines.reduce((s, l) => s + l.paise, 0), over.duePaise)
  assert.ok(billFor(db, enter(db, 'truck', 'GA07AB9999'), now + 6 * HOUR).duePaise > 0)
  t.category = 'truck'; t.entryAt = now; assert.ok(billFor(db, t, now + 6 * HOUR).duePaise > 0, 'a car pass does not park a bus')
})

test('pass: exit with a pass saves a zero receipt that stays the same after the pass ends', () => {
  const db = open(), t = enter(db); pass(db, Date.now()); t.entryAt -= 5 * HOUR; db.passes![0].from -= DAY
  runAction(db, 'sunil', takeCash, t.id, t.rev, 0); runAction(db, 'sunil', recordExit, t.id)
  assert.equal(t.receipt!.totalPaise, 0); assert.equal(t.receipt!.free?.pass, true)
  db.passes = []; assert.equal(billNow(db, t, Date.now()).duePaise, 0)
})

test('pass: one order gives one pass, a renewal loses no day, another person cannot buy over it', () => {
  const db = open(), now = Date.now(), a = pass(db, now)
  assert.equal(pass(db, now).id, a.id); assert.equal(db.passes!.length, 1)
  assert.throws(() => quotePass(db, 'u2', P, 'car', 'm', now), /already has a pass/)
  assert.equal(quotePass(db, 'u1', P, 'car', 'm', now).paise, 199900)
  assert.equal(pass(db, now, { orderId: 'order_2' }).from, a.till + 1)
  assert.throws(() => quotePass(db, 'u1', P, 'car', 'm', now), /already bought/)
  assert.equal(myPlans(db, 'u1', now).passes.length, 2); assert.equal(myPlans(db, 'u2', now).passes.length, 0)
})

const book = (db: DB, at: number, now: number, extra = {}) => { const paise = quoteBooking(db, 'u1', P, 'car', at, 4, now).paise; return addBooking(db, boss(db), { user: 'u1', plate: P, category: 'car', at, hours: 4, paise, orderId: 'order_b', paymentId: 'pay_b', ...extra }, now) }

test('booking: the paid money moves to the ticket and only a longer stay is charged', () => {
  const db = open(), now = Date.now(), b = book(db, now + HOUR / 2, now), t = enter(db)
  assert.equal(b.status, 'used'); assert.equal(b.ticketId, t.id)
  assert.equal(billFor(db, t, now + 3 * HOUR).duePaise, 0)
  const long = billFor(db, t, t.entryAt + 6 * HOUR), rate = db.tariffs.at(-1)!.rates.car
  assert.equal(long.duePaise, 2 * rate.perHourPaise); assert.ok(long.lines.some(l => l.label === 'Paid in booking'))
  runAction(db, 'owner', cancelTicket, t.id, 'typed wrong')
  const again = enter(db)
  assert.equal(b.ticketId, again.id); assert.equal(db.payments.filter(p => p.providerPaymentId === 'pay_b').length, 1, 'the money is counted once')
  assert.equal(billFor(db, again, now + HOUR).duePaise, 0)
})

test('booking: full, past and double bookings are refused; cancelling frees the space and only before the start', () => {
  const db = open(), now = Date.now(), at = now + 2 * HOUR, b = book(db, at, now)
  assert.throws(() => quoteBooking(db, 'u2', 'GA01CD5555', 'car', at + HOUR, 2, now), /No space/)
  assert.ok(quoteBooking(db, 'u2', 'GA01CD5555', 'car', at + 4 * HOUR, 2, now).paise > 0)
  assert.throws(() => quoteBooking(db, 'u1', P, 'car', now - HOUR, 2, now), /passed/)
  assert.throws(() => quoteBooking(db, 'u1', P, 'bike', at, 2, now), /not open/)
  assert.equal(bookingFor(db, P, now), undefined, 'too early')
  assert.throws(() => cancelBooking(db, boss(db), 'u2', b.id, now), /already used or cancelled/)
  assert.throws(() => cancelBooking(db, boss(db), 'u1', b.id, at + 1), /has started/)
  assert.equal(cancelBooking(db, boss(db), 'u1', b.id, now).status, 'cancelled')
  assert.ok(quoteBooking(db, 'u2', 'GA01CD5555', 'car', at, 2, now).paise > 0)
})

test('booking: a car with a pass books without paying', () => {
  const db = open(), now = Date.now(); pass(db, now)
  assert.equal(quoteBooking(db, 'u1', P, 'car', now + 2 * HOUR, 4, now).paise, 0)
})

test('the gates never see who bought, the payment ids or the prices', () => {
  const db = open(), now = Date.now(); pass(db, now); book(db, now + 2 * HOUR, now)
  const text = JSON.stringify(gateView(db, now))
  for (const secret of ['u1', 'order_1', 'pay_1', 'pay_b', 'passPrices', 'bookingOpen']) assert.ok(!text.includes(`"${secret}"`), secret)
  assert.deepEqual(gateView(db, now).online, { pass: true, book: true }); assert.deepEqual(gateView(seed(false), now).online, { pass: false, book: false }, 'the slip names only what is sold')
  assert.equal(forGates(db, now).passes!.length, 1); assert.equal(forGates(db, now).bookings!.length, 1)
  runAction(db, 'owner', addFreeVehicle, P, 'Staff', null); assert.equal(billFor(db, { ...enter(db), entryAt: now }, now + 9 * HOUR).free?.pass, undefined)
})
