import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seed, createEntry, billFor, retireCheckout, settleLatePayment, settleOnlinePayment } from '../src/engine.ts'

function setup() {
  const db = seed(false)
  const ravi = db.staff.find(s => s.id === 'ravi')!, sunil = db.staff.find(s => s.id === 'sunil')!
  const { ticket } = createEntry(db, ravi, 'GA07LP1234', 'car', 0)
  ticket.entryAt -= 90 * 60_000
  const due = billFor(db, ticket, Date.now()).duePaise
  ticket.onlineCheckout = { orderId: 'order_Old1', amount: due, currency: 'INR', receipt: 'r', billedAt: Date.now(), totalPaise: due, byCustomer: true }
  return { db, sunil: { ...sunil, name: 'Razorpay' }, ticket, due }
}

test('customer pays the old phone window after the gate opened a QR: recorded, gate QR put aside', () => {
  const { db, sunil, ticket, due } = setup()
  retireCheckout(ticket) // gate tapped UPI QR
  ticket.onlineCheckout = { orderId: 'qr_Gate1', amount: due, currency: 'INR', receipt: 'r', billedAt: Date.now(), totalPaise: due }
  assert.equal(settleLatePayment(db, sunil, ticket, 'order_Old1', 'pay_Late1', due), 'recorded')
  assert.equal(billFor(db, ticket, Date.now()).duePaise, 0)
  assert.equal(ticket.onlineCheckout, undefined)
  assert.ok(ticket.oldCheckouts!.some(o => o.orderId === 'qr_Gate1'))
  // Same payment again (webhook + phone): nothing changes.
  assert.equal(settleLatePayment(db, sunil, ticket, 'order_Old1', 'pay_Late1', due), 'already')
  // The gate QR paid too, at the same moment: a second payment, flagged for refund, not counted.
  assert.equal(settleLatePayment(db, sunil, ticket, 'qr_Gate1', 'pay_Gate1', due), 'refund')
  assert.equal(db.payments.filter(p => p.ticketId === ticket.id).length, 1)
  assert.match(db.offlineIssues!.at(-1)!.text, /paid twice/)
})

test('customer pays the old phone window after the gate QR was already paid: refund flagged', () => {
  const { db, sunil, ticket, due } = setup()
  retireCheckout(ticket)
  ticket.onlineCheckout = { orderId: 'qr_Gate2', amount: due, currency: 'INR', receipt: 'r', billedAt: Date.now(), totalPaise: due }
  settleOnlinePayment(db, sunil, ticket, 'qr_Gate2', 'pay_Gate2')
  assert.equal(ticket.status, 'paid')
  assert.equal(settleLatePayment(db, sunil, ticket, 'order_Old1', 'pay_Late2', due), 'refund')
  assert.equal(db.payments.filter(p => p.ticketId === ticket.id).length, 1)
  assert.equal(settleLatePayment(db, sunil, ticket, 'order_Old1', 'pay_Late2', due), 'already')
})

test('a payment for another order or amount is refused', () => {
  const { db, sunil, ticket, due } = setup()
  retireCheckout(ticket)
  assert.throws(() => settleLatePayment(db, sunil, ticket, 'order_Other', 'pay_X', due))
  assert.throws(() => settleLatePayment(db, sunil, ticket, 'order_Old1', 'pay_X', due + 100))
})
