import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEntry, recordExit, runAction, seed, takeCash, billFor } from '../src/engine.ts'
import { gateView, GATE_WINDOW_MS } from '../src/gate-view.ts'

test('gate view: cars still parked and recent tickets only, no activity log or Owner checklists', () => {
  const db = seed(false)
  const now = Date.now()
  const old = runAction(db, 'ravi', createEntry, 'GA07AB1111', 'car', 0).ticket
  const parkedLong = runAction(db, 'ravi', createEntry, 'GA07AB2222', 'car', 0).ticket
  const recent = runAction(db, 'ravi', createEntry, 'GA07AB3333', 'car', 0).ticket
  // An old visit, paid and gone 3 days ago.
  old.entryAt = now - 3 * 86400_000
  runAction(db, 'sunil', takeCash, old.id, old.rev, billFor(db, old, now).duePaise)
  runAction(db, 'sunil', recordExit, old.id)
  old.exitAt = old.entryAt + 3600_000; old.billedAt = old.exitAt
  const oldPay = db.payments.find(p => p.ticketId === old.id)!
  oldPay.at = old.exitAt
  // A car that came in 3 days ago and is still parked.
  parkedLong.entryAt = now - 3 * 86400_000
  db.offlineIssues = [{ at: now, opId: 'x', ticketId: recent.id, text: 'check' }]

  const view = gateView(db, now)
  const ids = view.tickets.map(t => t.id)
  assert.ok(!ids.includes(old.id), 'old finished ticket left out')
  assert.ok(ids.includes(parkedLong.id), 'a car still parked is always kept, however old')
  assert.ok(ids.includes(recent.id), 'today\'s ticket kept')
  assert.ok(view.tickets.every(t => t.token), 'kept tickets keep their slip QR token (slips and receipts print it)')
  assert.ok(!view.payments.some(p => p.ticketId === old.id), 'old payments left out')
  assert.deepEqual(view.audit, [], 'activity log stays with the Owner')
  assert.equal(view.offlineIssues, undefined, 'Owner checklist stays with the Owner')
  assert.equal(view.seq, db.seq, 'ticket numbering unchanged')
  assert.deepEqual(view.settings, db.settings)
  assert.equal(db.tickets.length, 3, 'the server copy is not changed')
  assert.ok(db.audit.length > 0)
})

test('gate view: a ticket finished just inside the window is kept, just outside is dropped', () => {
  const db = seed(false)
  const now = Date.now()
  const a = runAction(db, 'ravi', createEntry, 'GA07AB4444', 'car', 0).ticket
  const b = runAction(db, 'ravi', createEntry, 'GA07AB5555', 'car', 0).ticket
  for (const [t, at] of [[a, now - GATE_WINDOW_MS + 60_000], [b, now - GATE_WINDOW_MS - 60_000]] as const) {
    t.status = 'exited'; t.entryAt = at - 3600_000; t.exitAt = at; t.billedAt = at
  }
  const ids = gateView(db, now).tickets.map(t => t.id)
  assert.ok(ids.includes(a.id))
  assert.ok(!ids.includes(b.id))
})
