// One slip: the vehicle, the time, what to pay now, and what can be done with it.
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { billNow, gateQrExpired, paidOnPhone, paidUntil, prettyPlate, rupees, type DB } from '../../engine'
import { SMILEYS } from '../../complaints'
import { B, clock, day, Err, long, rs, useNow, useSite, useTry, type Then } from './parts'

const Pay = lazy(() => import('../../RazorpayCheckout').then(m => ({ default: m.RazorpayCheckout })))

export function Bill({ token, then }: { token: string; then?: Then }) {
  const { api, person, account, login, open, act, setAccount } = useSite()
  const [db, setDb] = useState<DB>(), [lost, setLost] = useState(''), [ask, setAsk] = useState(false), [kept, setKept] = useState(''), now = useNow(10_000), { error, busy, run } = useTry()
  const read = useCallback(() => api.slip(token).then(d => { setDb(d); setLost('') }, e => setLost(e instanceof Error ? e.message : 'Try again.')), [api, token])
  useEffect(() => { void read(); const t = setInterval(() => void read(), 15_000); return () => clearInterval(t) }, [read])
  // Signed in: the receipt is saved, and the first time we ask whose car it is.
  const name = person?.name
  useEffect(() => {
    if (name === undefined) return
    // Already in the list of a vehicle they added: nothing to save or ask.
    if (account.receipts.some(r => r.token === token && r.status !== 'inside' && account.cars.some(c => c.plate === r.plate))) return
    let gone = false
    void run(async () => { const r = await api.scan(token); if (gone) return; setAccount(r.account); setAsk(r.ask); if (!r.ask) setKept('Saved to My parking.') })
    return () => { gone = true }
  }, [api, token, name]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!db) return <><h2 className="big">Your parking bill</h2>{lost ? <><Err>{lost}</Err><B a="scan" cls="line" ic="qr">Scan again</B></> : <p>Opening your bill</p>}</>

  const found = db.tickets[0], t = gateQrExpired(found, now) ? { ...found, onlineCheckout: undefined } : found, inside = t.status === 'inside'
  const tariff = db.tariffs.find(x => x.id === t.tariffId), b = tariff && billNow(db, t, now), kind = db.categories.find(c => c.id === t.category)?.name
  const paid = inside ? paidOnPhone(db, t) : 0, until = paid > 0 ? paidUntil(db, t, paid) : undefined, due = inside ? b?.duePaise ?? 0 : t.totalPaise ?? 0
  const end = t.exitAt ?? (inside ? now : t.billedAt ?? now), full = account.receipts.find(r => r.token === token)?.plate, rating = db.ratings?.[0]?.score
  const answer = (mine: boolean) => run(async () => { setAccount(await api.answer(token, mine)); setAsk(false); if (mine && then) return act(then); setKept(mine ? 'Added to your vehicles. Its receipts are in My parking.' : 'Only this receipt is saved.') })
  return <>
    <h2 className="big">{inside ? 'Your parking bill' : t.status === 'cancelled' ? 'Cancelled slip' : 'Your receipt'}</h2>
    <div className="rc bill">
      <div className="amt"><p>{full ? prettyPlate(full) : t.plate}<span>{kind}</span></p>
      {t.status !== 'cancelled' && <strong>{paid > 0 && due === 0 ? rs(paid) : rs(due)}</strong>}
      <small>{t.status === 'cancelled' ? 'This slip was cancelled. Ask at the gate if this is a mistake.' : paid > 0 && due === 0 ? 'Paid. Thank you.' : paid > 0 ? 'Extra time to pay' : inside ? (due ? 'To pay if you leave now' : tariff ? `Free if you leave within ${tariff.graceMin} minutes` : '') : 'Paid'}</small></div>
      <dl>{([['Time in', `${day(t.entryAt)}, ${clock(t.entryAt)}`], t.exitAt && ['Time out', `${day(t.exitAt)}, ${clock(t.exitAt)}`], t.status !== 'cancelled' && ['Parked for', long(t.entryAt, end)], ['Site', t.site], ['Slip', t.id]] as const).map(x => x && <div key={x[0]}><dt>{x[0]}</dt><dd>{x[1]}</dd></div>)}</dl>
    </div>
    {until && due === 0 && <p>Paid till <b>{clock(until)}</b>. If you stay longer, only the extra time is charged at the exit.</p>}
    {inside && due > 0 && (db.razorpayEnabled && due >= 100
      ? <Suspense fallback={null}><Pay key={t.id} ticketId={t.id} token={token} amount={due} name={db.settings.operator} hasOrder={Boolean(t.onlineCheckout)} payLabel={paid > 0 ? 'Pay extra now' : 'Pay now'} onRevision={() => void read()}
        linkUrl={t.onlineCheckout?.linkUrl} upiQr={t.onlineCheckout?.byCustomer ? undefined : t.onlineCheckout?.upiQr} qrImage={t.onlineCheckout?.byCustomer ? undefined : t.onlineCheckout?.qrImage} /></Suspense>
      : <p>Pay by UPI or cash at the exit gate.</p>)}
    {b && b.lines.length > 1 && <details open={!inside}><summary>How is it worked out?</summary>{b.lines.map((l, i) => <p className="tot2" key={i}><span>{l.label}</span><b>{rupees(l.paise)}</b></p>)}</details>}
    <Err>{error}</Err>
    {!person ? <B go={() => login('Login to access other features', { k: 'bill', token, then })}>Login to access other features</B>
      : ask ? <div className="askbox"><h3>Is this your car?</h3><p>Yes adds it to your vehicles, with all its receipts.</p><div className="row"><B busy={busy} go={() => void answer(true)}>Yes, it is mine</B><B busy={busy} cls="line" go={() => void answer(false)}>No</B></div></div>
        : kept && <p className="good" role="status">{kept}</p>}
    {t.status === 'exited' && <fieldset className="smile"><legend>{rating ? 'Thank you. You can change your answer.' : 'How was your visit?'}</legend><div>{SMILEYS.map(s => <button key={s.score} type="button" aria-label={s.label} aria-pressed={rating === s.score} disabled={busy} onClick={() => void run(async () => setDb(await api.rate(token, s.score)))}>{s.face}</button>)}</div></fieldset>}
    <B cls="line" go={() => open({ k: 'complain', token })}>Something wrong with this bill?</B>
    {db.complaints?.length ? <button className="lnk" onClick={() => open({ k: 'complaints', token })}>See your complaint on this slip</button> : null}
  </>
}
