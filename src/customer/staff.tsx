// Design of the staff side of booking and pass: what the gate POS, the ANPR gate and the Owner will see.
// Built from the live POS and dashboard styles, with sample data. No gate, camera or server is connected.
import { useEffect, useState, type ReactNode } from 'react'
import { activeTariff, fmtDate, fmtTime, prettyPlate, rupees, type DB } from '../engine'
import { Ico, Pill, QR, useNow } from '../ui'
import { TYPES } from './next'

const DAY = 86400_000, CAR = 'GA07AB1234'
const until = () => fmtDate(Date.now() + 30 * DAY)

function GateScreen({ flow, children }: { flow?: string; children: ReactNode }) {
  const now = useNow(30000)
  return <div className="screen pv-staff"><header className="gh gh-entry">
    <div className="gh-row"><span className="gh-brand"><img className="parker-logo" src="parker-logo.png" alt="PARKER" /></span><span className="gh-time num">{fmtTime(now)}</span><span className="gh-net"><i />Online</span></div>
    <div className="gh-flow entry"><Ico n="scan" size={18} />Entry gate{flow && <small>· {flow}</small>}</div>
  </header><main className="content">{children}</main></div>
}

/** The Entry screen of today with one new thing: it knows the car has a pass or a booking. */
export function PosGate({ db, booked }: { db: DB; booked?: boolean }) {
  const [saved, setSaved] = useState<number>()
  const tv = activeTariff(db)
  if (saved) return <GateScreen flow="Parking slip"><div className="stack paper-screen">
    <div className="paper-full"><div className="slip" aria-label="Entry slip preview">
      <b className="slip-h">{db.settings.operator}</b><div>{db.settings.siteName}</div><hr />
      <div className="slip-big">PARKING SLIP</div>
      <div className="slip-plate"><i>IND</i>{prettyPlate(CAR)}</div>
      <div className="slip-row"><span>Vehicle</span><b>Car</b></div>
      <div className="slip-row"><span>Date</span><b>{fmtDate(saved)}</b></div><div className="slip-row"><span>Time in</span><b>{fmtTime(saved)}</b></div><hr />
      {booked ? <><div className="slip-row"><span>Booked and paid</span><b>4 hours · ₹70</b></div><div className="slip-rules"><b>NOTHING TO PAY FOR 4 HOURS</b><br />Extra time is charged at exit.</div></>
        : <><div className="slip-row"><span>Monthly pass</span><b>till {until()}</b></div><div className="slip-rules"><b>NOTHING TO PAY</b><br />This car has a pass.</div></>}
      <div className="slip-qr-row"><QR text="sample-slip" size={92} /><span>Scan to see your receipt.</span></div>
    </div></div>
    <div className="actionbar duo"><button className="btn btn-ghost btn-xl"><Ico n="print" size={22} /> Reprint</button><button className="btn btn-primary btn-xl" onClick={() => setSaved(undefined)}><Ico n="check" size={22} /> Next vehicle</button></div>
  </div></GateScreen>
  return <GateScreen><div className="stack">
    <div className="card">
      <button className="btn btn-primary btn-xl"><Ico n="scan" size={26} /> Scan plate</button>
      <label className="lbl" htmlFor="pv-plate">Vehicle number</label>
      <input id="pv-plate" className="field plate-field" value={prettyPlate(CAR)} readOnly />
      <div className="pv-found"><Ico n="check" size={26} /><div>{booked ? <><b>Booked, {rupees(7000)} paid</b><span>10:00 am today, 4 hours</span></> : <><b>Monthly pass</b><span>Valid till {until()}. Nothing to pay.</span></>}</div></div>
    </div>
    <div className="card"><span className="lbl">Vehicle type</span><div className="cats">{db.categories.filter(c => c.active).map(c => <button key={c.id} className={'cat' + (c.id === 'car' ? ' on' : '')} aria-pressed={c.id === 'car'}>
      <span className={'cat-ico v-' + c.id}><Ico n={c.icon} size={34} /></span><span className="cat-name">{c.name}</span><span className="cat-rate"><b className="num">{rupees(tv.rates[c.id].firstPaise)}</b><em>/ {tv.rates[c.id].firstHours}h</em></span></button>)}</div></div>
    <div className="actionbar"><button className="btn btn-primary btn-xl" onClick={() => setSaved(Date.now())}><Ico n="check" size={24} /> Save entry</button></div>
  </div></GateScreen>
}

/** The screen beside the boom barrier. Nobody touches it unless the camera cannot find a pass. */
export function AnprGate({ byHand }: { byHand: () => void }) {
  const [bad, setBad] = useState(false)
  const [ready, setReady] = useState(false)
  useEffect(() => { if (ready) return; const t = setTimeout(() => setReady(true), 1400); return () => clearTimeout(t) }, [ready])
  const now = Date.now()
  const again = (b: boolean) => { setBad(b); setReady(false) }
  return <GateScreen flow="Camera"><div className="stack">
    <div className="card pv-cam-card">
      <figure className="pv-lens"><span className={'pv-photo' + (bad ? ' blur' : '')}><i>IND</i>{prettyPlate(CAR)}</span><figcaption>Camera 1 · {fmtTime(now)}</figcaption></figure>
      <div role="status" className={'pv-result ' + (!ready ? 'wait' : bad ? 'stop' : 'go')}><Ico n={!ready ? 'scan' : bad ? 'warn' : 'check'} size={34} />
        <div><b>{!ready ? 'Reading the number' : bad ? 'Gate stays closed' : 'Gate opened'}</b><span>{!ready ? 'One moment' : bad ? 'The number is not clear. Make the entry by hand.' : 'Monthly pass. No slip needed.'}</span></div></div>
      {ready && bad && <button className="btn btn-primary btn-xl" onClick={byHand}><Ico n="scan" size={24} /> Enter by hand</button>}
    </div>
    <div className="card"><h2>Last cars</h2>{[[bad ? 'GA06EF4411' : CAR, 'Monthly pass', 0], ['GA03CD5678', 'Slip given', 4], ['GA08GH2020', 'Yearly pass', 9], ['MH07JK3131', 'Booked', 15]].slice(ready && !bad ? 0 : 1).map(([p, k, m]) =>
      <div key={p} className="listrow static"><b>{prettyPlate(String(p))}</b><span>{fmtTime(now - Number(m) * 60000)}</span><Pill tone={k === 'Slip given' ? 'mute' : 'ok'}>{k}</Pill></div>)}</div>
    <div className="pv-try"><button className="btn btn-ghost" onClick={() => again(false)}>Next car</button><button className="btn btn-ghost" onClick={() => again(true)}>Dirty plate</button></div>
  </div></GateScreen>
}

/** Owner dashboard: a "Passes" and a "Bookings" tab beside today's tabs. */
export function OwnerPlans({ db }: { db: DB }) {
  const [tab, setTab] = useState<'passes' | 'bookings' | 'rates'>('passes')
  const [spaces, setSpaces] = useState(10)
  const [sent, setSent] = useState<string[]>([])
  const passes = [['GA08GH2020', 'Yearly', 212], [CAR, 'Monthly', 30], ['GA06EF4411', 'Monthly', 5], ['GA01LM7788', 'Weekly', 2]] as const
  return <div className="screen pv-staff"><header className="hero"><div className="hero-row"><div className="brand"><img className="parker-logo" src="parker-logo.png" alt="PARKER" /></div></div>
    <h1>Owner dashboard</h1><p>{db.settings.siteName}</p></header>
    <main className="content"><div className="owner">
      <nav className="tabs" aria-label="Owner sections">{([['passes', 'Passes', 'key'], ['bookings', 'Bookings', 'clock'], ['rates', 'Rates', 'rupee']] as const).map(([k, l, i]) => <button key={k} className={'tab' + (tab === k ? ' on' : '')} aria-current={tab === k} onClick={() => setTab(k)}><Ico n={i} size={18} />{l}</button>)}</nav>
      <div className="owner-panel"><div className="stack">
        {tab === 'passes' && <><div className="kpis"><div className="kpi kpi-info"><div className="kpi-l">Active passes</div><div className="kpi-v num">4</div></div><div className="kpi kpi-warn"><div className="kpi-l">Ending in 7 days</div><div className="kpi-v num">2</div></div></div>
          <div className="card"><h2>Passes</h2><div className="free-list">{passes.map(([p, k, d]) => <div key={p} className="free-row"><div><b>{prettyPlate(p)}</b><span className="muted small">{k} · {d} days left</span></div>
            {d <= 7 ? <button className="btn btn-ghost fit" disabled={sent.includes(p)} onClick={() => setSent([...sent, p])}>{sent.includes(p) ? 'Sent' : 'Remind'}</button> : <Pill tone="ok">Active</Pill>}</div>)}</div></div></>}
        {tab === 'bookings' && <><div className="card"><h2>Spaces for booking</h2><div className="pv-count"><button className="btn btn-ghost" aria-label="Fewer" disabled={!spaces} onClick={() => setSpaces(spaces - 1)}>−</button><b className="num">{spaces}</b><button className="btn btn-ghost" aria-label="More" onClick={() => setSpaces(spaces + 1)}>+</button></div><p className="tiny muted">The rest stay open for cars that come without booking.</p></div>
          <div className="card"><h2>Tomorrow</h2><div className="free-list">{[[CAR, '10:00 am, 4 hours', '₹70'], ['MH07JK3131', '12:00 pm, 8 hours', '₹150'], ['GA01LM7788', '6:00 pm, 2 hours', '₹30']].map(([p, w, r]) => <div key={p} className="free-row"><div><b>{prettyPlate(p)}</b><span className="muted small">{w}</span></div><b className="num">{r}</b></div>)}</div></div></>}
        {tab === 'rates' && <div className="card stack"><h2>Pass rates for a car</h2>{TYPES.map(t => <label key={t.name} className="pv-rate"><span>{t.name}<small>{t.days} days</small></span><input className="field small-field num" inputMode="numeric" defaultValue={t.paise / 100} aria-label={t.name + ' rate in rupees'} /></label>)}<button className="btn btn-primary">Save rates</button></div>}
      </div></div>
    </div></main></div>
}
