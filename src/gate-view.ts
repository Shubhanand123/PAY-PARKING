import type { DB, Ticket } from './engine'
import { forGates, onlineAt } from './passes.ts'

/** How far back a gate sees finished tickets: covers "today" in India plus the hours around midnight. */
export const GATE_WINDOW_MS = 36 * 3600_000

/**
 * The records a gate POS needs, and nothing more: every car still parked (inside or paid), tickets that
 * started, ended or were cancelled in the last 36 hours, and their payments. The activity log and the
 * Owner's checklists stay with the Owner. The server's own copy is never changed.
 */
export function gateView(db: DB, now: number): DB {
  const since = now - GATE_WINDOW_MS
  const recent = (t: Ticket) => t.status === 'inside' || t.status === 'paid'
    || [t.entryAt, t.exitAt, t.cancelledAt, t.billedAt].some(at => typeof at === 'number' && at >= since)
  const tickets = db.tickets.filter(recent)
  const kept = new Set(tickets.map(t => t.id))
  const { offlineIssues: _issues, passPrices: _p, bookingOpen: _s, passSeq: _n, ...rest } = db
  return {
    ...rest,
    ...forGates(db, now),
    online: onlineAt(db),
    tickets,
    payments: db.payments.filter(p => kept.has(p.ticketId) || p.at >= since),
    audit: [],
    staff: db.staff.map(({ id, name, role, gate }) => ({ id, name, role, gate })),
  }
}
