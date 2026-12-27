// How many spaces may be booked on the website (owner, 27 Dec 2026): half of the free ones, counted live.
//
//   free spaces  = spaces of the site - vehicles inside now
//   online       = half of the free spaces. The other half is for vehicles without a booking, and covers what we
//                  cannot see yet, such as entries made on a POS that has no internet.
//   left to book = online - bookings for that time whose vehicle has not come in yet
//
//  * Every entry, exit, booking and cancellation changes the answer at once.
//  * A time more than 12 hours away: who is inside now says little about it, so it is half of ALL spaces, less its bookings.
//  * A POS that worked today is silent for 10 minutes: only a quarter of the free spaces, until it is back.
//  * No POS has reported for an hour: nobody can count, so times in the next 3 hours cannot be booked.
import type { Area, DB } from './engine.ts'

const MIN = 60_000, HOUR = 60 * MIN
export type SpaceKind = Area['kind']
export type PosState = 'ok' | 'some' | 'none'
export const LIVE_HOURS = 12, BLIND_HOURS = 3

const nameOf = (db: DB, category: string) => db.categories.find(c => c.id === category)?.name ?? ''
/** The "Bus" type has the id "truck" in the live records, so the name decides. A minibus parks in a car space. */
export function kindOf(db: DB, category: string): SpaceKind {
  const name = nameOf(db, category)
  return /bus/i.test(name) && !/mini/i.test(name) ? 'bus' : category === 'bike' || /two.?wheel|bike|scooter/i.test(name) ? 'bike' : 'car'
}
export const spacesFor = (db: DB, kind: SpaceKind) => (db.settings.areas ?? []).filter(a => a.kind === kind).reduce((n, a) => n + a.spaces, 0)
export const insideNow = (db: DB, kind: SpaceKind) => db.tickets.filter(t => (t.status === 'inside' || t.status === 'paid') && kindOf(db, t.category) === kind).length

/** When each POS of a site last spoke to the server. One not seen for 12 hours is switched off or a spare: left out. */
export function posState(seen: number[], now: number): PosState {
  const silent = seen.map(t => now - t).filter(ms => ms < 12 * HOUR)
  if (!silent.length || silent.every(ms => ms > HOUR)) return 'none'
  return silent.some(ms => ms > 10 * MIN) ? 'some' : 'ok'
}

/** Spaces of this kind that bookings need between `at` and `end`, at their busiest moment. */
function held(db: DB, kind: SpaceKind, at: number, end: number, live: boolean) {
  // Live: a booked vehicle that has come in is already counted as inside.
  const all = (db.bookings ?? []).filter(b => (b.status === 'booked' || (!live && b.status === 'used')) && b.at < end && b.at + b.hours * HOUR > at && kindOf(db, b.category) === kind)
  return Math.max(0, ...[at, ...all.map(b => b.at)].filter(t => t >= at).map(t => all.filter(b => b.at <= t && b.at + b.hours * HOUR > t).length))
}
export type Left = { left: number; why?: 'full' | 'blind' }
export function leftToBook(db: DB, category: string, at: number, hours: number, now: number, pos: PosState): Left {
  const kind = kindOf(db, category), live = at - now < LIVE_HOURS * HOUR
  if (pos === 'none' && at - now < BLIND_HOURS * HOUR) return { left: 0, why: 'blind' }
  const free = Math.max(0, spacesFor(db, kind) - (live ? insideNow(db, kind) : 0))
  const left = Math.max(0, Math.floor(free / (live && pos !== 'ok' ? 4 : 2)) - held(db, kind, at, at + hours * HOUR, live))
  return left ? { left } : { left, why: 'full' }
}

/** For the entry gate: free spaces now, and how many of them are for bookings that start within the next hours. */
export function gateSpaces(db: DB, category: string, now: number) {
  const kind = kindOf(db, category), total = spacesFor(db, kind)
  return total ? { kind, free: Math.max(0, total - insideNow(db, kind)), booked: held(db, kind, now, now + 2 * HOUR, true) } : undefined
}
