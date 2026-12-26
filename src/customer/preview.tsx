// Owner's preview of the customer website: sample data in this browser, no server, no real sign-in, no real camera.
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/inter/latin-800.css'
import '../tokens.css'
import '../base.css'
import '../app.css'
import '../pos.css'
import '../care.css'
import './customer.css'
import { createEntry, prettyPlate, recordExit, runAction, save, seed, takeCash, billFor, type DB, type Ticket } from '../engine'
import { Customer } from '../Gate'
import { QR, useDB } from '../ui'
import { CustomerApp, LoginBar, SiteHome, type Screen } from './CustomerApp'
import { collectVisits, newGarage, scanSlip, type Garage } from './garage'

const MINE = 'GA07AB1234', FRIEND = 'GA03CD5678'
const enter = (db: DB, plate: string, type: string, minutesAgo: number) => {
  const { ticket } = runAction(db, 'ravi', createEntry, plate, type, 0)
  ticket.entryAt -= minutesAgo * 60_000
  return ticket
}
const store = (db: DB) => { save(db); dispatchEvent(new Event('parking-change')) }
function start() {
  const db = seed(false)
  db.settings = { ...db.settings, siteName: 'Sample Parking, Goa', operator: 'PARKER sample', address: '', phone: '' }
  enter(db, MINE, 'car', 50); enter(db, FRIEND, 'bike', 20)
  store(db)
}
start()
/** The server hides most of the number on the public page; do the same here. */
const publicView = (db: DB, t: Ticket): DB => ({ ...db, tickets: [{ ...t, plate: '••••' + t.plate.slice(-4) }] })

function Preview() {
  const db = useDB()
  const [view, setView] = useState<'camera' | 'receipt' | 'site'>('camera') // phone camera, receipt without login, website
  const [garage, setGarage] = useState<Garage>()
  const [screen, setScreen] = useState<Screen>({ at: 'home' })
  const [plate, setPlate] = useState(MINE)
  const [note, setNote] = useState<Ticket>()
  const [hint, setHint] = useState('')
  const latest = (p: string) => db.tickets.filter(t => t.plate === p).sort((a, b) => b.entryAt - a.entryAt)[0]
  const show = (v: typeof view) => { setView(v); setHint('') }
  const own = garage?.cars.some(c => c.plate === MINE && c.mine)

  /** Signed in: the receipt opens inside the account. Not signed in: it opens as today, with the login bar. */
  const open = (account = garage) => {
    if (!account) { show('receipt'); return }
    const t = latest(plate)
    const { garage: next, ask } = scanSlip(account, t)
    setGarage(next); setScreen({ at: 'receipt', token: t.token, ask }); show('site')
  }
  const login = () => { const g = newGarage('Sample Customer'); if (view === 'receipt') open(g); else { setGarage(g); setScreen({ at: 'home' }); setHint('') } }
  const logout = () => { setGarage(undefined); setScreen({ at: 'home' }); setNote(undefined) }
  const comeAgain = () => {
    if (!garage || !own) { setView('site'); setHint('Pehle login karke slip scan karo, phir "Yes, it is mine" dabao.'); return }
    const next: DB = structuredClone(db)
    const old = next.tickets.find(t => t.plate === MINE && t.status === 'inside')
    if (old) { runAction(next, 'sunil', takeCash, old.id, old.rev, billFor(next, old, Date.now()).duePaise); runAction(next, 'sunil', recordExit, old.id) }
    enter(next, MINE, 'car', 0)
    store(next)
    const { garage: g, arrived } = collectVisits(garage, next.tickets)
    setGarage(g); setNote(arrived[0]); setScreen({ at: 'home' }); show('site')
  }
  const reset = () => { start(); logout(); setPlate(MINE); show('camera') }

  const slip = <><div className="pv-view"><div className="pv-slip"><b>PARKER</b><QR text={'sample-slip-' + plate} size={150} /><b>{prettyPlate(plate)}</b><small>Sample slip</small></div></div>
    <div className="pv-act"><button className="ca-main" onClick={() => open()}>Open receipt</button>
      <button className="ca-second" onClick={() => setPlate(plate === MINE ? FRIEND : MINE)}>{plate === MINE ? 'Try a friend\'s slip' : 'Try my slip'}</button></div></>
  const current = latest(plate)
  return <>
    <div className="pv">
      <h1>Customer website ka test</h1>
      <p>Sample data hai. Asli Google login, camera aur payment abhi nahi jude.</p>
      <div className="pv-tabs">
        <button aria-pressed={view !== 'site'} onClick={() => show('camera')}>Slip scan</button>
        <button aria-pressed={view === 'site'} onClick={() => { setScreen({ at: 'home' }); show('site') }}>Website</button>
        <button onClick={comeAgain}>Gaadi phir aayi</button>
      </div>
      {hint && <p className="pv-hint" role="status">{hint}</p>}
    </div>
    <div className="pv-phone">
      {note && view === 'site' && <button className="pv-note" onClick={() => { setScreen({ at: 'receipt', token: note.token }); setNote(undefined) }}>
        <b>Your car is parked</b><span>{prettyPlate(note.plate)} entered now. Tap to open the receipt.</span></button>}
      {view === 'camera' ? <div className="ca ca-scan"><p className="pv-cam">Phone camera</p>{slip}</div>
        : view === 'receipt' ? <div className="ca"><header className="cp-head"><img className="parker-logo" src="parker-logo.png" alt="PARKER" /><div><b>Your parking ticket</b><small>{db.settings.siteName}</small></div></header>
          <main className="ca-receipt"><Customer db={publicView(db, current)} token={current.token} /></main><LoginBar onGoogle={login} /></div>
          : !garage ? <SiteHome onGoogle={login} onScan={() => show('camera')} />
            : <CustomerApp db={db} garage={garage} setGarage={setGarage} screen={screen} go={setScreen} onSignOut={logout} scanner={slip} />}
    </div>
    <p className="pv pv-end"><button onClick={reset}>Shuru se dekho</button></p>
  </>
}
createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>)
