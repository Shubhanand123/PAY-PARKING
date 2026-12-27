// Passes and bookings (owner, 27 Dec 2026). Sold on the customer website, used at the gate by vehicle number.
// Pure rules: the server, the gates and the test copy of the website all use this file.
//
//  * The vehicle number is the pass. A slip is still printed. Time inside the pass costs nothing; time before it
//    starts or after it ends is charged at the normal rate.
//  * A pass is for one vehicle type. Entered at the gate as another type, it does not count (a bike pass cannot park a bus).
//  * Nothing is sold until the Owner has set its price (passes) or opened booking for the type. How many can be booked: src/spaces.ts.
//  * A booking is paid ahead. When that vehicle comes in, the money moves to its ticket as "paid in booking";
//    only a longer stay is charged at the exit. Cancelled before its start time: the full amount goes back.
import { activeTariff, charge, istDay, isSupportedPlateFormat, log, prettyPlate, Refused, rupees, uid, type DB, type Staff, type Ticket } from './engine.ts'
import { passNumber } from './numbers.ts'
import { BLIND_HOURS, kindOf, leftToBook, spacesFor, type PosState } from './spaces.ts'

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR
export const PLANS = [{ id: 'w', name: '1 week', days: 7 }, { id: 'm', name: '1 month', days: 30 }, { id: 'q', name: '3 months', days: 90 }, { id: 'y', name: '1 year', days: 365 }] as const
/** plan id -> vehicle type id -> price in paise. Missing or 0: not sold. */
export type PassPrices = Record<string, Record<string, number>>
export type Pass = { id: string; no: string; user: string; plate: string; category: string; plan: string; name: string; days: number; from: number; till: number; design: string; paise: number; orderId: string; paymentId: string; at: number }
export type Booking = { id: string; user: string; plate: string; category: string; at: number; hours: number; paise: number; orderId: string; paymentId: string; made: number; status: 'booked' | 'used' | 'cancelled'; ticketId?: string }

/** A vehicle may come this long before its booked time. */
export const EARLY_MIN = 60
export const BOOK_DAYS = 7

export const passesOf = (db: DB, plate: string) => (db.passes ?? []).filter(p => p.plate === plate)
export const activePass = (db: DB, plate: string, now: number) => passesOf(db, plate).find(p => p.from <= now && p.till >= now)

/** Whole minutes of a stay that no pass of this vehicle and type covers, and the pass that covers the rest. */
export function outsidePass(db: DB, t: Pick<Ticket, 'plate' | 'category'>, start: number, end: number) {
  let free = 0, pass: Pass | undefined
  for (const p of passesOf(db, t.plate)) {
    if (p.category !== t.category) continue
    const ms = Math.min(end, p.till + 1) - Math.max(start, p.from)
    if (ms > 0) { free += ms; pass = p }
  }
  return pass && { pass, minutes: Math.max(0, Math.floor((end - start - free) / MIN)) }
}

// ---------- the Owner ----------
const owner = (s: Staff) => { if (s.role !== 'owner') throw new Refused('Only the Owner can change passes and bookings.') }
export const setPassPrices = (db: DB, s: Staff, prices: PassPrices) => {
  owner(s); db.passPrices = prices
  const list = PLANS.flatMap(p => db.categories.filter(c => prices[p.id]?.[c.id]).map(c => `${c.name} ${p.name} ${rupees(prices[p.id][c.id])}`))
  log(db, s, 'settings', list.length ? `Pass prices: ${list.join(', ')}` : 'Pass sales are off')
}
/** Vehicle types that can be booked. Empty: bookings are off. */
export const setBookingOpen = (db: DB, s: Staff, types: string[]) => {
  owner(s)
  const list = db.categories.filter(c => types.includes(c.id)), none = list.find(c => !spacesFor(db, kindOf(db, c.id)))
  if (none) throw new Refused(`Write the number of spaces for ${none.name} in Settings, Floors and yards, first.`)
  db.bookingOpen = list.map(c => c.id)
  log(db, s, 'settings', list.length ? `Booking is open for ${list.map(c => c.name).join(', ')}` : 'Bookings are off')
}

// ---------- the customer ----------
const midnight = (t: number) => Date.parse(istDay(t) + 'T00:00:00+05:30')
const kind = (db: DB, id: string) => db.categories.find(c => c.id === id)?.name ?? id

export function quotePass(db: DB, user: string, plate: string, category: string, plan: string, now: number) {
  const p = PLANS.find(x => x.id === plan), paise = p && db.passPrices?.[p.id]?.[category]
  if (!p || !paise) throw new Refused('This pass is not sold for this vehicle type.')
  if (!isSupportedPlateFormat(plate)) throw new Refused('Check the vehicle number.')
  const now1 = passesOf(db, plate).filter(x => x.till >= now)
  if (now1.some(x => x.user !== user)) throw new Refused('This vehicle already has a pass.')
  if (now1.some(x => x.from > now)) throw new Refused('The next pass for this vehicle is already bought.')
  return { ...p, paise, ...span(db, plate, p.days, now) }
}
/** A renewal starts when the pass before it ends, so no day is lost. */
function span(db: DB, plate: string, days: number, now: number) {
  const from = Math.max(midnight(now), ...passesOf(db, plate).filter(x => x.till >= now).map(x => x.till + 1))
  return { from, till: from + days * DAY - 1 }
}
/** The money is there, so the pass is always given, whatever changed since the quote. The same order never gives two. */
export function addPass(db: DB, s: Staff, o: { user: string; plate: string; category: string; plan: string; design: string; paise: number; orderId: string; paymentId: string }, now: number): Pass {
  const old = db.passes?.find(p => p.orderId === o.orderId)
  if (old) return old
  const p = PLANS.find(x => x.id === o.plan)!, n = db.passSeq = (db.passSeq ?? 0) + 1
  const pass: Pass = { ...o, id: uid(), no: passNumber(now, n, db.settings.siteCode), name: p.name, days: p.days, ...span(db, o.plate, p.days, now), at: now }
  db.passes = [...db.passes ?? [], pass]
  log(db, s, 'pass', `Pass ${pass.no} · ${prettyPlate(o.plate)} · ${kind(db, o.category)}, ${p.name} · ${rupees(o.paise)} paid online`)
  return pass
}

export function quoteBooking(db: DB, user: string, plate: string, category: string, at: number, hours: number, now: number, pos: PosState = 'ok') {
  const rate = activeTariff(db, now).rates[category]
  if (!db.bookingOpen?.includes(category) || !rate) throw new Refused('Booking is not open for this vehicle type.')
  if (!isSupportedPlateFormat(plate)) throw new Refused('Check the vehicle number.')
  if (at < now) throw new Refused('This time has passed. Choose a later one.')
  if (at > midnight(now) + (BOOK_DAYS + 1) * DAY || !Number.isInteger(hours) || hours < 1 || hours > 24) throw new Refused(`Book up to ${BOOK_DAYS} days ahead, for 1 to 24 hours.`)
  if ((db.bookings ?? []).some(b => b.plate === plate && b.status === 'booked' && b.at + b.hours * HOUR > now && istDay(b.at) === istDay(at))) throw new Refused('This vehicle already has a booking that day.')
  if ((db.bookings ?? []).filter(b => b.user === user && b.status === 'booked' && b.at + b.hours * HOUR > now).length >= 5) throw new Refused('You already have 5 bookings.')
  const end = at + hours * HOUR
  const { left, why } = leftToBook(db, category, at, hours, now, pos)
  if (!left) throw new Refused(why === 'blind' ? `The gate is not connected now. Choose a time more than ${BLIND_HOURS} hours from now.` : 'No space is left at this time. Choose another time.')
  const o = outsidePass(db, { plate, category }, at, end)
  return { paise: o && o.minutes === 0 ? 0 : charge(hours * 60, rate, 0).total }
}
export function addBooking(db: DB, s: Staff, o: { user: string; plate: string; category: string; at: number; hours: number; paise: number; orderId: string; paymentId: string }, now: number): Booking {
  const old = o.orderId ? db.bookings?.find(b => b.orderId === o.orderId) : undefined
  if (old) return old
  const b: Booking = { ...o, id: uid(), made: now, status: 'booked' }
  db.bookings = [...(db.bookings ?? []).filter(x => x.at > now - 90 * DAY), b]
  log(db, s, 'booking', `Booked · ${prettyPlate(o.plate)} · ${kind(db, o.category)}, ${new Date(o.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}, ${o.hours} h · ${o.paise ? rupees(o.paise) + ' paid online' : 'covered by pass'}`)
  return b
}
/** Before the start time only. The caller sends the money back. */
export function cancelBooking(db: DB, s: Staff, user: string, id: string, now: number): Booking {
  const b = db.bookings?.find(x => x.id === id && x.user === user)
  if (!b || b.status !== 'booked') throw new Refused('This booking is already used or cancelled.')
  if (now >= b.at) throw new Refused('This booking has started, so it cannot be cancelled.')
  b.status = 'cancelled'
  log(db, s, 'booking', `Booking cancelled · ${prettyPlate(b.plate)}${b.paise ? ` · ${rupees(b.paise)} goes back` : ''}`)
  return b
}

// ---------- the gate ----------
export const bookingFor = (db: DB, plate: string, now: number, category?: string) => (db.bookings ?? []).find(b => b.plate === plate && b.status === 'booked' && (!category || b.category === category) && now >= b.at - EARLY_MIN * MIN && now < b.at + b.hours * HOUR)

/** What the gates get: only passes and bookings they can still meet, with no customer or payment details. */
/** What the website offers at this site, for the line about it on the slip. */
export const onlineAt = (db: DB) => db.online ?? { pass: !db.settings.hidden && Object.values(db.passPrices ?? {}).some(p => Object.values(p).some(Boolean)), book: !db.settings.hidden && Boolean(db.bookingOpen?.length) }

export function forGates(db: DB, now: number): Pick<DB, 'passes' | 'bookings'> {
  const bare = <T extends { user: string; orderId: string; paymentId: string }>(x: T): T => ({ ...x, user: '', orderId: '', paymentId: '' })
  return { passes: (db.passes ?? []).filter(p => p.till > now - 31 * DAY).map(bare), bookings: (db.bookings ?? []).filter(b => b.at + b.hours * HOUR > now - DAY).map(bare) }
}
