// Computer: the parking floor seen from above, one painted bay for each task.
import { img, B, clock, day, hrs, long, Logo, look, passOf, plate, Ride, rs, stepOf, STEPS, useNow, useSite, weekday, type Act } from './parts'
import { COMPLAINT_TYPES } from '../../complaints'
import { PassPic } from './PassView'
import { Track } from './Care'

const Nav = () => { const { act, api } = useSite(); return <><button onClick={() => act('rates')}>Rates</button>{api.extras && <><button onClick={() => act('book')}>Booking</button><button onClick={() => act('pass')}>Passes</button></>}<button onClick={() => act('care')}>Complaints</button></> }

function Mine() {
  const { api, account, plans, act, open, setAccount, setPlans, say } = useSite(), now = useNow(30_000), r = account.receipts, inside = r.filter(x => x.status === 'inside'), here = inside[0], b = plans.bookings, c = account.complaints[0]
  const quiet = (f: () => Promise<void>) => void f().catch(e => say(e instanceof Error ? e.message : 'Try again.'))
  return <section className="mine" id="mine"><h1>Your parking</h1><div className={'slots n' + (api.extras ? 4 : 2)}>
    {here ? <div className="on"><h2>Parked now</h2><Ride c={here.category} /><strong>{rs(here.paise)}</strong><p><b>{plate(here.plate)}</b><br />{long(here.entryAt, now)}, since {clock(here.entryAt)}</p>{inside.length > 1 && <p className="acts">{inside.slice(1).map(x => <button key={x.token} onClick={() => open({ k: 'bill', token: x.token })}>{plate(x.plate)}</button>)}</p>}<B go={() => open({ k: 'bill', token: here.token })}>See the bill</B></div>
      : <div><h2>Parked now</h2><p>No car of yours is inside. When you come in, scan the slip and the bill stays here.</p><B a="scan" cls="white" ic="qr">Scan slip</B></div>}
    {api.extras && <>{b[0] ? <div><h2>Booking</h2><strong>{clock(b[0].at)}</strong><p><b>{weekday(b[0].at)}, {day(b[0].at)}</b><br />{plate(b[0].plate)}, {hrs(b[0].hours)}<br />{b[0].paise ? rs(b[0].paise) + ' paid' : 'Covered by pass'}</p>{b.length > 1 && <p>{b.slice(1).map(x => <span key={x.id}>{day(x.at)}, {clock(x.at)}<br /></span>)}</p>}<p className="acts"><button onClick={() => act('book')}>Book again</button><button onClick={() => quiet(async () => setPlans(await api.cancel(b[0].id)))}>Cancel</button></p></div>
      : <div><h2>Booking</h2><p>Nothing booked. Keep a space before you come.</p><B a="book" cls="white" ic="cal">Book a space</B></div>}
      {plans.passes.length ? <div><h2>{plans.passes.length > 1 ? 'Passes' : 'Pass'}</h2>{plans.passes.map(p => <button key={p.id} className="pco" onClick={() => open({ k: 'passcard', id: p.id })} aria-label={`Open the pass for ${plate(p.plate)}`}><PassPic design={p.design} of={look(p)} /></button>)}<p>Till {day(plans.passes[0].till)}<br /><b>{look(plans.passes[0]).daysLeft} days left</b></p><p className="acts"><button onClick={() => act('pass')}>Add a pass</button></p></div>
        : <div><h2>Pass</h2><p>Come often? One price, nothing to pay at the gate.</p><B a="pass" cls="white" ic="key">Get a pass</B></div>}</>}
    {c ? <div><h2>Complaint</h2><strong>{STEPS[stepOf(c.status)]}</strong><p><b>{c.id}</b><br />{COMPLAINT_TYPES[c.type]}</p><p>{c.messages.filter(m => m.from === 'owner').at(-1)?.text ?? 'We have it. Our reply will show here.'}</p><p className="acts"><button onClick={() => act('complaints')}>See every step</button><button onClick={() => act('complain')}>New complaint</button></p></div>
      : <div><h2>Complaint</h2><p>Nothing open. If something goes wrong, tell us and follow it here.</p><B a="complain" cls="white" ic="msg">Make a complaint</B></div>}
  </div><div className="garage"><div><h2>Your vehicles</h2><ul>{account.cars.map(x => <li key={x.plate}><Ride c={x.category} /><b>{plate(x.plate)}</b>{passOf(plans, x.plate) && <span>Has a pass</span>}{x.state === 'typed' && <button onClick={() => act('scanadd')}>Open its receipts</button>}{!passOf(plans, x.plate) && !b.some(k => k.plate === x.plate) && <button onClick={() => quiet(async () => setAccount(await api.removeCar(x.plate)))}>Remove</button>}</li>)}<li><B a="add" cls="ghost" ic="car">{account.cars.length ? 'Add another' : 'Add your car'}</B></li></ul></div>
    <div><h2>Saved receipts</h2>{r.length ? <dl>{r.slice(0, 8).map(x => <div key={x.token}><dt>{day(x.entryAt)}, {clock(x.entryAt)}</dt><dd><button onClick={() => open({ k: 'bill', token: x.token })}>{plate(x.plate)}, {x.status === 'inside' ? 'parked now' : x.status === 'cancelled' ? 'cancelled' : rs(x.paise)}</button></dd></div>)}</dl> : <p>Scan a slip once. Its receipt, and the next ones of that car, stay here.</p>}<button className="out" onClick={() => act('logout')}>Logout</button></div></div></section>
}

export function Floor() {
  const { api, info, person, act } = useSite()
  const bay = (a: Act, t: string, cls: string) => <button className={'bay ' + cls} onClick={() => act(a)}>{t}</button>
  return <div className="d2"><section className="top"><header className="hd"><Logo /><nav aria-label="Main"><Nav /></nav>{person ? <B a="my" cls="in" ic="user">My parking</B> : <B a="login" cls="in">Login</B>}</header>
    {person ? <><Mine /><h2 className="ask">What do you need?</h2></> : <h1 className="ask">What do you need today?</h1>}
    <div className="lot"><picture><img src={img('s2.webp')} width="2048" height="1280" alt="A blue parking floor from above, with a PARKER bus, cars, bikes and scooters" /></picture>
      {bay('scan', 'Scan slip', 't1 hot')}{bay('add', 'Add your car', 't2')}{api.extras && <>{bay('book', 'Book a space', 't4')}{bay('pass', 'Get a pass', 't5')}</>}{person ? bay('my', 'My parking', 't6') : bay('login', 'Login', 't6')}
      {bay('rates', 'Rates', 'b0')}{bay('complain', 'Make a complaint', 'b2')}{bay('care', 'Track complaint', 'b3')}{bay('lost', 'Lost your slip', 'b5')}{info?.phone ? bay('help', 'Call the gate', 'b6') : bay('privacy', 'Privacy', 'b6')}</div></section>
    <section className="rt" id="rates"><h2>What you pay</h2>{info ? <><div style={{ '--n': info.rates.length } as React.CSSProperties}>{info.rates.map(r => <div key={r.id}><span><Ride c={r.id} /></span><b>{rs(r.firstPaise)}</b><h3>{r.name}</h3><p>First {hrs(r.firstHours)}</p><p>{rs(r.perHourPaise)} each extra hour</p>{r.capPaise > 0 && <p>{rs(r.capPaise)} for 24 hours</p>}</div>)}</div><p>Leave within {info.graceMin} minutes and it is free. Pay by UPI or cash at the exit gate.</p></> : <NoRates />}</section>
    {api.extras && <section className="ps2"><h2>Your car has a pass?<br />Nothing to pay.</h2><div className="ps">{api.plans.map(p => <button key={p.id} onClick={() => act('pass')}><span>{p.name}</span><b>{rs(p.paise)}</b></button>)}</div></section>}
    <Care /><Foot /></div>
}
export const NoRates = () => <p>The rates could not load. Check your internet; we keep trying.</p>
export const Care = () => <section className="care" id="care"><div><h2>Track your complaint</h2><p>Use the number we gave you. If you login, all your complaints are already in My parking.</p><B a="complain" cls="line">Make a new complaint</B></div><Track /></section>
export const Foot = () => { const { act, info } = useSite(); return <footer className="ft"><div><img src={img('skc.svg')} alt="SKC" width="850" height="460" /><p>PARKER is an undertaking of<b>M/s Saroj Kumar Chowdhary</b>{info?.gstin && <>GSTIN {info.gstin}</>}</p></div><nav aria-label="Footer"><Nav /><button onClick={() => act('lost')}>Lost slip</button><button onClick={() => act('privacy')}>Privacy</button></nav></footer> }
