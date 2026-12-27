// Phone: like an app. Blue picture on top, a white sheet over it, and the scan button always under the thumb.
import { useState } from 'react'
import { img, B, firstName, fromPrice, useOpen, Who, clock, cost, day, hrs, Ico, Logo, long, look, passOf, plate, rs, Side, SiteTabs, stepOf, STEPS, useNow, useSite, weekday, type Act } from './parts'
import { COMPLAINT_TYPES } from '../../complaints'
import { PassPic } from './PassView'
import { About, Care, Foot, NoRates } from './Floor'

function Tiles() {
  const { sites, act } = useSite(), o = useOpen(), cheap = sites.find(s => s.passes.length)?.passes[0]
  const all: [Act, React.ReactNode, string, string][] = [
    ...(o.book ? [['book', <img src={img('q_book.webp')} width="720" height="448" alt="" />, 'Book a space', 'Kept for you']] as [Act, React.ReactNode, string, string][] : []),
    ...(o.pass && cheap ? [['pass', <img className="slab" src={img('q_pass.webp')} width="480" height="480" alt="" />, 'Get a pass', `${cheap.name} from ${rs(fromPrice(cheap))}`]] as [Act, React.ReactNode, string, string][] : []),
    ['add', <Side c="car" />, 'Add your car', 'No slip needed'], ['complain', <img src={img('q_msg.webp')} width="720" height="448" alt="" />, 'Complaint', 'Tell us, get a reply']]
  return <div className="cells">{all.map(([a, pic, t, d]) => <button key={a} onClick={() => act(a)}>{pic}<b>{t}</b><span>{d}</span></button>)}</div>
}

function Rates() {
  const { info } = useSite(), [id, setId] = useState('car'), [h, setH] = useState(4)
  if (!info) return <section className="mr" id="rates"><h2>What will you pay?</h2><NoRates /></section>
  const r = info.rates.find(x => x.id === id) ?? info.rates[0]; if (!r) return null
  return <section className="mr" id="rates"><h2>What will you pay?</h2><SiteTabs /><div className="pickv" role="group" aria-label="Vehicle">{info.rates.map(x => <button key={x.id} aria-pressed={x === r} onClick={() => setId(x.id)}>{x.name}</button>)}</div>
    <div className="floor"><Side c={r.id} /></div><p className="big"><output>{rs(cost(h, r))}</output><span>{r.name}, {hrs(h)}</span></p>
    <div className="hrs"><button aria-label="One hour less" disabled={h < 2} onClick={() => setH(h - 1)}>−</button><input type="range" min="1" max="24" value={h} style={{ '--v': `${(h - 1) / 23 * 100}%` } as React.CSSProperties} aria-label="Hours" onChange={e => setH(+e.target.value)} /><button aria-label="One hour more" disabled={h > 23} onClick={() => setH(h + 1)}>+</button></div>
    <p>{rs(r.firstPaise)} for the first {hrs(r.firstHours)}, then {rs(r.perHourPaise)} an hour.{r.capPaise > 0 && ` Never more than ${rs(r.capPaise)} in 24 hours.`}</p><p>Leave within {info.graceMin} minutes and it is free.</p></section>
}

function Own() {
  const { api, account, plans, act, open, setAccount, setPlans, say } = useSite(), [more, setMore] = useState(false), r = account.receipts, many = new Set(r.map(x => x.site)).size > 1, here = r.find(x => x.status === 'inside'), c = account.complaints[0]
  const quiet = (f: () => Promise<void>) => void f().catch(e => say(e instanceof Error ? e.message : 'Try again.'))
  return <><Who />{here && <B go={() => open({ k: 'bill', token: here.token })}>See the bill</B>}
    {plans.bookings.length > 0 && <section><h2>Booking</h2>{plans.bookings.map(b => { const [d, m] = day(b.at).split(' '); return <div className="tk" key={b.id}><p className="day"><b>{d}</b>{m}</p><p><strong>{clock(b.at)}</strong>{plate(b.plate)}<br />{hrs(b.hours)}, {b.site}, {b.paise ? rs(b.paise) + ' paid' : 'covered by pass'}</p><button aria-label={`Cancel ${weekday(b.at)}'s booking`} onClick={() => quiet(async () => setPlans(await api.cancel(b.id)))}>Cancel</button></div> })}</section>}
    {plans.passes.length > 0 && <section><h2>{plans.passes.length > 1 ? 'Passes' : 'Pass'}</h2>{plans.passes.map(p => { const l = look(p); return <button key={p.id} className="mp" onClick={() => open({ k: 'passcard', id: p.id })}><PassPic design={p.design} of={l} /><b>{l.plate}</b><span>{p.name} pass, till {day(p.till)}<br />{p.site}</span><i style={{ '--p': `${Math.min(100, Math.round(l.daysLeft / p.days * 100))}%` } as React.CSSProperties} /><span>{l.daysLeft} days left</span></button> })}</section>}
    {c && <section><h2>Complaint</h2><div className="cp"><p><b>{COMPLAINT_TYPES[c.type]}</b><span>{c.id}</span></p><ol>{STEPS.map((t, i) => <li key={t} className={i <= stepOf(c.status) ? 'ok' : ''} aria-current={i === stepOf(c.status) ? 'step' : undefined}>{t}</li>)}</ol><p>{c.messages.filter(m => m.from === 'owner').at(-1)?.text ?? 'We have it. Our reply will show here.'}</p><button onClick={() => act('complaints')}>See every step</button></div></section>}
    <section id="cars"><h2>Your vehicles</h2><ul className="cars">{account.cars.map(x => <li key={x.plate}><Side c={x.category} /><b>{plate(x.plate)}</b>{passOf(plans, x.plate) && <span>Has a pass</span>}{x.state === 'typed' && <button onClick={() => act('scanadd')}>Parked now? Scan slip</button>}{!passOf(plans, x.plate) && !plans.bookings.some(k => k.plate === x.plate) && <button onClick={() => quiet(async () => setAccount(await api.removeCar(x.plate)))}>Remove</button>}</li>)}<li className="plus"><button onClick={() => act('add')}><Ico n="car" />Add {account.cars.length ? 'another' : 'your car'}</button></li></ul></section>
    {r.length > 0 && <section><h2>Saved receipts</h2><div className="rlist">{r.slice(0, more ? 100 : 12).map(x => <button key={x.token} onClick={() => open({ k: 'bill', token: x.token })}><span>{day(x.entryAt)}, {clock(x.entryAt)}<small>{plate(x.plate)}{many && `, ${x.site}`}</small></span><b>{x.status === 'inside' ? 'Parked now' : x.status === 'cancelled' ? 'Cancelled' : rs(x.paise)}</b></button>)}</div>{r.length > 12 && !more && <button className="lnk" onClick={() => setMore(true)}>Show all {r.length}</button>}</section>}
    <section><h2>What do you need?</h2><Tiles /></section></>
}

export function Phone() {
  const { person, account, act, info } = useSite(), now = useNow(30_000), here = person && account.receipts.find(x => x.status === 'inside')
  return <div className={'d2' + (person ? ' in2' : '')}><section className="top"><header className="hd"><Logo /></header>{info?.phone && <button className="b gate" onClick={() => act('help')}><Ico n="tel" />Call gate</button>}
    <div className="ph">{here ? <div className="hero own"><p className="num">{plate(here.plate)}</p><Side c={here.category} /><div><h1>{rs(here.paise)}</h1><p><b>Parked now</b>{long(here.entryAt, now)}<br />since {clock(here.entryAt)}</p></div></div>
      : <div className="hero"><h1>{person ? firstName(person) ? <>Hello,<br />{firstName(person)}.</> : <>Your<br />parking.</> : <>Park easy.<br />Pay fast.</>}</h1><p>{person ? 'Scan your slip and the bill stays here.' : 'Scan the slip, see the bill. No login.'}</p><img src={img('m1_a.webp')} width="1080" height="900" alt="A PARKER bus, two cars, a scooter and a bike on the blue parking floor" /></div>}
      <div className="sheet">{person ? <Own /> : <Tiles />}</div><Rates />
      <div className="more"><button onClick={() => act('lost')}>Lost your slip?</button><button onClick={() => act('privacy')}>Privacy</button>{!person && <button onClick={() => act('care')}>Track a complaint</button>}</div>
      <nav className="dockm" aria-label="Quick"><button onClick={() => act('top')}><Ico n="home" />Home</button><button className="scan" onClick={() => act('scan')}><Ico n="qr" />Scan slip</button>{person ? <button onClick={() => act('cars')}><Ico n="car" />My cars</button> : <button onClick={() => act('login')}><Ico n="user" />Login</button>}</nav></div></section>
    <Care /><About /><Foot /></div>
}
