// Complaints: make one, see every step, write back, and find one without login.
import { useEffect, useState } from 'react'
import { COMPLAINT_TYPES, type CustomerComplaint } from '../../complaints'
import { shrinkPhoto } from '../../care-api'
import { B, clock, day, Err, plate, stepOf, STEPS, useSite, useTry } from './parts'

export const Steps = ({ status }: { status: string }) => { const n = stepOf(status); return <ol className="tl">{['Complaint received', 'We are looking into it', 'Resolved'].map((t, i) => <li key={t} className={(i <= n ? 'ok' : '') + (i === n ? ' now' : '')} aria-current={i === n ? 'step' : undefined}>{t}</li>)}</ol> }

export function Complain({ token }: { token?: string }) {
  const { api, account, open, login, person, info } = useSite(), { error, busy, run } = useTry(), [photos, setPhotos] = useState<File[]>([])
  const list = account.receipts.filter(r => Date.now() - r.entryAt < 90 * 864e5), slip = token ?? list[0]?.token
  if (!slip) return <><h2>Make a complaint</h2><p>Scan the slip of that visit first, so we know which one it is.</p><B a="scan" ic="qr">Scan slip</B>{!person && <><p className="or">or</p><B cls="line" go={() => login('Login to use a saved receipt', { k: 'complain' })}>Login and use a saved receipt</B></>}<button className="lnk" onClick={() => open({ k: info?.phone ? 'help' : 'lost' })}>{info?.phone ? 'No slip? Call the gate' : 'No slip?'}</button></>
  const send = (f: FormData) => run(async () => {
    const v = (k: string) => String(f.get(k) ?? ''), at = v('slip') || slip
    const pics = await Promise.all(photos.map(shrinkPhoto)), r = await api.complain(at, { name: v('name'), mobile: v('mobile'), type: v('type'), message: v('message'), consent: f.has('ok') }, pics); open({ k: 'sent', id: r.id })
  })
  return <><h2>Make a complaint</h2><form onSubmit={e => { e.preventDefault(); void send(new FormData(e.currentTarget)) }}>
    {!token && <label>Which visit?<select name="slip">{list.map(r => <option key={r.token} value={r.token}>{day(r.entryAt)}, {clock(r.entryAt)}, {plate(r.plate)}</option>)}</select></label>}
    <label>What is it about?<select name="type">{Object.entries(COMPLAINT_TYPES).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></label>
    <label>What happened?<textarea name="message" rows={3} maxLength={1500} required /></label>
    <label>Your name<input name="name" autoComplete="name" maxLength={60} defaultValue={person?.name} required /></label>
    <label>Mobile number<input name="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" required /></label>
    <label>Photos, if you have any (up to 3)<input type="file" accept="image/*" multiple onChange={e => setPhotos([...e.target.files ?? []].slice(0, 3))} /></label>
    <label className="tick"><input type="checkbox" name="ok" required />PARKER may use these details to handle my complaint.</label>
    <Err>{error}</Err><button className="b main" disabled={busy}>{busy ? 'Sending' : 'Send complaint'}</button></form></>
}
export function Sent({ id }: { id: string }) {
  const { person, act } = useSite()
  return <><h2>We have your complaint</h2><p>Your number is <b>{id}</b>. {person ? 'It is saved in My parking.' : 'Note it down. With this number and your mobile you can check it any time.'}</p><Steps status="new" />{person && <B go={() => act('my')}>Open My parking</B>}</>
}

function One({ c, token, changed }: { c: CustomerComplaint; token: string; changed: () => void }) {
  const { api } = useSite(), { error, busy, run } = useTry(), [text, setText] = useState('')
  return <div className="cmp"><p><b>{c.id}</b><span>{STEPS[stepOf(c.status)]}</span></p><small>{COMPLAINT_TYPES[c.type]}, {day(c.at)}</small><blockquote><b>You wrote</b>{c.message}</blockquote>
    {c.messages.map((m, i) => <blockquote key={i} className={m.from}><b>{m.from === 'owner' ? 'PARKER replied' : 'You wrote'}</b>{m.text}</blockquote>)}<Steps status={c.status} />
    {c.status !== 'closed' && <form onSubmit={e => { e.preventDefault(); void run(async () => { await api.write(token, c.id, text); setText(''); changed() }) }}><label>Write to us<input value={text} onChange={e => setText(e.target.value)} maxLength={1000} required /></label><Err>{error}</Err><button className="b line" disabled={busy}>Send</button></form>}</div>
}
export function Complaints({ token, id }: { token?: string; id?: string }) {
  const { api, account, setAccount } = useSite(), [list, setList] = useState<CustomerComplaint[]>(), [n, again] = useState(0), { error, run } = useTry()
  useEffect(() => { if (token) void run(async () => setList((await api.slip(token)).complaints as unknown as CustomerComplaint[])) }, [api, token, n]) // eslint-disable-line react-hooks/exhaustive-deps
  const all = token ? list?.map(c => ({ ...c, token })) : account.complaints, show = id ? all?.filter(c => c.id === id) : all
  const changed = () => { if (token) again(x => x + 1); else void api.account().then(setAccount) }
  return <><h2>{show?.length === 1 ? 'Your complaint' : 'Your complaints'}</h2><Err>{error}</Err>{show ? show.length ? show.map(c => <One key={c.id} c={c} token={c.token} changed={changed} />) : <p>No complaint yet.</p> : !error && <p>Opening</p>}{!token && <B a="complain" cls="line" ic="msg">Make a new complaint</B>}</>
}
export function Track() {
  const { api, open } = useSite(), { error, busy, run } = useTry()
  return <form className="trk" onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget), no = String(f.get('no')); void run(async () => { const token = await api.find(no, String(f.get('mobile'))); open({ k: 'complaints', token, id: undefined }) }) }}>
    <label>Complaint number<input name="no" placeholder="SKC-C-2612-007" autoComplete="off" autoCapitalize="characters" spellCheck={false} required /></label><label>Mobile number you gave<input name="mobile" type="tel" inputMode="tel" autoComplete="tel" placeholder="98765 43210" required /></label><button className="b main" disabled={busy}>Check status</button><Err>{error}</Err></form>
}
