// Everything that opens in the window on top of the page.
import { useEffect, useState } from 'react'
import { isSupportedPlateFormat, normPlate } from '../../engine'
import { Bill } from './Bill'
import { Complain, Complaints, Sent } from './Care'
import { DesignPicker, PassPic, PassStage } from './PassView'
import { FIRST_DESIGN } from './pass-types'
import { Scanner } from './Scanner'
import { Apple, B, useOpen, clock, cost, day, daysLeft, Err, Google, hrs, Ico, look, passOf, plate, rs, fromPrice, freeNow, shape, sizeOf, typesOf, useSite, useTry, weekday, type Sheet, type Then } from './parts'
import type { Provider } from './data'
import type { SiteInfo } from '../account'
import { BLIND_HOURS, type Left as LeftNow } from '../../spaces'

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
  const { api, sites, account, act, open, setAccount } = useSite(), { error, busy, run, setError } = useTry()
  const send = (f: FormData) => {
    const p = normPlate(String(f.get('plate'))); if (!isSupportedPlateFormat(p)) return setError('Check the number. It looks like GA 07 AB 1234.')
    void run(async () => { setAccount(await api.addCar(p, String(f.get('type')))); if (then) act(then); else open({ k: 'added', plate: p }) })
  }
  return <><h2>{then && !account.cars.length ? 'Which car is it for?' : 'Add your car'}</h2>
    <button type="button" className="way" onClick={() => open({ k: 'scan', add: true, then })}><Ico n="qr" /><span><b>Scan a receipt</b>We read the number from it. Its bill opens too, if it is parked now.</span></button><p className="or">or type the number</p>
    <form onSubmit={e => { e.preventDefault(); send(new FormData(e.currentTarget)) }}><label>Vehicle number<input className="plate" name="plate" placeholder="GA 07 AB 1234" autoComplete="off" autoCapitalize="characters" spellCheck={false} required /></label>
      <label>Type<select name="type" defaultValue="car">{typesOf(sites).map(r => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label><Err>{error}</Err><button className="b main" disabled={busy}>Add this car</button>
      <p className="fine">Its past receipts open right away, from every PARKER site. If it is parked now, scan its slip to see that bill.</p></form></>
}
const Added = ({ p }: { p: string }) => { const o = useOpen(), { account } = useSite(), any = o.book || o.pass, n = account.receipts.filter(r => r.plate === p).length; return <><h2>{plate(p)} is added</h2><p>{n ? `We found ${n === 1 ? '1 past receipt' : n >= 100 ? 'its last 100 receipts' : n + ' past receipts'}.` : 'No past receipts yet. After each visit, the receipt comes to My parking by itself.'}</p>{n > 0 && <B a="my" ic="user">{n === 1 ? 'See the receipt' : 'See the receipts'}</B>}{o.book && <B a="book" cls={n ? 'line' : 'main'} ic="cal">Book a space</B>}{o.pass && <B a="pass" cls={n || o.book ? 'line' : 'main'} ic="key">Get a pass</B>}{!n && <B a="my" cls={any ? 'line' : 'main'} ic="user">Open My parking</B>}</> }

/** First the site, then the rest: each site has its own prices and spaces. With one site there is nothing to choose. */
function AtSite({ what, children }: { what: Then; children: (site: SiteInfo) => React.ReactNode }) {
  const { sites, pick } = useSite(), offers = (s: SiteInfo) => what === 'book' ? s.booking.length > 0 : s.passes.length > 0
  const [code, setCode] = useState(sites.length === 1 ? sites[0].code : ''), site = sites.find(s => s.code === code)
  if (site) return <>{children(site)}{sites.length > 1 && <button className="lnk" onClick={() => setCode('')}>Choose another site</button>}</>
  return <><h2>{what === 'book' ? 'Where will you park?' : 'A pass for which site?'}</h2><div className="spots">{sites.map(s => { const car = s.rates.find(r => r.id === 'car') ?? s.rates[0], pass = s.passes[0]?.prices.car ?? (s.passes[0] && fromPrice(s.passes[0])), size = sizeOf(s); return <div key={s.code}>
    <button type="button" disabled={!offers(s)} onClick={() => { pick(s.code); setCode(s.code) }}><b>{s.siteName}</b>{s.address && <span>{s.address}</span>}{size && <span>Space for {size}</span>}
      <strong>{!offers(s) ? what === 'book' ? 'Booking is not open here yet' : 'No passes here yet' : what === 'book' ? freeNow(s) || (car && `${car.name} ${rs(car.firstPaise)} for ${hrs(car.firstHours)}`) : `${s.passes[0].prices.car ? 'Car' : 'From'} ${rs(pass)} for ${s.passes[0].name}`}</strong></button>
    {s.mapUrl && <a href={s.mapUrl} target="_blank" rel="noreferrer">Open in Google Maps</a>}</div> })}</div>
    {what === 'pass' && <p className="fine">A pass works only at the site you choose.</p>}</>
}

const HOURS = [2, 4, 6, 8, 12, 24]
/** Spaces left for this time, asked again every 10 seconds, so the number on the screen is the live one. */
function useLeft(site: string, type: string | undefined, at: number, h: number) {
  const { api } = useSite(), key = [site, type, at, h].join(), [got, set] = useState<{ key: string; x: LeftNow }>()
  useEffect(() => {
    if (!type) return
    let gone = false
    const ask = () => { if (!document.hidden) void api.left(site, type, at, h).then(x => { if (!gone) set({ key: [site, type, at, h].join(), x }) }, () => undefined) }
    ask(); const timer = setInterval(ask, 10_000)
    return () => { gone = true; clearInterval(timer) }
  }, [api, site, type, at, h])
  return got?.key === key ? got.x : undefined
}
const Left = ({ x }: { x?: LeftNow }) => <p className={'left' + (x?.left === 0 ? ' none' : '')} role="status">{!x ? 'Counting the free spaces…' : x.left ? <><b>{x.left}</b> {x.left === 1 ? 'space' : 'spaces'} left to book for this time</>
  : x.why === 'blind' ? `We cannot count the spaces at the gate just now. Choose a time more than ${BLIND_HOURS} hours from now.` : 'All online spaces are taken for this time. Choose another time.'}</p>
function Book({ site: info }: { site: SiteInfo }) {
  const { api, sites, account, plans, setPlans, open } = useSite(), { error, busy, run } = useTry()
  const zero = Date.parse(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) + 'T00:00:00+05:30'), times = (d: number) => Array.from({ length: 17 }, (_, i) => zero + d * 864e5 + (6 + i) * 36e5).filter(t => t > Date.now())
  const days = [0, 1, 2, 3, 4, 5, 6].filter(d => times(d).length), [d, setD] = useState(1), [at, setAt] = useState(zero + 864e5 + 10 * 36e5), [h, setH] = useState(4), cars = account.cars.filter(c => info.booking.includes(c.category)), [car, setCar] = useState(cars[0]?.plate)
  const c = account.cars.find(x => x.plate === car), rate = info.rates.find(r => r.id === c?.category), p = c && plans.passes.find(x => x.plate === c.plate && x.site === info.siteName && x.from <= at && x.till >= at + h * 36e5 - 1), free = Boolean(p), price = free ? 0 : rate && cost(h, rate), left = useLeft(info.code, c?.category, at, h)
  if (!cars.length) return <><h2>Book a space</h2><p>{account.cars.length ? `Booking is not open for your vehicle type at ${info.siteName}.` : 'Add your car first.'}</p><B go={() => open({ k: 'add', then: 'book' })} ic="car">Add {account.cars.length ? 'another' : 'your'} car</B></>
  return <><h2>Book a space</h2>{sites.length > 1 && <p className="at">{info.siteName}</p>}<form onSubmit={e => { e.preventDefault(); if (price === undefined) return; void run(async () => { const r = await api.book(info.code, car, at, h, price); setPlans(r.plans); open({ k: 'booked', booking: r.plans.bookings.find(b => b.id === r.id)! }) }) }}>
    <label>Car<select value={car} onChange={e => setCar(e.target.value)}>{cars.map(x => <option key={x.plate} value={x.plate}>{plate(x.plate)}</option>)}</select></label>
    <div className="g"><label>Day<select value={d} onChange={e => { const n = +e.target.value, all = times(n); setD(n); setAt(all.find(t => (t - zero) % 864e5 === (at - zero) % 864e5) ?? all[0]) }}>{days.map(n => <option key={n} value={n}>{weekday(zero + n * 864e5)}, {day(zero + n * 864e5)}</option>)}</select></label>
      <label>Come at<select value={at} onChange={e => setAt(+e.target.value)}>{times(d).map(t => <option key={t} value={t}>{clock(t)}</option>)}</select></label></div>
    <label>Stay<select value={h} onChange={e => setH(+e.target.value)}>{HOURS.map(n => <option key={n} value={n}>{hrs(n)}</option>)}</select></label>
    <p className="tot"><span>To pay</span><b>{free ? 'Covered by pass' : rate ? rs(cost(h, rate)) : ''}</b></p><Left x={left} /><Err>{error}</Err><button className="b main" disabled={busy || !c || left?.left === 0}>{free ? 'Book' : 'Pay and book'}</button>
    <p className="fine">You can come up to 1 hour early. Your hours count from the moment you come in. Stay longer and you pay only the extra time at the exit gate. Cancel before the start time and the full amount goes back to you. If you do not come, it is not returned.</p></form><button className="lnk" onClick={() => open({ k: 'add', then: 'book' })}>Book for another car</button></>
}
function Buy({ site: info }: { site: SiteInfo }) {
  const { api, sites, account, plans, setPlans, open } = useSite(), { error, busy, run } = useTry()
  const sold = (cat: string) => info.passes.filter(p => p.prices[cat]).map(p => ({ ...p, paise: p.prices[cat] }))
  const here = plans.passes.filter(p => p.site === info.siteName), held = (no: string) => passOf({ ...plans, passes: here }, no)
  // A car with a pass can renew it: the new one starts when the old one ends. One renewal at a time.
  const cars = account.cars.filter(c => sold(c.category).length && here.filter(p => p.plate === c.plate).length < 2)
  const [car, setCar] = useState((cars.find(c => !held(c.plate)) ?? cars[0])?.plate), [plan, setPlan] = useState('m'), [design, setDesign] = useState(FIRST_DESIGN), [pick, setPick] = useState(false)
  const c = cars.find(x => x.plate === car), list = c ? sold(c.category) : [], p = list.find(x => x.id === plan) ?? list[0], old = c && held(c.plate), kind = info.rates.find(r => r.id === c?.category)?.name
  if (!c || !p) return <><h2>Get a pass</h2><p>{account.cars.length ? `There is no pass for your vehicles at ${info.siteName} now.` : 'Add your car first.'}</p><B go={() => open({ k: 'add', then: 'pass' })} ic="car">Add {account.cars.length ? 'another' : 'your'} car</B></>
  const from = old ? old.till + 1 : Date.now(), of = { plate: plate(c.plate), category: shape(c.category), name: p.name, till: from + p.days * 864e5 - 1, no: 'SKC-P', daysLeft: p.days }
  return <><h2>{old ? 'Renew your pass' : 'Get a pass'}</h2>{sites.length > 1 && <p className="at">{info.siteName}</p>}<form onSubmit={e => { e.preventDefault(); void run(async () => { const r = await api.buy(info.code, c.plate, p.id, design, p.paise); setPlans(r.plans); open({ k: 'passcard', id: r.id, fresh: true }) }) }}>
    <label>Car<select value={c.plate} onChange={e => setCar(e.target.value)}>{cars.map(x => <option key={x.plate} value={x.plate}>{plate(x.plate)}</option>)}</select></label>
    <fieldset><legend>Pass</legend>{list.map(x => <label className="rad" key={x.id}><input type="radio" name="p" checked={x.id === p.id} onChange={() => setPlan(x.id)} /><span>{x.name}</span><b>{rs(x.paise)}</b></label>)}</fieldset>
    <div className="chosen"><PassPic design={design} of={of} /><button type="button" className="lnk" aria-expanded={pick} onClick={() => setPick(!pick)}>{pick ? 'Close designs' : 'Change design'}</button></div>{pick && <DesignPicker of={of} now={design} pick={d => { setDesign(d); setPick(false) }} />}
    <p className="fine">Only for {plate(c.plate)} as a {kind}{sites.length > 1 && <>, only at <b>{info.siteName}</b></>}. {old ? `Starts ${day(from)}, when the old pass ends.` : 'Starts today.'} If the vehicle type is wrong, remove the car and add it again before you pay.</p>
    <Err>{error}</Err><button className="b main" disabled={busy}>{busy ? 'Please wait' : `Pay ${rs(p.paise)}`}</button></form></>
}
function PassCard({ id, fresh }: { id: string; fresh?: boolean }) {
  const { api, plans, setPlans } = useSite(), [pick, setPick] = useState(false), { error, run } = useTry(), p = plans.passes.find(x => x.id === id)
  if (!p) return <h2>This pass has ended</h2>
  return <><h2>{fresh ? 'Your pass is ready' : `${p.name} pass`}</h2><PassStage design={p.design} of={look(p)} />
    <button type="button" className="b line" aria-expanded={pick} onClick={() => setPick(!pick)}>{pick ? 'Close designs' : 'Change design'}</button><Err>{error}</Err>
    {pick && <DesignPicker of={look(p)} now={p.design} pick={d => { setPick(false); void run(async () => setPlans(await api.design(id, d))) }} />}
    <p><b>{p.from > Date.now() ? `Starts ${day(p.from)}` : `${daysLeft(p.till)} days left`}</b>, till {day(p.till)}. Use it at <b>{p.site}</b>. Your vehicle number is your pass. Nothing to print or carry: take the slip at the gate, there is nothing to pay.</p></>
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
    case 'book': return <AtSite key="book" what="book">{site => <Book key={site.code} site={site} />}</AtSite>
    case 'booked': return <><h2>Your space is booked</h2><div className="rc"><p>{plate(s.booking.plate)}</p><strong>{clock(s.booking.at)}</strong><small>{weekday(s.booking.at)}, {day(s.booking.at)}, {hrs(s.booking.hours)}, {s.booking.paise ? rs(s.booking.paise) + ' paid' : 'covered by your pass'}</small></div><p>Your space is at <b>{s.booking.site}</b>. At the gate your number is entered and the booking shows. You still get a slip.</p><B a="my">Open My parking</B></>
    case 'pass': return <AtSite key="pass" what="pass">{site => <Buy key={site.code} site={site} />}</AtSite>
    case 'passcard': return <PassCard key={s.id} id={s.id} fresh={s.fresh} />
    case 'complain': return <Complain token={s.token} />
    case 'sent': return <Sent id={s.id} />
    case 'complaints': return <Complaints token={s.token} id={s.id} />
    case 'lost': return <><h2>Lost your slip?</h2><p>Tell your vehicle number at the exit gate and pay the normal bill.</p><p>If you scanned the slip before, its bill is in My parking.</p><B a="my">Open My parking</B></>
    case 'help': return <Help />
    case 'delete': return <Remove />
    case 'privacy': return <><h2>Privacy</h2><p>A person who logs in and adds a vehicle number can see the finished visits of that vehicle: the time, the site and the amount. A vehicle that is parked now shows only to the person who scans its slip.</p><p>When you login we get your name and email from Google or Apple. We keep the vehicles you add and the receipts you scan. We do not sell them or use them for ads.</p><p>PARKER is an undertaking of Saroj Kumar Chowdhary.</p>{person && <button className="lnk" onClick={() => open({ k: 'delete' })}>Delete my account</button>}</>
  }
}
