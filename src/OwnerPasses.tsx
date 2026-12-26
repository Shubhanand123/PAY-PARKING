import { useState } from 'react'
import { setBookingSpaces, setPassPrices } from './actions'
import { fmtDT, fmtDate, prettyPlate, rupees, type DB, type Staff } from './engine'
import { PLANS, type PassPrices } from './passes'
import { Ico, Pill } from './ui'

type Toast = (message: string, bad?: boolean) => void
const DAY = 24 * 3600_000

/** Passes and bookings sold on parkerparking.com: prices, spaces, and who has what. */
export function Passes({ db, me, toast }: { db: DB; me: Staff; toast: Toast }) {
  const kinds = db.categories.filter(c => c.active), kind = (id: string) => db.categories.find(c => c.id === id)?.name ?? id
  // Kept as typed text, so a half-typed number is not changed while typing.
  const [prices, setPrices] = useState(() => Object.fromEntries(PLANS.flatMap(p => kinds.map(c => [p.id + ' ' + c.id, db.passPrices?.[p.id]?.[c.id] ? String(db.passPrices[p.id][c.id] / 100) : '']))))
  const [spaces, setSpaces] = useState(() => Object.fromEntries(kinds.map(c => [c.id, db.bookingSpaces?.[c.id] ? String(db.bookingSpaces[c.id]) : ''])))
  const [busy, setBusy] = useState(false)
  const now = Date.now(), all = db.passes ?? []
  const running = all.filter(p => p.till >= now).sort((a, b) => a.till - b.till), ended = all.filter(p => p.till < now).sort((a, b) => b.till - a.till)
  const coming = (db.bookings ?? []).filter(b => b.status === 'booked' && b.at + b.hours * 3600_000 > now).sort((a, b) => a.at - b.at)
  const past = (db.bookings ?? []).filter(b => !coming.includes(b)).sort((a, b) => b.at - a.at)
  const sold = all.filter(p => p.at > now - 30 * DAY)
  const badPrice = Object.values(prices).some(v => v && !(Number.isInteger(Number(v)) && Number(v) >= 0)), badSpace = Object.values(spaces).some(v => v && !(Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 5000))
  const save = async (run: () => Promise<unknown>, done: string) => {
    setBusy(true)
    try { await run(); toast(done) } catch (error) { toast((error as Error).message, true) } finally { setBusy(false) }
  }
  const savePrices = () => {
    const next: PassPrices = {}
    for (const p of PLANS) for (const c of kinds) { const v = Math.round(Number(prices[p.id + ' ' + c.id])) * 100; if (v) (next[p.id] ??= {})[c.id] = v }
    return save(() => setPassPrices(me.id, next), Object.keys(next).length ? 'Pass prices are on the website' : 'Pass sales are off')
  }
  const saveSpaces = () => {
    const next = Object.fromEntries(kinds.map(c => [c.id, Math.round(Number(spaces[c.id]))]).filter(([, n]) => n))
    return save(() => setBookingSpaces(me.id, next), Object.keys(next).length ? 'Booking is open on the website' : 'Booking is off')
  }
  return (
    <div className="stack">
      <div className="kpis">
        <div className="kpi kpi-info"><span className="kpi-ico"><Ico n="key" /></span><div className="kpi-l">Passes running</div><div className="kpi-v num">{running.length}</div><div className="kpi-s">{running.filter(p => p.till < now + 7 * DAY).length} end within 7 days</div></div>
        <div className="kpi"><span className="kpi-ico"><Ico n="rupee" /></span><div className="kpi-l">Pass sales</div><div className="kpi-v num">{rupees(sold.reduce((s, p) => s + p.paise, 0))}</div><div className="kpi-s">{sold.length} sold in 30 days, paid by Razorpay</div></div>
        <div className="kpi"><span className="kpi-ico"><Ico n="car" /></span><div className="kpi-l">Bookings to come</div><div className="kpi-v num">{coming.length}</div><div className="kpi-s">{rupees(coming.reduce((s, b) => s + b.paise, 0))} paid ahead</div></div>
      </div>
      <div className="card">
        <h2>Pass prices</h2>
        <p className="muted small">Customers buy these on parkerparking.com. Leave a box empty and that pass is not sold. A new price is only for new passes.</p>
        <div className="table-card"><table className="tbl rates">
          <thead><tr><th>Vehicle</th>{PLANS.map(p => <th key={p.id}>{p.name} ₹</th>)}</tr></thead>
          <tbody>{kinds.map(c => <tr key={c.id}><td><Ico n={c.icon} size={18} /> {c.name}</td>{PLANS.map(p => <td key={p.id}><input type="number" min={0} step={1} inputMode="numeric" className="field small-field" aria-label={`${c.name}, ${p.name}`} value={prices[p.id + ' ' + c.id]} onChange={e => setPrices(x => ({ ...x, [p.id + ' ' + c.id]: e.target.value }))} /></td>)}</tr>)}</tbody>
        </table></div>
        {badPrice && <p className="small">Use whole rupees.</p>}
        <div className="toolbar"><button className="btn btn-primary fit" disabled={busy || badPrice} onClick={() => void savePrices()}>Save pass prices</button></div>
      </div>
      <div className="card">
        <h2>Spaces for booking</h2>
        <p className="muted small">How many vehicles of each type can be booked at the same time. Keep these spaces free at the site. Empty means no booking. The price is your normal rate, paid ahead.</p>
        <div className="table-card"><table className="tbl rates">
          <thead><tr><th>Vehicle</th><th>Spaces</th></tr></thead>
          <tbody>{kinds.map(c => <tr key={c.id}><td><Ico n={c.icon} size={18} /> {c.name}</td><td><input type="number" min={0} max={5000} step={1} inputMode="numeric" className="field small-field" aria-label={`${c.name} spaces`} value={spaces[c.id]} onChange={e => setSpaces(x => ({ ...x, [c.id]: e.target.value }))} /></td></tr>)}</tbody>
        </table></div>
        {badSpace && <p className="small">Use whole numbers up to 5000.</p>}
        <div className="toolbar"><button className="btn btn-primary fit" disabled={busy || badSpace} onClick={() => void saveSpaces()}>Save spaces</button></div>
      </div>
      <div className="grid2">
        <div className="card">
          <h2>Passes <span className="muted">({running.length})</span></h2>
          {!running.length && <p className="muted">No pass is running.</p>}
          <div className="free-list">{running.map(p => <div key={p.id} className="free-row"><div><b>{prettyPlate(p.plate)}</b><span className="muted small">{kind(p.category)}, {p.name}, {rupees(p.paise)}. Till {fmtDate(p.till)}. {p.no}</span></div>
            {p.from > now ? <Pill tone="mute">Starts {fmtDate(p.from)}</Pill> : <Pill tone={p.till < now + 7 * DAY ? 'warn' : 'ok'}>{Math.ceil((p.till - now) / DAY)} days left</Pill>}</div>)}</div>
          {ended.length > 0 && <details className="removed"><summary className="small muted">Ended ({ended.length})</summary>{ended.slice(0, 100).map(p => <div key={p.id} className="small muted">{prettyPlate(p.plate)}, {p.name}, {rupees(p.paise)}, ended {fmtDate(p.till)}</div>)}</details>}
        </div>
        <div className="card">
          <h2>Bookings <span className="muted">({coming.length})</span></h2>
          {!coming.length && <p className="muted">No booking to come.</p>}
          <div className="free-list">{coming.map(b => <div key={b.id} className="free-row"><div><b>{prettyPlate(b.plate)}</b><span className="muted small">{kind(b.category)}, {fmtDT(b.at)}, {b.hours} h</span></div><Pill tone="ok">{b.paise ? rupees(b.paise) + ' paid' : 'On pass'}</Pill></div>)}</div>
          {past.length > 0 && <details className="removed"><summary className="small muted">Earlier ({past.length})</summary>{past.slice(0, 100).map(b => <div key={b.id} className="small muted">{prettyPlate(b.plate)}, {fmtDT(b.at)}, {b.hours} h, {b.status === 'used' ? 'came' : b.status === 'cancelled' ? 'cancelled, money returned' : 'did not come'}</div>)}</details>}
        </div>
      </div>
      <p className="tiny muted">Pass money goes to your Razorpay account and is shown only here, not in the day closing. Booking money is added to the ticket when the vehicle comes in.</p>
    </div>
  )
}
