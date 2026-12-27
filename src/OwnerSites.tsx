import { useEffect, useState, type FormEvent } from 'react'
import { rupees, type Area, type DB, type Settings } from './engine'
import { badAreas, goodMap, HOME, siteOf, spacesOf, type SiteSummary } from './sites'
import { addSite, listSites, showSite } from './sites-api'
import { Ico, Pill } from './ui'

type Toast = (message: string, bad?: boolean) => void
/** Kept between site changes, so the bar does not empty and refill. */
let known: SiteSummary[] = []
function useSites() {
  const [sites, set] = useState(known), [error, setError] = useState('')
  useEffect(() => {
    let gone = false
    const get = () => void listSites().then(s => { known = s; if (!gone) { set(s); setError('') } }, (e: Error) => { if (!gone) setError(e.message) })
    get(); const timer = setInterval(get, 15_000)
    return () => { gone = true; clearInterval(timer) }
  }, [])
  return { sites, error }
}

/** Which site the whole page is about. */
export function SiteBar({ db, all, setAll, toast }: { db: DB; all: boolean; setAll: (on: boolean) => void; toast: Toast }) {
  const { sites } = useSites(), here = siteOf(db.settings), [going, setGoing] = useState('')
  const go = async (code: string) => {
    if (code === here) return setAll(false)
    setGoing(code)
    try { await showSite(code) } catch (e) { toast((e as Error).message, true) } finally { setGoing('') }
  }
  const list = sites.length ? sites : [{ code: here, name: db.settings.siteName }]
  return <nav className="sitebar" aria-label="Parking site">
    {list.map(s => <button key={s.code} aria-pressed={!all && s.code === here} disabled={Boolean(going)} onClick={() => void go(s.code)}>{s.name}{going === s.code && '…'}</button>)}
    <button aria-pressed={all} disabled={Boolean(going)} onClick={() => setAll(true)}>{list.length > 1 ? 'All sites' : 'Add a site'}</button>
  </nav>
}

export function AllSites({ done, toast }: { done: () => void; toast: Toast }) {
  const { sites, error } = useSites(), [add, setAdd] = useState(false)
  const sum = (f: (s: SiteSummary) => number) => sites.reduce((n, s) => n + f(s), 0)
  const open = async (code: string) => { try { await showSite(code); done() } catch (e) { toast((e as Error).message, true) } }
  const spaces = (used: number, of: number) => of ? <>{used} <span className="muted">of {of}</span></> : used
  return <div className="stack">
    <div className="card">
      <h2>All sites today</h2>
      {error ? <p role="alert">{error}</p> : !sites.length ? <p role="status">Loading…</p> : <div className="table-card"><table className="tbl">
        <thead><tr><th>Site</th><th>Cars inside</th><th>Buses inside</th><th>Two-wheelers inside</th><th>Entries</th><th>Cash</th><th>UPI</th><th>Total</th></tr></thead>
        <tbody>{sites.map(s => <tr key={s.code}><td><button className="link" onClick={() => void open(s.code)}>{s.name}</button> <span className="muted small">{s.code}</span> {s.hidden && <Pill tone="mute">Not on website</Pill>}</td><td className="num">{spaces(s.cars, s.carSpaces)}</td><td className="num">{spaces(s.buses, s.busSpaces)}</td><td className="num">{spaces(s.bikes, s.bikeSpaces)}</td><td className="num">{s.entries}</td><td className="num">{rupees(s.cashPaise)}</td><td className="num">{rupees(s.onlinePaise)}</td><td className="num"><b>{rupees(s.cashPaise + s.onlinePaise)}</b></td></tr>)}</tbody>
        {sites.length > 1 && <tfoot><tr><th>Together</th><th className="num">{sum(s => s.cars)}</th><th className="num">{sum(s => s.buses)}</th><th className="num">{sum(s => s.bikes)}</th><th className="num">{sum(s => s.entries)}</th><th className="num">{rupees(sum(s => s.cashPaise))}</th><th className="num">{rupees(sum(s => s.onlinePaise))}</th><th className="num">{rupees(sum(s => s.cashPaise + s.onlinePaise))}</th></tr></tfoot>}
      </table></div>}
      <p className="muted small">Each site has its own rates, tickets, POS machines, passes and booking. Open a site to change them.</p>
    </div>
    {add ? <NewSite cancel={() => setAdd(false)} added={open} toast={toast} /> : <button className="btn btn-primary fit" onClick={() => setAdd(true)}>Add a site</button>}
  </div>
}

function NewSite({ cancel, added, toast }: { cancel: () => void; added: (code: string) => Promise<void>; toast: Toast }) {
  const [name, setName] = useState(''), [address, setAddress] = useState(''), [mapUrl, setMap] = useState(''), [areas, setAreas] = useState<Area[]>([{ name: 'Ground floor', kind: 'car', spaces: 0 }]), [bus, setBus] = useState(true), [bikes, setBikes] = useState(false), [busy, setBusy] = useState(false)
  const send = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true)
    try {
      const code = await addSite({ name: name.trim(), address: address.trim(), ...(mapUrl.trim() ? { mapUrl: mapUrl.trim() } : {}), areas, types: ['car', 'suv', ...(bus ? ['van', 'truck'] : []), ...(bikes ? ['bike', 'auto'] : [])] })
      toast(`${name.trim()} is added`); await added(code)
    } catch (error) { toast((error as Error).message, true); setBusy(false) }
  }
  return <form className="card stack" onSubmit={e => void send(e)}>
    <h2>New site</h2>
    <p className="muted small">It starts with the rates of the site you have open. Change them before the first car comes in. Customers see the site only after you show it on the website.</p>
    <div className="grid2"><label className="setf"><span className="lbl">Site name</span><input className="field small-field" maxLength={60} required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. MLCP" /></label>
      <label className="setf"><span className="lbl">Address</span><input className="field small-field" maxLength={300} value={address} onChange={e => setAddress(e.target.value)} /></label></div>
    <MapLink url={mapUrl} set={setMap} />
    <label className="toggle"><input type="checkbox" checked={bus} onChange={e => setBus(e.target.checked)} /><span className="tg-ui" /><span><b>Buses and minibuses</b></span></label>
    <label className="toggle"><input type="checkbox" checked={bikes} onChange={e => setBikes(e.target.checked)} /><span className="tg-ui" /><span><b>Two-wheelers and rickshaws</b></span></label>
    <AreasEditor areas={areas} set={setAreas} />
    <div className="row2"><button type="button" className="btn btn-ghost" onClick={cancel}>Cancel</button><button className="btn btn-primary" disabled={busy || !name.trim() || badAreas(areas) || Boolean(mapUrl.trim() && !goodMap(mapUrl.trim()))}>{busy ? 'Adding…' : 'Add this site'}</button></div>
  </form>
}

const MapLink = ({ url, set }: { url: string; set: (v: string) => void }) => <label className="setf"><span className="lbl">Google Maps link</span>
  <input className="field small-field" inputMode="url" maxLength={400} value={url} onChange={e => set(e.target.value)} placeholder="https://maps.app.goo.gl/…" />
  <span className="tiny muted">{url.trim() && !goodMap(url.trim()) ? 'Open the place in Google Maps, tap Share, and paste that link.' : 'Customers tap it for the way to the parking.'}</span></label>

/** Floors and yards of one site. */
export function AreasEditor({ areas, set }: { areas: Area[]; set: (a: Area[]) => void }) {
  const put = (i: number, next: Partial<Area>) => set(areas.map((a, n) => n === i ? { ...a, ...next } : a))
  return <div className="stack">
    {areas.map((a, i) => <div className="arearow" key={i}>
      <input className="field small-field" aria-label="Name" maxLength={60} value={a.name} placeholder="e.g. 1st floor" onChange={e => put(i, { name: e.target.value })} />
      <select className="field small-field" aria-label="For" value={a.kind} onChange={e => put(i, { kind: e.target.value as Area['kind'] })}><option value="car">Cars</option><option value="bus">Buses</option><option value="bike">Two-wheelers</option></select>
      <input className="field small-field" aria-label="Spaces" type="number" min={0} max={5000} inputMode="numeric" value={a.spaces || ''} placeholder="0" onChange={e => put(i, { spaces: Math.max(0, Math.round(Number(e.target.value) || 0)) })} />
      <button type="button" className="btn btn-ghost fit" aria-label={`Remove ${a.name || 'this row'}`} onClick={() => set(areas.filter((_, n) => n !== i))}><Ico n="x" size={18} /></button>
    </div>)}
    <div className="toolbar"><button type="button" className="btn btn-ghost fit" disabled={areas.length > 19} onClick={() => set([...areas, { name: '', kind: 'car', spaces: 0 }])}>Add a floor or yard</button>
      {areas.length > 0 && <span>Total <b className="num">{spacesOf(areas, 'car')}</b> cars, <b className="num">{spacesOf(areas, 'bus')}</b> buses, <b className="num">{spacesOf(areas, 'bike')}</b> two-wheelers</span>}</div>
  </div>
}

/** What customers see of this site on parkerparking.com. */
export const WebsiteSite = ({ s, set }: { s: Settings; set: (s: Settings) => void }) => <div className="card stack">
  <h2>On the website</h2>
  {siteOf(s) !== HOME && <label className="toggle"><input type="checkbox" checked={!s.hidden} onChange={e => set({ ...s, hidden: !e.target.checked })} /><span className="tg-ui" /><span><b>Show this site to customers</b><br /><span className="muted small">Check the rates first. Passes and booking show after you set their prices and spaces.</span></span></label>}
  <MapLink url={s.mapUrl ?? ''} set={v => set({ ...s, mapUrl: v || undefined })} />
</div>
