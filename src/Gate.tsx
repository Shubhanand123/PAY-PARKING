import { CustomerCare } from './CustomerCare'
import { RazorpayCheckout } from './RazorpayCheckout'
import { PosPay } from './PosPay'
import { apiEnabled, callParking, callParkingPayment } from './parking-api'
import { setBusy as markBusy } from './updater'
import { PlateScanner } from './PlateScanner'
import { warmPlateReader } from './plate-worker'
import { differsByOneConfusableCharacter, ticketTokenFromQr } from './plate-reading'
import { createWedgeReader } from './scanner-wedge'
import { nativeApp, PlateReader, testBuild } from './native'
import { cancelTicket, createEntry, logLookup, markPrinted, recordExit, takeCash } from './actions'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  activeTariff, billFor, billNow, charge, gateQrExpired, gateQrOutdated, istDay, checkPlate, findActiveByPlate, findTicketBySlip, fmtDT, fmtTime, dur,
  isSupportedPlateFormat, normPlate, prepaidPrice, fmtDate, prettyPlate, rupees, freeTitle, freeVehicleFor, paidOnPhone, paidUntil, type DB, type Receipt, type Staff, type Ticket,
} from './engine'
import { activePass, bookingFor, onlineAt } from './passes'
import { gateSpaces } from './spaces'
import { printSlip } from './print'
import { readTicketQuery } from './numbers'
import { Ico, Pill, QR, ticketUrl, useNow } from './ui'
import { saveStart, saveEnd, saveFloat } from './done'
import { cashCelebrate } from './celebrate'
import { alreadyInside, ticketCancelled } from './fx'

// ---------- 58 mm parking slip ----------
/** Top of a slip: the site in big letters, so a slip of one site is not taken for another. Empty lines are left out. */
const SlipHead = ({ s }: { s: { siteName: string; operator: string; address: string; phone: string; gstin?: string } }) => <>
  <b className="slip-h">{s.siteName}</b>
  <div>{s.operator}</div>
  {s.address && <div className="slip-s">{s.address}</div>}
  {s.phone && <div className="slip-s">Ph: {s.phone}</div>}
  {s.gstin && <div className="slip-s">GSTIN: {s.gstin}</div>}
</>
/** The website on the slip. It names passes and booking only when this site sells them. */
function SlipWeb({ db, left }: { db: DB; left?: boolean }) {
  const { pass, book } = onlineAt(db), offers = [book && 'Book a space before you come', pass && 'Weekly and monthly passes'].filter(Boolean)
  return <div className="slip-web"><b>parkerparking.com</b>
    <span>{left ? 'Coming again? Save your car once and' : 'Save your car once and'} its next receipts show up there by themselves.</span>
    {offers.map(x => <span key={String(x)}>{x}</span>)}
  </div>
}

/** The exit receipt exactly as it was saved when the bill was paid. */
function ReceiptCopy({ db, r, t }: { db: DB; r: Receipt; t: Ticket }) {
  const tv = db.tariffs.find(x => x.id === t.tariffId)
  const rt = tv?.rates[t.category]
  const paidBy = (p: Receipt['payments'][number]) => p.kind === 'prepaid' ? p.method === 'razorpay' ? 'Paid in booking' : 'Paid at entry' : p.phone ? `Paid online${p.at ? ' · ' + fmtTime(p.at) : ''}` : p.method === 'razorpay' ? 'Paid by UPI' : 'Paid in cash'
  return (
    <div className="slip" aria-label="Receipt">
      <div className="slip-sim">58 mm</div>
      <img className="slip-logo" src="skc.png" alt="SKC" />
      <SlipHead s={r} />
      <hr />
      <div className="slip-big">{r.free ? r.free.pass ? 'RECEIPT · PASS' : 'RECEIPT · FREE' : 'PAYMENT RECEIPT'}</div>
      <div className="slip-plate"><i>IND</i>{prettyPlate(r.plate)}</div>
      <div className="slip-row"><span>Receipt No.</span><b>{r.receiptNo}</b></div>
      <div className="slip-row"><span>Ticket No.</span><b>{r.ticketId}</b></div>
      <div className="slip-row"><span>Vehicle</span><b>{r.vehicle}</b></div>
      <hr />
      <div className="slip-row"><span>Time in</span><b>{fmtDT(r.entryAt)}</b></div>
      <div className="slip-row"><span>Time out</span><b>{fmtDT(r.billedAt)}</b></div>
      <div className="slip-row"><span>Total stay</span><b>{dur(r.minutes * 60000)}</b></div>
      <hr />
      {r.lines.map((l, i) => <div key={i} className="slip-row"><span>{l.label}</span><b>{l.paise < 0 ? '− ' + rupees(-l.paise) : rupees(l.paise)}</b></div>)}
      <div className="slip-row slip-tot"><span>TOTAL</span><b>{rupees(r.totalPaise)}</b></div>
      {r.payments.length > 0 && <div className="slip-paid-h">PAYMENTS</div>}
      {r.payments.map((p, i) => <div key={i} className="slip-row"><span>{paidBy(p)}</span><b>{rupees(p.amountPaise)}</b></div>)}
      {r.free && <div className="slip-free">{freeTitle(r.free)} · {r.free.reason}<br />{r.free.pass ? 'Nothing to pay' : `${rupees(r.free.waivedPaise)} waived`}</div>}
      <div className="slip-qr-row"><TicketQR token={t.token} /><span><b>Scan for this receipt</b><br />Keep it on your phone, rate your visit or tell us what went wrong.{tv && rt && <><br />Rates: {rupees(rt.firstPaise)} for the first {rt.firstHours}h, then {rupees(rt.perHourPaise)}/hr.</>}</span></div>
      <SlipWeb db={db} left />
      <div className="slip-foot"><b>Thank you for parking with us!</b><br />Drive safe · Issued by {r.issuedBy}</div>
    </div>
  )
}

export function Slip({ db, t, receipt }: { db: DB; t: Ticket; receipt?: boolean }) {
  if (receipt && t.receipt) return <ReceiptCopy db={db} r={t.receipt} t={t} />
  const tv = db.tariffs.find(x => x.id === t.tariffId)!
  const r = tv.rates[t.category]
  const cat = db.categories.find(c => c.id === t.category)
  const pays = db.payments.filter(p => p.ticketId === t.id)
  const b = receipt ? billFor(db, t, t.billedAt ?? Date.now()) : null
  return (
    <div className="slip" aria-label={receipt ? 'Receipt preview' : 'Entry slip preview'}>
      <div className="slip-sim">58 mm</div>
      <img className="slip-logo" src="skc.png" alt="SKC" />
      <SlipHead s={db.settings} />
      <hr />
      <div className="slip-big">{receipt ? 'PAYMENT RECEIPT' : 'PARKING SLIP'}</div>
      <div className="slip-plate"><i>IND</i>{prettyPlate(t.plate)}</div>
      <div className="slip-row"><span>Ticket No.</span><b>{t.id}</b></div>
      {receipt && pays.length > 0 && <div className="slip-row"><span>Receipt No.</span><b>{pays[pays.length - 1].receiptNo}</b></div>}
      <div className="slip-row"><span>Vehicle</span><b>{cat?.name}</b></div>
      <div className="slip-row"><span>Gate</span><b>{t.entryGate}</b></div>
      <hr />
      <div className="slip-row"><span>Date</span><b>{fmtDate(t.entryAt)}</b></div>
      <div className="slip-row"><span>Time in</span><b>{fmtTime(t.entryAt)}</b></div>
      {receipt && t.exitAt && <div className="slip-row"><span>Time out</span><b>{fmtDT(t.exitAt)}</b></div>}
      {receipt && b && <>
        <div className="slip-row"><span>Total stay</span><b>{dur(b.minutes * 60000)}</b></div>
        <hr />
        {b.lines.map((l, i) => <div key={i} className="slip-row"><span>{l.label}</span><b>{rupees(l.paise)}</b></div>)}
        <div className="slip-row slip-tot"><span>TOTAL</span><b>{rupees(t.totalPaise ?? b.totalPaise)}</b></div>
        {pays.map(payment => <div key={payment.id} className="slip-row"><span>{payment.method === 'razorpay' ? 'Paid by UPI' : 'Paid in cash'}</span><b>{rupees(payment.amountPaise)}</b></div>)}
      </>}
      {!receipt && <>
        {t.prepaidHours > 0 && <div className="slip-row"><span>Prepaid</span><b>{t.prepaidHours}h · {rupees(pays[0]?.amountPaise ?? 0)}</b></div>}
        <hr />
        <div className="slip-rules">
          <b>PARKING CHARGES</b><br />
          {rupees(r.firstPaise)} for the first {r.firstHours} {r.firstHours === 1 ? 'hour' : 'hours'}<br />
          Then {rupees(r.perHourPaise)} per hour (or part)<br />
          Free if you leave within {tv.graceMin} min
          {r.capPaise ? <><br />Max {rupees(r.capPaise)} per 24 hours</> : null}
          {t.prepaidHours > 0 && <><br />Prepaid time is not refunded; extra time is charged at exit.</>}
        </div>
      </>}
      <div className="slip-qr-row"><TicketQR token={t.token} /><span>{receipt ? <><b>Scan for this receipt</b><br />Keep it on your phone, rate your visit or tell us what went wrong.</> : <><b>Scan to see your bill</b><br />{db.razorpayEnabled ? 'Pay from your phone before the exit.' : 'See your time and what to pay.'}</>}</span></div>
      <SlipWeb db={db} left={receipt} />
      {!receipt && <div className="slip-foot"><b>Keep this slip safe.</b><br />Show it at the exit gate.<br />Thank you · Drive safe</div>}
    </div>
  )
}

// ---------- entry ----------

const RING = ['#3b6cf0', '#8a63f5', '#16a8a8', '#f59e0b', '#ef4444', '#10b981']
/** Today's collection and the vehicles parked now. Tap for the Daily Summary. */
function DaySummary({ db }: { db: DB }) {
  const now = useNow(30_000)
  const [open, setOpen] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  const drag = useRef<{ y: number; dy: number } | null>(null)
  // Swipe down to close: drag the handle, or pull down when the list is already at the top.
  const onStart = (e: React.TouchEvent) => { if ((sheet.current?.scrollTop ?? 0) <= 0) drag.current = { y: e.touches[0].clientY, dy: 0 } }
  const onMove = (e: React.TouchEvent) => {
    const d = drag.current; if (!d || !sheet.current) return
    d.dy = Math.max(0, e.touches[0].clientY - d.y)
    if (d.dy > 0 && sheet.current.scrollTop <= 0) { sheet.current.style.transition = 'none'; sheet.current.style.transform = `translateY(${d.dy}px)` }
  }
  const onEnd = () => {
    const d = drag.current; drag.current = null; if (!d || !sheet.current) return
    sheet.current.style.transition = 'transform .18s ease-out'
    if (d.dy > 90) { sheet.current.style.transform = 'translateY(100%)'; setTimeout(() => setOpen(false), 170) } else sheet.current.style.transform = ''
  }
  const today = istDay(now)
  const pays = db.payments.filter(p => istDay(p.at) === today)
  const cash = pays.filter(p => p.method === 'cash').reduce((s, p) => s + p.amountPaise, 0)
  const upi = pays.filter(p => p.method !== 'cash').reduce((s, p) => s + p.amountPaise, 0)
  const parked = db.tickets.filter(t => t.status === 'inside' || t.status === 'paid')
  let due = 0
  for (const t of parked) { try { due += billNow(db, t, now).duePaise } catch { /* skip */ } }
  const cats = db.categories.map((c, i) => ({ c, n: parked.filter(t => t.category === c.id).length, color: RING[i % RING.length] }))
  let acc = 0
  const stops = parked.length ? cats.filter(x => x.n).map(x => { const a = acc; acc += x.n / parked.length * 100; return `${x.color} ${a}% ${acc}%` }).join(',') : 'var(--color-border) 0 100%'
  const entries = db.tickets.filter(t => istDay(t.entryAt) === today && t.status !== 'cancelled').length
  const exits = db.tickets.filter(t => t.exitAt && istDay(t.exitAt) === today).length
  return <>
    <button className="oc" onClick={() => setOpen(true)} aria-label="Open daily summary">
      <span className="oc-ring" style={{ background: `conic-gradient(${stops})` }}><span><b className="num">{parked.length}</b><small>parked</small></span></span>
      <span className="oc-text">
        <small>Today's Collection</small>
        <b className="num oc-v">{rupees(cash + upi)}</b>
        <span className="oc-sub num">Cash {rupees(cash)} · UPI {rupees(upi)}</span>
        {due > 0 && <span className="oc-due num">{rupees(due)} due</span>}
        <span className="oc-hint">Tap for full summary</span>
      </span>
    </button>
    {open && <div className="ds-bg" onClick={() => setOpen(false)}>
      <div className="ds" ref={sheet} onClick={e => e.stopPropagation()} onTouchStart={onStart} onTouchMove={onMove} onTouchEnd={onEnd} role="dialog" aria-label="Daily summary">
        <div className="ds-handle"><div className="ds-grab" /><div className="ds-head"><b>Daily Summary</b><span>{fmtDate(now)}</span></div></div>
        <div className="ds-total"><div><small>Total parkings today</small><b className="num">{entries}</b></div><div><span><b className="num">{exits}</b> exited</span><span><b className="num">{parked.length}</b> parked now</span></div></div>
        <div className="ds-money"><div className="g"><small>Cash</small><b className="num">{rupees(cash)}</b></div><div className="b"><small>UPI</small><b className="num">{rupees(upi)}</b></div></div>
        <div className="ds-li"><span>Outstanding (if all exit now)</span><b className="num o">{rupees(due)}</b></div>
        <small className="ds-lbl">PARKED NOW · {parked.length}</small>
        <div className="ds-vg">{cats.filter(x => x.c.active || x.n).map(x => <div key={x.c.id} style={{ color: x.n ? x.color : undefined }}><Ico n={x.c.icon} size={22} /><b className="num">{x.n}</b><span>{x.c.name}</span></div>)}</div>
        <button className="btn btn-ghost" style={{ width: '100%', marginTop: 12 }} onClick={() => setOpen(false)}>Close</button>
      </div>
    </div>}
  </>
}

export function Entry({ db, me, toast, onFlow }: { db: DB; me: Staff; toast: (m: string, bad?: boolean) => void; onFlow?: (flow: string) => void }) {
  useEffect(() => { if (!nativeApp) void warmPlateReader().catch(() => {}) }, [])
  const [plate, setPlate] = useState('')
  const [conf, setConf] = useState<number | null>(null)
  const [cat, setCat] = useState('')
  const [hours, setHours] = useState(1)
  const [paymentTiming, setPaymentTiming] = useState<'before' | 'exit'>('exit')
  const [done, setDone] = useState<{ t: Ticket; dup: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  const [printFail, setPrintFail] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [alternatives, setAlternatives] = useState<string[]>([])
  const inp = useRef<HTMLInputElement>(null)
  const scanSample = useRef<{ read: string; picture: string } | null>(null) // last scan's plate picture, for training
  const chk = plate ? checkPlate(plate) : null
  const validPlate = isSupportedPlateFormat(plate)
  const already = plate.length >= 4 ? findActiveByPlate(db, plate) : undefined
  const pass = validPlate ? activePass(db, plate, Date.now()) : undefined, booked = validPlate && !already ? bookingFor(db, plate, Date.now()) : undefined
  const room = validPlate && cat ? gateSpaces(db, cat, Date.now()) : undefined
  const typeName = (id: string) => db.categories.find(c => c.id === id)?.name ?? id
  const tv = activeTariff(db)
  const prepaid = db.settings.payAtEntry && paymentTiming === 'before' && !already
  const rate = tv.rates[cat]
  const advance = prepaid && rate ? prepaidPrice(hours, rate) : 0
  useLayoutEffect(() => { onFlow?.(done ? 'Parking slip' : '') }, [done, onFlow])
  // Updates wait while anything is typed, chosen, open or being scanned.
  useEffect(() => { markBusy('entry', Boolean(plate || cat || done || scanning || busy)); return () => markBusy('entry', false) }, [plate, cat, done, scanning, busy])
  useLayoutEffect(() => () => onFlow?.(''), [onFlow])

  const confirm = async () => {
    if (busy) return // one tap only
    setBusy(true)
    try {
      // How the plate got in: shown in the owner's activity log (Scanned / Scanned, corrected / Typed).
      const sampleNow = scanSample.current
      const note = sampleNow ? (normPlate(sampleNow.read) === normPlate(plate) ? 'Scanned' : 'Scanned, corrected by operator') : conf !== null ? 'Scanned' : 'Typed'
      const r = await createEntry(me.id, plate, cat || already?.category || '', prepaid ? hours : 0, note, advance)
      setDone({ t: r.ticket, dup: r.duplicate })
      try { navigator.vibrate?.(r.duplicate ? [40, 60, 40] : 35) } catch { /* no vibration */ }
      if (r.duplicate) alreadyInside(prettyPlate(r.ticket.plate), `Came in at ${fmtTime(r.ticket.entryAt)} · Ticket ${r.ticket.id}`)
      else void printSlip().then(() => print(r.ticket)) // the slip prints by itself; Reprint stays on screen
      // Training data (owner agreed): the scan's plate picture, what the scanner read and the plate saved. Kept 30 days.
      const sample = scanSample.current; scanSample.current = null
      if (sample && !r.duplicate && apiEnabled) {
        const send = () => callParking('saveScan', [r.ticket.id, normPlate(sample.read), sample.picture])
        void send().catch(() => new Promise(ok => setTimeout(ok, 3000)).then(send)).catch(e => console.warn('Scan picture not saved:', (e as Error).message))
      }
    } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) }
  }
  const print = async (t: Ticket) => {
    try {
      await markPrinted(me.id, t.id, 'slip')
      setPrintFail(false)
    } catch (error) {
      setPrintFail(true)
      toast((error as Error).message, true)
    }
  }
  const next = () => { scanSample.current = null; setDone(null); setPlate(''); setConf(null); setAlternatives([]); setCat(''); setHours(1); setPaymentTiming('exit'); setPrintFail(false); window.scrollTo({ top: 0, behavior: 'smooth' }) } // no keyboard: the next vehicle starts with Scan plate

  if (done) {
    const t = db.tickets.find(x => x.id === done.t.id) ?? done.t
    return (
      <div className="stack paper-screen">
        {done.dup && <div className="banner banner-warn"><Ico n="warn" /> <div><b>Already inside.</b> {prettyPlate(t.plate)} came in at {fmtTime(t.entryAt)}. No new ticket was made. You can reprint this one.</div></div>}
        {printFail && <p className="msg bad" role="alert">The print was not logged. Tap Reprint to try again.</p>}
        <div className="paper-full"><Slip db={db} t={t} /></div>
        <div className="actionbar duo">
          <button className="btn btn-ghost btn-xl" onClick={() => void printSlip().then(() => print(t))}><Ico n="print" size={22} /> {done.dup && t.prints === 0 ? 'Print' : 'Reprint'}</button>
          <button className="btn btn-primary btn-xl" onClick={e => saveThen(e.currentTarget, next)}><Ico n="check" size={22} /> Next vehicle</button>
        </div>
      </div>
    )
  }

  return (
    <div className="stack">
      <DaySummary db={db} />
      <div className="card">
        <button className="btn btn-primary btn-xl" onClick={() => setScanning(true)}><Ico n="scan" size={26} /> Scan plate</button>
        {scanning && <PlateScanner onClose={() => setScanning(false)} onRead={result => {
          setScanning(false)
          setPlate(result.plate)
          setConf(result.confidence)
          setAlternatives(result.alternatives)
          scanSample.current = result.picture ? { read: result.plate, picture: result.picture } : null
        }} />}
        <label className="lbl" htmlFor="plate">Vehicle number</label>
        <input id="plate" ref={inp} className="field plate-field" value={plate} inputMode="text" enterKeyHint="done" autoCapitalize="characters" autoComplete="off"
          placeholder="GA 07 AB 1234" onChange={e => { setPlate(normPlate(e.target.value)); setConf(null); setAlternatives([]) }} />
        {chk && <div className="plate-meta">
          {validPlate ? <Pill tone="ok">{chk.kind === 'bharat' ? 'Bharat series' : chk.kind === 'temporary' ? 'Temporary' : 'Valid format'} · {chk.pretty}</Pill> : <Pill tone="warn">Check the plate format, e.g. GA 01 AB 1234</Pill>}
          {conf !== null && <Pill tone="warn">Check the scanned plate</Pill>}
          {validPlate && freeVehicleFor(db, plate) && <Pill tone="ok">Free vehicle · {freeVehicleFor(db, plate)!.reason}</Pill>}
          {pass && <Pill tone="ok">Pass · {typeName(pass.category)} · till {fmtDate(pass.till)}</Pill>}
          {booked && <Pill tone="ok">Booked · {typeName(booked.category)} · {booked.hours} h{booked.paise ? ' · paid' : ''}</Pill>}
        </div>}
        {cat && [pass, booked].map((x, i) => x && x.category !== cat && <div key={i} className="banner banner-warn"><Ico n="warn" /><div>This {i ? 'booking' : 'pass'} is for a {typeName(x.category)}. As a {typeName(cat)} the vehicle pays the normal rate.</div></div>)}
        {chk?.suggestion && isSupportedPlateFormat(chk.suggestion) && <button className="btn btn-ghost sug" onClick={() => { setPlate(chk.suggestion!); setConf(null) }}>Use {prettyPlate(chk.suggestion)}</button>}
        {conf !== null && /[VY]/.test(plate) && <p className="tiny muted">Check V and Y against the plate.</p>}
        {alternatives.length > 0 && <div className="chips" aria-label="Other camera readings">{alternatives.map(value =>
          <button key={value} className="chip" onClick={() => { setPlate(value); setAlternatives([]) }}>Try {prettyPlate(value)}</button>
        )}</div>}
        {!booked && !already && room && room.booked > 0 && room.free <= room.booked && <div className="banner banner-warn"><Ico n="warn" /><div>{room.free ? `Only ${room.free} ${room.free === 1 ? 'space is' : 'spaces are'} free` : 'No space is free'}, and {room.booked} {room.booked === 1 ? 'booking comes' : 'bookings come'} in the next 2 hours. Keep the free spaces for booked vehicles.</div></div>}
        {already && <div className="banner banner-warn"><Ico n="warn" /><div>This vehicle is already inside (ticket {already.id}, {fmtTime(already.entryAt)}). Confirming will show that ticket instead of making a new one.</div></div>}
      </div>
      <div className="card">
        <span className="lbl">Vehicle type</span>
        <div className="cats">
          {db.categories.filter(c => c.active).map(c => (
            <button key={c.id} className={'cat' + (cat === c.id ? ' on' : '')} onClick={() => setCat(c.id)} aria-pressed={cat === c.id}>
              <span className={'cat-ico v-' + c.id}><Ico n={c.icon} size={34} /></span>
              <span className="cat-name">{c.name}</span>
              <span className="cat-rate"><b className="num">{rupees(tv.rates[c.id].firstPaise)}</b><em>/ {tv.rates[c.id].firstHours}h</em></span>
            </button>
          ))}
        </div>
      </div>
      {db.settings.payAtEntry && !already && (
        <fieldset className="card payment-choice">
          <legend className="lbl">When will they pay?</legend>
          <div className="row2">
            <label className="payment-option"><input type="radio" name="payment-timing" checked={paymentTiming === 'exit'} onChange={() => setPaymentTiming('exit')} /><span>Pay at exit</span></label>
            <label className="payment-option"><input type="radio" name="payment-timing" checked={paymentTiming === 'before'} onChange={() => setPaymentTiming('before')} /><span>Pay before parking</span></label>
          </div>
          {prepaid && <div className="stack">
            <div>
              <span className="lbl">Prepaid hours</span>
              <div className="chips">{[1, 2, 3, 4, 6, 8, 12, 24].map(h => <button key={h} className={'chip' + (hours === h ? ' on' : '')} aria-pressed={hours === h} onClick={() => setHours(h)}>{h}h</button>)}</div>
            </div>
            {rate ? <div className="due"><span>Cash to collect</span><b>{rupees(advance)}</b></div> : <p className="muted small">Select a vehicle type to see the advance amount.</p>}
            <p className="tiny muted">Any extra time is charged at exit.</p>
          </div>}
        </fieldset>
      )}
      {!already && (!validPlate || !cat) && <p className="next-hint">{!validPlate ? 'Scan the plate or type the number' : 'Now tap the vehicle type'}</p>}
      <div className="actionbar"><button className="btn btn-primary btn-xl" disabled={(!validPlate && !already) || (!cat && !already) || busy || scanning} onClick={confirm}>
        <Ico n={already ? 'search' : 'check'} size={24} />
        {busy ? 'Saving…' : already ? 'Open existing ticket' : prepaid && advance > 0 ? `Record ${rupees(advance)} cash & save` : 'Save entry'}
      </button></div>
    </div>
  )
}

// ---------- exit ----------
export function Exit({ db, me, toast, onFlow }: { db: DB; me: Staff; toast: (m: string, bad?: boolean) => void; onFlow?: (flow: string) => void }) {
  useEffect(() => {
    if (!nativeApp) void warmPlateReader().catch(() => {})
    void import('jsqr').catch(() => {})
  }, [])
  const [q, setQ] = useState('')
  const [scanningPlate, setScanningPlate] = useState(false)
  const [scannedPlate, setScannedPlate] = useState(false)
  const [plateAlternatives, setPlateAlternatives] = useState<string[]>([])
  const [id, setId] = useState<string | null>(null)
  const [pick, setPick] = useState<Ticket[] | null>(null)
  const [confirmLost, setConfirmLost] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [rev, setRev] = useState(0)
  const [busy, setBusy] = useState(false)
  const [paying, setPaying] = useState(false)
  const [menu, setMenu] = useState(false)
  const now = useNow(10000)
  const t = id ? db.tickets.find(x => x.id === id) : undefined
  // An open UPI QR on this ticket: go straight to the pay screen.
  // Make the UPI QR in the background as soon as the bill opens, so it shows instantly when UPI is tapped.
  // If the operator takes cash instead, that QR is closed first (see the Cash button).
  // The bill always shows what is due now; a QR made for an older amount (or expired) is closed and made again.
  const prefetched = useRef(new Set<string>())
  const preparing = useRef<Promise<{ rev: number; open: boolean } | undefined> | undefined>(undefined) // Cash and UPI wait for this
  const dueNow = t?.status === 'inside' ? billNow(db, t, now).duePaise : 0
  const outdated = Boolean(t && gateQrOutdated(db, t, now))
  const prepareQr = (x: Ticket, replace: boolean) => {
    const work = (async () => {
      let state: { rev: number; open: boolean } | undefined
      if (replace) {
        // Razorpay closes the old QR and confirms nothing was paid on it.
        const closed = await callParkingPayment<{ revision: number }>('switch-to-cash', { ticket_id: x.id })
        setRev(closed.revision)
        state = { rev: closed.revision, open: false }
      }
      const due = billNow(db, x, Date.now()).duePaise
      if (due < 100) return state
      try {
        const r = await callParkingPayment<{ snapshot?: { db: DB } }>('create-order', { ticket_id: x.id, amount: due, currency: 'INR', receipt: x.id, upi_qr: true })
        const fresh = r.snapshot?.db.tickets.find(y => y.id === x.id)
        if (fresh) { setRev(fresh.rev); state = { rev: fresh.rev, open: Boolean(fresh.onlineCheckout) } }
      } catch { /* the pay screen makes one when UPI is tapped */ }
      return state
    })()
    preparing.current = work
    const done = () => { if (preparing.current === work) preparing.current = undefined }
    work.then(done, done)
    return work
  }
  useEffect(() => {
    if (!t || t.status !== 'inside' || paying || busy || preparing.current || !apiEnabled || !db.razorpayEnabled || !navigator.onLine) return
    if (t.onlineCheckout ? !outdated : dueNow < 100) return
    // Once per amount and QR: a refusal is not repeated in the background, and a cancelled QR does not come back by itself.
    const key = t.id + ':' + dueNow
    if (prefetched.current.has(key + ':' + (t.onlineCheckout?.orderId ?? ''))) return
    prefetched.current.add(key + ':').add(key + ':' + (t.onlineCheckout?.orderId ?? ''))
    prepareQr(t, Boolean(t.onlineCheckout)).catch(() => {}) // Cash and UPI close the old QR themselves and show the reason
  }, [t?.id, t?.status, dueNow, outdated, paying, busy]) // eslint-disable-line react-hooks/exhaustive-deps
  // H2 header: the Entry/Exit switch shows only on the lookup and the bill, not on the QR or the receipt.
  const flow = !t ? '' : paying ? 'Pay by UPI' : t.status === 'paid' || t.status === 'exited' ? 'Receipt' : ''
  useLayoutEffect(() => { onFlow?.(flow) }, [flow, onFlow])
  useEffect(() => { markBusy('exit', Boolean(t || q || scanningPlate || pick || busy)); return () => markBusy('exit', false) }, [t, q, scanningPlate, pick, busy])
  useLayoutEffect(() => () => onFlow?.(''), [onFlow])
  const active = db.tickets.filter(x => x.status === 'inside' || x.status === 'paid')
  const nq = normPlate(q)
  const filtered = nq.length >= 2 ? active.filter(x => x.plate.includes(nq) || x.id.replace('-', '').includes(nq)) : active

  const open = (x: Ticket, how: 'plate' | 'qr' | 'search') => { setId(x.id); setRev(x.rev); setPick(null); setConfirmLost(how !== 'qr'); void logLookup(me.id, x.id, how).catch(error => toast(error.message, true)) }
  const find = (how: 'qr' | 'plate' | 'auto', input = q) => {
    const s = input.trim()
    setPick(null)
    if (!s) return
    if (how !== 'plate') {
      const ticket = findTicketBySlip(db.tickets, s)
      if (ticket) return open(ticket, 'qr')
      const tq = readTicketQuery(s)
      if (tq.kind === 'bad-check') return toast(`${tq.id} is not a valid ticket number (check digit). Did you mean ${tq.fixed}?`, true)
      if (how === 'qr' || tq.kind !== 'none' || /#\/t\//i.test(s)) {
        return toast('No ticket with that QR or number.', true)
      }
    }
    const n = normPlate(s)
    if (n.length < 2) return toast('Enter a vehicle number or its last 4 digits.', true)
    const exact = active.find(y => y.plate === n)
    const confused = active.filter(ticket => differsByOneConfusableCharacter(n, ticket.plate) || (scannedPlate && plateAlternatives.includes(ticket.plate)))
    if (scannedPlate && exact && confused.length) { setPick([exact, ...confused]); return }
    if (exact) return open(exact, 'plate')
    const near = active.filter(y => confused.includes(y) || y.plate.includes(n) || n.includes(y.plate.slice(-4)) || y.plate.slice(-4) === n.slice(-4))
    if (!near.length) return toast('No vehicle inside matches. Try the last 4 digits.', true)
    setPick(near)
  }
  const printReceipt = async (x: Ticket) => {
    await printSlip()
    try { await markPrinted(me.id, x.id, 'receipt') } catch (error) { toast((error as Error).message, true) }
  }
  // As soon as the bill is paid (cash, free, or online) the receipt prints by itself, once per ticket.
  const autoPrinted = useRef('')
  // Waits until the receipt itself is on screen (not the QR screen), because the printer prints what is shown.
  const paidNow = t && t.status === 'paid' && !t.receiptPrints && !paying ? t : undefined
  useEffect(() => {
    if (!paidNow || autoPrinted.current === paidNow.id) return
    autoPrinted.current = paidNow.id
    void printReceipt(paidNow)
  })
  const reset = () => { prefetched.current.clear(); setId(null); setPaying(false); setMenu(false); setQ(''); setScannedPlate(false); setPlateAlternatives([]); setPick(null); setCancelling(false); setReason('') }

  // The POS's built-in barcode scanner types the ticket QR like a keyboard and presses Enter.
  const wedge = useRef({ find, reset, toast, ticket: t })
  useEffect(() => { wedge.current = { find, reset, toast, ticket: t } })
  useEffect(() => {
    const scanned = (value: string) => {
      const { find, reset, toast, ticket } = wedge.current
      if (ticket && ticket.status !== 'exited' && ticket.status !== 'cancelled') {
        toast('Finish this ticket, then tap New lookup before scanning the next one.', true)
        return
      }
      reset()
      setScanningPlate(false)
      find('auto', value)
    }
    const read = createWedgeReader(scanned)
    const onKey = (event: KeyboardEvent) => {
      if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return
      if (read(event.key, event.timeStamp)) { event.preventDefault(); event.stopPropagation() }
    }
    window.addEventListener('keydown', onKey, true)
    // The scanner can also send its reading as a system message (Urovo "broadcast" mode): the app passes it here.
    let stop: (() => void) | undefined
    let alive = true
    if (nativeApp) void PlateReader.addListener('hardwareScan', ({ value }) => { if (value) scanned(value) })
      .then(handle => { if (alive) stop = () => void handle.remove(); else void handle.remove() }).catch(() => {})
    return () => { alive = false; window.removeEventListener('keydown', onKey, true); stop?.() }
  }, [])

  if (t) {
    // The pay screen keeps the amount of the QR being paid; everywhere else the bill is for leaving now.
    const b = paying ? billFor(db, t, now) : billNow(db, t, now)
    const cat = db.categories.find(c => c.id === t.category)
    const tv = db.tariffs.find(x => x.id === t.tariffId)!
    const rate = tv.rates[t.category]
    const stale = t.rev !== rev && !(t.onlineCheckout && t.status === 'paid')
    const act = async (label: string, fn: () => Promise<void>) => {
      if (busy) return
      setBusy(true)
      if (label) { saveFloat(); saveStart() }
      try { await fn(); if (label) saveEnd(true, label) }
      catch (error) { if (label) saveEnd(false, ''); toast((error as Error).message, true) }
      finally { setBusy(false) }
    }
    const staleBanner = stale && t.status !== 'cancelled' && <div className="banner banner-warn"><Ico n="warn" /><div>This ticket was changed on another device. <button className="link" onClick={() => setRev(t.rev)}>Reload</button></div></div>
    const cancelCard = cancelling && <div className="card">
      <label className="lbl" htmlFor="rsn">Reason {db.settings.cancelNeedsReason ? '(required)' : '(optional)'}</label>
      <input id="rsn" className="field small-field" value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. wrong vehicle type" />
      <div className="row2"><button className="btn btn-ghost" onClick={() => setCancelling(false)}>Keep</button><button className="btn btn-danger" onClick={() => act('', async () => { if (t.onlineCheckout && t.status === 'inside') await callParkingPayment('switch-to-cash', { ticket_id: t.id }); await cancelTicket(me.id, t.id, reason); setCancelling(false); ticketCancelled(prettyPlate(t.plate), t.id, fmtTime(Date.now())) })}>Cancel ticket</button></div>
    </div>

    // Q9: pay by UPI QR. Stays on screen until the "received" moment has played, then the receipt opens.
    if (paying && (t.status === 'inside' || t.status === 'paid')) return (
      <PosPay t={t} amount={t.status === 'inside' ? b.duePaise : (t.totalPaise ?? b.totalPaise) - b.prepaidPaise} vehicle={cat?.name ?? ''} lines={b.lines} paid={t.status === 'paid'}
        onRevision={setRev} onDone={() => setPaying(false)} onCash={() => setPaying(false)} onBack={() => setPaying(false)} />
    )

    // Receipt: full screen, green light from the bottom while the vehicle is paid but still here.
    if (t.status === 'paid' || t.status === 'exited') return (
      <div className={'stack paper-screen' + (t.status === 'paid' ? ' lit' : '')}>
        {t.status === 'paid' && <><span className="paid-glow" aria-hidden="true" /><span className="paid-flash" aria-hidden="true" /></>}
        {t.status === 'exited' && <div className="banner banner-ok"><Ico n="check" /><div><b>Closed.</b> Left at {fmtTime(t.exitAt!)} by {t.exitGate}.</div></div>}
        {t.status === 'paid' && <div className="banner banner-ok"><Ico n="check" /><div><b>Bill already cleared · {rupees(t.totalPaise ?? 0)}.</b> Give the receipt and let the vehicle go.</div></div>}
        <div className="paper-full"><Slip db={db} t={t} receipt /></div>
        {staleBanner}
        {cancelCard}
        <div className="actionbar duo">
          <button className="btn btn-ghost btn-xl" onClick={() => void printReceipt(t)}><Ico n="print" size={22} /> Reprint</button>
          {t.status === 'paid'
            ? <button className="btn btn-primary btn-xl" disabled={stale || busy} onClick={() => act('Vehicle left', async () => { await recordExit(me.id, t.id); reset() })}><Ico n="out" size={22} /> Vehicle left · next</button>
            : <button className="btn btn-primary btn-xl" onClick={e => saveThen(e.currentTarget, reset)}><Ico n="check" size={22} /> Next vehicle</button>}
        </div>
        {t.status === 'paid' && !t.onlineCheckout && !cancelling && <button className="link danger" onClick={() => setCancelling(true)}>Cancel this ticket</button>}
      </div>
    )

    if (t.status === 'cancelled') return (
      <div className="stack">
        <div className="banner banner-bad"><Ico n="x" /><div><b>Cancelled</b> by {t.cancelledBy} at {fmtTime(t.cancelledAt!)}{t.cancelReason ? `: ${t.cancelReason}` : ''}.</div></div>
        <button className="btn btn-primary" onClick={reset}><Ico n="back" /> New lookup</button>
      </div>
    )

    // Exit bill: everything on one screen.
    const why = (label: string) =>
      label.startsWith('First') ? `${cat?.name} · rates v${tv.version}, fixed at entry`
        : label.includes('extra hour') ? `Every started hour after ${rate.firstHours}h`
          : label.includes('grace') ? `Left within ${tv.graceMin} minutes`
            : label.includes('full day') ? 'Each full day is charged at the 24-hour maximum'
              : label.startsWith('Daily cap') ? `Never more than ${rupees(rate.capPaise)} per 24 hours`
                : label.startsWith('Free vehicle') ? 'On the owner\'s free list'
                : label.startsWith('Pass · ') ? 'Time covered by the customer\'s pass'
                : label === 'Paid in booking' ? 'Paid on the website before coming'
                  : label === 'Paid at entry' ? 'Paid when the vehicle came in'
                    : label.startsWith('Minimum') ? 'The prepaid block is the minimum charge' : ''
    const upi = db.razorpayEnabled && b.duePaise >= 100 && navigator.onLine
    const phonePaid = t.status === 'inside' ? paidOnPhone(db, t) : 0
    return (
      <div className="stack exit-bill">
        <div className="card tk2">
          <div className="tk2-head">
            <button className="icon-btn" onClick={reset} aria-label="Back to lookup"><Ico n="back" /></button>
            <span className="ind-plate"><i />{prettyPlate(t.plate)}</span>
            {<button className="icon-btn more" aria-label="More options" aria-expanded={menu} onClick={() => setMenu(!menu)}>⋯</button>}
          </div>
          <div className="tk2-sub"><span className="veh-chip"><Ico n={cat?.icon ?? 'car'} size={20} />{cat?.name}</span><span className="muted small">{t.id}</span>{phonePaid > 0 && !b.duePaise ? <Pill tone="ok">Paid online</Pill> : <StatusPill t={t} />}{confirmLost && <Pill tone="warn">Found by plate</Pill>}</div>
          {menu && <div className="tk2-menu"><button className="link danger" onClick={() => { setMenu(false); setCancelling(true) }}><Ico n="x" size={16} /> Cancel this ticket</button></div>}
          <SlabBar from={t.entryAt} to={now} firstHours={rate.firstHours} firstPaise={rate.firstPaise} perHourPaise={rate.perHourPaise} total={charge(Math.floor((now - t.entryAt) / 60000), rate, tv.graceMin).total} />
        </div>
        {phonePaid > 0 && <div className={'banner ' + (b.duePaise ? 'banner-warn' : 'banner-ok')}><Ico n={b.duePaise ? 'warn' : 'check'} /><div>
          {b.duePaise ? <><b>Paid {rupees(phonePaid)} on phone.</b> Stayed longer: collect {rupees(b.duePaise)} for the extra time.</> : <><b>Bill already cleared on phone · {rupees(phonePaid)}.</b> Nothing to collect. Give the receipt.</>}
        </div></div>}
        <div className="card bill2">
          {b.lines.map((l, i) => <div key={i} className={'bl' + (l.paise < 0 ? ' minus' : '')}>
            <div><span>{l.label}</span>{why(l.label) && <small>{why(l.label)}</small>}</div>
            <b className="num">{l.paise < 0 ? '− ' + rupees(-l.paise) : rupees(l.paise)}</b>
          </div>)}
          {phonePaid > 0 && <div className="bl minus"><div><span>Paid on phone</span><small>Razorpay, before reaching the gate</small></div><b className="num">− {rupees(phonePaid)}</b></div>}
          <div className="rule-chips">
            <span>{tv.graceMin} min free</span>{rate.capPaise > 0 && <span>Max {rupees(rate.capPaise)} / 24h</span>}<span>After {rate.firstHours}h: {rupees(rate.perHourPaise)} / hour</span>
            <span>{t.onlineCheckout && !outdated ? 'UPI QR ready for ' + rupees(b.duePaise) : 'Checked again before payment'}</span>
          </div>
        </div>
        <div className={'due-navy' + (b.duePaise ? '' : ' zero')}>
          <div><b>{b.duePaise ? (phonePaid ? 'Extra to collect' : 'To collect') : b.free ? `${b.free.pass ? 'Pass' : 'Free'} · ${b.free.reason}` : phonePaid ? 'Already paid online' : 'Nothing due'}</b><small>Gate: Exit · as of {fmtTime(now)}</small></div>
          <b className="num">{rupees(b.duePaise)}</b>
        </div>
        {staleBanner}
        {cancelCard}
        {!navigator.onLine && b.duePaise > 0 && <p className="offline-note">No internet: UPI is off. Take cash; it is saved on this POS and sent when the internet is back.</p>}
        {!stale && (b.duePaise
          ? <div className="actionbar duo">
            {upi && <button className="btn btn-xl pay-btn upi" disabled={busy} onClick={() => act('', async () => {
              // An old QR is on the ticket: wait if it is being replaced right now. Otherwise the pay screen opens at once.
              const ready = t.onlineCheckout ? await preparing.current?.catch(() => undefined) : undefined
              // Never open a QR made for an older amount: close it first, then show one for the bill as of now.
              if (!ready?.open && gateQrOutdated(db, t, Date.now())) {
                try { await prepareQr(t, true) } catch (error) { if (!/already paid/i.test((error as Error).message)) throw error } // paid after all: the pay screen picks it up
              }
              setPaying(true)
            })}><Ico n="qr" size={24} /><span><b>UPI</b><small>{t.onlineCheckout && !outdated ? 'QR ready' : 'Razorpay QR'}</small></span></button>}
            <button className="btn btn-xl pay-btn cash" disabled={busy} onClick={() => act('', async () => {
              const ready = await preparing.current?.catch(() => undefined) // a QR is being made or replaced: let it finish
              let r0 = ready?.rev ?? rev
              const due = b.duePaise
              if (ready ? ready.open : t.onlineCheckout) {
                // Close the ready UPI QR first (Razorpay confirms nothing was paid), then take cash for the bill as of now.
                const closed = await callParkingPayment<{ revision: number }>('switch-to-cash', { ticket_id: t.id })
                r0 = closed.revision
                setRev(r0)
                // The amount must be the one on the button: if an hour started just now, show the new amount first.
                const current = billNow(db, t, Date.now()).duePaise
                if (current !== due) throw new Error(`Amount is now ${rupees(current)} (a new hour started). Collect ${rupees(current)}, then tap Cash again.`)
              }
              const r = await takeCash(me.id, t.id, r0, due); setRev(r.rev); cashCelebrate(due, prettyPlate(t.plate))
            })}>
              <Ico n="cash" size={24} /><span><b>Cash</b><small>received {rupees(b.duePaise)}</small></span></button>
          </div>
          : <div className="actionbar"><button className="btn btn-xl btn-success" disabled={busy} onClick={() => act('Done', async () => { const r = await takeCash(me.id, t.id, rev, 0); setRev(r.rev) })}>
            <Ico n="check" size={24} /> {b.free ? `${freeTitle(b.free)} (${b.free.reason}) · Continue` : phonePaid ? 'Paid online · Give receipt' : 'Nothing due · Continue'}</button></div>)}
      </div>
    )
  }

  return (
    <div className="stack">
      <div className="card">
        <button className="btn btn-primary btn-xl" onClick={() => setScanningPlate(true)}><Ico n="scan" /> Scan ticket or plate</button>
        <label className="lbl" htmlFor="q">Manual lookup</label>
        <div className="find-row">
          <input id="q" className="field plate-field" value={q} autoComplete="off" enterKeyHint="search" placeholder="Plate or ticket" onChange={e => {
            const value = e.target.value
            // The built-in scanner typed a slip QR into this box: open the ticket at once, no Enter needed.
            if (/#\/t\/[a-f0-9]{32}/i.test(value)) { setQ(''); find('qr', value.trim()); return }
            setQ(value); setPick(null); setScannedPlate(false); setPlateAlternatives([])
          }} onKeyDown={e => e.key === 'Enter' && find('auto')} />
          <button className="btn btn-primary find-btn" onClick={() => find('auto')} disabled={!q.trim()} aria-label="Find ticket"><Ico n="search" size={22} /> Find</button>
        </div>
        {scanningPlate && <PlateScanner onClose={() => setScanningPlate(false)} onQr={value => {
          const token = ticketTokenFromQr(value)
          if (!token) return false
          const ticket = findTicketBySlip(db.tickets, token)
          if (!ticket) return false
          setScanningPlate(false)
          open(ticket, 'qr')
          return true
        }} onRead={result => {
          setScanningPlate(false)
          const exact = active.find(y => y.plate === result.plate)
          const rivals = active.filter(y => y !== exact && (result.alternatives.includes(y.plate) || differsByOneConfusableCharacter(result.plate, y.plate)))
          if (exact && !rivals.length) { open(exact, 'plate'); return }
          setQ(result.plate)
          setPick(null)
          setScannedPlate(true)
          setPlateAlternatives(result.alternatives)
        }} />}
        {scannedPlate && <p className="small muted">Check the scanned registration, then tap Find ticket.{/[VY]/.test(q) && ' Check V and Y carefully.'}</p>}
      </div>
      {pick && <div className="card">
        <h2>Which vehicle?</h2><p className="muted small">Compare the number plate before opening a ticket.</p>
        {pick.map(x => <button key={x.id} className="listrow" onClick={() => open(x, 'search')}><b>{prettyPlate(x.plate)}</b><span>{db.categories.find(c => c.id === x.category)?.name} · in {fmtTime(x.entryAt)}</span></button>)}
      </div>}
      <div className="card">
        <h2>{filtered.length !== active.length ? <>Matches <span className="muted">({filtered.length} of {active.length})</span></> : <>Inside now <span className="muted">({active.length})</span></>}</h2>
        <div className="inside-list">
          {filtered.slice().reverse().slice(0, 40).map(x => (
            <button key={x.id} className="listrow vrow" onClick={() => open(x, 'search')}>
              <span className="vr-ico"><Ico n={db.categories.find(c => c.id === x.category)?.icon ?? 'car'} size={26} /></span>
              <span className="vr-main"><b>{prettyPlate(x.plate)}</b><small>in {fmtTime(x.entryAt)} · {dur(now - x.entryAt)}</small></span>
              {x.status === 'paid' ? <Pill tone="ok">Paid</Pill> : <span className="vr-fee num">{rupees(billNow(db, x, now).duePaise)}</span>}
            </button>
          ))}
          {active.length > 0 && !filtered.length && <p className="muted center">No vehicle inside matches “{q}”.</p>}
          {!active.length && <p className="muted">No vehicles inside.</p>}
        </div>
      </div>
    </div>
  )
}

export function StatusPill({ t }: { t: Ticket }) {
  return t.status === 'inside' ? <Pill tone="info">Inside</Pill> : t.status === 'paid' ? <Pill tone="warn">Paid · not left</Pill> : t.status === 'exited' ? <Pill tone="ok">Closed</Pill> : <Pill tone="bad">Cancelled</Pill>
}

// ---------- customer QR page ----------
// What the customer sees on their phone after scanning the slip QR: their vehicle, time parked,
// what they pay if they leave now, and the rates. Refreshes every 30 s.
/** The slip QR. In the test APK a tap opens the ticket page here, since a phone cannot reach this device's copy. */
function TicketQR({ token }: { token: string }) {
  const qr = <QR text={ticketUrl(token)} size={96} />
  return testBuild ? <a href={'#/t/' + token} title="Open the ticket page (test build)">{qr}</a> : qr
}

export function Customer({ db, token }: { db: DB; token: string }) {
  const now = useNow(30000)
  const found = db.tickets.find(x => x.token === token)
  // An expired gate QR no longer counts: show today's amount and let the customer pay here (the server closes the old QR).
  const t = found && gateQrExpired(found, now) ? { ...found, onlineCheckout: undefined } : found
  if (!t) return <div className="cp-card cp-center"><h2>Ticket not found</h2><p className="muted">Please ask the attendant at the gate.</p></div>
  const tv = db.tariffs.find(x => x.id === t.tariffId)!
  const r = tv.rates[t.category]
  const cat = db.categories.find(c => c.id === t.category)
  const b = billFor(db, t, now)
  const end = t.exitAt ?? (t.status === 'inside' ? now : t.billedAt ?? now)
  const minutes = Math.max(0, Math.floor((end - t.entryAt) / 60000)) // whole minutes, like the bill
  const extra = Math.max(0, Math.ceil(minutes / 60) - r.firstHours)
  const inGrace = minutes <= tv.graceMin
  const s = db.settings
  const paid = t.status === 'inside' ? paidOnPhone(db, t) : 0
  const until = paid > 0 ? paidUntil(db, t, paid) : undefined
  const lastPay = db.payments.filter(p => p.ticketId === t.id && p.kind === 'exit').sort((x, y) => y.at - x.at)[0]
  const status = t.status === 'inside' ? (paid > 0 && b.duePaise === 0 ? { tone: 'ok', text: 'Paid' } : { tone: 'live', text: 'Parked' }) : t.status === 'paid' ? { tone: 'ok', text: 'Paid' } : t.status === 'exited' ? { tone: 'done', text: 'Left' } : { tone: 'bad', text: 'Cancelled' }
  return (
    <div className="cp">
      <section className="cp-card cp-veh">
        <div className="cp-veh-top">
          <span className="cp-veh-ico"><Ico n={cat?.icon ?? 'car'} size={30} /></span>
          <div className="cp-veh-txt"><small>{cat?.name}</small><span className="hsrp cp-plate"><i />{prettyPlate(t.plate)}</span></div>
          <span className={'cp-status ' + status.tone}>{status.tone === 'live' && <i />}{status.text}</span>
        </div>
        <TimeStrip from={t.entryAt} to={end} live={t.status === 'inside'} />
        <div className="cp-meta"><span>Ticket <b>{t.id}</b></span><span>{t.entryGate}</span></div>
      </section>

      <section className={'cp-card cp-pay ' + status.tone}>
        {t.status === 'inside' && paid > 0 && b.duePaise === 0 && <>
          <span className="cp-tick big"><Ico n="check" size={34} /></span>
          <small>Bill cleared</small>
          <div className="cp-amount num">{rupees(paid)}</div>
          <p className="cp-note ok">Paid online{lastPay ? ' at ' + fmtTime(lastPay.at) : ''}. Thank you!</p>
          {until && <div className="cp-cover">
            <div className="cp-cover-top"><span>Covered until <b>{fmtTime(until)}</b></span><b className="num">{dur(Math.max(0, until - now))} left</b></div>
            <div className="cp-cover-bar"><i style={{ width: Math.min(100, Math.max(3, (now - t.entryAt) / (until - t.entryAt) * 100)) + '%' }} /></div>
            <small>Please leave by <b>{fmtTime(until)}</b>. If you stay longer, the extra time is worked out again and collected at the exit ({rupees(r.perHourPaise)} per extra hour).</small>
          </div>}
          <div className="cp-collect"><Ico n="print" size={22} /><span><b>Collect your receipt at the exit gate.</b> Show your slip or this screen.</span></div>
        </>}
        {t.status === 'inside' && (paid === 0 || b.duePaise > 0) && <>
          <small>{paid > 0 ? 'Extra time to pay' : t.onlineCheckout && !t.onlineCheckout.byCustomer ? 'Amount to pay' : 'To pay if you leave now'}</small>
          <div className="cp-amount num">{rupees(b.duePaise)}</div>
          {inGrace && paid === 0 && <p className="cp-note ok">Free if you leave within {tv.graceMin} min of entry.</p>}
          {paid > 0
            ? <div className="cp-lines">
              <div><span>Parking for {dur(end - t.entryAt)}</span><b className="num">{rupees(b.totalPaise)}</b></div>
              <div className="minus"><span>Paid online{lastPay ? ' · ' + fmtTime(lastPay.at) : ''}</span><b className="num">− {rupees(paid)}</b></div>
              <div className="due"><span>Due now</span><b className="num">{rupees(b.duePaise)}</b></div>
            </div>
            : b.lines.length > 0 && <div className="cp-lines">{b.lines.map((l, i) => <div key={i}><span>{l.label}</span><b className="num">{l.paise < 0 ? '− ' + rupees(-l.paise) : rupees(l.paise)}</b></div>)}</div>}
          {db.razorpayEnabled && b.duePaise >= 100
            ? <div className="cp-paybox">
              <RazorpayCheckout key={t.id} ticketId={t.id} token={token} amount={b.duePaise} name={s.operator} hasOrder={Boolean(t.onlineCheckout)} payLabel={paid > 0 ? 'Pay extra now' : 'Pay now'}
                linkUrl={t.onlineCheckout?.linkUrl} upiQr={t.onlineCheckout?.byCustomer ? undefined : t.onlineCheckout?.upiQr} qrImage={t.onlineCheckout?.byCustomer ? undefined : t.onlineCheckout?.qrImage} />
              <div className="cp-methods"><span>GPay</span><span>PhonePe</span><span>Paytm</span><span>Any UPI</span><span>Cards</span></div>
              <p className="cp-fine"><Ico n="lock" size={13} /> Secured by Razorpay. Pay now and skip the queue; collect your receipt at the exit.</p>
            </div>
            : <p className="cp-note">Pay at the exit gate by <b>UPI</b> or <b>cash</b>. Show your slip there.</p>}
        </>}
        {(t.status === 'paid' || t.status === 'exited') && <>
          <span className="cp-tick"><Ico n="check" size={26} /></span>
          <small>Paid</small>
          <div className="cp-amount num">{rupees(t.totalPaise ?? 0)}</div>
          <p className="cp-note">{t.status === 'paid' ? 'Thank you! You can leave now.' : 'Thank you for parking with us. Drive safe!'}</p>
        </>}
        {t.status === 'cancelled' && <p className="cp-note">This ticket was cancelled. Ask the attendant if this is a mistake.</p>}
      </section>

      <CustomerCare db={db} t={t} token={token} />

      <section className="cp-card">
        <h2 className="cp-h">Parking charges <small>{cat?.name}</small></h2>
        <div className="cp-rates">
          <div className={extra === 0 && t.status === 'inside' ? 'now' : ''}><span>First {r.firstHours} {r.firstHours === 1 ? 'hour' : 'hours'}</span><b className="num">{rupees(r.firstPaise)}</b></div>
          <div className={extra > 0 && t.status === 'inside' ? 'now' : ''}><span>Every extra hour (or part)</span><b className="num">{rupees(r.perHourPaise)}</b></div>
          <div><span>Leave within {tv.graceMin} min</span><b>Free</b></div>
          {r.capPaise > 0 && <div><span>Most you pay per 24 hours</span><b className="num">{rupees(r.capPaise)}</b></div>}
        </div>
        {t.prepaidHours > 0 && <p className="cp-note">You prepaid {t.prepaidHours}h. No refund for leaving early; extra time is charged at exit.</p>}
        <p className="cp-fine">Example: in at 10:00, out at 11:20 → {rupees(charge(80, r, tv.graceMin).total)}. Rates are fixed from the time you came in.</p>
      </section>

      <footer className="cp-foot">
        <b>{s.operator}</b>
        <span>{s.siteName}{s.address ? ' · ' + s.address : ''}</span>
        {s.phone && <a href={'tel:' + s.phone.replace(/[^\d+]/g, '')}>Call {s.phone}</a>}
        {s.gstin && <span>GSTIN {s.gstin}</span>}
        <span className="cp-legal"><a href="#/privacy">Privacy policy</a> · <a href="#/terms">Parking terms</a></span>
      </footer>
    </div>
  )
}

/** Entry time → now (or exit) as a road with the car moving along it. */
export function TimeStrip({ from, to, live }: { from: number; to: number; live: boolean }) {
  return (
    <div className="tstrip">
      <div className="ts-end"><span className="ts-l">In</span><b className="num">{fmtTime(from)}</b><span className="ts-d">{fmtDate(from)}</span></div>
      <div className="ts-mid"><span className="ts-dur num">{dur(to - from)}</span><i className={live ? 'live' : ''} /></div>
      <div className="ts-end r"><span className="ts-l">{live ? 'Now' : 'Out'}</span><b className="num">{fmtTime(to)}</b><span className="ts-d">{fmtDate(to)}</span></div>
    </div>
  )
}

/** Exit bill time bar: in → now, with the first slab and the extra hours marked. */
function SlabBar({ from, to, firstHours, firstPaise, perHourPaise, total }: { from: number; to: number; firstHours: number; firstPaise: number; perHourPaise: number; total: number }) {
  const minutes = Math.max(0, Math.floor((to - from) / 60000)) // whole minutes, like the bill
  const extra = Math.max(0, Math.ceil(minutes / 60) - firstHours)
  // At or past the daily maximum: the hours alone don't add up to the bill, so show the total instead.
  const plain = firstPaise + extra * perHourPaise === total
  const span = Math.max(minutes, firstHours * 60)
  const first = Math.min(minutes, firstHours * 60) / span
  return (
    <div className="slab">
      <div className="slab-top">
        <div><small>In · {fmtDate(from)}</small><b className="num">{fmtTime(from)}</b></div>
        <span className="slab-dur num">{dur(to - from)}</span>
        <div className="r"><small>Now</small><b className="num">{fmtTime(to)}</b></div>
      </div>
      <div className="slab-bar"><i className="a" style={{ width: first * 100 + '%' }} /><i className="b" style={{ width: (minutes / span - first) * 100 + '%' }} /></div>
      <div className="slab-foot"><span>First {firstHours}h · {rupees(firstPaise)}</span>{extra > 0 && <span>{plain ? `+${extra} hour${extra > 1 ? 's' : ''} · ${rupees(extra * perHourPaise)}` : `Total ${rupees(total)}`}</span>}</div>
    </div>
  )
}

/** Play the Waste Ops "Saved" tick on the pressed button itself, and only move to the next screen once it has finished. */
let saving = false
function saveThen(btn: HTMLButtonElement, then: () => void) {
  if (saving) return
  saving = true
  btn.disabled = true
  saveStart()
  // the tick plays and fades out on this screen; only then does the next screen open
  saveEnd(true, 'Saved').then(() => { saving = false; then() })
}
