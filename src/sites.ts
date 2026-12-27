// Several parking sites (owner, 27 Dec 2026): Calangute, MLCP and more to come. Each site has its own records:
// rates, tickets, gates, passes and booking spaces. One Owner and one customer account see all of them.
// The first site is GA1; its code is not written into older records, so "no code" always means GA1.
import { istDay, log, Refused, seed, type Area, type DB, type Staff } from './engine.ts'

export const HOME = 'GA1'
/** GA1 to GA9: the digit also keeps receipt, complaint and pass numbers of different sites apart. */
export const SITE_RE = /^GA[1-9]$/
export const siteOf = (x: { siteCode?: string }) => x.siteCode ?? HOME

export const badAreas = (v: unknown) => !Array.isArray(v) || v.length > 20 || v.some(a => !a || typeof a !== 'object' || Object.keys(a).length !== 3
  || typeof a.name !== 'string' || !a.name.trim() || a.name.length > 60 || (a.kind !== 'car' && a.kind !== 'bus') || !Number.isInteger(a.spaces) || a.spaces < 0 || a.spaces > 5000)
/** Only a link to a map, so a wrong paste cannot send customers to another website. */
export const goodMap = (v: unknown) => typeof v === 'string' && v.length <= 400 && /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|(www\.|maps\.)?google\.(com|co\.in)\/maps|maps\.google\.com)([/?]|$)/.test(v)
export const spacesOf = (areas: Area[] | undefined, kind: Area['kind']) => (areas ?? []).filter(a => a.kind === kind).reduce((n, a) => n + a.spaces, 0)

export type SiteInput = { name: string; address: string; mapUrl?: string; areas: Area[]; types: string[] }
/** A new site: the vehicle types and today's rates of the site it is made from, and nothing else. Hidden from customers until the Owner shows it. */
export function newSite(from: DB, s: Staff, code: string, input: SiteInput, now: number): DB {
  if (s.role !== 'owner') throw new Refused('Only the Owner can add a site.')
  const name = input.name.trim(), types = from.categories.filter(c => input.types.includes(c.id))
  if (!SITE_RE.test(code) || code === HOME) throw new Refused('No more sites can be added.')
  if (!name || name.length > 60) throw new Refused('Write the name of the site.')
  if (!types.length) throw new Refused('Choose at least one vehicle type.')
  if (badAreas(input.areas)) throw new Refused('Check the floors and the number of spaces.')
  if (input.mapUrl && !goodMap(input.mapUrl)) throw new Refused('Paste a Google Maps link.')
  const { operator, gstin, grievanceName, grievancePhone, grievanceEmail, payAtEntry, cancelNeedsReason } = from.settings, last = from.tariffs[from.tariffs.length - 1]
  const db = seed(false)
  db.seq = 0; db.staff = structuredClone(from.staff)
  // Every type stays in the list (the price list needs them all); only the chosen ones can be used.
  db.categories = from.categories.map(c => ({ ...c, active: input.types.includes(c.id) }))
  db.tariffs = [{ ...structuredClone(last), id: 'tv1-' + code, version: 1, createdAt: now, createdBy: s.name, note: 'Copied from ' + from.settings.siteName }]
  db.settings = { siteName: name, operator, gstin, address: input.address.trim().slice(0, 300), phone: '', payAtEntry, cancelNeedsReason, capacity: 0, siteCode: code,
    grievanceName, grievancePhone, grievanceEmail, areas: input.areas, hidden: true, ...(input.mapUrl ? { mapUrl: input.mapUrl } : {}) }
  log(db, s, 'settings', `Site added: ${name} (${code}), ${spacesOf(input.areas, 'car')} car and ${spacesOf(input.areas, 'bus')} bus spaces`)
  return db
}

export type SiteSummary = { code: string; name: string; hidden: boolean; inside: number; cars: number; buses: number; carSpaces: number; busSpaces: number; entries: number; cashPaise: number; onlinePaise: number }
/** One line of the Owner's "All sites" table. */
export function summary(db: DB, code: string, now: number): SiteSummary {
  const day = istDay(now), inside = db.tickets.filter(t => t.status === 'inside' || t.status === 'paid'), buses = inside.filter(t => isBus(db, t.category)).length
  const pays = db.payments.filter(p => istDay(p.at) === day), sum = (m: string) => pays.filter(p => p.method === m).reduce((n, p) => n + p.amountPaise, 0)
  return { code, name: db.settings.siteName, hidden: Boolean(db.settings.hidden), inside: inside.length, cars: inside.length - buses, buses,
    carSpaces: spacesOf(db.settings.areas, 'car') || db.settings.capacity, busSpaces: spacesOf(db.settings.areas, 'bus'),
    entries: db.tickets.filter(t => istDay(t.entryAt) === day).length, cashPaise: sum('cash'), onlinePaise: sum('razorpay') }
}
/** The "Bus" type has the id "truck" in the live records. */
export const isBus = (db: DB, category: string) => /bus/i.test(db.categories.find(c => c.id === category)?.name ?? '') && !/mini/i.test(db.categories.find(c => c.id === category)?.name ?? '')
