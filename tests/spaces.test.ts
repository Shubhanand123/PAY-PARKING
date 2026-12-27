import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEntry, runAction, seed, type DB } from '../src/engine.ts'
import { addBooking, quoteBooking, setBookingOpen } from '../src/passes.ts'
import { gateSpaces, kindOf, leftToBook, posState } from '../src/spaces.ts'
import { sitesInfo } from '../src/customer/account.ts'

const MIN = 60_000, HOUR = 60 * MIN
const yard = (spaces: number, inside = 0) => {
  const db = seed(false); db.settings.areas = [{ name: 'Yard', kind: 'car', spaces }]; db.bookingOpen = ['car']
  for (let i = 0; i < inside; i++) runAction(db, 'ravi', createEntry, 'GA07AB' + (1000 + i), 'car', 0)
  return db
}
const book = (db: DB, at: number, n = 1, hours = 4) => { for (let i = 0; i < n; i++) addBooking(db, db.staff.find(s => s.role === 'owner')!, { user: 'u' + i, plate: 'GA09CD' + (1000 + db.bookings!.length), category: 'car', at, hours, paise: 4000, orderId: '', paymentId: '' }, Date.now()) }
const left = (db: DB, at: number, pos: 'ok' | 'some' | 'none' = 'ok', hours = 4) => leftToBook(db, 'car', at, hours, Date.now(), pos)

test("the owner's rule: half of the free spaces, less the bookings not in yet", () => {
  const now = Date.now(), db = yard(462, 300); db.bookings = []
  assert.equal(left(db, now).left, 81); book(db, now + HOUR, 20); assert.equal(left(db, now + HOUR).left, 61)
  assert.equal(left(db, now + 6 * HOUR).left, 81, 'bookings at another time do not count')
})
test('every entry and exit changes the number, and a full yard closes booking', () => {
  const now = Date.now(), db = yard(10, 4); db.bookings = []; assert.equal(left(db, now).left, 3)
  runAction(db, 'ravi', createEntry, 'GA01AA0001', 'car', 0); runAction(db, 'ravi', createEntry, 'GA01AA0002', 'car', 0); assert.equal(left(db, now).left, 2)
  const t = db.tickets.find(x => x.plate === 'GA01AA0001')!; t.status = 'exited'; assert.equal(left(db, now).left, 2); db.tickets.find(x => x.plate === 'GA01AA0002')!.status = 'exited'; assert.equal(left(db, now).left, 3)
  const full = yard(4, 6); full.bookings = []; assert.deepEqual(left(full, now), { left: 0, why: 'full' })
  assert.throws(() => quoteBooking(full, 'u1', 'GA05XX0001', 'car', now + HOUR, 4, now), /No space is left/)
})
test('a booked car that comes in is counted once', () => {
  const now = Date.now(), db = yard(20); db.bookings = []; book(db, now + 10 * MIN, 1); assert.equal(left(db, now + 10 * MIN).left, 9)
  const plate = db.bookings![0].plate; runAction(db, 'ravi', createEntry, plate, 'car', 0)
  assert.equal(db.bookings![0].status, 'used'); assert.equal(left(db, now + 10 * MIN).left, 9)
})
test('another day does not look at who is inside now, only at its bookings', () => {
  const now = Date.now(), db = yard(100, 90); db.bookings = []; assert.equal(left(db, now + 24 * HOUR).left, 50)
  book(db, now + 24 * HOUR, 7); assert.equal(left(db, now + 24 * HOUR).left, 43); assert.equal(left(db, now + 24 * HOUR, 'none').left, 43)
})
test('POS offline: a quarter when one is silent, and no near booking when all are', () => {
  const now = Date.now(), db = yard(100, 20); db.bookings = []
  assert.equal(left(db, now, 'some').left, 20); assert.deepEqual(left(db, now + HOUR, 'none'), { left: 0, why: 'blind' }); assert.equal(left(db, now + 4 * HOUR, 'none').left, 20)
  assert.throws(() => quoteBooking(db, 'u1', 'GA05XX0001', 'car', now + HOUR, 4, now, 'none'), /more than 3 hours/)
  assert.equal(posState([now, now - 2 * MIN], now), 'ok'); assert.equal(posState([now, now - 20 * MIN], now), 'some'); assert.equal(posState([now, now - 20 * HOUR], now), 'ok', 'a spare POS that is off')
  assert.equal(posState([now - 2 * HOUR], now), 'none'); assert.equal(posState([], now), 'none'); assert.equal(posState([now - 20 * MIN], now), 'some')
})
test('bikes, buses and cars do not take each other\'s spaces, and a type without spaces cannot be opened', () => {
  const db = yard(10); assert.equal(kindOf(db, 'bike'), 'bike'); assert.equal(kindOf(db, 'car'), 'car')
  runAction(db, 'ravi', createEntry, 'GA01AA0001', 'bike', 0); assert.equal(left(db, Date.now()).left, 5)
  assert.throws(() => runAction(db, 'owner', setBookingOpen, ['bike']), /number of spaces/); assert.throws(() => runAction(db, 'ravi', setBookingOpen, ['car']))
  assert.equal(sitesInfo([db], Date.now()).left.car, 5); assert.deepEqual(sitesInfo([db], Date.now(), false).booking, [])
})
test('the gate is told how many free spaces are for bookings', () => {
  const now = Date.now(), db = yard(10, 8); db.bookings = []; book(db, now + HOUR, 2); book(db, now + 9 * HOUR, 2)
  assert.deepEqual(gateSpaces(db, 'car', now), { kind: 'car', free: 2, booked: 2 }); assert.equal(gateSpaces(db, 'bike', now), undefined)
})
