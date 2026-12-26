// Everything that opens in the window on top of the page.
import { useEffect, useState } from 'react'
import { isSupportedPlateFormat, normPlate } from '../../engine'
import { Bill } from './Bill'
import { Complain, Complaints, Sent } from './Care'
import { DesignPicker, PassPic, PassStage } from './PassView'
import { FIRST_DESIGN } from './pass-types'
import { Scanner } from './Scanner'
import { Apple, B, clock, cost, day, daysLeft, Err, Google, hrs, Ico, look, passOf, plate, rs, useSite, useTry, weekday, type Sheet, type Then } from './parts'
import type { Provider } from './data'

function Login({ why }: { why?: string }) {
  const { api } = useSite(), [ways, setWays] = useState<Provider[]>(), { error, busy, run, setError } = useTry(), [email, setEmail] = useState(''), [sent, setSent] = useState('')
  useEffect(() => { let gone = false; void api.providers().then(w => { if (!gone) setWays(w) }, () => { if (!gone) setWays([]) }); return () => { gone = true } }, [api])
  const send = (to: string) => run(async () => { await api.sendCode(to); setSent(to) })
  if (sent) return <><h2>Type the code</h2><p>We sent a code to <b className="mail">{sent}</b>. No email? Look in Spam.</p>
    <form onSubmit={e => { e.preventDefault(); const code = String(new FormData(e.currentTarget).get('code')).replace(/\D/g, ''); void run(() => api.checkCode(sent, code)) }}>
      <label>Code<input className="plate" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,12}" title="The numbers in the email" autoFocus required /></label><Err>{error}</Err><button className="b main" disabled={busy}>Login</button></form>
    <button className="lnk" disabled={busy} onClick={() => void send(sent)}>Send a new code</button> <button className="lnk" disabled={busy} onClick={() => { setSent(''); setError('') }}>Change email</button>
    {api.sample && <p className="fine">Sample: no email is sent. The code is 123456.</p>}</>
  return <><h2>{why ?? 'Login to PARKER'}</h2>{ways?.length === 0 ? <p>Login is not open yet. You can still scan your slip and see the bill.</p> : <p>No password to remember.</p>}
    {ways?.includes('google') && <button className="b goog" disabled={busy} onClick={() => void run(() => api.login('google'))}><Google />Continue with Google</button>}
    {ways?.includes('apple') && <button className="b appl" disabled={busy} onClick={() => void run(() => api.login('apple'))}><Apple />Continue with Apple</button>}
    {ways?.includes('email') && <>{ways.length > 1 && <p className="or">or use your email</p>}<form onSubmit={e => { e.preventDefault(); void send(email.trim()) }}><label>Email<input type="email" name="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label><button className="b line" disabled={busy}>Send me a code</button></form></>}
    {api.sample && <p className="fine">Sample: this only shows the page after login. No real account is used.</p>}<Err>{error}</Err></>
}

function Add({ then }: { then?: Then }) {
  const { api, info, account, act, open, setAccount } = useSite(), { error, busy, run, setError } = useTry()
  const send = (f: FormData) => {
    const p = normPlate(String(f.get('plate'))); if (!isSupportedPlateFormat(p)) return setError('Check the number. It looks like GA 07 AB 1234.')
    void run(async () => { setAccount(await api.addCar(p, String(f.get('type')))); if (then) act(then); else open({ k: 'added', plate: p }) })
  }
  return <><h2>{then && !account.cars.length ? 'Which car is it for?' : 'Add your car'}</h2>
    <button type="button" className="way" onClick={() => open({ k: 'scan', add: true, then })}><Ico n="qr" /><span><b>Scan a receipt</b>We read the number from it, and its receipts open too.</span></button><p className="or">or type the number</p>
    <form onSubmit={e => { e.preventDefault(); send(new FormData(e.currentTarget)) }}><label>Vehicle number<input className="plate" name="plate" placeholder="GA 07 AB 1234" autoComplete="off" autoCapitalize="characters" spellCheck={false} required /></label>
      <label>Type<select name="type" defaultValue="car">{info?.rates.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label><Err>{error}</Err><button className="b main" disabled={busy}>Add this car</button>
      <p className="fine">Receipts open only after you scan a slip of this car, so nobody else can see them.</p></form></>
}
const Added = ({ p }: { p: string }) => { const { api } = useSite(); return <><h2>{plate(p)} is added</h2>{api.extras ? <><p>What do you want to do now?</p><B a="book" ic="cal">Book a space</B><B a="pass" cls="line" ic="key">Get a pass</B></> : <p>Scan a slip of this car and its receipts stay here.</p>}<B a="my" cls={api.extras ? 'line' : 'main'} ic="user">Open My parking</B></> }

const HOURS = [2, 4, 6, 8, 12, 24]
function Book() {
  const { api, info, account, plans, setPlans, open } = useSite(), { error, busy, run } = useTry()
  const zero = Date.parse(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) + 'T00:00:00+05:30'), times = (d: number) => Array.from({ length: 17 }, (_, i) => zero + d * 864e5 + (6 + i) * 36e5).filter(t => t > Date.now())
  const days = [0, 1, 2, 3, 4, 5, 6].filter(d => times(d).length), [d, setD] = useState(1), [at, setAt] = useState(zero + 864e5 + 10 * 36e5), [h, setH] = useState(4), [car, setCar] = useState(account.cars[0]?.plate)
  const c = account.cars.find(x => x.plate === car), rate = info?.rates.find(r => r.id === c?.category), free = c && passOf(plans, c.plate)
  return <><h2>Book a space</h2><form onSubmit={e => { e.preventDefault(); void run(async () => { const p = await api.book(car, at, h); setPlans(p); open({ k: 'booked', booking: p.bookings.find(b => b.plate === car && b.at === at)! }) }) }}>
    <label>Car<select value={car} onChange={e => setCar(e.target.value)}>{account.cars.map(x => <option key={x.plate} value={x.plate}>{plate(x.plate)}</option>)}</select></label>
    <div className="g"><label>Day<select value={d} onChange={e => { const n = +e.target.value, all = times(n); setD(n); setAt(all.find(t => (t - zero) % 864e5 === (at - zero) % 864e5) ?? all[0]) }}>{days.map(n => <option key={n} value={n}>{weekday(zero + n * 864e5)}, {day(zero + n * 864e5)}</option>)}</select></label>
      <label>Come at<select value={at} onChange={e => setAt(+e.target.value)}>{times(d).map(t => <option key={t} value={t}>{clock(t)}</option>)}</select></label></div>
    <label>Stay<select value={h} onChange={e => setH(+e.target.value)}>{HOURS.map(n => <option key={n} value={n}>{hrs(n)}</option>)}</select></label>
    <p className="tot"><span>To pay</span><b>{free ? 'Covered by pass' : rate ? rs(cost(h, rate)) : ''}</b></p><Err>{error}</Err><button className="b main" disabled={busy || !c}>{free ? 'Book' : 'Pay and book'}</button>
    <p className="fine">Stay longer and you pay only the extra hours at the exit gate.</p></form><button className="lnk" onClick={() => open({ k: 'add', then: 'book' })}>Book for another car</button></>
}
function Buy() {
  const { api, account, plans, setPlans, open } = useSite(), { error, busy, run } = useTry(), cars = account.cars.filter(c => !passOf(plans, c.plate)), [car, setCar] = useState(cars[0]?.plate), [plan, setPlan] = useState(api.plans[1]?.id)
  const [design, setDesign] = useState(FIRST_DESIGN), [pick, setPick] = useState(false), p = api.plans.find(x => x.id === plan), c = cars.find(x => x.plate === car)
  if (!c || !p) return <><h2>Get a pass</h2><p>All your cars already have a pass.</p><B go={() => open({ k: 'add', then: 'pass' })} ic="car">Add another car</B></>
  const of = { plate: plate(c.plate), category: c.category, name: p.name, till: Date.now() + p.days * 864e5, no: 'SKC-P', daysLeft: p.days }
  return <><h2>Get a pass</h2><form onSubmit={e => { e.preventDefault(); void run(async () => { const next = await api.buy(car, plan, design); setPlans(next); open({ k: 'passcard', id: next.passes.at(-1)!.id, fresh: true }) }) }}>
    <label>Car<select value={car} onChange={e => setCar(e.target.value)}>{cars.map(x => <option key={x.plate} value={x.plate}>{plate(x.plate)}</option>)}</select></label>
    <fieldset><legend>Pass</legend>{api.plans.map(x => <label className="rad" key={x.id}><input type="radio" name="p" checked={x.id === plan} onChange={() => setPlan(x.id)} /><span>{x.name}</span><b>{rs(x.paise)}</b></label>)}</fieldset>
    <div className="chosen"><PassPic design={design} of={of} /><button type="button" className="lnk" aria-expanded={pick} onClick={() => setPick(!pick)}>{pick ? 'Close designs' : 'Change design'}</button></div>{pick && <DesignPicker of={of} now={design} pick={d => { setDesign(d); setPick(false) }} />}
    <Err>{error}</Err><button className="b main" disabled={busy}>Pay and get the pass</button></form></>
}
function PassCard({ id, fresh }: { id: string; fresh?: boolean }) {
  const { api, plans, setPlans } = useSite(), [pick, setPick] = useState(false), { error, run } = useTry(), p = plans.passes.find(x => x.id === id)
  if (!p) return <h2>This pass has ended</h2>
  return <><h2>{fresh ? 'Your pass is ready' : `${p.name} pass`}</h2><PassStage design={p.design} of={look(p)} />
    <button type="button" className="b line" aria-expanded={pick} onClick={() => setPick(!pick)}>{pick ? 'Close designs' : 'Change design'}</button><Err>{error}</Err>
    {pick && <DesignPicker of={look(p)} now={p.design} pick={d => { setPick(false); void run(async () => setPlans(await api.design(id, d))) }} />}
    <p><b>{daysLeft(p.till)} days left</b>, till {day(p.till)}. Your vehicle number is your pass. Nothing to print or carry: take the slip at the gate, there is nothing to pay.</p></>
}
function Remove() {
  const { api, close, say } = useSite(), { error, busy, run } = useTry()
  return <><h2>Delete your account?</h2><p>Your vehicles, saved receipts list and login are removed from this website. Bills and complaints already made stay with the parking office.</p><Err>{error}</Err><B busy={busy} go={() => void run(async () => { await api.removeAccount(); close(); say('Your account is deleted.') })}>Delete my account</B><B cls="line" go={close}>Keep it</B></>
}
function Help() {
  const { info } = useSite(), tel = info?.phone.replace(/[^\d+]/g, '')
  return <><h2>Call the gate</h2>{tel ? <a className="b main" href={'tel:' + tel}><Ico n="tel" />{info!.phone}</a> : <p>The gate phone number will show here soon.</p>}{info?.address && <p>{info.address}</p>}</>
}

export function SheetBody({ s }: { s: Sheet }) {
  const { open, person } = useSite()
  switch (s.k) {
    case 'scan': return <><h2>{s.add ? 'Scan a receipt' : 'Scan your slip'}</h2><p>Hold the QR on the slip in front of the camera.</p><Scanner found={token => open({ k: 'bill', token, then: s.then })} /></>
    case 'bill': return <Bill key={s.token} token={s.token} then={s.then} />
    case 'login': return <Login why={s.why} />
    case 'add': return <Add then={s.then} />
    case 'added': return <Added p={s.plate} />
    case 'book': return <Book />
    case 'booked': return <><h2>Your space is booked</h2><div className="rc"><p>{plate(s.booking.plate)}</p><strong>{clock(s.booking.at)}</strong><small>{weekday(s.booking.at)}, {day(s.booking.at)}, {hrs(s.booking.hours)}, {s.booking.paise ? rs(s.booking.paise) + ' paid' : 'covered by your pass'}</small></div><p>At the gate your number is entered and the booking shows. You still get a slip.</p><B a="my">Open My parking</B></>
    case 'pass': return <Buy />
    case 'passcard': return <PassCard key={s.id} id={s.id} fresh={s.fresh} />
    case 'complain': return <Complain token={s.token} />
    case 'sent': return <Sent id={s.id} />
    case 'complaints': return <Complaints token={s.token} id={s.id} />
    case 'lost': return <><h2>Lost your slip?</h2><p>Tell your vehicle number at the exit gate and pay the normal bill.</p><p>If the car is in your PARKER account, the receipt is already in My parking.</p><B a="my">Open My parking</B></>
    case 'help': return <Help />
    case 'delete': return <Remove />
    case 'privacy': return <><h2>Privacy</h2><p>Your receipts are never shown to someone who only knows your vehicle number. They open with the slip, or in the account that scanned it.</p><p>When you login we get your name and email from Google or Apple. We keep the vehicles you add and the receipts you scan. We do not sell them or use them for ads.</p><p>PARKER is an undertaking of Saroj Kumar Chowdhary.</p>{person && <button className="lnk" onClick={() => open({ k: 'delete' })}>Delete my account</button>}</>
  }
}
