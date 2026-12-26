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
import { answerCar, collectVisits, newGarage, scanSlip, type Garage } from './garage'
import type { Plans } from './next'
import { AnprGate, OwnerPlans, PosGate } from './staff'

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

const STEPS = [
  { tab: 'Receipt', title: 'Slip scan karo, receipt dekho', now: true, rows: [['Customer', 'Slip ka QR scan karta hai. Receipt bina login ke khulti hai.'], ['Login', 'Neeche "Login to access other features" dabata hai. Receipt save ho jati hai.'], ['Meri gaadi', 'Ek baar poochte hain: "Is this your car?" Haan bola to aage ki receipts apne aap aati hain.']] },
  { tab: 'Gaadi aayi', title: 'Gaadi aate hi message', now: true, rows: [['Gate', 'POS par wahi gaadi number aata hai.'], ['Customer', 'Usko message jata hai aur nayi receipt apne aap save hoti hai.'], ['Fayda', 'Koi aur gaadi le gaya ho to bhi turant pata chalta hai.']] },
  { tab: 'Booking', title: 'Ghar se jagah book karo', now: false, rows: [['Customer', 'Din, time aur kitne ghante, ye chun kar pehle hi pay karta hai.'], ['Gate', 'Number milte hi "Booked" dikhta hai. Slip par ₹0 baaki. Zyada ruka to sirf extra time ka paisa.'], ['Owner', 'Aap tay karte ho kitni jagah booking ke liye hai. Aane ke time se 30 minute tak jagah rokte hain.']] },
  { tab: 'Pass', title: 'Roz aane walon ka pass', now: false, rows: [['Customer', 'Hafte, mahine, 3 mahine ya saal ka pass leta hai. Pass gaadi number se judta hai.'], ['Yaad dilana', 'Khatam hone se 7 din pehle message, aur ek button se renew.'], ['Owner', 'Aap rate rakhte ho aur dekhte ho kaunse pass chalu hain aur kaunse khatam ho rahe hain.']] },
  { tab: 'Gate par', title: 'Pass ya booking wali gaadi gate par', now: false, rows: [['POS gate', 'Number scan karte hi pass ya booking apne aap dikhti hai. Slip milti hai, paisa nahi lagta.'], ['ANPR gate', 'Camera number padhta hai aur gate khulta hai. Slip nahi chahiye.'], ['Number saaf na ho', 'Gate band rehta hai. Attendant haath se entry karta hai.']] },
  { tab: 'Owner', title: 'Aapke dashboard mein', now: false, rows: [['Passes', 'Kiske paas pass hai aur kiska khatam ho raha hai. "Remind" se message jata hai.'], ['Bookings', 'Kal kaun aa raha hai, aur kitni jagah booking ke liye rakhni hai.'], ['Pass rates', 'Rate aap khud badalte ho.']] },
]

function Preview() {
  const db = useDB()
  const [step, setStep] = useState(0)
  const [view, setView] = useState<'camera' | 'receipt' | 'site'>('camera') // phone camera, receipt without login, website
  const [garage, setGarage] = useState<Garage>()
  const [plans, setPlans] = useState<Plans>({})
  const [screen, setScreen] = useState<Screen>({ at: 'home' })
  const [plate, setPlate] = useState(MINE)
  const [note, setNote] = useState<Ticket>()
  const [gate, setGate] = useState<'pass' | 'booking' | 'anpr'>('pass')
  const latest = (p: string) => db.tickets.filter(t => t.plate === p).sort((a, b) => b.entryAt - a.entryAt)[0]

  /** Signed in: the receipt opens inside the account. Not signed in: it opens as today, with the login bar. */
  const open = (account = garage) => {
    if (!account) { setView('receipt'); return }
    const t = latest(plate)
    const { garage: next, ask } = scanSlip(account, t)
    setGarage(next); setScreen({ at: 'receipt', token: t.token, ask }); setView('site')
  }
  const login = () => { const g = newGarage('Sample Customer'); if (view === 'receipt') open(g); else { setGarage(g); setScreen({ at: 'home' }) } }
  const logout = () => { setGarage(undefined); setPlans({}); setScreen({ at: 'home' }); setNote(undefined) }
  /** Later steps start from a customer who has already said the car is theirs. */
  const known = () => {
    if (garage?.cars.some(c => c.plate === MINE && c.mine)) return garage
    return answerCar(scanSlip(garage ?? newGarage('Sample Customer'), latest(MINE)).garage, MINE, true, Date.now())
  }
  const arrive = () => {
    const next: DB = structuredClone(db)
    const old = next.tickets.find(t => t.plate === MINE && t.status === 'inside')
    if (old) { runAction(next, 'sunil', takeCash, old.id, old.rev, billFor(next, old, Date.now()).duePaise); runAction(next, 'sunil', recordExit, old.id) }
    enter(next, MINE, 'car', 0)
    store(next)
    const { garage: g, arrived } = collectVisits(known(), next.tickets)
    setGarage(g); setNote(arrived[0]); setScreen({ at: 'home' })
  }
  const pick = (i: number) => {
    setStep(i); setNote(undefined)
    if (i === 0) { setPlate(MINE); setView('camera'); return }
    setView('site')
    if (i === 1) { arrive(); return }
    setGarage(known())
    if (i < 4) setScreen({ at: i === 2 ? 'book' : 'pass' })
  }
  const reset = () => { start(); logout(); pick(0) }

  const slip = <><div className="pv-view"><div className="pv-slip"><b>PARKER</b><QR text={'sample-slip-' + plate} size={150} /><b>{prettyPlate(plate)}</b><small>Sample slip</small></div></div>
    <div className="pv-act"><button className="ca-main" onClick={() => open()}>Open receipt</button>
      <button className="ca-second" onClick={() => setPlate(plate === MINE ? FRIEND : MINE)}>{plate === MINE ? 'Try a friend\'s slip' : 'Try my slip'}</button></div></>
  const current = latest(plate), s = STEPS[step]
  return <div className="pv">
    <nav className="pv-tabs" aria-label="Features">{STEPS.map((x, i) => <button key={x.tab} aria-current={i === step ? 'step' : undefined} onClick={() => pick(i)}>{x.tab}</button>)}</nav>
    <section className="pv-plan">
      <h1>{s.title}</h1>
      <p className={s.now ? 'pv-when' : 'pv-when later'}>{s.now ? 'Pehle ye banega' : 'Uske baad banega'}</p>
      <dl>{s.rows.map(([who, what]) => <div key={who}><dt>{who}</dt><dd>{what}</dd></div>)}</dl>
      <p className="pv-small">Sample data hai. Login, camera, payment aur gate abhi asli nahi hain. <button onClick={reset}>Shuru se dekho</button></p>
    </section>
    <div className="pv-phone"><div className="pv-in" key={step + gate}>
      {note && view === 'site' && step < 4 && <button className="pv-note" onClick={() => { setScreen({ at: 'receipt', token: note.token }); setNote(undefined) }}>
        <b>Your car is parked</b><span>{prettyPlate(note.plate)} entered now. Tap to open the receipt.</span></button>}
      {step === 5 ? <OwnerPlans db={db} /> : step === 4 ? <><div className="pv-switch">{([['pass', 'POS, pass'], ['booking', 'POS, booking'], ['anpr', 'ANPR, pass']] as const).map(([k, text]) => <button key={k} aria-pressed={gate === k} onClick={() => setGate(k)}>{text}</button>)}</div>
        {gate === 'anpr' ? <AnprGate byHand={() => setGate('pass')} /> : <PosGate key={gate} db={db} booked={gate === 'booking'} />}</>
        : view === 'camera' ? <div className="ca ca-scan"><p className="pv-cam">Phone camera</p>{slip}</div>
          : view === 'receipt' ? <div className="ca"><header className="ca-top"><img className="ca-logo" src="parker-logo.png" alt="PARKER" /><b>Your parking ticket</b></header>
            <main className="ca-receipt"><Customer db={publicView(db, current)} token={current.token} /></main><LoginBar onGoogle={login} /></div>
            : !garage ? <SiteHome onGoogle={login} onScan={() => setView('camera')} />
              : <CustomerApp db={db} garage={garage} setGarage={setGarage} screen={screen} go={setScreen} onSignOut={logout} scanner={slip} plans={plans} setPlans={setPlans} />}
    </div></div>
  </div>
}
createRoot(document.getElementById('root')!).render(<StrictMode><Preview /></StrictMode>)
