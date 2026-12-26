// The customer website (separate from the gate POS): home page, sign in, scan a slip, see receipts, keep cars.
// The same screens can later go into an app.
import { useEffect, useRef, type ReactNode } from 'react'
import { billFor, fmtDate, fmtTime, prettyPlate, rupees, type DB, type Ticket } from '../engine'
import { Customer } from '../Gate'
import { Ico, useNow } from '../ui'
import { answerCar, type Garage } from './garage'
import { Book, BuyPass, PassCard, type Plans } from './next'
import './customer.css'

export type Screen = { at: 'home' | 'scan' | 'account' | 'book' | 'pass' | 'receipts' } | { at: 'receipt'; token: string; ask?: boolean }

export function GoogleButton({ onClick, label = 'Login with Google' }: { onClick: () => void; label?: string }) {
  return <button className="ca-google" onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-2.8-.4-4H24v7.3h12c-.2 1.9-1.5 4.8-4.4 6.8v5.4h7c4.100-3.800 6.400-9.400 6.400-15.500z" /><path fill="#34A853" d="M24 46c5.900 0 10.900-1.900 14.500-5.300l-7-5.400c-1.900 1.300-4.400 2.200-7.500 2.200-5.800 0-10.700-3.800-12.400-9.100H4.400v5.600C8 41.100 15.400 46 24 46z" /><path fill="#FBBC05" d="M11.600 28.400c-.5-1.300-.7-2.800-.7-4.400s.3-3 .7-4.400V14H4.400C2.900 17 2 20.400 2 24s.9 7 2.400 10z" /><path fill="#EA4335" d="M24 10.500c4.100 0 6.900 1.800 8.500 3.300l6.200-6C34.900 4.200 29.900 2 24 2 15.400 2 8 6.900 4.400 14l7.200 5.600c1.700-5.300 6.600-9.100 12.400-9.100z" /></svg>
      {label}</button>
}

/** Website home for people who are not signed in. Real headings and text, so search engines can read what this is. */
export function SiteHome({ onGoogle, onScan }: { onGoogle: () => void; onScan: () => void }) {
  return <div className="ca">
    <section className="ca-in">
      <img className="ca-logo" src="parker-logo.png" alt="PARKER" />
      <h1>Your parking receipt, on your phone</h1>
      <div className="ca-sample" aria-label="Sample receipt"><span className="ca-plate">GA 07 AB 1234</span><b className="num">₹30</b><small>Parked since 5:03 pm</small><small>To pay now</small></div>
    </section>
    <main className="ca-body">
      <button className="ca-main" onClick={onScan}><Ico n="qr" size={26} />Scan slip</button>
      <GoogleButton onClick={onGoogle} />
      <section className="ca-how"><h2>How it works</h2>
        {[['print', 'Take your slip at the gate', 'It has a QR code for your car.'], ['qr', 'Scan it to see your bill', 'You see the time and the amount. No login needed.'], ['check', 'Login to keep your receipts', 'Tell us which car is yours. Its next receipts save by themselves.']]
          .map(([icon, h, p]) => <div key={h}><Ico n={icon} size={28} /><span><h3>{h}</h3><p>{p}</p></span></div>)}
      </section>
      <p className="ca-fine">When you login we only take your name and email.</p>
    </main>
  </div>
}

/** Bottom of a receipt opened without signing in. */
export function LoginBar({ onGoogle }: { onGoogle: () => void }) {
  return <aside className="ca-login" aria-label="Login">
    <b>Login to access other features</b><span>Save this receipt, and get the next ones without scanning.</span>
    <GoogleButton onClick={onGoogle} />
  </aside>
}

const TABS = [['home', 'Home', 'p'], ['book', 'Book', 'clock'], ['pass', 'Pass', 'key'], ['receipts', 'Receipts', 'list']] as const

export function CustomerApp({ db, garage, setGarage, screen, go, scanner, onSignOut, plans, setPlans }: {
  db: DB; garage: Garage; setGarage: (g: Garage) => void; screen: Screen; go: (s: Screen) => void; scanner: ReactNode; onSignOut: () => void
  plans: Plans; setPlans: (p: Plans) => void
}) {
  const now = useNow(30000)
  const saved = garage.tokens.map(token => db.tickets.find(t => t.token === token)).filter(t => t !== undefined)
  const active = saved.filter(t => t.status === 'inside' || t.status === 'paid')
  const plate = garage.cars.find(c => c.mine)?.plate

  if (screen.at === 'scan') return <div className="ca ca-scan"><Bar title="Scan your slip" back={() => go({ at: 'home' })} />{scanner}</div>

  if (screen.at === 'receipt') {
    const t = saved.find(x => x.token === screen.token)
    return <div className="ca"><Bar title="Your receipt" back={() => go({ at: 'home' })} />
      <main className="ca-receipt"><Customer db={db} token={screen.token} /></main>
      {screen.ask && t && <AskCar plate={t.plate} answer={mine => { setGarage(answerCar(garage, t.plate, mine, Date.now())); go({ at: 'receipt', token: t.token }) }} />}
    </div>
  }

  if (screen.at === 'account') return <div className="ca"><Bar title="Account" back={() => go({ at: 'home' })} />
    <main className="ca-body"><h1 className="ca-h">{garage.name}</h1>
      <button className="ca-second" onClick={onSignOut}>Sign out</button>
      <p className="ca-fine left">Deleting your account also removes your saved cars and receipts from this website.</p>
      <button className="ca-second bad" onClick={onSignOut}>Delete my account</button>
    </main></div>

  const noCar = <main className="ca-body"><h1 className="ca-h">Add your car first</h1><p className="ca-lead">Scan a slip and tell us the car is yours.</p>
    <button className="ca-main" onClick={() => go({ at: 'scan' })}><Ico n="qr" size={26} />Scan slip</button></main>

  return <div className="ca">
    <header className="ca-top"><img className="ca-logo" src="parker-logo.png" alt="PARKER" /><button onClick={() => go({ at: 'account' })} aria-label="Account">{garage.name[0]}</button></header>
    {screen.at === 'book' ? plate ? <Book db={db} plate={plate} plans={plans} setPlans={setPlans} /> : noCar
      : screen.at === 'pass' ? plate ? <BuyPass plate={plate} plans={plans} setPlans={setPlans} /> : noCar
        : screen.at === 'receipts' ? <main className="ca-body"><h1 className="ca-h">Your receipts</h1>
          {saved.length ? <section>{[...saved].sort((a, b) => b.entryAt - a.entryAt).map(t => <button key={t.token} className="ca-old" onClick={() => go({ at: 'receipt', token: t.token })}>
            <span><b>{prettyPlate(t.plate)}</b><small>{fmtDate(t.entryAt)}, {fmtTime(t.entryAt)}</small></span>
            <b className="num">{t.status === 'inside' ? 'Parked now' : rupees(t.totalPaise ?? 0)}</b></button>)}</section> : <p className="ca-lead">Scan a slip and its receipt stays here.</p>}</main>
          : <>
            <section className="ca-hero">
              {active.length ? <Active db={db} t={active[0]} now={now} open={() => go({ at: 'receipt', token: active[0].token })} />
                : <div className="ca-active"><h1 className="ca-amt">No car parked</h1><span>Scan the slip you got at the gate.</span></div>}
            </section>
            <main className="ca-body">
              <button className="ca-main" onClick={() => go({ at: 'scan' })}><Ico n="qr" size={26} />Scan slip</button>
              {active.slice(1).map(t => <button key={t.token} className="ca-old" onClick={() => go({ at: 'receipt', token: t.token })}>
                <span><b>{prettyPlate(t.plate)}</b><small>Parked since {fmtTime(t.entryAt)}</small></span><b className="num">{rupees(billFor(db, t, now).duePaise)}</b></button>)}
              {plans.pass && <PassCard pass={plans.pass} />}
              {plans.booking && <button className="ca-old" onClick={() => go({ at: 'book' })}><span><b>Space booked</b><small>{plans.booking.day}, {plans.booking.time}</small></span><b>View</b></button>}
              {garage.cars.length > 0 && <section><h2>My cars</h2>
                {garage.cars.map(c => <label key={c.plate} className="ca-car">
                  <span><b>{prettyPlate(c.plate)}</b><small>{c.mine ? 'Receipts save by themselves' : 'Not saving new receipts'}</small></span>
                  <input type="checkbox" role="switch" checked={c.mine} onChange={e => setGarage(answerCar(garage, c.plate, e.target.checked, Date.now()))} />
                </label>)}</section>}
            </main></>}
    <nav className="ca-nav" aria-label="Main">{TABS.map(([at, text, icon]) => <button key={at} aria-current={screen.at === at ? 'page' : undefined} onClick={() => go({ at })}><Ico n={icon} size={24} />{text}</button>)}</nav>
  </div>
}

function Bar({ title, back }: { title: string; back: () => void }) {
  return <header className="ca-bar"><button onClick={back} aria-label="Back"><Ico n="back" size={24} /></button><h1>{title}</h1></header>
}

function Active({ db, t, now, open }: { db: DB; t: Ticket; now: number; open: () => void }) {
  const due = billFor(db, t, now).duePaise
  return <button className="ca-active" onClick={open}>
    <span className="ca-plate">{prettyPlate(t.plate)}</span>
    <b className="ca-amt num">{t.status === 'paid' ? 'Paid' : due ? rupees(due) : 'Free now'}</b>
    <span>Parked since {fmtTime(t.entryAt)}</span>
    <span className="ca-open">Open receipt</span>
  </button>
}

export function AskCar({ plate, answer }: { plate: string; answer: (mine: boolean) => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current; d?.showModal(); return () => d?.close() }, [])
  return <dialog ref={ref} className="ca-ask" aria-labelledby="ca-ask-h" onCancel={e => e.preventDefault()}>
    <span className="ca-plate">{prettyPlate(plate)}</span>
    <h2 id="ca-ask-h">Is this your car?</h2>
    <p>If yes, its next receipts save by themselves and you get a message each time it is parked.</p>
    <button className="ca-main" onClick={() => answer(true)}>Yes, it is mine</button>
    <button className="ca-second" onClick={() => answer(false)}>No, save only this receipt</button>
  </dialog>
}
