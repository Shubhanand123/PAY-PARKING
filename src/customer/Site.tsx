// The customer website of PARKER: home, login, and everything a signed-in customer has. Works from phone to laptop.
import { useState, type ReactNode } from 'react'
import { activeTariff, billFor, dur, fmtDate, fmtTime, prettyPlate, rupees, type DB, type Ticket } from '../engine'
import { Customer } from '../Gate'
import { PublicPage } from '../Legal'
import { Ico, QR, useNow } from '../ui'
import { TYRE } from './brand'
import { AskCar, GoogleButton } from './CustomerApp'
import { answerCar, type Garage } from './garage'
import { Book, BuyPass, PassCard, TYPES, type Plans } from './next'
import './customer.css'
import './site.css'

export type Route = 'home' | 'login' | 'scan' | 'ticket' | 'my' | 'book' | 'pass' | 'receipts' | 'account' | 'privacy' | 'terms'
const to = (r: string) => '#/' + r

export const Tyre = () => <svg className="st-tyre" viewBox="0 0 430 301" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d={TYRE} /></svg>
const Logo = () => <img className="st-logo" src="parker-logo.png" alt="PARKER" />

function AppleButton({ onClick }: { onClick: () => void }) {
  return <button className="ca-google st-apple" onClick={onClick}><svg width="20" height="24" viewBox="0 0 384 512" aria-hidden="true"><path fill="currentColor" d="M318.700 268.700c-.2-36.700 16.400-64.400 50-84.800-18.800-26.900-47.200-41.700-84.700-44.600-35.500-2.800-74.300 20.700-88.500 20.700-15 0-49.400-19.700-76.400-19.700C63.300 141.200 4 184.800 4 273.500q0 39.300 14.400 81.200c12.800 36.700 59 126.700 107.200 125.200 25.200-.6 43-17.900 75.800-17.900 31.800 0 48.300 17.900 76.400 17.900 48.600-.7 90.400-82.500 102.600-119.300-65.200-30.700-61.700-90-61.700-91.900zm-56.600-164.200c27.300-32.400 24.800-61.900 24-72.500-24.100 1.400-52 16.400-67.900 34.900-17.500 19.800-27.800 44.300-25.600 71.900 26.100 2 49.900-11.400 69.500-34.300z" /></svg>Login with Apple</button>
}

export function PaperSlip({ db, plate, at }: { db: DB; plate: string; at: number }) {
  return <div className="slip" aria-label="Sample parking slip"><b className="slip-h">PARKER</b><div>{db.settings.siteName}</div><hr />
    <div className="slip-big">PARKING SLIP</div><div className="slip-plate"><i>IND</i>{prettyPlate(plate)}</div>
    <div className="slip-row"><span>Vehicle</span><b>Car</b></div><div className="slip-row"><span>Date</span><b>{fmtDate(at)}</b></div><div className="slip-row"><span>Time in</span><b>{fmtTime(at)}</b></div><hr />
    <div className="slip-qr-row"><QR text={'sample-slip-' + plate} size={120} /><span>Scan to see your receipt and pay.</span></div></div>
}

export function Site(p: {
  db: DB; route: Route; go: (r: Route) => void; ticket?: Ticket; publicDb: DB; ask: boolean; setAsk: (b: boolean) => void
  garage?: Garage; setGarage: (g: Garage) => void; plans: Plans; setPlans: (x: Plans) => void
  onLogin: () => void; onLogout: () => void; openTicket: (t: Ticket) => void; scanner: ReactNode; slip: { plate: string; at: number }
}) {
  const { db, route, go, garage } = p
  const nav: [string, string][] = garage ? [['my', 'My parking'], ['book', 'Book'], ['pass', 'Pass'], ['receipts', 'Receipts']] : [['home/rates', 'Rates'], ['home/booking', 'Booking'], ['home/passes', 'Passes'], ['home/help', 'Help']]
  const icons: Record<string, string> = { my: 'p', book: 'clock', pass: 'key', receipts: 'list' }
  const page = !garage && ['my', 'book', 'pass', 'receipts', 'account'].includes(route) ? 'login' : route
  return <div className="ca st">
    <header className="st-head"><div className="st-wrap">
      <a href={to(garage ? 'my' : 'home')} aria-label="PARKER home"><Logo /></a>
      <nav aria-label="Main">{nav.map(([r, text]) => <a key={r} href={to(r)} aria-current={route === r ? 'page' : undefined}>{text}</a>)}</nav>
      {garage ? <a className="st-me" href={to('account')} aria-label="Account">{garage.name[0]}</a> : <a className="st-login" href={to('login')}>Login</a>}
    </div></header>
    {page === 'home' ? <Home db={db} slip={p.slip} />
      : page === 'login' ? <main className="st-in"><section className="st-in-art"><Tyre /><h1>Login to PARKER</h1><p>Your receipts, your cars, your pass and your bookings in one place.</p></section>
        <section className="st-in-form"><h2>Choose how to login</h2><GoogleButton onClick={p.onLogin} /><AppleButton onClick={p.onLogin} /><p>No password to remember. We only take your name and email.</p><a href={to('scan')}>Only want to see a bill? Scan your slip</a></section></main>
        : page === 'scan' ? <main className="st-scan">{p.scanner}</main>
          : page === 'privacy' || page === 'terms' ? <main className="st-wrap st-text"><PublicPage route={page} /></main>
            : page === 'ticket' && p.ticket ? <main className="st-ticket"><div className="ca-receipt"><Customer db={garage ? db : p.publicDb} token={p.ticket.token} /></div>
              {!garage && <aside className="st-ask"><div><b>Login to access other features</b><span>Save this receipt, and get the next ones without scanning.</span></div><button className="ca-main" onClick={() => go('login')}>Login</button></aside>}
              {garage && p.ask && <AskCar plate={p.ticket.plate} answer={mine => { p.setGarage(answerCar(garage, p.ticket!.plate, mine, Date.now())); p.setAsk(false) }} />}</main>
              : garage && <Inside {...p} garage={garage} page={page} />}
    {page !== 'scan' && page !== 'login' && <footer className="st-foot"><div className="st-wrap">
      <div><Logo /><span className="st-skc"><img src="skc.svg" alt="SKC" /><span>An undertaking of<b>Saroj Kumar Chowdhary</b></span></span></div>
      <nav aria-label="Footer"><a href={to('home/rates')}>Rates</a><a href={to('home/booking')}>Booking</a><a href={to('home/passes')}>Passes</a><a href={to('home/help')}>Help</a><a href={to('privacy')}>Privacy policy</a><a href={to('terms')}>Parking terms</a></nav>
    </div></footer>}
    {garage && <nav className="ca-nav st-tabs" aria-label="Pages">{nav.map(([r, text]) => <a key={r} href={to(r)} aria-current={route === r ? 'page' : undefined}><Ico n={icons[r]} size={24} />{text === 'My parking' ? 'Home' : text}</a>)}</nav>}
  </div>
}

function Home({ db, slip }: { db: DB; slip: { plate: string; at: number } }) {
  const tv = activeTariff(db)
  return <main>
    <section className="st-hero"><div className="st-wrap">
      <div><h1>Your parking bill, on your phone</h1><p>Scan the QR on your slip. See your time and the amount before you reach the gate.</p>
        <div className="st-cta"><a className="ca-main" href={to('scan')}><Ico n="qr" size={26} />Scan slip</a><a className="ca-google" href={to('login')}>Login</a></div></div>
      <div className="st-art"><Tyre /><PaperSlip db={db} {...slip} /></div>
    </div></section>
    <section className="st-steps"><div className="st-wrap">{[['print', 'Take your slip', 'You get it at the entry gate.'], ['qr', 'Scan the QR', 'Your bill opens. No login needed.'], ['rupee', 'Pay and leave', 'By UPI or cash at the exit gate.']].map(([i, h, t]) => <div key={h}><Ico n={i} size={34} /><span><h2>{h}</h2><p>{t}</p></span></div>)}</div></section>
    <section className="st-rates" id="rates"><div className="st-wrap"><h2>Parking rates</h2><p>Leave within {tv.graceMin} minutes and it is free.</p>
      <table><thead><tr><th>Vehicle</th><th>First {tv.rates.car.firstHours} hours</th><th>Each extra hour</th><th>Most in 24 hours</th></tr></thead><tbody>{db.categories.filter(c => c.active).map(c => { const r = tv.rates[c.id]; return <tr key={c.id}><th><Ico n={c.icon} size={32} />{c.name}</th><td>{rupees(r.firstPaise)}</td><td>{rupees(r.perHourPaise)}</td><td>{rupees(r.capPaise)}</td></tr> })}</tbody></table>
    </div></section>
    <section className="st-more"><div className="st-wrap">
      <article id="booking"><h2>Book before you come</h2><p>Choose the day, the time and how long. Pay online and your space is kept.</p>
        <dl><div><dt>Tomorrow</dt><dd>10:00 am</dd></div><div><dt>Stay</dt><dd>4 hours</dd></div><div><dt>Car</dt><dd>₹70</dd></div></dl><a className="ca-main" href={to('book')}>Book a space</a></article>
      <article id="passes"><h2>Park every day? Get a pass</h2><p>One price, and nothing to pay at the gate.</p>
        <dl>{TYPES.map(t => <div key={t.name}><dt>{t.name}</dt><dd>{rupees(t.paise)}</dd></div>)}</dl><a className="ca-main" href={to('pass')}>Get a pass</a></article>
    </div></section>
    <section className="st-help" id="help"><div className="st-wrap"><h2>Help</h2><div>
      {[['I lost my slip', 'Tell the attendant your vehicle number. There is no extra charge for a lost slip.'], ['How can I pay?', 'By UPI or cash at the exit gate.'], ['Do I need to login?', 'No. Anyone with the slip can see the bill. Login only if you want to keep your receipts, book a space or buy a pass.'], ['What if I stay longer than I booked?', 'You pay only for the extra time, at the exit gate.']].map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div></div></section>
  </main>
}

function Inside({ db, page, garage, setGarage, plans, setPlans, onLogout, openTicket }: Parameters<typeof Site>[0] & { garage: Garage; page: Route }) {
  const now = useNow(30000)
  const [all, setAll] = useState(false)
  const saved = garage.tokens.map(k => db.tickets.find(t => t.token === k)).filter(t => t !== undefined).sort((a, b) => b.entryAt - a.entryAt)
  const active = saved.filter(t => t.status === 'inside' || t.status === 'paid')
  const plate = garage.cars.find(c => c.mine)?.plate
  const list = (items: Ticket[]) => <div className="st-list">{items.map(t => <button key={t.token} className="ca-old" onClick={() => openTicket(t)}>
    <span><b>{prettyPlate(t.plate)}</b><small>{fmtDate(t.entryAt)}, {fmtTime(t.entryAt)}</small></span><b className="num">{t.status === 'inside' ? 'Parked now' : rupees(t.totalPaise ?? 0)}</b></button>)}</div>
  const add = <div className="st-panel"><h2>Add your car first</h2><p className="ca-lead">Scan a slip and tell us the car is yours.</p><a className="ca-main" href={to('scan')}><Ico n="qr" size={26} />Scan slip</a></div>

  if (page === 'account') return <main className="st-wrap st-page"><div className="st-panel"><h1 className="ca-h">{garage.name}</h1><button className="ca-second" onClick={onLogout}>Logout</button>
    <p className="ca-fine">Deleting your account also removes your saved cars and receipts from this website.</p><button className="ca-second bad" onClick={onLogout}>Delete my account</button></div></main>
  if (page === 'receipts') return <main className="st-wrap st-page"><div className="st-panel wide"><h1 className="ca-h">Your receipts</h1>{saved.length ? list(saved) : <p className="ca-lead">Scan a slip and its receipt stays here.</p>}</div></main>
  if (page === 'book' || page === 'pass') return <main className="st-wrap st-page st-two">{plate ? <><div className="st-panel">{page === 'book' ? <Book db={db} plate={plate} plans={plans} setPlans={setPlans} /> : <BuyPass plate={plate} plans={plans} setPlans={setPlans} />}</div>
    <aside><h2>At the gate</h2><ol>{(page === 'book' ? ['Drive to the entry gate at your time.', 'The attendant sees your booking when your number is entered.', 'Take your slip. Pay only if you stay longer.'] : ['Drive to the entry gate.', 'At a gate with an attendant you get a slip. You pay nothing.', 'At a camera gate the barrier opens by itself. No slip.']).map(x => <li key={x}>{x}</li>)}</ol><Tyre /></aside></> : add}</main>

  const t = active[0], due = t && billFor(db, t, now).duePaise
  return <main className="st-wrap st-page st-my">
    <section className="st-now"><Tyre />{t ? <><span className="ca-plate">{prettyPlate(t.plate)}</span><small>{t.status === 'paid' ? 'Paid' : 'To pay if you leave now'}</small><b className="num">{t.status === 'paid' ? rupees(t.totalPaise ?? 0) : due ? rupees(due) : 'Free now'}</b>
      <p>Parked for {dur(now - t.entryAt)}, since {fmtTime(t.entryAt)}</p><button className="st-white" onClick={() => openTicket(t)}>Open receipt</button></> : <><h1>No car parked</h1><p>Scan the slip you got at the gate.</p></>}
      <a className="ca-main" href={to('scan')}><Ico n="qr" size={24} />Scan slip</a></section>
    <div className="st-side">{plans.pass ? <PassCard pass={plans.pass} /> : <a className="st-offer" href={to('pass')}><Ico n="key" size={30} /><span><b>Get a pass</b><small>From {rupees(TYPES[0].paise)} a week</small></span></a>}
      <a className="st-offer" href={to('book')}><Ico n="clock" size={30} />{plans.booking ? <span><b>Space booked</b><small>{plans.booking.day}, {plans.booking.time}</small></span> : <span><b>Book a space</b><small>Pay now, park later</small></span>}</a></div>
    <section className="st-panel"><h2>Receipts</h2>{!saved.length && <p className="ca-lead">Scan a slip and its receipt stays here.</p>}{list(all ? saved : saved.slice(0, 3))}{saved.length > 3 && !all && <button className="ca-second" onClick={() => setAll(true)}>Show all</button>}</section>
    <section className="st-panel"><h2>My cars</h2>{garage.cars.length ? garage.cars.map(c => <label key={c.plate} className="ca-car"><span><b>{prettyPlate(c.plate)}</b><small>{c.mine ? 'Receipts save by themselves' : 'Not saving new receipts'}</small></span>
      <input type="checkbox" role="switch" checked={c.mine} onChange={e => setGarage(answerCar(garage, c.plate, e.target.checked, Date.now()))} /></label>) : <p className="ca-lead">Scan a slip and tell us the car is yours.</p>}</section>
  </main>
}
