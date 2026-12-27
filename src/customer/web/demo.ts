// Test copy: sample data in this browser's memory. Same rules as the server (engine, complaints, account); no payment, no real login.
import { billNow, createEntry, recordExit, runAction, seed, takeCash, type DB, type Ticket } from '../../engine'
import * as care from '../../complaints'
import { addBooking, addPass, cancelBooking, quoteBooking, quotePass } from '../../passes'
import { leftToBook } from '../../spaces'
import { newSite, siteOf } from '../../sites'
import { accountViews, allPlans, answerCar, newRows, removeCar, saveSlip, sitesInfo, typeCar, type Rows } from '../account'
import type { Api, Person, Plans } from './data'
import { FIRST_DESIGN } from './pass-types'

const MINE = 'GA07AB1234', HOUR = 3600_000, DAY = 24 * HOUR
// Two sites, as the owner told us (27 Dec 2026). MLCP's own rates are not known yet: it shows Calangute's.
let db: DB, mlcp: DB, rows: Rows, person: Person | null = null, n = 17
const listeners = new Set<(p: Person | null) => void>()
const tell = () => listeners.forEach(f => f(person))
const copy = <X>(x: X): X => structuredClone(x)
const live = () => db.tickets.filter(t => t.plate === MINE).at(-1)!
function enter(at: number, x = db) { const t = runAction(x, 'ravi', createEntry, MINE, 'car', 0).ticket; t.entryAt = at; return t }
function leave(t: Ticket, x = db) { const due = billNow(x, t, Date.now()).duePaise; if (due) runAction(x, 'sunil', takeCash, t.id, t.rev, due); runAction(x, 'sunil', recordExit, t.id) }
/** A visit that ended earlier. */
function past(from: number, hours: number, x = db) {
  const t = enter(Date.now() - hours * HOUR, x); leave(t, x); const back = Date.now() - hours * HOUR - from
  t.entryAt -= back; t.exitAt! -= back; if (t.billedAt) t.billedAt -= back; for (const p of x.payments) if (p.ticketId === t.id) p.at -= back
}
function start() {
  db = seed(false); rows = newRows()
  db.settings = { ...db.settings, siteName: 'Calangute Parking', capacity: 0, operator: 'Saroj Kumar Chowdhary', address: '', phone: '', gstin: '30ACWPC7465P1ZY' }
  db.categories = [['bike', 'Two-wheeler'], ['auto', 'Rickshaw'], ['car', 'Car'], ['suv', 'Jeep / SUV'], ['van', 'Minibus'], ['truck', 'Bus']].map(([id, name]) => ({ id, name, icon: id, active: true }))
  const rate = (first: number, hour: number) => ({ firstHours: 4, firstPaise: first * 100, perHourPaise: hour * 100, capPaise: 0 })
  db.tariffs[0].rates = { bike: rate(10, 5), auto: rate(40, 20), car: rate(40, 20), suv: rate(80, 20), van: rate(80, 20), truck: rate(200, 40) }
  db.tariffs[0].graceMin = 2; db.tariffs[0].createdAt = 0; db.passSeq = 17
  const price = (bike: number, auto: number, car: number, suv: number, truck: number) => ({ bike: bike * 100, auto: auto * 100, car: car * 100, suv: suv * 100, van: suv * 100, truck: truck * 100 })
  db.passPrices = { w: price(149, 399, 799, 1199, 2999), m: price(399, 999, 1999, 2999, 7999), q: price(999, 2499, 4999, 7499, 19999), y: price(3499, 8999, 17999, 26999, 69999) }
  const floor = (name: string, spaces: number, kind: 'car' | 'bus' | 'bike' = 'car') => ({ name, spaces, kind }), some = (x: Record<string, number>) => ({ car: x.car, suv: x.suv, truck: x.truck })
  mlcp = newSite(db, office(), 'GA2', { name: 'MLCP Parking', address: '', types: ['car', 'suv', 'truck'], areas: [floor('Ground floor', 87), floor('1st floor', 85), floor('2nd floor', 85), floor('3rd floor', 85), floor('Terrace', 87), floor('Inside the compound', 22), floor('Along the road', 11), floor('Open bus parking', 20, 'bus')] }, Date.now())
  mlcp.settings.hidden = false; mlcp.tariffs[0].createdAt = 0
  mlcp.passPrices = Object.fromEntries(Object.entries(db.passPrices).map(([id, x]) => [id, some(x)])); mlcp.bookingOpen = ['car', 'suv', 'truck']
  db.settings.areas = [floor('Two-wheelers', 60, 'bike'), floor('Cars', 40), floor('Buses', 6, 'bus')]; db.bookingOpen = ['bike', 'car', 'suv', 'truck']
  // Cars already inside, so the number of spaces is not a round one.
  for (let i = 0; i < 306; i++) runAction(mlcp, 'ravi', createEntry, 'GA0' + (1 + i % 9) + 'ZA' + (1000 + i), i < 6 ? 'truck' : 'car', 0)
  for (const [days, hours] of [[41, 2.2], [27, 5.5], [12, 3.1]]) past(Date.now() - days * DAY, hours, mlcp)
  past(Date.now() - 5.2 * DAY, 3.6); past(Date.now() - 2.4 * DAY, 1.5); enter(Date.now() - 140 * 60_000)
}
start()
const all = () => [db, mlcp], at = (code: string) => all().find(x => siteOf(x.settings) === code)!
const holder = (t: Ticket) => all().find(x => x.tickets.includes(t))!
const find = (token: string) => { const t = all().flatMap(x => x.tickets).find(x => x.token === token); if (!t) throw new Error('Ticket not found.'); return t }
const view = () => copy(accountViews(all(), rows, Date.now()))
/** Like the server: only this ticket. */
const page = (t: Ticket, db = holder(t)): DB => copy({ ...db, tickets: [{ ...t, plate: '••••' + t.plate.slice(-4) }], payments: db.payments.filter(p => p.ticketId === t.id), complaints: care.customerComplaints(db, t) as unknown as care.Complaint[], ratings: (db.ratings ?? []).filter(r => r.ticketId === t.id), audit: [] })
const plans = () => copy(allPlans(all(), 'me', Date.now())) as Plans
function office() { return db.staff.find(x => x.role === 'owner')! }
const car = (plate: string) => ({ user: 'me', plate, category: rows.cars.find(x => x.plate === plate)!.category, orderId: 'order_' + ++n, paymentId: 'pay_' + n })
const midnight = (days: number) => Date.parse(new Date(Date.now() + days * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) + 'T00:00:00+05:30')

export const api: Api = {
  info: async () => copy(sitesInfo(all(), Date.now())),
  slip: async token => page(find(token)),
  rate: async (token, score) => { care.rateVisit(db, token, score); return page(find(token)) },
  complain: async (token, input, photos) => ({ id: care.addComplaint(db, token, input, photos).id, db: page(find(token)) }),
  write: async (token, id, text) => { care.customerMessage(db, token, id, text); return page(find(token)) },
  find: async (no, mobile) => care.findComplaint(db, no, mobile).token,

  providers: async () => ['google', 'apple', 'email'],
  login: async () => { person = { name: 'Asha Naik', email: 'asha@example.com' }; tell() },
  sendCode: async () => {},
  checkCode: async (_email, code) => { if (code !== '123456') throw new Error('That code is not right. Check it, or send a new one.'); person = { name: 'Asha Naik', email: 'asha@example.com' }; tell() },
  logout: async () => { person = null; tell() },
  onPerson: f => { listeners.add(f); f(person); return () => { listeners.delete(f) } },

  account: async () => view(),
  scan: async token => { const t = find(token), r = saveSlip(rows, t, Date.now()); rows = r.rows; return { ask: r.ask, plate: t.plate, category: t.category, account: view() } },
  answer: async (token, mine) => { rows = answerCar(rows, find(token), mine); return view() },
  addCar: async (plate, category) => { rows = typeCar(rows, plate, category, Date.now()); return view() },
  removeCar: async plate => { rows = removeCar(rows, plate); return view() },
  removeAccount: async () => { rows = newRows(); person = null; tell() },

  myPlans: async () => plans(),
  left: async (site, type, when, hours) => leftToBook(at(site), type, when, hours, Date.now(), 'ok'),
  book: async (site, plate, when, hours) => { const db = at(site), c = car(plate), { paise } = quoteBooking(db, 'me', plate, c.category, when, hours, Date.now()); const b = addBooking(db, office(), { ...c, at: when, hours, paise }, Date.now()); return { plans: plans(), id: b.id } },
  cancel: async id => { cancelBooking(all().find(x => x.bookings?.some(b => b.id === id))!, office(), 'me', id, Date.now()); return plans() },
  buy: async (site, plate, plan, design) => { const db = at(site), c = car(plate), { paise } = quotePass(db, 'me', plate, c.category, plan, Date.now()); const p = addPass(db, office(), { ...c, plan, design, paise }, Date.now()); return { plans: plans(), id: p.id } },
  design: async (id, design) => { all().flatMap(x => x.passes ?? []).find(p => p.id === id)!.design = design; return plans() },

  sample: {
    token: () => live().token,
    arrive: () => {
      if (!person) { person = { name: 'Asha Naik', email: 'asha@example.com' }; tell() }
      rows = answerCar(saveSlip(rows, live(), Date.now()).rows, live(), true); if (live().status === 'inside') leave(live()); enter(Date.now())
    },
    fill: () => {
      start(); const now = Date.now(), first = db.tickets[0]
      rows = answerCar(saveSlip(rows, live(), now).rows, live(), true); rows = { ...rows, cars: rows.cars.map(c => ({ ...c, since: first.entryAt })) }; rows = typeCar(rows, 'GA03K4821', 'bike', now)
      void api.buy('GA1', 'GA03K4821', 'm', FIRST_DESIGN, 0); void api.book('GA2', MINE, midnight(1) + 10 * HOUR, 4, 0)
      const { id } = care.addComplaint(db, db.tickets[1].token, { name: 'Sample Customer', mobile: '9876543210', type: 'overcharge', message: 'I was charged for one extra hour.', consent: true })
      care.replyComplaint(db, db.staff.find(s => s.role === 'owner')!, id, 'We are checking the exit time with the gate. You will hear from us today.', false)
      person = { name: 'Asha Naik', email: 'asha@example.com' }; tell()
    },
    reset: () => { start(); person = null; tell() },
  },
}
