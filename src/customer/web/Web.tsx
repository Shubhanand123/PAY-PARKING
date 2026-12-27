// The customer website: what is open, who is signed in, and what happens after login.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { AccountView, SitesInfo } from '../account'
import { tokenIn, type Api, type Person, type Plans } from './data'
import { Floor } from './Floor'
import { NOTHING, plate, clock, Site, useMedia, type Act, type Ctx, type Sheet } from './parts'
import { Phone } from './Phone'
import { SheetBody } from './Sheets'

const NEXT = 'parker-next', EMPTY: Plans = { bookings: [], passes: [] }
// Google and Apple take the person away from this page: remember here what they wanted.
const keepNext = (s: Sheet | null) => { try { if (s) sessionStorage.setItem(NEXT, JSON.stringify(s)); else sessionStorage.removeItem(NEXT) } catch { /* storage blocked: they start again from the page */ } }
const takeNext = (): Sheet | null => { try { const s = sessionStorage.getItem(NEXT); sessionStorage.removeItem(NEXT); return s ? JSON.parse(s) as Sheet : null } catch { return null } }
const slipInAddress = () => { const token = tokenIn(location.hash); return token ? { k: 'bill', token } as Sheet : null }

export function Web({ api }: { api: Api }) {
  const [all, setInfo] = useState<SitesInfo | null>(null), [code, pick] = useState(''), sites = useMemo(() => all ? all.sites ?? [all] : [], [all]), info = sites.find(s => s.code === code) ?? sites[0] ?? null, [person, setPerson] = useState<Person | null>(null), [account, setAcc] = useState<AccountView>(NOTHING), [plans, setPlans] = useState(EMPTY)
  const [sheet, setSheet] = useState<Sheet | null>(slipInAddress), [note, setNote] = useState(''), phone = useMedia('(max-width:700px)'), dlg = useRef<HTMLDialogElement>(null), known = useRef<Set<string>>(undefined), paying = useRef(false)
  const close = useCallback(() => { setSheet(null); if (tokenIn(location.hash)) history.replaceState(null, '', location.pathname + location.search) }, [])
  const setAccount = useCallback((a: AccountView) => {
    // A car of theirs has just come in: say so, once.
    const fresh = known.current && a.receipts.find(r => r.status === 'inside' && !known.current!.has(r.token))
    known.current = new Set([...known.current ?? [], ...a.receipts.map(r => r.token)])
    if (fresh && Date.now() - fresh.entryAt < 10 * 60_000) setNote(`${plate(fresh.plate)} came in at ${clock(fresh.entryAt)}.`)
    setAcc(a)
  }, [])

  useEffect(() => { let timer = 0, gone = false; const again = (ms: number) => { if (!gone) timer = window.setTimeout(get, ms) }, get = (): unknown => document.hidden && timer ? again(30_000) : api.info().then(i => { if (!gone) setInfo(i); again(30_000) }, () => again(8000)); // the free spaces change all day
    void get(); return () => { gone = true; clearTimeout(timer) } }, [api])
  useEffect(() => {
    const failed = new URLSearchParams(location.search).get('error')
    if (failed) { history.replaceState(null, '', location.pathname); setNote('Login did not finish. Try again.'); keepNext(null) }
    const f = () => { const s = slipInAddress(); if (s) setSheet(s) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f)
  }, [])
  useEffect(() => api.onPerson(p => {
    setPerson(old => old && p && old.name === p.name && old.email === p.email ? old : p)
    if (!p) { known.current = undefined; setAcc(NOTHING); setPlans(EMPTY) }
  }), [api])
  // Signed in: read their parking, go on with what they wanted, then keep looking for a car that comes in.
  useEffect(() => {
    if (!person) return
    let gone = false, timer = 0
    const again = () => { timer = window.setTimeout(look, 20_000) }
    const look = async () => { try { if (!document.hidden) { const a = await api.account(); if (!gone) setAccount(a) } } catch { /* next round */ } if (!gone) again() }
    void Promise.all([api.account(), api.myPlans()]).then(([a, p]) => { if (gone) return; setAccount(a); setPlans(p); again(); const next = takeNext(); if (next) setSheet((next.k === 'book' || next.k === 'pass') && !a.cars.length ? { k: 'add', then: next.k } : next); else setSheet(s => s?.k === 'login' ? null : s) },
      e => { if (gone) return; setNote(e instanceof Error ? e.message : 'Try again.'); void api.logout() })
    return () => { gone = true; clearTimeout(timer) }
  }, [api, person, setAccount])
  useEffect(() => { const d = dlg.current; if (!d) return; if (sheet && !d.open && !paying.current) d.showModal(); if (!sheet && d.open) d.close(); d.scrollTop = 0 }, [sheet])
  // Razorpay's window cannot be used behind our open dialog: step aside while it is on screen, then come back.
  useEffect(() => {
    const f = (e: Event) => { const d = dlg.current, open = (e as CustomEvent<boolean>).detail; if (!d || paying.current === open) return; if (open) { paying.current = true; d.close() } else { paying.current = false; if (d.childElementCount && d.querySelector('#dlgb')?.childElementCount) d.showModal() } }
    addEventListener('pay-window', f); return () => removeEventListener('pay-window', f)
  }, [])
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(''), 9000); return () => clearTimeout(t) }, [note])

  const ctx = useMemo<Ctx>(() => {
    const login = (why: string, next: Sheet) => { keepNext(next); setSheet({ k: 'login', why }) }
    const go = (id: string) => { close(); requestAnimationFrame(() => { const e = document.getElementById(id), o: ScrollIntoViewOptions = { behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }; if (e) e.scrollIntoView(o); else scrollTo({ top: 0, behavior: o.behavior }) }) }
    const act = (a: Act) => {
      switch (a) {
        case 'top': return go('page-top')
        case 'my': return person ? go('page-top') : (keepNext(null), setSheet({ k: 'login', why: 'Login to open My parking' }))
        case 'rates': case 'care': case 'cars': return go(a)
        case 'scan': return setSheet({ k: 'scan' })
        case 'scanadd': return person ? setSheet({ k: 'scan', add: true }) : login('Login to add your car', { k: 'scan', add: true })
        case 'login': keepNext(null); return setSheet({ k: 'login' })
        case 'logout': close(); return void api.logout().then(() => scrollTo(0, 0))
        case 'add': return person ? setSheet({ k: 'add' }) : login('Login to add your car', { k: 'add' })
        case 'book': case 'pass': return !person ? login(a === 'book' ? 'Login to book a space' : 'Login to get a pass', { k: a }) : void api.account().then(x => { setAccount(x); setSheet(x.cars.length ? { k: a } : { k: 'add', then: a }) }, () => setNote('No connection. Try again.'))
        default: return setSheet({ k: a })
      }
    }
    return { api, info, sites, pick, person, account, plans, act, open: setSheet, close, login, setAccount, setPlans, say: setNote }
  }, [api, info, sites, person, account, plans, close, setAccount])

  return <Site value={ctx}>
    {api.sample && <div className="demo"><span>Sample, not live</span>{!person && <button onClick={() => { close(); api.sample!.fill(); scrollTo(0, 0) }}>See after login</button>}{person && <button onClick={() => { close(); api.sample!.arrive(); void api.account().then(setAccount); scrollTo(0, 0) }}>My car comes in</button>}<button onClick={() => { close(); api.sample!.reset(); scrollTo(0, 0) }}>Start again</button></div>}
    <main id="page-top">{phone ? <Phone /> : <Floor />}</main>
    <p className="toast" role="status" data-on={Boolean(note)}>{note}</p>
    <dialog ref={dlg} aria-label="PARKER" onClose={() => { if (!paying.current && !dlg.current?.open) close() }} onClick={e => { if (e.target === e.currentTarget) close() }}><button className="x" onClick={close} aria-label="Close">×</button><div id="dlgb">{sheet && <SheetBody s={sheet} />}</div></dialog>
  </Site>
}
