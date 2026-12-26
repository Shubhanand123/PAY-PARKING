// Design of the features that come after login: booking and pass. Screens only: no payment and no server yet.
import { useState } from 'react'
import { activeTariff, charge, fmtDate, prettyPlate, rupees, type DB } from '../engine'
import { Ico } from '../ui'

export type Booking = { plate: string; day: string; time: string; hours: number; paise: number }
export type Pass = { plate: string; name: string; until: number }
export type Plans = { booking?: Booking; pass?: Pass }
const DAY = 86400_000

function Choice<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; text: string }[]; onChange: (v: T) => void }) {
  return <fieldset className="ca-choice"><legend>{label}</legend><div>
    {options.map(o => <button type="button" key={o.v} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.text}</button>)}</div></fieldset>
}

export function Book({ db, plate, plans, setPlans }: { db: DB; plate: string; plans: Plans; setPlans: (p: Plans) => void }) {
  const [day, setDay] = useState(1)
  const [time, setTime] = useState('10:00 am')
  const [hours, setHours] = useState(2)
  const tariff = activeTariff(db), paise = charge(hours * 60, tariff.rates.car, tariff.graceMin).total
  const dayText = (d: number) => d === 1 ? 'Tomorrow' : new Date(Date.now() + d * DAY).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric' })
  const b = plans.booking
  if (b) return <main className="ca-body">
    <div className="ca-ok"><Ico n="check" size={40} /><h1>Your space is booked</h1></div>
    <article className="ca-stub"><div><small>Arrive</small><b>{b.day}, {b.time}</b></div><div><small>Stay</small><b>{b.hours} hours</b></div>
      <div><small>Car</small><b>{prettyPlate(b.plate)}</b></div><div><small>Paid</small><b>{rupees(b.paise)}</b></div></article>
    <p className="ca-lead">Just drive in. The gate knows your number. We hold your space for 30 minutes after your arrival time.</p>
    <button className="ca-second" onClick={() => setPlans({ ...plans, booking: undefined })}>Cancel booking</button>
  </main>
  return <main className="ca-body">
    <h1 className="ca-h">Book a space</h1>
    <Choice label="Which day?" value={day} options={[1, 2, 3].map(v => ({ v, text: dayText(v) }))} onChange={setDay} />
    <Choice label="When will you arrive?" value={time} options={['8:00 am', '10:00 am', '12:00 pm', '4:00 pm', '6:00 pm', '8:00 pm'].map(v => ({ v, text: v }))} onChange={setTime} />
    <Choice label="How long?" value={hours} options={[2, 4, 8].map(v => ({ v, text: v + ' hours' }))} onChange={setHours} />
    <p className="ca-for"><span>For your car</span><b className="ca-plate">{prettyPlate(plate)}</b></p>
    <button className="ca-main" onClick={() => setPlans({ ...plans, booking: { plate, day: dayText(day), time, hours, paise } })}>Pay {rupees(paise)} and book</button>
    <p className="ca-fine">Sample rates. Free to cancel up to 1 hour before.</p>
  </main>
}

export const TYPES = [{ name: 'Weekly', days: 7, paise: 30000 }, { name: 'Monthly', days: 30, paise: 100000 }, { name: '3 months', days: 90, paise: 270000 }, { name: 'Yearly', days: 365, paise: 1000000 }]
export function PassCard({ pass }: { pass: Pass }) {
  const left = Math.max(0, Math.ceil((pass.until - Date.now()) / DAY))
  return <article className="ca-pass"><header><img src="parker-logo.png" alt="PARKER" /><b>{pass.name} pass</b></header>
    <span className="ca-plate">{prettyPlate(pass.plate)}</span><footer><span>Valid till <b>{fmtDate(pass.until)}</b></span><b>{left} days left</b></footer></article>
}
export function BuyPass({ plate, plans, setPlans }: { plate: string; plans: Plans; setPlans: (p: Plans) => void }) {
  const [type, setType] = useState(1)
  const t = TYPES[type]
  if (plans.pass) return <main className="ca-body">
    <h1 className="ca-h">Your pass is on</h1><PassCard pass={plans.pass} />
    <p className="ca-lead">Park any time without paying at the gate. We remind you 7 days before it ends.</p>
    <button className="ca-main" onClick={() => setPlans({ ...plans, pass: { ...plans.pass!, until: plans.pass!.until + (TYPES.find(x => x.name === plans.pass!.name)?.days ?? 30) * DAY } })}>Renew pass</button>
  </main>
  return <main className="ca-body">
    <h1 className="ca-h">Park every day? Get a pass</h1>
    <div className="ca-types" role="radiogroup" aria-label="Pass">{TYPES.map((x, i) => <button key={x.name} role="radio" aria-checked={i === type} onClick={() => setType(i)}>
      <i /><span><b>{x.name}</b><small>{x.days} days</small></span><b className="num">{rupees(x.paise)}</b></button>)}</div>
    <p className="ca-for"><span>For your car</span><b className="ca-plate">{prettyPlate(plate)}</b></p>
    <button className="ca-main" onClick={() => setPlans({ ...plans, pass: { plate, name: t.name, until: Date.now() + t.days * DAY } })}>Pay {rupees(t.paise)} and start</button>
    <p className="ca-fine">Sample rates. The Owner sets the real ones.</p>
  </main>
}
