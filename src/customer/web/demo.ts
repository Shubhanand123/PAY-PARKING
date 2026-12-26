// Test copy: sample data in this browser's memory. Same rules as the server (engine, complaints, account); no payment, no real login.
import { billNow, createEntry, recordExit, runAction, seed, takeCash, type DB, type Ticket } from '../../engine'
import * as care from '../../complaints'
import { addBooking, addPass, cancelBooking, quoteBooking, quotePass } from '../../passes'
import { accountView, answerCar, myPlans, newRows, removeCar, saveSlip, siteInfo, typeCar, type Rows } from '../account'
import type { Api, Person, Plans } from './data'
import { FIRST_DESIGN } from './pass-types'

const MINE = 'GA07AB1234', HOUR = 3600_000, DAY = 24 * HOUR
let db: DB, rows: Rows, person: Person | null = null, n = 17
const listeners = new Set<(p: Person | null) => void>()
const tell = () => listeners.forEach(f => f(person))
const copy = <X>(x: X): X => structuredClone(x)
const live = () => db.tickets.filter(t => t.plate === MINE).at(-1)!
function enter(at: number) { const t = runAction(db, 'ravi', createEntry, MINE, 'car', 0).ticket; t.entryAt = at; return t }
function leave(t: Ticket) { const due = billNow(db, t, Date.now()).duePaise; if (due) runAction(db, 'sunil', takeCash, t.id, t.rev, due); runAction(db, 'sunil', recordExit, t.id) }
/** A visit that ended earlier. */
function past(from: number, hours: number) {
  const t = enter(Date.now() - hours * HOUR); leave(t); const back = Date.now() - hours * HOUR - from
  t.entryAt -= back; t.exitAt! -= back; if (t.billedAt) t.billedAt -= back; for (const p of db.payments) if (p.ticketId === t.id) p.at -= back
}
function start() {
  db = seed(false); rows = newRows()
  db.settings = { ...db.settings, siteName: 'PARKER', operator: 'Saroj Kumar Chowdhary', address: '', phone: '', gstin: '30ACWPC7465P1ZY' }
  db.categories.push({ id: 'bus', name: 'Bus', icon: 'truck', active: true }); db.tariffs[0].rates.bus = { firstHours: 2, firstPaise: 15000, perHourPaise: 5000, capPaise: 100000 }
  db.tariffs[0].createdAt = 0; db.passSeq = 17
  const price = (car: number) => ({ bike: car * .4, auto: car * .6, car, suv: car * 1.2, van: car * 1.4, truck: car * 2, bus: car * 3 })
  db.passPrices = { w: price(30000), m: price(100000), q: price(270000), y: price(1000000) }; db.bookingSpaces = { bike: 20, car: 20, suv: 10, bus: 4 }
  past(Date.now() - 5.2 * DAY, 3.6); past(Date.now() - 2.4 * DAY, 1.5); enter(Date.now() - 140 * 60_000)
}
start()
const find = (token: string) => { const t = db.tickets.find(x => x.token === token); if (!t) throw new Error('Ticket not found.'); return t }
const view = () => copy(accountView(db, rows, Date.now()))
/** Like the server: only this ticket. */
const page = (t: Ticket): DB => copy({ ...db, tickets: [{ ...t, plate: '••••' + t.plate.slice(-4) }], payments: db.payments.filter(p => p.ticketId === t.id), complaints: care.customerComplaints(db, t) as unknown as care.Complaint[], ratings: (db.ratings ?? []).filter(r => r.ticketId === t.id), audit: [] })
const plans = () => copy(myPlans(db, 'me', Date.now())) as Plans
const office = () => db.staff.find(x => x.role === 'owner')!
const car = (plate: string) => ({ user: 'me', plate, category: rows.cars.find(x => x.plate === plate)!.category, orderId: 'order_' + ++n, paymentId: 'pay_' + n })
const midnight = (days: number) => Date.parse(new Date(Date.now() + days * DAY).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) + 'T00:00:00+05:30')

export const api: Api = {
  info: async () => ({ ...siteInfo(db, Date.now()) }),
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
  answer: async (token, mine) => { rows = answerCar(rows, find(token), mine, Date.now()); return view() },
  addCar: async (plate, category) => { rows = typeCar(rows, plate, category, Date.now()); return view() },
  removeCar: async plate => { rows = removeCar(rows, plate); return view() },
  removeAccount: async () => { rows = newRows(); person = null; tell() },

  myPlans: async () => plans(),
  book: async (plate, at, hours) => { const c = car(plate), { paise } = quoteBooking(db, 'me', plate, c.category, at, hours, Date.now()); const b = addBooking(db, office(), { ...c, at, hours, paise }, Date.now()); return { plans: plans(), id: b.id } },
  cancel: async id => { cancelBooking(db, office(), 'me', id, Date.now()); return plans() },
  buy: async (plate, plan, design) => { const c = car(plate), { paise } = quotePass(db, 'me', plate, c.category, plan, Date.now()); const p = addPass(db, office(), { ...c, plan, design, paise }, Date.now()); return { plans: plans(), id: p.id } },
  design: async (id, design) => { db.passes!.find(p => p.id === id)!.design = design; return plans() },

  sample: {
    token: () => live().token,
    arrive: () => {
      if (!person) { person = { name: 'Asha Naik', email: 'asha@example.com' }; tell() }
      rows = answerCar(saveSlip(rows, live(), Date.now()).rows, live(), true, Date.now()); if (live().status === 'inside') leave(live()); enter(Date.now())
    },
    fill: () => {
      start(); const now = Date.now(), first = db.tickets[0]
      rows = answerCar(saveSlip(rows, live(), now).rows, live(), true, now); rows = { ...rows, cars: rows.cars.map(c => ({ ...c, since: first.entryAt })) }; rows = typeCar(rows, 'GA03K4821', 'bike', now)
      void api.buy('GA03K4821', 'm', FIRST_DESIGN, 0); void api.book(MINE, midnight(1) + 10 * HOUR, 4, 0)
      const { id } = care.addComplaint(db, db.tickets[1].token, { name: 'Sample Customer', mobile: '9876543210', type: 'overcharge', message: 'I was charged for one extra hour.', consent: true })
      care.replyComplaint(db, db.staff.find(s => s.role === 'owner')!, id, 'We are checking the exit time with the gate. You will hear from us today.', false)
      person = { name: 'Asha Naik', email: 'asha@example.com' }; tell()
    },
    reset: () => { start(); person = null; tell() },
  },
}
