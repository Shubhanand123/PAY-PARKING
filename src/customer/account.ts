// What a signed-in customer may see: their vehicles, the receipts of those vehicles and their complaints.
// Pure rules, no screens and no network: the server and the test copy of the website both use this file.
//
// Owner's flow (26 Dec 2026):
//  * Scanning a slip opens its receipt. When signed in, that receipt is saved.
//  * The first time a number is scanned we ask once "Is this your car?". Yes: its visits are saved by themselves.
//    No: only the scanned receipt is kept, and we do not ask again.
//  * A number can also be typed. Changed by the owner on 27 Dec 2026: a typed number opens the FINISHED visits of that
//    vehicle at every site (before that it opened nothing). A visit still going on opens only with its slip: its token
//    is the slip's QR, so showing it to anyone who can read a number plate would give them the exit slip of that car.
import { billNow, isSupportedPlateFormat, normPlate, type DB, type Ticket } from '../engine.ts'
import { PLANS } from '../passes.ts'
import { siteOf, spacesOf } from '../sites.ts'
import { leftToBook, spacesFor, kindOf, type PosState } from '../spaces.ts'
import { customerComplaints, type CustomerComplaint } from '../complaints.ts'

export type CarState = 'typed' | 'mine' | 'not_mine'
/** since: a visit still going on shows only when it began from this moment on (state "mine" only). */
export type Car = { plate: string; category: string; state: CarState; since: number }
export type Saved = { token: string; at: number }
export type Rows = { cars: Car[]; saved: Saved[] }

export type Receipt = { token: string; id: string; site: string; plate: string; category: string; entryAt: number; exitAt?: number; status: Ticket['status']; paise: number }
export type AccountView = { cars: Car[]; receipts: Receipt[]; complaints: (CustomerComplaint & { token: string })[] }

export const MAX_CARS = 10

export class Problem extends Error {}

export const newRows = (): Rows => ({ cars: [], saved: [] })

/** A slip was scanned: keep its receipt. `ask` stays true until the person has answered for this number. */
export function saveSlip(rows: Rows, t: Ticket, now: number): { rows: Rows; ask: boolean } {
  const saved = rows.saved.some(s => s.token === t.token) ? rows.saved : [{ token: t.token, at: now }, ...rows.saved]
  const known = rows.cars.find(c => c.plate === t.plate)
  return { rows: { ...rows, saved }, ask: !known || (known.state === 'typed' && t.status === 'inside') }
}

const put = (rows: Rows, car: Car): Rows => {
  if (!rows.cars.some(c => c.plate === car.plate) && rows.cars.filter(c => c.state !== 'not_mine').length >= MAX_CARS) throw new Problem(`You can keep ${MAX_CARS} vehicles. Remove one first.`)
  return { ...rows, cars: [...rows.cars.filter(c => c.plate !== car.plate), car] }
}

/** The answer to "Is this your car?". Only a slip of a visit still going on proves the car is with them ("mine");
 *  the link of a finished visit can come from the list of a typed number, so it counts as typing the number. */
export function answerCar(rows: Rows, t: Ticket, mine: boolean): Rows {
  const old = rows.cars.find(c => c.plate === t.plate)
  if (mine && (old?.state === 'mine' || (old?.state === 'typed' && t.status !== 'inside'))) return rows
  return put(rows, { plate: t.plate, category: t.category, state: !mine ? 'not_mine' : t.status === 'inside' ? 'mine' : 'typed', since: t.entryAt })
}

export function typeCar(rows: Rows, input: string, category: string, now: number): Rows {
  const plate = normPlate(input)
  if (!isSupportedPlateFormat(plate)) throw new Problem('Check the number. It looks like GA 07 AB 1234.')
  const old = rows.cars.find(c => c.plate === plate)
  if (old && old.state !== 'not_mine') throw new Problem('This car is already added.')
  return put(rows, { plate, category, state: 'typed', since: now })
}

export const removeCar = (rows: Rows, plate: string): Rows => ({ ...rows, cars: rows.cars.filter(c => c.plate !== plate) })

/** May this person see this ticket? A slip they scanned, a finished visit of a vehicle they added, or a visit going on of a car that is "mine". */
export const canSee = (rows: Rows, t: Ticket) => rows.saved.some(s => s.token === t.token)
  || rows.cars.some(c => c.plate === t.plate && (c.state === 'mine' ? t.status !== 'inside' || t.entryAt >= c.since : c.state === 'typed' && t.status !== 'inside'))

/** `old`: tickets no longer in the live records (permanent history). The live copy of a ticket always wins. */
export function accountView(db: DB, rows: Rows, now: number, old: Ticket[] = []): AccountView {
  const byToken = new Map([...old, ...db.tickets].filter(t => canSee(rows, t)).map(t => [t.token, t]))
  const tickets = [...byToken.values()].sort((a, b) => b.entryAt - a.entryAt).slice(0, 100)
  return {
    cars: rows.cars.filter(c => c.state !== 'not_mine'),
    receipts: tickets.map(t => ({
      token: t.token, id: t.id, site: t.site, plate: t.plate, category: t.category, entryAt: t.entryAt, status: t.status,
      ...(t.exitAt ? { exitAt: t.exitAt } : {}), paise: t.status === 'inside' && db.tariffs.some(x => x.id === t.tariffId) ? billNow(db, t, now).duePaise : t.totalPaise ?? 0,
    })),
    // Complaints are personal: only with the slip, or for a car that is "mine". Never for a number that was just typed.
    complaints: tickets.filter(t => rows.saved.some(s => s.token === t.token) || rows.cars.some(c => c.state === 'mine' && c.plate === t.plate && t.entryAt >= c.since)).flatMap(t => customerComplaints(db, t).map(c => ({ ...c, token: t.token }))).sort((a, b) => b.at - a.at),
  }
}

/** The same for several sites: every receipt and complaint of this person, wherever the car was parked. */
export function accountViews(dbs: DB[], rows: Rows, now: number, old: Ticket[] = []): AccountView {
  const live = new Set(dbs.flatMap(db => db.tickets.map(t => t.token)))
  const all = dbs.map((db, i) => accountView(db, rows, now, i ? [] : old.filter(t => !live.has(t.token))))
  return { cars: all[0].cars, receipts: all.flatMap(v => v.receipts).sort((a, b) => b.entryAt - a.entryAt).slice(0, 100), complaints: all.flatMap(v => v.complaints).sort((a, b) => b.at - a.at) }
}

/** What anybody may see without a slip: the name, how to reach the office, and today's rates. */
export type SiteInfo = {
  code: string; mapUrl: string; carSpaces: number; busSpaces: number
  siteName: string; address: string; phone: string; operator: string; gstin: string; graceMin: number
  rates: { id: string; name: string; firstHours: number; firstPaise: number; perHourPaise: number; capPaise: number }[]
  /** Passes on sale: price in paise by vehicle type. Empty until the Owner sets prices. */
  passes: { id: string; name: string; days: number; prices: Record<string, number> }[]
  /** Vehicle types that can be booked. Empty until the Owner opens booking. */
  booking: string[]
  /** Vehicle type -> spaces that can be booked for now, counted live. */
  left: Record<string, number>
}
/** The first site, with all sites open to customers (the first one included). */
export type SitesInfo = SiteInfo & { sites: SiteInfo[] }
export function sitesInfo(dbs: DB[], now: number, canPay = true, pos: PosState[] = []): SitesInfo {
  const [home, ...rest] = dbs.map((db, i) => siteInfo(db, now, canPay, pos[i]))
  return { ...home, sites: [home, ...rest.filter((_, i) => !dbs[i + 1].settings.hidden)] }
}
export function siteInfo(db: DB, now: number, canPay = true, pos: PosState = 'ok'): SiteInfo {
  const { siteName, address, operator, gstin } = db.settings
  const phone = '' // owner, 27 Dec 2026: no gate number on the website yet. When there is one, return db.settings.phone here.
  const tariff = [...db.tariffs].filter(t => t.createdAt <= now).sort((a, b) => b.version - a.version)[0] ?? db.tariffs[0]
  const booking = canPay ? db.categories.filter(c => c.active && tariff.rates[c.id] && db.bookingOpen?.includes(c.id) && spacesFor(db, kindOf(db, c.id))).map(c => c.id) : []
  return { code: siteOf(db.settings), mapUrl: db.settings.mapUrl ?? '', carSpaces: spacesOf(db.settings.areas, 'car') || db.settings.capacity, busSpaces: spacesOf(db.settings.areas, 'bus'),
    siteName, address, phone, operator, gstin: gstin ?? '', graceMin: tariff.graceMin,
    rates: db.categories.filter(c => c.active && tariff.rates[c.id]).map(c => ({ id: c.id, name: c.name, ...tariff.rates[c.id] })),
    passes: canPay ? PLANS.map(p => ({ ...p, prices: Object.fromEntries(db.categories.filter(c => c.active && db.passPrices?.[p.id]?.[c.id]).map(c => [c.id, db.passPrices![p.id][c.id]])) })).filter(p => Object.keys(p.prices).length) : [],
    booking, left: Object.fromEntries(booking.map(id => [id, leftToBook(db, id, now, 4, now, pos).left])) }
}

/** This person's bookings still to come and passes still running. */
export type MyBooking = { id: string; site: string; plate: string; at: number; hours: number; paise: number }
export type MyPass = { id: string; site: string; no: string; plate: string; category: string; name: string; days: number; from: number; till: number; design: string }
export const myPlans = (db: DB, user: string, now: number): { bookings: MyBooking[]; passes: MyPass[] } => ({
  bookings: (db.bookings ?? []).filter(b => b.user === user && b.status === 'booked' && b.at + b.hours * 3600_000 > now).sort((a, b) => a.at - b.at).map(({ id, plate, at, hours, paise }) => ({ id, site: db.settings.siteName, plate, at, hours, paise })),
  passes: (db.passes ?? []).filter(p => p.user === user && p.till >= now).sort((a, b) => a.from - b.from).map(({ id, no, plate, category, name, days, from, till, design }) => ({ id, site: db.settings.siteName, no, plate, category, name, days, from, till, design })),
})
export function allPlans(dbs: DB[], user: string, now: number): ReturnType<typeof myPlans> {
  const all = dbs.map(db => myPlans(db, user, now))
  return { bookings: all.flatMap(p => p.bookings).sort((a, b) => a.at - b.at), passes: all.flatMap(p => p.passes).sort((a, b) => a.from - b.from) }
}
