// Small shared pieces of the customer website: pictures, icons, buttons, words for dates and money.
import { createContext, use, useEffect, useState, type ReactNode } from 'react'
import { charge, prettyPlate, rupees, type Rate } from '../../engine'
import type { AccountView, SiteInfo } from '../account'
import type { Api, Booking, Pass, Person, Plans } from './data'

const urls = import.meta.glob<string>('./img/*.{webp,svg}', { eager: true, query: '?url', import: 'default' })
export const img = (n: string) => urls[`./img/${n}`]
// top view pictures, with the length each one covers in metres
const LEN: Record<string, number> = { bike: 2.4, auto: 3.2, car: 4.8, suv: 5.2, van: 5.4, truck: 7.2, bus: 11.6 }
/** The type "Bus" has the id "truck" in the records (it was a truck once), so it gets the picture of a bus. */
const shape = (category: string) => category === 'truck' ? 'bus' : category in LEN ? category : 'car'
export const Ride = ({ c }: { c: string }) => <img className="ride" style={{ '--len': LEN[shape(c)] } as React.CSSProperties} src={img(`v_${shape(c)}.webp`)} alt="" />
export const Side = ({ c }: { c: string }) => <img src={img(`q_${shape(c)}.webp`)} width="720" height="448" alt="" />

const I = {
  qr: <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3zM18 14h3M14 21h3" />,
  car: <path d="M4 16v3M20 16v3M3 16v-4l2-5.500A2 2 0 0 1 7 5h10a2 2 0 0 1 2 1.500L21 12v4zM3 12h18M7 14h.01M17 14h.01" />,
  cal: <path d="M4 5h16v16H4zM4 10h16M8 3v4M16 3v4" />, key: <path d="M3 6h18v12H3zM3 10h18M7 15h4" />,
  msg: <path d="M4 4h16v12H10l-5 4v-4H4zM8 8h8M8 12h5" />, home: <path d="M3 11 12 4l9 7M6 9.500V20h12V9.500" />,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1-5 4-7 8-7s7 2 8 7" /></>,
  tel: <path d="M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2z" />,
}
export type IconName = keyof typeof I
export const Ico = ({ n }: { n: IconName }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{I[n]}</svg>
export const Google = () => <svg viewBox="0 0 18 18" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M17.6 9.200c0-.6 0-1.200-.2-1.700H9v3.400h4.800a4.100 4.100 0 0 1-1.800 2.700v2.200h2.900c1.700-1.600 2.700-3.900 2.700-6.600z" /><path fill="#34A853" d="M9 18c2.400 0 4.500-.8 6-2.200l-2.900-2.200a5.400 5.400 0 0 1-8.100-2.800H1v2.300A9 9 0 0 0 9 18z" /><path fill="#FBBC05" d="M4 10.700a5.400 5.400 0 0 1 0-3.400V5H1a9 9 0 0 0 0 8.100z" /><path fill="#EA4335" d="M9 3.600c1.300 0 2.500.5 3.400 1.300L15 2.300A9 9 0 0 0 1 5l3 2.300A5.400 5.400 0 0 1 9 3.600z" /></svg>
export const Apple = () => <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d="M16.400 12.700c0-2.300 1.900-3.400 2-3.500-1.100-1.600-2.800-1.800-3.400-1.800-1.400-.1-2.800.9-3.500.9s-1.800-.8-3-.8c-1.500 0-3 .9-3.700 2.300-1.600 2.800-.4 6.900 1.100 9.100.8 1.100 1.700 2.300 2.900 2.300s1.600-.7 3-.7 1.800.7 3 .7c1.300 0 2.100-1.100 2.800-2.200.9-1.300 1.300-2.500 1.300-2.600-.1 0-2.500-1-2.500-3.700zM14.100 5.900c.6-.8 1.100-1.900.9-2.900-.9 0-2 .6-2.700 1.400-.6.7-1.100 1.800-1 2.800 1.100.1 2.200-.5 2.800-1.300z" /></svg>

export type Then = 'book' | 'pass'
export type Sheet =
  | { k: 'scan'; then?: Then; add?: boolean } | { k: 'bill'; token: string; then?: Then } | { k: 'login'; why?: string } | { k: 'add'; then?: Then } | { k: 'added'; plate: string }
  | { k: 'book' } | { k: 'booked'; booking: Booking } | { k: 'pass' } | { k: 'passcard'; id: string; fresh?: boolean }
  | { k: 'complain'; token?: string } | { k: 'sent'; id: string } | { k: 'complaints'; token?: string; id?: string }
  | { k: 'lost' } | { k: 'help' } | { k: 'privacy' } | { k: 'delete' }
export type Act = 'top' | 'my' | 'rates' | 'care' | 'cars' | 'scan' | 'scanadd' | 'login' | 'logout' | 'add' | 'book' | 'pass' | 'complain' | 'complaints' | 'lost' | 'help' | 'privacy' | 'delete'
export type Ctx = {
  api: Api
  /** The site they look at now (the first one until they pick), and all sites open to customers. */
  info: SiteInfo | null; sites: SiteInfo[]; pick: (code: string) => void
  person: Person | null; account: AccountView; plans: Plans
  act: (a: Act) => void; open: (s: Sheet) => void; close: () => void; login: (why: string, next: Sheet) => void
  setAccount: (a: AccountView) => void; setPlans: (p: Plans) => void; say: (text: string) => void
}
export const Site = createContext<Ctx>(null!)
export const useSite = () => use(Site)
export const NOTHING: AccountView = { cars: [], receipts: [], complaints: [] }

export function B({ a, go, children, cls = 'main', ic, busy }: { a?: Act; go?: () => void; children: ReactNode; cls?: string; ic?: IconName; busy?: boolean }) {
  const { act } = useSite()
  return <button type="button" className={'b ' + cls} disabled={busy} onClick={() => go ? go() : a && act(a)}>{ic && <Ico n={ic} />}{children}</button>
}
/** Runs something that can fail and keeps the message for the screen. */
export function useTry() {
  const [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true); setError('')
    try { await f() } catch (e) { setError(e instanceof Error ? e.message : 'Something went wrong. Try again.') } finally { setBusy(false) }
  }
  return { error, busy, run, setError }
}
export const Err = ({ children }: { children?: string }) => <p className="err" role="alert">{children}</p>
export function useNow(every: number) { const [now, set] = useState(Date.now); useEffect(() => { const t = setInterval(() => set(Date.now()), every); return () => clearInterval(t) }, [every]); return now }
export function useMedia(q: string) { const [on, set] = useState(() => matchMedia(q).matches); useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [q]); return on }

const on = (t: number, o: Intl.DateTimeFormatOptions) => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...o })
export const clock = (t: number) => on(t, { hour: 'numeric', minute: '2-digit', hour12: true })
export const day = (t: number) => on(t, { day: 'numeric', month: 'short' })
export const weekday = (t: number) => { const k = (x: number) => new Date(x).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }), n = Date.now(); return k(t) === k(n) ? 'Today' : k(t) === k(n + 864e5) ? 'Tomorrow' : on(t, { weekday: 'short' }) }
export const long = (from: number, to: number) => { const m = Math.max(0, Math.floor((to - from) / 60000)), h = Math.floor(m / 60); return h ? `${h} h ${m % 60} min` : `${m} min` }
export const hrs = (n: number) => `${n} ${n === 1 ? 'hour' : 'hours'}`
export const plate = prettyPlate, rs = rupees
export const cost = (hours: number, r: Rate) => charge(hours * 60, r, 0).total
export const daysLeft = (till: number) => Math.max(0, Math.ceil((till - Date.now()) / 864e5))
export const passOf = (p: Plans, plateNo: string) => p.passes.find(x => x.plate === plateNo && x.till > Date.now())
export { shape }
export const look = (p: Pass) => ({ plate: plate(p.plate), category: shape(p.category), name: p.name, till: p.till, no: p.no, daysLeft: daysLeft(p.till) })
export const STEPS = ['New', 'In progress', 'Resolved']
export const stepOf = (s: string) => s === 'new' ? 0 : s === 'open' ? 1 : 2
/** What the Owner has opened: passes with a price, vehicle types with spaces for booking. */
export const useOpen = () => { const { sites, plans } = useSite(); return { pass: sites.some(s => s.passes.length), book: sites.some(s => s.booking.length), hasPass: plans.passes.length > 0, hasBooking: plans.bookings.length > 0 } }
/** Every vehicle type that some site takes. */
export const typesOf = (sites: SiteInfo[]) => [...new Map(sites.flatMap(s => s.rates).map(r => [r.id, r.name]))].map(([id, name]) => ({ id, name }))
/** "462 cars, 20 buses", or nothing when the site has not told its size. */
/** Spaces that can be booked for now, one number for each kind of space. */
export const freeNow = (s: SiteInfo) => { const n = [['car', 'cars'], ['truck', 'buses'], ['bike', 'bikes']].filter(([id]) => s.left?.[id]).map(([id, name]) => `${s.left[id]} ${name}`); return n.length ? `Free to book now: ${n.join(', ')}` : '' }
export const sizeOf = (s: SiteInfo) => [s.carSpaces && `${s.carSpaces} cars`, s.busSpaces && `${s.busSpaces} buses`].filter(Boolean).join(', ')
/** Which site the prices are for. Nothing to choose while there is one site. */
export function SiteTabs() {
  const { info, sites, pick } = useSite()
  return sites.length > 1 && <div className="pickv sitesw" role="group" aria-label="Parking site">{sites.map(s => <button key={s.code} aria-pressed={s.code === info?.code} onClick={() => pick(s.code)}>{s.siteName}</button>)}</div>
}
/** The lowest price of a pass, for "from". */
export const fromPrice = (p: SiteInfo['passes'][number]) => Math.min(...Object.values(p.prices))
export const firstName = (p: Person) => p.name.split(/\s+/)[0].slice(0, 16)
/** Whose account this is, with the way out. */
export const Who = () => { const { person, act } = useSite(); return person && <div className="who"><i aria-hidden="true">{(person.name || person.email || 'P')[0].toUpperCase()}</i><p><b>{person.name || 'Your account'}</b>{person.email}</p><button className="out" onClick={() => act('logout')}>Logout</button></div> }
export const Logo = () => { const { act } = useSite(); return <button className="logo" onClick={() => act('top')} aria-label="PARKER home"><i /></button> }
