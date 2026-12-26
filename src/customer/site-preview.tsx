// Owner's test copy of the website: sample data in this browser, no server, no real login, no real camera.
import { StrictMode, useEffect, useState, type MouseEvent } from 'react'
import { createRoot } from 'react-dom/client'
import '../tokens.css'
import '../base.css'
import '../app.css'
import '../pos.css'
import '../care.css'
import { billFor, createEntry, prettyPlate, recordExit, runAction, save, seed, takeCash, type DB, type Ticket } from '../engine'
import { useDB } from '../ui'
import { answerCar, collectVisits, newGarage, scanSlip, type Garage } from './garage'
import type { Plans } from './next'
import { PaperSlip, Site, type Route } from './Site'

const MINE = 'GA07AB1234', FRIEND = 'GA03CD5678', NAME = 'Sample Customer'
const leave = (db: DB, t: Ticket) => { runAction(db, 'sunil', takeCash, t.id, t.rev, billFor(db, t, Date.now()).duePaise); runAction(db, 'sunil', recordExit, t.id) }
const enter = (db: DB, plate: string, type: string, minutesAgo: number) => { const { ticket } = runAction(db, 'ravi', createEntry, plate, type, 0); ticket.entryAt -= minutesAgo * 60_000; return ticket }
const store = (db: DB) => { save(db); dispatchEvent(new Event('parking-change')) }
function start() {
  const db = seed(false)
  db.settings = { ...db.settings, siteName: 'Sample Parking, Goa', operator: 'PARKER', address: '', phone: '', gstin: '' }
  enter(db, MINE, 'car', 50); enter(db, FRIEND, 'bike', 20)
  store(db)
}
start()

function Preview() {
  const db = useDB()
  const [hash, setHash] = useState(location.hash)
  const [garage, setGarage] = useState<Garage>()
  const [plans, setPlans] = useState<Plans>({})
  const [token, setToken] = useState<string>()
  const [pending, setPending] = useState(false) // a slip was opened before login: come back to it
  const [ask, setAsk] = useState(false)
  const [plate, setPlate] = useState(MINE)
  const [note, setNote] = useState<Ticket>()
  const [page, part] = hash.replace(/^#\//, '').split('/')
  const route = (page || 'home') as Route
  useEffect(() => { const f = () => setHash(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => { if (part) document.getElementById(part)?.scrollIntoView(); else scrollTo(0, 0) }, [hash, part])
  const show = (h: string) => { setHash(h); location.hash = h } // state first, so links work even where the page's address cannot change
  const go = (r: Route) => show('#/' + r)
  const link = (e: MouseEvent) => { const h = (e.target as Element).closest('a')?.getAttribute('href'); if (h?.startsWith('#/')) { e.preventDefault(); show(h) } }
  const latest = (p: string) => db.tickets.filter(t => t.plate === p).sort((a, b) => b.entryAt - a.entryAt)[0]
  const ticket = db.tickets.find(t => t.token === token)

  const scan = (t: Ticket, account = garage) => {
    setToken(t.token)
    if (account) { const r = scanSlip(account, t); setGarage(r.garage); setAsk(r.ask) } else setPending(true)
    go('ticket')
  }
  const login = () => { const g = newGarage(NAME); setGarage(g); if (pending && ticket) { setPending(false); scan(ticket, g) } else go('my') }
  const logout = () => { setGarage(undefined); setPlans({}); setNote(undefined); setAsk(false); go('home') }
  const arrive = () => {
    const known = garage?.cars.some(c => c.plate === MINE && c.mine) ? garage : answerCar(scanSlip(garage ?? newGarage(NAME), latest(MINE)).garage, MINE, true, Date.now())
    const next: DB = structuredClone(db), old = next.tickets.find(t => t.plate === MINE && t.status === 'inside')
    if (old) leave(next, old)
    enter(next, MINE, 'car', 0); store(next)
    const r = collectVisits(known, next.tickets)
    setGarage(r.garage); setAsk(false); setNote(r.arrived[0]); go('my')
  }
  const publicDb = { ...db, tickets: ticket ? [{ ...ticket, plate: '••••' + ticket.plate.slice(-4) }] : [] } // the public page hides most of the number
  const slip = { plate, at: latest(plate).entryAt }
  const scanner = <><h1>Point the camera at the QR on your slip</h1><div className="st-view"><PaperSlip db={db} {...slip} /></div>
    <div className="st-cta"><button className="ca-main" onClick={() => scan(latest(plate))}>Open this bill</button><button className="ca-second" onClick={() => setPlate(plate === MINE ? FRIEND : MINE)}>{plate === MINE ? 'Use a friend\'s slip' : 'Use my slip'}</button></div></>
  return <div onClick={link}>
    <div className="st-test"><span>Test, sample data</span><button onClick={arrive}>Car arrives</button><button onClick={() => { start(); setPlate(MINE); setPending(false); logout() }}>Start again</button></div>
    {note && <button className="st-note" onClick={() => { setToken(note.token); setNote(undefined); go('ticket') }}><b>Your car is parked</b><span>{prettyPlate(note.plate)} entered now. Tap to open the receipt.</span></button>}
    <Site db={db} route={route} go={go} ticket={ticket} publicDb={publicDb} ask={ask} setAsk={setAsk} garage={garage} setGarage={setGarage} plans={plans} setPlans={setPlans} onLogin={login} onLogout={logout}
      openTicket={t => { setToken(t.token); setNote(undefined); go('ticket') }} scanner={scanner} slip={slip} />
  </div>
}
createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>)
