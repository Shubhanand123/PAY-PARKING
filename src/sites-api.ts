// The Owner's sites: from the server, or from this browser when there is no server (local mode).
import * as engine from './engine'
import { apiEnabled, callParking, openSite, ownerSite, setOwnerSite } from './parking-api'
import { HOME, newSite, siteOf, summary, type SiteInput, type SiteSummary } from './sites'

const CODES = Array.from({ length: 8 }, (_, i) => 'GA' + (i + 2))
const localSite = (code: string): engine.DB | undefined => { const s = localStorage.getItem(engine.localKey(code)); return s ? JSON.parse(s) : undefined }

export async function listSites(): Promise<SiteSummary[]> {
  if (apiEnabled) return (await callParking<SiteSummary[]>('listSites')).result
  return [HOME, ...CODES].flatMap(code => { const db = code === ownerSite() ? engine.load() : localSite(code); return db ? [summary(db, siteOf(db.settings), Date.now())] : [] })
}
export async function showSite(code: string) {
  if (apiEnabled) return void await openSite(code)
  setOwnerSite(code); window.dispatchEvent(new Event('parking-change'))
}
export async function addSite(input: SiteInput): Promise<string> {
  if (apiEnabled) return (await callParking<{ code: string }>('addSite', [input])).result.code
  const from = engine.load(), code = CODES.find(c => !localSite(c)) ?? ''
  const db = newSite(from, from.staff.find(s => s.role === 'owner')!, code, input, Date.now())
  localStorage.setItem(engine.localKey(code), JSON.stringify(db))
  return code
}
