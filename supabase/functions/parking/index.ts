import { AsyncLocalStorage } from 'node:async_hooks'
import {
  capturedQrPayment, closeRazorpayQr, createRazorpayQr, razorpayQrId,
  cancelRazorpayLink, createRazorpayLink, createRazorpayOrder, fetchRazorpayLink, fetchRazorpayPayment, findCapturedPayment, RazorpayServiceError,
  razorpayLinkId, razorpayOrderId, razorpayPaymentId, razorpaySignature, verifyRazorpaySignature,
  refundRazorpayPayment, paidOrder,
} from './razorpay.ts'
import { loginAlias, pairedPassword } from '../../../src/parking-identity.ts'
import * as parking from '../../../src/engine.ts'
import { anyTicketId, siteInTicket } from '../../../src/numbers.ts'
import { kindOf, leftToBook, posState, spacesFor, type PosState } from '../../../src/spaces.ts'
import { badAreas, goodMap, HOME, newSite, SITE_RE, siteOf, summary, type SiteInput } from '../../../src/sites.ts'
import { applyOp, offlineOpProblem, type OfflineOp } from '../../../src/offline-sync.ts'
import * as passes from '../../../src/passes.ts'
import { DESIGNS } from '../../../src/customer/web/pass-types.ts'
import * as account from '../../../src/customer/account.ts'
import { closeCash } from '../../../src/closing.ts'
import * as care from '../../../src/complaints.ts'
import { buildReport, issueReport, REPORTS, sha256, toCsv, validDay, verifyReport, type ReportType } from '../../../src/reports.ts'
import { gateView } from '../../../src/gate-view.ts'

const endpoint = Deno.env.get('SUPABASE_URL')!
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const keyId = Deno.env.get('RAZORPAY_KEY_ID')
const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')
const razorpay = keyId && keySecret ? { keyId, keySecret } : undefined
// Temporary: while PARKING_OPEN_ACCESS=true, requests without a login or device key get full access (role 'open').
const openAccess = Deno.env.get('PARKING_OPEN_ACCESS') === 'true'
// Which web pages may call this server: the customer website, the live site (also what the POS app loads), its Cloudflare preview
// copies, the test APK (https://localhost) and a developer's own computer. Extra ones (e.g. a staging site)
// come from PARKING_ALLOWED_ORIGINS, comma separated. Calls with no Origin (Razorpay, scheduled jobs) are not web pages.
const extraOrigins = (Deno.env.get('PARKING_ALLOWED_ORIGINS') ?? '').split(',').map(o => o.trim()).filter(Boolean)
function allowedOrigin(origin: string) {
  return origin === 'https://parkerparking.com' || origin === 'https://www.parkerparking.com' || origin === 'https://pay-parking-ekb.pages.dev' || /^https:\/\/[a-z0-9-]+\.pay-parking-ekb\.pages\.dev$/.test(origin)
    || origin === 'https://localhost' || /^http:\/\/localhost:\d{2,5}$/.test(origin) || extraOrigins.includes(origin)
}
const headers = {
  'Access-Control-Allow-Headers': 'content-type, x-device-key, authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Max-Age': '86400', // the browser remembers permission for a day: no extra round trip before each call
  'Cache-Control': 'no-store',
}
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers })

async function database<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(endpoint + '/rest/v1/' + path, {
    ...options,
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json', ...options.headers },
  })
  if (!response.ok) throw new Error('Database request failed.')
  return response.json()
}

type AuthUser = {
  id: string
  phone?: string
  email?: string
  app_metadata?: { parking_role?: 'owner' | 'entry' | 'exit' | 'both'; parking_label?: string; parking_mobile?: string; parking_enabled?: boolean; parking_site?: string }
}

async function authRequest(path: string, options: RequestInit = {}, bearer = serviceKey) {
  return fetch(endpoint + '/auth/v1/' + path, {
    ...options,
    headers: { apikey: serviceKey, Authorization: 'Bearer ' + bearer, 'Content-Type': 'application/json' },
  })
}

const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
const randomToken = (size = 32) => hex(crypto.getRandomValues(new Uint8Array(size)))
const validMobile = (value: unknown): value is string => typeof value === 'string' && /^\+91[6-9]\d{9}$/.test(value)
type GateAccess = 'entry' | 'exit' | 'both'
const isGate = (value: unknown): value is GateAccess => value === 'entry' || value === 'exit' || value === 'both'
type PosSetup = { mobile: string; label: string; gate: GateAccess; expires_at: string }

const validOwnerPassword = (value: unknown): value is string => typeof value === 'string' && value.length >= 10 && new TextEncoder().encode(value).length <= 72

async function hashCode(value: string) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))))
}

/** All sign-ins, page by page: customers of the website sign in too, so the Owner may not be on the first page. */
async function authUsers() {
  const all: AuthUser[] = []
  for (let page = 1; ; page++) {
    const response = await authRequest('admin/users?per_page=1000&page=' + page)
    if (!response.ok) throw new Error('Could not read parking accounts.')
    const { users } = await response.json() as { users: AuthUser[] }
    all.push(...users)
    if (users.length < 1000) return all
  }
}

function verifiedSessionId(token: string) {
  const payload = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/')
  try { return JSON.parse(atob(payload)).session_id } catch { return undefined }
}

/** Owner PIN on a new device: checks the PIN with Supabase Auth and, if right, hands over the Owner's device key (no lockout: Owner's choice). */
async function ownerPinKey(args: unknown[]) {
  const [mobile, pin] = args
  if (!validMobile(mobile) || typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) return reply({ error: 'Enter the Owner mobile number and PIN.' }, 400)
  const query = 'parking_owner_recovery?mobile=eq.' + encodeURIComponent(mobile)
  const [row] = await database<Array<{ device_key: string | null }>>(query + '&select=device_key')
  if (!row?.device_key) return reply({ error: 'Set the Owner PIN first: tap Forgot PIN / new device and use a one-time code.' }, 400)
  const check = await fetch(endpoint + '/auth/v1/token?grant_type=password', {
    method: 'POST', headers: { apikey: serviceKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: loginAlias(mobile as string), password: await pairedPassword(pin, row.device_key) }),
  })
  if (!check.ok) return reply({ error: 'Wrong number or PIN.' }, 401)
  return reply({ result: { deviceKey: row.device_key } })
}

async function redeemOwnerCode(args: unknown[]) {
  // The third value is a 4–8 digit PIN (approves this device) or, for older pages, a long password.
  const [mobile, rawCode, secret] = args
  const code = typeof rawCode === 'string' ? rawCode.replace(/[\s-]/g, '').toLowerCase() : ''
  const isPin = typeof secret === 'string' && /^\d{4,8}$/.test(secret)
  if (!validMobile(mobile) || !/^[a-f0-9]{32}$/.test(code) || !(isPin || validOwnerPassword(secret))) {
    return reply({ error: 'Enter the Owner mobile number, the full one-time code, and a PIN of 4 to 8 digits.' }, 400)
  }
  const now = new Date().toISOString()
  const codeHash = await hashCode(code)
  const query = new URLSearchParams({ mobile: 'eq.' + mobile, code_hash: 'eq.' + codeHash, expires_at: 'gt.' + now, used_at: 'is.null' })
  const [pending] = await database<Array<{ mobile: string; device_key: string | null }>>('parking_owner_recovery?select=mobile,device_key&' + query)
  if (!pending) return reply({ error: 'This recovery code is invalid, expired, or already used.' }, 400)
  const email = loginAlias(mobile)
  const existing = (await authUsers()).find(user => user.email === email)
  if (existing && existing.app_metadata?.parking_role !== 'owner') return reply({ error: 'This mobile number is assigned to a POS account.' }, 409)

  const deviceKey = pending.device_key ?? randomToken()
  const [claimed] = await database<Array<{ mobile: string }>>('parking_owner_recovery?select=mobile&' + query, {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ used_at: now, invalidate_before: now, ...(isPin ? { device_key: deviceKey } : {}) }),
  })
  if (!claimed) return reply({ error: 'This recovery code is invalid, expired, or already used.' }, 400)
  // PIN sign-in: the real password is derived from the Owner's device key plus the PIN, so a short PIN
  // only works on devices that received the key through a one-time code. All approved devices share it.
  const password = isPin ? await pairedPassword(secret, deviceKey) : secret as string
  const response = await authRequest(existing ? 'admin/users/' + existing.id : 'admin/users', {
    method: existing ? 'PUT' : 'POST',
    body: JSON.stringify(existing ? { password } : {
      email, email_confirm: true, password,
      app_metadata: { parking_role: 'owner', parking_label: 'Owner', parking_mobile: mobile, parking_enabled: true },
    }),
  })
  if (!response.ok) return reply({ error: 'Could not set the password. Ask the Owner to issue a new code.' }, 409)
  if (existing) {
    await database('parking_owner_recovery?' + new URLSearchParams({ mobile: 'eq.' + mobile }), {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ invalidate_before: new Date().toISOString() }),
    })
  }
  return reply({ result: isPin ? { deviceKey } : true })
}

async function redeemPosCode(args: unknown[]) {
  const [mobile, rawCode, pin] = args
  const code = typeof rawCode === 'string' ? rawCode.replace(/[\s-]/g, '').toLowerCase() : ''
  if (!validMobile(mobile) || !/^[a-f0-9]{16}$/.test(code) || typeof pin !== 'string' || !/^\d{4,8}$/.test(pin)) {
    return reply({ error: 'Enter your mobile number, setup code and a PIN with 4 to 8 digits.' }, 400)
  }
  const now = new Date().toISOString()
  const query = new URLSearchParams({ mobile: 'eq.' + mobile, code_hash: 'eq.' + await hashCode(code), expires_at: 'gt.' + now, used_at: 'is.null' })
  const path = 'parking_pos_setup?select=mobile,label,gate,expires_at&' + query
  const [pending] = await database<PosSetup[]>(path)
  if (!pending) return reply({ error: 'This setup code is invalid, expired or already used.' }, 400)
  const email = loginAlias(mobile)
  const existing = (await authUsers()).find(user => user.email === email)
  if (existing && (!isGate(existing.app_metadata?.parking_role) || existing.app_metadata?.parking_enabled !== true)) {
    return reply({ error: 'This mobile number is unavailable for POS setup.' }, 409)
  }
  const [claimed] = await database<PosSetup[]>(path, {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ used_at: now, invalidate_before: now }),
  })
  if (!claimed) return reply({ error: 'This setup code is invalid, expired or already used.' }, 400)
  const pairingKey = randomToken()
  const password = await pairedPassword(pin, pairingKey)
  const app_metadata = { parking_role: claimed.gate, parking_label: claimed.label, parking_mobile: mobile }
  const response = await authRequest(existing ? 'admin/users/' + existing.id : 'admin/users', {
    method: existing ? 'PUT' : 'POST',
    body: JSON.stringify(existing ? { password, app_metadata } : { email, email_confirm: true, password, app_metadata: { ...app_metadata, parking_enabled: true } }),
  })
  if (!response.ok) return reply({ error: 'Could not save the PIN. Ask the Owner for a new setup code.' }, 409)
  if (existing) await database('parking_pos_setup?' + new URLSearchParams({ mobile: 'eq.' + mobile }), {
    method: 'PATCH', headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ invalidate_before: new Date().toISOString() }),
  })
  return reply({ result: { pairingKey } })
}

const actions = {
  createEntry: { roles: ['entry', 'owner'], fn: parking.createEntry, checks: ['text', 'text', 'integer', 'optionalText', 'optionalInteger'] },
  markPrinted: { roles: ['entry', 'exit', 'owner'], fn: parking.markPrinted, checks: ['text', 'printKind'] },
  logLookup: { roles: ['exit', 'owner'], fn: parking.logLookup, checks: ['text', 'lookup'] },
  takeCash: { roles: ['exit', 'owner'], fn: parking.takeCash, checks: ['text', 'integer', 'integer'] },
  confirmUpi: { roles: ['exit', 'owner'], fn: parking.confirmUpiByOperator, checks: ['text', 'integer'] },
  recordExit: { roles: ['exit', 'owner'], fn: parking.recordExit, checks: ['text'] },
  cancelTicket: { roles: ['exit', 'owner'], fn: parking.cancelTicket, checks: ['text', 'text'] },
  publishTariff: { roles: ['owner'], fn: parking.publishTariff, checks: ['integer', 'rates', 'text'] },
  saveSettings: { roles: ['owner'], fn: parking.saveSettings, checks: ['settings'] },
  addFreeVehicle: { roles: ['owner'], fn: parking.addFreeVehicle, checks: ['text', 'text', 'optionalText'] },
  removeFreeVehicle: { roles: ['owner'], fn: parking.removeFreeVehicle, checks: ['text'] },
  setPassPrices: { roles: ['owner'], fn: passes.setPassPrices, checks: ['passPrices'] },
  setBookingOpen: { roles: ['owner'], fn: passes.setBookingOpen, checks: ['types'] },
  closeCash: { roles: ['owner'], fn: closeCash, checks: ['integer', 'count', 'optionalText'] },
  replyComplaint: { roles: ['owner'], fn: care.replyComplaint, checks: ['text', 'longText', 'optionalBool'] },
  noteComplaint: { roles: ['owner'], fn: care.noteComplaint, checks: ['text', 'longText'] },
  setComplaintStatus: { roles: ['owner'], fn: care.setComplaintStatus, checks: ['text', 'text'] },
}

const isInteger = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 100000000
/** A moment in ms (isInteger stops at 100,000,000, far below a date). */
const isTime = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 1_600_000_000_000 && value < 4_000_000_000_000
const isText = (value: unknown) => typeof value === 'string' && value.length <= 500
const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

const settingsRequired = ['siteName', 'operator', 'address', 'phone', 'payAtEntry', 'cancelNeedsReason', 'capacity']
const settingsOptional = ['gstin', 'siteCode', 'grievanceName', 'grievancePhone', 'grievanceEmail', 'areas', 'mapUrl', 'hidden']

function valid(kind: string, value: unknown, db: parking.DB): boolean {
  switch (kind) {
    case 'text': return isText(value)
    case 'optionalText': return value == null || isText(value)
    case 'longText': return typeof value === 'string' && value.length <= 2000
    case 'optionalBool': return value == null || typeof value === 'boolean'
    case 'count': return isObject(value) && isObject(value.notes) && Object.keys(value).length === 2 && isInteger(value.coinsPaise)
    case 'integer': return isInteger(value)
    case 'optionalInteger': return value == null || isInteger(value)
    case 'lookup': return value === 'plate' || value === 'qr' || value === 'search'
    case 'printKind': return value == null || value === 'slip' || value === 'receipt'
    case 'rates': return isObject(value) && Object.keys(value).length === db.categories.length && db.categories.every(({ id }) => {
      const rate = value[id]
      return isObject(rate) && isInteger(rate.firstHours) && Number(rate.firstHours) >= 1 && Number(rate.firstHours) <= 24
        && ['firstPaise', 'perHourPaise', 'capPaise'].every(k => isInteger(rate[k]))
    })
    case 'passPrices': return isObject(value) && Object.entries(value).every(([plan, prices]) => passes.PLANS.some(p => p.id === plan) && isObject(prices)
      && Object.entries(prices).every(([id, paise]) => db.categories.some(c => c.id === id) && isInteger(paise) && (paise === 0 || Number(paise) >= 100)))
    case 'types': return Array.isArray(value) && value.length <= 20 && value.every(id => db.categories.some(c => c.id === id))
    case 'settings':
      return isObject(value) && settingsRequired.every(k => k in value) && Object.keys(value).every(k => settingsRequired.includes(k) || settingsOptional.includes(k))
        && ['siteName', 'operator', 'address', 'phone'].every(k => isText(value[k]))
        && ['grievanceName', 'grievancePhone', 'grievanceEmail'].every(k => value[k] === undefined || (typeof value[k] === 'string' && (value[k] as string).length <= 120))
        && siteOf(value) === siteOf(db.settings) // the code is part of every ticket number: it never changes
        && (value.areas === undefined || !badAreas(value.areas)) && (value.mapUrl === undefined || goodMap(value.mapUrl))
        && (value.hidden === undefined || (typeof value.hidden === 'boolean' && siteOf(db.settings) !== HOME))
        && Boolean(String(value.siteName).trim() && String(value.operator).trim())
        && isInteger(value.capacity) // 0 = number of spaces not tracked
        && (value.gstin === undefined || (typeof value.gstin === 'string' && /^([0-9]{2}[A-Z0-9]{13})?$/.test(value.gstin)))
        && typeof value.payAtEntry === 'boolean' && typeof value.cancelNeedsReason === 'boolean'
    default: return false
  }
}

type State = { version: number; db: parking.DB }
const deviceCache = new Map<string, { device: { role: string; label: string; site?: string }; at: number }>()
const deviceCacheMs = Number(Deno.env.get('PARKING_DEVICE_CACHE_MS') ?? 20_000)
// The gate lock is read at most every 10 s, so open-gate requests stay fast.
let lockCache = { value: false, at: 0 }
async function gatesLocked() {
  if (Date.now() - lockCache.at > 10_000) lockCache = { value: Boolean((await state()).db.gateLock), at: Date.now() }
  return lockCache.value
}
// ---------- sites (rules in src/sites.ts) ----------
// Each site has its own records: the first one (GA1) in parking_runtime, the others in parking_site_runtime.
// Everything below reads and saves "the current site", which is set once for each request.
const siteNow = new AsyncLocalStorage<string>()
const site = () => siteNow.getStore() ?? HOME
const at = <T>(code: string, run: () => Promise<T>) => siteNow.run(code, run)
const statePath = () => site() === HOME ? 'parking_runtime?id=eq.true' : 'parking_site_runtime?site=eq.' + site()
const read = () => database<State[]>(statePath() + '&select=db,version')
let codesCache = { codes: [HOME], at: 0 }
/** Every site, the first one in front. Looked up at most every 15 s; if that fails, the last answer stays. */
async function siteCodes() {
  if (Date.now() - codesCache.at > 15_000) {
    const rows = await database<Array<{ site: string }>>('parking_site_runtime?select=site&order=site.asc').catch(error => { console.error('Sites not read: ' + error); return undefined })
    codesCache = { codes: rows ? [HOME, ...rows.map(r => r.site).filter(c => SITE_RE.test(c) && c !== HOME)] : codesCache.codes, at: Date.now() }
  }
  return codesCache.codes
}
/** How well the gates of the current site are connected. Looked up at most every 20 s. */
const posCache = new Map<string, { seen: number[]; at: number }>()
async function posNow(): Promise<PosState> {
  const code = site(), old = posCache.get(code)
  if (!old || Date.now() - old.at > 20_000) {
    const rows = await database<Array<{ last_seen: string | null }>>('parking_devices?select=last_seen&enabled=eq.true&role=in.(entry,exit,both)&site=eq.' + code)
      .catch(error => { console.error('POS times not read: ' + error); return [] })
    posCache.set(code, { seen: rows.map(r => Date.parse(r.last_seen ?? '')).filter(Number.isFinite), at: Date.now() })
  }
  return posState(posCache.get(code)!.seen, Date.now())
}
/** A POS called: remember when, at most once a minute. */
const seenAt = new Map<string, number>()
async function markSeen(digest: string) {
  if (Date.now() - (seenAt.get(digest) ?? 0) < 60_000) return
  seenAt.set(digest, Date.now())
  await database('parking_devices?select=site&key_hash=eq.' + digest, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ last_seen: new Date().toISOString() }) })
    .catch(error => console.error('POS time not saved: ' + error))
}
const everySite = async () => Promise.all((await siteCodes()).map(code => at(code, state)))
/** The site with a ticket that contains `part`, e.g. { token }. The first site when no other has it. */
async function siteHolding(...parts: object[]) {
  if ((await siteCodes()).length < 2) return HOME
  const found = await Promise.all(parts.map(part => database<string | null>('rpc/parking_site_of', { method: 'POST', body: JSON.stringify({ part }) })))
  return found.find(Boolean) ?? HOME
}
const siteOfOrder = (orderId: string) => siteHolding({ onlineCheckout: { orderId } }, { oldCheckouts: [{ orderId }] }, { upiCheck: { orderId } })

async function state() {
  const [current] = await read()
  if (current) return current
  if (site() !== HOME) throw new parking.Refused('This site was not found.')
  const db = parking.seed(false)
  db.staff = [
    { id: 'ravi', name: 'Entry gate', role: 'attendant', gate: 'Entry' },
    { id: 'sunil', name: 'Exit gate', role: 'attendant', gate: 'Exit' },
    { id: 'owner', name: 'Owner', role: 'owner', gate: 'Office' },
  ]
  await database('parking_runtime?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify({ id: true, db }),
  })
  const [created] = await read()
  return created
}

// Complaints (names, mobiles), ratings, issued reports and cash closes are for the Owner only: never sent to the gates.
function publishState(current: State, role: string) {
  const { offlineSeen: _seen, ...all } = current.db
  const { complaints: _c, ratings: _r, reports: _p, cashCloses: _k, ...gate } = all
  // Gates get only recent tickets (src/gate-view.ts); the Owner gets everything.
  const db = role === 'owner' ? all : gateView(gate as parking.DB, Date.now())
  return { ...current, role, site: siteOf(current.db.settings), db: { ...db, razorpayEnabled: Boolean(razorpay), razorpayTest: Boolean(razorpay?.keyId.startsWith('rzp_test_')) } as parking.DB }
}

async function saveState(db: parking.DB, version: number) {
  const [saved] = await database<State[]>(statePath() + '&version=eq.' + version, {
    method: 'PATCH',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify({ db, version: version + 1 }),
  })
  return saved
}

type PaymentRoute = 'create-order' | 'verify-payment' | 'check-payment' | 'switch-to-cash'

function isPaymentRoute(value: unknown): value is PaymentRoute {
  return value === 'create-order' || value === 'verify-payment' || value === 'check-payment' || value === 'switch-to-cash'
}

async function paymentRoute(action: PaymentRoute, payload: Record<string, unknown>, actor?: { role: string; label?: string }) {
  if (!razorpay) return reply({ error: 'Online checkout is unavailable.' }, 503)
  const token = payload.ticket_token
  const ticketId = payload.ticket_id
  if (!actor && (typeof token !== 'string' || !/^[a-f0-9]{32}$/.test(token))) return reply({ error: 'Ticket access is required.' }, 401)
  if (actor && !['owner', 'exit', 'both', 'open'].includes(actor.role)) return reply({ error: 'This account cannot take payments.' }, 403)
  if (actor && (typeof ticketId !== 'string' || !anyTicketId.test(ticketId))) return reply({ error: 'Enter a valid parking ticket.' }, 400)
  const select = (db: parking.DB) => db.tickets.find(item => actor ? item.id === ticketId : item.token === token)
  // Fast "paid yet?" check from the gate: ask Razorpay about the open QR first; read the records only once money is there.
  if (action === 'check-payment' && actor && typeof payload.qr_id === 'string' && razorpayQrId.test(payload.qr_id) && Number.isSafeInteger(payload.amount) && (payload.amount as number) > 0) {
    const found = await capturedQrPayment(razorpay, payload.qr_id, payload.amount as number).catch(() => undefined)
    if (!found) {
      // Razorpay's payment list lags behind its webhook: the webhook may already have marked the ticket paid.
      const current = await state()
      const done = select(current.db)
      if (done && (done.status === 'paid' || done.status === 'exited')) return reply({ success: true, status: done.status, revision: done.rev, snapshot: publishState(current, actor.role) })
      return reply({ error: 'Razorpay has not confirmed a captured payment yet. Check again before paying or collecting cash.' }, 409)
    }
  }
  // Making the UPI QR at Razorpay takes about a second: start it now, while the records are read, instead of after.
  // If the ticket turns out to already have a QR, or the amount is wrong, this early QR is closed again.
  let early: Promise<Awaited<ReturnType<typeof createRazorpayQr>> | undefined> | undefined
  let qrError = '' // Razorpay's own reason when it refuses the QR, shown at the gate
  if (action === 'create-order' && actor && payload.upi_qr === true && typeof payload.amount === 'number' && Number.isSafeInteger(payload.amount) && payload.amount >= 100 && payload.receipt === ticketId) {
    early = createRazorpayQr(razorpay, payload.amount, ticketId as string).catch((error: unknown) => {
      qrError = error instanceof Error ? error.message : String(error)
      console.error('Razorpay UPI QR failed for ' + ticketId + ': ' + qrError)
      return undefined
    })
  }
  let earlyUsed = false
  const dropEarly = () => { if (early && !earlyUsed) { earlyUsed = true; void early.then(qr => qr && closeRazorpayQr(razorpay!, qr.id)).catch(() => {}) } }
  const initial = await state()
  const ticket = select(initial.db)
  if (!ticket) dropEarly()
  if (!ticket) return reply({ error: 'Ticket not found.' }, actor ? 404 : 401)

  if (action === 'create-order') {
    const { amount, currency, receipt } = payload
    if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 100 || currency !== 'INR' || receipt !== ticket.id) {
      return reply({ error: 'Supply the ticket receipt, INR, and an amount of at least 100 paise.' }, 400)
    }
    let providerOrder: { checkout: parking.OnlineCheckout; revision: number } | undefined
    for (let attempt = 0; attempt < 5; attempt++) {
      const { db, version } = attempt === 0 ? initial : await state()
      const fresh = select(db)
      if (!fresh || fresh.status !== 'inside') { dropEarly(); return reply({ error: 'This ticket is no longer awaiting payment.' }, 409) }
      // A payment the customer started on their phone but did not finish: replace it with a fresh one
      // (new amount, or the gate wants a UPI QR), once Razorpay confirms nothing was paid on it.
      const abandoned = fresh.onlineCheckout?.byCustomer && !providerOrder && (fresh.onlineCheckout.amount !== amount || (actor && payload.upi_qr === true))
      if (abandoned && fresh.onlineCheckout) {
        if (razorpayOrderId.test(fresh.onlineCheckout.orderId) && await findCapturedPayment(razorpay, fresh.onlineCheckout.orderId)) {
          dropEarly()
          return reply({ error: 'The customer has just paid on their phone. Check payment status.' }, 409)
        }
        parking.retireCheckout(fresh)
      }
      // The gate opened a UPI QR (it does so whenever the exit bill is shown) but it expired unpaid:
      // the customer may pay on their own phone again. Close it first, then make sure no money came in on it.
      if (!actor && !providerOrder && parking.gateQrExpired(fresh, Date.now())) {
        const old = fresh.onlineCheckout!
        await closeRazorpayQr(razorpay, old.orderId)
        if (await capturedQrPayment(razorpay, old.orderId, old.amount)) return reply({ error: 'This ticket was already paid at the exit counter. Tap Check payment status.' }, 409)
        parking.retireCheckout(fresh)
      }
      if (fresh.onlineCheckout) {
        dropEarly()
        const order = fresh.onlineCheckout
        if (!actor && razorpayQrId.test(order.orderId)) return reply({ error: 'Payment is open at the exit counter. Scan the QR shown there, or ask the attendant to switch to your phone.' }, 409)
        if (order.amount !== amount) return reply({ error: 'The amount changed. Refresh this ticket before paying.' }, 409)
        return reply({ order_id: order.orderId, amount: order.amount, currency: order.currency, key_id: razorpay.keyId, link_url: order.linkUrl, upi_qr: order.upiQr, qr_image: order.qrImage })
      }
      // The customer pays on their own phone with Razorpay's payment window (UPI apps, cards, net banking).
      if (!actor && payload.upi_qr === true) return reply({ error: 'Pay with the Razorpay button on this page.' }, 400)
      const billedAt = Date.now()
      const bill = parking.billFor(db, fresh, billedAt)
      if (amount !== bill.duePaise || providerOrder && providerOrder.revision !== fresh.rev) {
        dropEarly()
        return reply({ error: 'The amount changed. Refresh this ticket before paying.' }, 409)
      }
      if (!providerOrder) {
        const receiptId = fresh.id + '-' + crypto.randomUUID().slice(0, 8)
        const quote = { amount, currency, receipt: receiptId, billedAt, totalPaise: bill.totalPaise } as const
        // UPI QR needs Razorpay's QR Codes feature on the account; without it, fall back to a payment link shown as a QR.
        const qr = early && !earlyUsed ? (earlyUsed = true, await early) : payload.upi_qr === true ? await createRazorpayQr(razorpay, amount, fresh.id).catch((error: unknown) => {
          qrError = error instanceof Error ? error.message : String(error)
          console.error('Razorpay UPI QR failed for ' + fresh.id + ': ' + qrError)
          return undefined
        }) : undefined
        // The POS asked for a direct UPI QR: never fall back to a payment link (its page asks the customer for a mobile number).
        if (payload.upi_qr === true && !qr) return reply({ error: 'UPI QR could not be made. ' + (qrError || 'Razorpay gave no reason.') }, 502)
        if (qr) {
          if (!razorpayQrId.test(qr.id) || qr.payment_amount !== amount || qr.status !== 'active' || !(qr.image_content || qr.image_url)) {
            throw new RazorpayServiceError('Razorpay returned an unexpected QR code.')
          }
          providerOrder = { revision: fresh.rev, checkout: { ...quote, orderId: qr.id, upiQr: qr.image_content, qrImage: qr.image_url } }
        } else if (payload.pos_qr === true || payload.upi_qr === true) {
          const link = await createRazorpayLink(razorpay, amount, receiptId, fresh.id)
          if (!razorpayLinkId.test(link.id) || link.amount !== amount || link.currency !== currency || link.reference_id !== receiptId
            || link.status !== 'created' || !/^https:\/\/(?:rzp\.io|razorpay\.com)\//.test(link.short_url)) {
            throw new RazorpayServiceError('Razorpay returned an unexpected payment link.')
          }
          providerOrder = { revision: fresh.rev, checkout: { ...quote, orderId: link.id, linkUrl: link.short_url } }
        } else {
          const created = await createRazorpayOrder(razorpay, amount, currency, receiptId)
          if (!razorpayOrderId.test(created.id) || created.amount !== amount || created.currency !== currency || created.receipt !== receiptId) {
            throw new RazorpayServiceError('Razorpay returned an unexpected order.')
          }
          providerOrder = { revision: fresh.rev, checkout: { ...quote, orderId: created.id, ...(actor ? {} : { byCustomer: true }) } }
        }
      }
      fresh.onlineCheckout = providerOrder.checkout
      fresh.rev++
      const saved = await saveState(db, version)
      if (saved) return reply({ order_id: fresh.onlineCheckout.orderId, amount, currency, key_id: razorpay.keyId, link_url: fresh.onlineCheckout.linkUrl, upi_qr: fresh.onlineCheckout.upiQr, qr_image: fresh.onlineCheckout.qrImage, ...(actor ? { snapshot: publishState(saved, actor.role) } : {}) })
    }
    return reply({ error: 'The ticket changed. Refresh and retry.' }, 409)
  }

  const order = ticket.onlineCheckout
  if (action === 'switch-to-cash') {
    if (!actor) return reply({ error: 'Gate access is required.' }, 403)
    if (!order || ticket.status !== 'inside') {
      return reply({ error: 'This payment cannot switch to cash. Check payment status first.' }, 409)
    }
    if (razorpayQrId.test(order.orderId)) {
      // UPI QR: close it so it can't be paid any more, then make sure nothing was paid before it closed.
      await closeRazorpayQr(razorpay, order.orderId)
      if (await capturedQrPayment(razorpay, order.orderId, order.amount)) {
        return reply({ error: 'The customer already paid this QR. Tap Check payment status.' }, 409)
      }
    } else if (!order.linkUrl) {
      // Checkout order (Razorpay window): allowed only if Razorpay has no captured payment for it.
      if (!razorpayOrderId.test(order.orderId)) return reply({ error: 'This payment cannot switch to cash. Check payment status first.' }, 409)
      if (await findCapturedPayment(razorpay, order.orderId)) {
        return reply({ error: 'Razorpay already received this payment. Tap Check payment status.' }, 409)
      }
    } else {
      if (!razorpayLinkId.test(order.orderId)) return reply({ error: 'This payment cannot switch to cash. Check payment status first.' }, 409)
      let link = await fetchRazorpayLink(razorpay, order.orderId)
      if (link.status === 'created') {
        try { link = await cancelRazorpayLink(razorpay, order.orderId) }
        catch { link = await fetchRazorpayLink(razorpay, order.orderId) }
      }
      if (link.id !== order.orderId || link.amount !== order.amount || link.currency !== order.currency || link.reference_id !== order.receipt
        || link.amount_paid !== 0 || link.payments?.length || !['cancelled', 'expired'].includes(link.status)) {
        return reply({ error: 'Razorpay has not confirmed that the link is closed and unpaid. Check payment status before collecting cash.' }, 409)
      }
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const { db, version } = await state()
      const fresh = select(db)
      if (!fresh || fresh.status !== 'inside' || fresh.onlineCheckout?.orderId !== order.orderId) {
        return reply({ error: 'The ticket changed. Reload it before collecting cash.' }, 409)
      }
      parking.retireCheckout(fresh)
      fresh.rev++
      const saved = await saveState(db, version)
      if (saved) return reply({ revision: fresh.rev, snapshot: publishState(saved, actor.role) })
    }
    return reply({ error: 'The ticket changed. Check it before collecting cash.' }, 409)
  }
  if (action === 'verify-payment') {
    const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = payload
    if (typeof razorpay_payment_id !== 'string' || !razorpayPaymentId.test(razorpay_payment_id)
      || typeof razorpay_order_id !== 'string' || !razorpayOrderId.test(razorpay_order_id)
      || typeof razorpay_signature !== 'string' || !razorpaySignature.test(razorpay_signature)) {
      return reply({ error: 'The payment ID, order ID and signature are required.' }, 400)
    }
    if (razorpay_order_id !== order?.orderId && ticket.oldCheckouts?.some(o => o.orderId === razorpay_order_id)) {
      if (!await verifyRazorpaySignature(razorpay.keySecret, razorpay_order_id, razorpay_payment_id, razorpay_signature)) return reply({ error: 'Payment signature or order did not match the parking ticket.' }, 400)
      const late = await fetchRazorpayPayment(razorpay, razorpay_payment_id)
      if (late.status !== 'captured' || late.order_id !== razorpay_order_id || late.currency !== 'INR') return reply({ error: 'Razorpay has not confirmed a captured payment yet. Check again in a moment.' }, 409)
      const done = await settleLate(ticket.id, razorpay_order_id, late.id, late.amount)
      if (!done) return reply({ error: 'Could not update the ticket. Check payment again.' }, 409)
      return reply({ success: true, payment_id: late.id, status: done.status, revision: done.rev })
    }
    if (!order || razorpay_order_id !== order.orderId || !await verifyRazorpaySignature(razorpay.keySecret, order.orderId, razorpay_payment_id, razorpay_signature)) {
      return reply({ error: 'Payment signature or order did not match the parking ticket.' }, 400)
    }
  }
  if (!order) return reply({ error: 'This ticket has no online payment order.' }, 409)
  let providerOrderId = order.orderId
  let payment
  if (action === 'verify-payment') {
    payment = await fetchRazorpayPayment(razorpay, payload.razorpay_payment_id as string)
  } else if (razorpayQrId.test(order.orderId)) {
    const captured = await capturedQrPayment(razorpay, order.orderId, order.amount)
    if (captured) { payment = captured; providerOrderId = captured.order_id }
  } else if (order.linkUrl && razorpayLinkId.test(order.orderId)) {
    const link = await fetchRazorpayLink(razorpay, order.orderId)
    if (link.id !== order.orderId || link.amount !== order.amount || link.currency !== order.currency || link.reference_id !== order.receipt) {
      throw new RazorpayServiceError('Razorpay returned an unexpected payment link.')
    }
    const captured = link.payments?.find(item => item.status === 'captured')
    if (link.status === 'paid' && link.amount_paid === order.amount && link.order_id && razorpayOrderId.test(link.order_id)
      && captured && razorpayPaymentId.test(captured.payment_id)) {
      providerOrderId = link.order_id
      payment = await fetchRazorpayPayment(razorpay, captured.payment_id)
    }
  } else {
    payment = await findCapturedPayment(razorpay, order.orderId)
  }
  if (payment) console.log(`Payment timing: ${payment.id} paid at ${payment.created_at ? new Date(payment.created_at * 1000).toISOString() : '?'} · seen ${new Date().toISOString()} · ${payment.created_at ? Math.round(Date.now() / 1000 - payment.created_at) : '?'} s later · via ${actor ? 'gate check' : 'webhook/customer'}`)
  if (!payment || payment.status !== 'captured') return reply({ error: 'Razorpay has not confirmed a captured payment yet. Check again before paying or collecting cash.' }, 409)
  if (!razorpayPaymentId.test(payment.id) || (action === 'verify-payment' && payment.id !== payload.razorpay_payment_id)
    || payment.order_id !== providerOrderId || payment.amount !== order.amount || payment.currency !== order.currency || (payment.amount_refunded ?? 0) !== 0) {
    return reply({ error: 'Razorpay payment details did not match the parking order.' }, 400)
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const { db, version } = await state()
    const fresh = select(db)
    if (!fresh) return reply({ error: 'Ticket not found.' }, 404)
    const staff = db.staff.find(person => person.id === (actor?.role === 'owner' ? 'owner' : 'sunil'))!
    const settled = parking.settleOnlinePayment(db, { ...staff, name: actor?.label ?? 'Razorpay' }, fresh, order.orderId, payment.id)
    const saved = await saveState(db, version)
    if (saved) return reply({
      success: true, payment_id: payment.id, status: settled.status, revision: settled.rev,
      ...(actor ? { snapshot: publishState(saved, actor.role) } : {}),
    })
  }
  return reply({ error: 'Could not update the ticket. Check payment again before collecting cash.' }, 409)
}

/** Record money that arrived on a put-aside payment. Closes the gate's QR if the ticket is now paid by phone. */
async function settleLate(ticketId: string, orderId: string, paymentId: string, amount: number) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { db, version } = await state()
    const t = db.tickets.find(x => x.id === ticketId)
    if (!t) return undefined
    const gateQr = t.onlineCheckout && razorpayQrId.test(t.onlineCheckout.orderId) ? t.onlineCheckout.orderId : undefined
    const staff = db.staff.find(person => person.id === 'sunil')!
    let outcome
    try { outcome = parking.settleLatePayment(db, { ...staff, name: 'Razorpay' }, t, orderId, paymentId, amount) } catch (error) { console.error('Late payment refused: ' + error); return undefined }
    if (outcome === 'already') return { outcome, status: t.status, rev: t.rev }
    if (await saveState(db, version)) {
      console.log(`Late payment ${paymentId} on ${orderId} for ${ticketId}: ${outcome}`)
      if (outcome === 'recorded' && gateQr && razorpay) await closeRazorpayQr(razorpay, gateQr).catch(() => {})
      return { outcome, status: t.status, rev: t.rev }
    }
  }
  return undefined
}

async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))))
}

/** UPI payments the operator confirmed: complete them when Razorpay confirms; flag them if Razorpay never does. */
// Saved scans are kept 30 days. The keep-awake ping (every 4 min) runs this at most every 6 hours.
let lastScanCleanup = 0
async function cleanOldScans() {
  if (Date.now() - lastScanCleanup < 6 * 3600_000) return
  lastScanCleanup = Date.now()
  const before = new Date(Date.now() - 30 * 24 * 3600_000).toISOString()
  const old = await database<Array<{ id: number; path: string }>>('parking_scans?select=id,path&order=created_at.asc&limit=500&created_at=lt.' + before)
  if (!old.length) return
  const removed = await fetch(endpoint + '/storage/v1/object/scans', {
    method: 'DELETE', headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: old.map(row => row.path) }),
  })
  if (!removed.ok) throw new Error('storage delete ' + removed.status)
  await database('parking_scans?id=in.(' + old.map(row => row.id).join(',') + ')', { method: 'DELETE', headers: { Prefer: 'return=representation' } })
  console.log('Deleted ' + old.length + ' scans older than 30 days')
}

async function reconcileUpi(onlyQr?: string) {
  if (!razorpay) return
  const { db, version } = await state()
  const pending = db.tickets.filter(t => t.upiCheck && t.onlineCheckout && (!onlyQr || t.upiCheck.orderId === onlyQr))
  if (!pending.length) return
  let changed = false
  const staff = db.staff.find(person => person.id === 'sunil')!
  for (const t of pending) {
    const order = t.onlineCheckout!
    const payment = await capturedQrPayment(razorpay, order.orderId, order.amount).catch(() => undefined)
    if (payment) { parking.settleOnlinePayment(db, { ...staff, name: 'Razorpay' }, t, order.orderId, payment.id); changed = true; console.log('UPI reconciled: ' + t.id + ' ' + payment.id) }
    else if (Date.now() - t.upiCheck!.at > 30 * 60_000 && !t.upiCheck!.flagged) {
      t.upiCheck!.flagged = true
      db.offlineIssues = [...(db.offlineIssues ?? []), { at: Date.now(), opId: 'upi-' + t.id, ticketId: t.id, device: t.upiCheck!.by,
        text: `${parking.prettyPlate(t.plate)}: UPI ${parking.rupees(order.amount)} was marked paid by ${t.upiCheck!.by} at the gate, but Razorpay has not received it after 30 minutes. Check the customer's payment.` }].slice(-500)
      changed = true
    }
  }
  if (changed) await saveState(db, version)
}

async function razorpayWebhook(request: Request, raw: string, body: Record<string, unknown>) {
  console.log('Razorpay webhook received: ' + String(body?.event))
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')
  const signature = request.headers.get('X-Razorpay-Signature') ?? ''
  if (!secret || !/^[a-f0-9]{64}$/.test(signature) || await hmacHex(secret, raw) !== signature) return reply({ error: 'Signature did not match.' }, 400)
  const payload = (body?.payload ?? {}) as Record<string, { entity?: Record<string, unknown> }>
  const qrId = (payload.qr_code?.entity?.id ?? (payload.payment?.entity?.notes as Record<string, unknown> | undefined)?.qr_code_id) as string | undefined
  // The webhook is signed by Razorpay with our secret, so its payment details are proof on their own.
  // Settle straight from them: Razorpay's payment list (used by "check payment") shows the payment 10+ s later.
  const pay = payload.payment?.entity
  const orderRef = typeof qrId === 'string' && razorpayQrId.test(qrId) ? qrId : typeof pay?.order_id === 'string' && razorpayOrderId.test(pay.order_id) ? pay.order_id : undefined
  const payId = typeof pay?.id === 'string' ? pay.id : '', payAmount = Number(pay?.amount)
  return at(orderRef ? await siteOfOrder(orderRef) : HOME, async () => {
  if (orderRef && pay && pay.status === 'captured' && razorpayPaymentId.test(payId)
    && pay.currency === 'INR' && Number.isSafeInteger(payAmount) && !Number(pay.amount_refunded ?? 0)) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const { db, version } = await state()
      const ticket = db.tickets.find(t => t.onlineCheckout?.orderId === orderRef)
      if (!ticket || ticket.onlineCheckout!.amount !== payAmount) break // not ours, or amount differs: use the careful path below
      if (db.payments.some(p => p.providerPaymentId === payId)) return reply({ ok: true, status: 'already settled' })
      if (ticket.status !== 'inside' && !(ticket.upiCheck && ticket.upiCheck.orderId === orderRef)) break
      const staff = db.staff.find(person => person.id === 'sunil')!
      try { parking.settleOnlinePayment(db, { ...staff, name: 'Razorpay' }, ticket, orderRef, payId) } catch (error) { console.error('Webhook settle refused: ' + error); break }
      if (await saveState(db, version)) {
        const lag = typeof pay.created_at === 'number' ? Math.round(Date.now() / 1000 - pay.created_at) : '?'
        console.log(`Payment timing: ${payId} settled from webhook ${String(body?.event)} · ${lag} s after the customer paid`)
        return reply({ ok: true, status: 'settled' })
      }
    }
  }
  // Paid on a payment the ticket had put aside (replaced by the gate's QR, or switched to cash): record it, or flag it for refund.
  if (orderRef && pay && pay.status === 'captured' && razorpayPaymentId.test(payId) && pay.currency === 'INR' && Number.isSafeInteger(payAmount)) {
    const { db } = await state()
    const owner = db.tickets.find(t => t.oldCheckouts?.some(o => o.orderId === orderRef))
    if (owner && !db.payments.some(p => p.providerPaymentId === payId)) {
      const done = await settleLate(owner.id, orderRef, payId, payAmount)
      return reply({ ok: true, status: done ? done.outcome : 'not saved' }, done ? 200 : 500)
    }
  }
  // Paid on the website for a pass or a booking.
  if (orderRef && razorpayOrderId.test(orderRef) && pay?.status === 'captured' && razorpayPaymentId.test(payId)) {
    const [order] = await database<WebOrder[]>('customer_orders?select=*&order_id=eq.' + orderRef).catch(() => [])
    if (order) return reply({ ok: true, status: 'website order' }, order.amount_paise !== payAmount || await settleOrder(order, payId) ? 200 : 500)
  }
  if (typeof qrId !== 'string' || !razorpayQrId.test(qrId)) return reply({ ok: true, ignored: true })
  const { db } = await state()
  if (db.tickets.some(t => t.upiCheck?.orderId === qrId)) { await reconcileUpi(qrId); return reply({ ok: true, status: 'reconciled' }) }
  const ticket = db.tickets.find(t => t.onlineCheckout?.orderId === qrId && t.status === 'inside')
  if (!ticket) return reply({ ok: true, ignored: true })
  // Same checks as the gate's own "check payment": confirm with Razorpay, capture, then mark the ticket Paid.
  const result = await paymentRoute('check-payment', { ticket_token: ticket.token })
  return reply({ ok: true, status: result.status })
  })
}

/** A ticket no longer in the live records (nightly trim), with its payments, from the history tables. */
async function archivedTicket(token: string) {
  const [row] = await database<Array<{ data: parking.Ticket }>>('parking_ticket_history?select=data&limit=1&token=eq.' + token)
  if (!row) return undefined
  const payments = await database<Array<{ data: parking.Payment }>>('parking_payment_history?select=data&order=at.asc&ticket_id=eq.' + encodeURIComponent(row.data.id))
  return { ticket: row.data, payments: payments.map(p => p.data) }
}

/** For reports reaching back before the live window: add the archived tickets, payments and log of those days. */
async function withHistory(db: parking.DB, from: string, to: string): Promise<parking.DB> {
  const start = Date.parse(from + 'T00:00:00+05:30'), end = Date.parse(to + 'T00:00:00+05:30') + 86400_000
  if (!db.archivedBefore || start >= db.archivedBefore) return db
  const lo = new Date(start - 31 * 86400_000).toISOString(), hi = new Date(Math.min(end, db.archivedBefore) + 86400_000).toISOString()
  const [tickets, payments, events] = await Promise.all([
    database<Array<{ data: parking.Ticket }>>(`parking_ticket_history?select=data&site=eq.${site()}&entry_at=gte.${lo}&entry_at=lt.${hi}&limit=100000`),
    database<Array<{ data: parking.Payment }>>(`parking_payment_history?select=data&site=eq.${site()}&at=gte.${new Date(start).toISOString()}&at=lt.${hi}&limit=100000`),
    database<Array<{ event_id: string; at_ms: number; actor: string; kind: string; ticket_id: string | null; text: string; amount_paise: number | null }>>(
      `parking_events?select=event_id,at_ms,actor,kind,ticket_id,text,amount_paise&site=eq.${site()}&at=gte.${new Date(start).toISOString()}&at=lt.${hi}&order=seq.asc&limit=100000`),
  ])
  const t = new Map(tickets.map(r => [r.data.id, r.data])); for (const x of db.tickets) t.set(x.id, x)
  const p = new Map(payments.map(r => [r.data.id, r.data])); for (const x of db.payments) p.set(x.id, x)
  const a = new Map(events.map(e => [e.event_id, { id: e.event_id, at: Number(e.at_ms), by: e.actor, kind: e.kind, ticketId: e.ticket_id ?? undefined, text: e.text, amountPaise: e.amount_paise ?? undefined } as parking.DB['audit'][number]]))
  for (const x of db.audit) a.set(x.id, x)
  return { ...db, tickets: [...t.values()], payments: [...p.values()], audit: [...a.values()].sort((x, y) => x.at - y.at) }
}

/** The ticket page: only this ticket, its payments and rate, the customer's own complaints (no internal notes). */
function customerView(db: parking.DB, ticket: parking.Ticket) {
  const { plate, entryBy, exitBy, cancelledBy, cancelReason, ...safeTicket } = ticket
  const { offlineSeen: _a, offlineIssues: _b, freeVehicles: _c, cashCloses: _d, reports: _e, complaints: _f, ratings: _g, cseq: _h, passPrices: _i, bookingOpen: _j, passSeq: _k, ...rest } = db
  const masked = '••••' + plate.slice(-4), own = passes.forGates(db, ticket.exitAt ?? Date.now())
  return {
    ...rest, razorpayEnabled: Boolean(razorpay), seq: 0, rseq: 0,
    tickets: [{ ...safeTicket, plate: masked }],
    // Only what the bill of this ticket needs, so a vehicle with a pass sees the same amount here as at the gate.
    passes: own.passes!.filter(p => p.plate === plate).map(p => ({ ...p, plate: masked, id: '', no: '' })), bookings: own.bookings!.filter(b => b.ticketId === ticket.id).map(b => ({ ...b, plate: masked, id: '' })),
    payments: db.payments.filter(payment => payment.ticketId === ticket.id).map(payment => ({ ...payment, by: '' })),
    tariffs: db.tariffs.filter(tariff => tariff.id === ticket.tariffId), audit: [], staff: [],
    complaints: care.customerComplaints(db, ticket) as unknown as care.Complaint[],
    ratings: (db.ratings ?? []).filter(r => r.ticketId === ticket.id),
  }
}
function publicInfo(s: parking.Settings) {
  return { operator: s.operator, siteName: s.siteName, address: s.address, phone: s.phone, gstin: s.gstin, grievanceName: s.grievanceName, grievancePhone: s.grievancePhone, grievanceEmail: s.grievanceEmail }
}
async function removePhotos(paths: string[]) {
  if (!paths.length) return
  await fetch(endpoint + '/storage/v1/object/complaints', {
    method: 'DELETE', headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prefixes: paths }),
  }).catch(() => {})
}
/** Daily: close quiet resolved complaints, delete complaints 180 days after closing (with their photos). */
let lastComplaintTidy = 0
async function tidyComplaints() {
  if (Date.now() - lastComplaintTidy < 6 * 3600_000) return
  lastComplaintTidy = Date.now()
  for (const code of await siteCodes()) await at(code, tidySite)
}
async function tidySite() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { db, version } = await state()
    const { changed, photos } = care.tidyComplaints(db)
    if (!changed) return
    if (await saveState(db, version)) { await removePhotos(photos); return }
  }
}

// ---------- customer website: people signed in with Google or Apple (rules in src/customer/account.ts) ----------
type CarRow = { plate: string; category: string; state: account.CarState; since: string }
async function customerRows(user: string): Promise<account.Rows> {
  const [cars, saved] = await Promise.all([
    database<CarRow[]>('customer_cars?select=plate,category,state,since&order=since.asc&user_id=eq.' + user),
    database<Array<{ token: string; saved_at: string }>>('customer_receipts?select=token,saved_at&order=saved_at.desc&limit=200&user_id=eq.' + user),
  ])
  return { cars: cars.map(c => ({ ...c, since: Date.parse(c.since) })), saved: saved.map(s => ({ token: s.token, at: Date.parse(s.saved_at) })) }
}
/** Tickets of this account that the nightly trim has moved out of the live records. */
async function customerHistory(dbs: parking.DB[], rows: account.Rows) {
  const before = Math.max(...dbs.map(db => db.archivedBefore ?? 0))
  if (!before) return []
  const live = new Set(dbs.flatMap(db => db.tickets.map(t => t.token))), path = 'parking_ticket_history?select=data&order=entry_at.desc&limit=100&'
  const tokens = rows.saved.map(s => s.token).filter(t => !live.has(t)), cars = rows.cars.filter(c => c.state === 'mine' && c.since < before)
  const parts = await Promise.all([
    ...(tokens.length ? [database<Array<{ data: parking.Ticket }>>(path + 'token=in.(' + tokens.slice(0, 100).join(',') + ')')] : []),
    ...cars.map(c => database<Array<{ data: parking.Ticket }>>(path + 'plate=eq.' + c.plate + '&entry_at=gte.' + new Date(c.since).toISOString())),
  ])
  return parts.flat().map(r => r.data)
}
// ---------- passes and bookings bought on the website (rules in src/passes.ts) ----------
type WebOrder = { order_id: string; user_id: string | null; kind: 'pass' | 'booking'; details: Record<string, unknown>; amount_paise: number; status: 'open' | 'paid'; payment_id: string | null; created_at: string }
const website = (db: parking.DB) => ({ ...db.staff.find(s => s.id === 'owner')!, name: 'Customer (website)' })
/** Change the records; saved only if nobody else changed them meanwhile, otherwise done again on the new copy. */
async function change<T>(run: (db: parking.DB) => T): Promise<{ db: parking.DB; result: T }> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const { db, version } = await state(), result = run(db)
    if (await saveState(db, version)) return { db, result }
  }
  throw new parking.Refused('Busy. Please try again.')
}
/** The money has arrived: give the pass or the booking, once. */
async function settleOrder(order: WebOrder, paymentId: string) {
  if (order.status !== 'paid') {
    const { site: _site, ...about } = order.details, o = { ...about, user: order.user_id ?? '', paise: order.amount_paise, orderId: order.order_id, paymentId }
    await at(String(order.details.site ?? HOME), () => change<unknown>(db => order.kind === 'pass' ? passes.addPass(db, website(db), o as unknown as Parameters<typeof passes.addPass>[2], Date.now()) : passes.addBooking(db, website(db), o as unknown as Parameters<typeof passes.addBooking>[2], Date.now())))
    await database('customer_orders?order_id=eq.' + order.order_id, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status: 'paid', payment_id: paymentId }) })
    console.log('Website order paid: ' + order.kind + ' ' + order.order_id + ' ' + paymentId)
  }
  return true
}
/** Payments whose browser was closed before it could tell us. Runs with the keep-awake ping, and when the person comes back. */
async function settleOpenOrders(user?: string) {
  if (!razorpay) return
  const since = new Date(Date.now() - 2 * 86400_000).toISOString()
  const open = await database<WebOrder[]>('customer_orders?select=*&status=eq.open&order=created_at.desc&limit=' + (user ? 5 : 30) + '&created_at=gte.' + since + (user ? '&user_id=eq.' + user : ''))
  await Promise.all(open.map(async o => { const paid = await paidOrder(razorpay!, o.order_id, o.amount_paise).catch(() => undefined); if (paid) await settleOrder(o, paid.id) }))
}
async function customerPlans(user: string, action: string, args: unknown[]) {
  const now = Date.now(), plans = async () => ({ plans: account.allPlans((await everySite()).map(s => s.db), user, now) })
  /** The site that holds this person's pass or booking. */
  const holder = async (kind: 'passes' | 'bookings', id: unknown) => siteOf((await everySite()).find(s => s.db[kind]?.some(x => x.id === id && x.user === user))?.db.settings ?? {})
  if (action === 'myPlans') {
    await settleOpenOrders(user).catch(error => console.error('Website payments not checked: ' + error))
    return reply({ result: await plans() })
  }
  if (action === 'myDesign') {
    const [id, design] = args
    if (!DESIGNS.some(d => d[0] === design)) return reply({ error: 'Choose a design.' }, 400)
    await at(await holder('passes', id), () => change(db => { const p = db.passes?.find(x => x.id === id && x.user === user); if (!p) throw new parking.Refused('Pass not found.'); p.design = design as string }))
    return reply({ result: await plans() })
  }
  if (action === 'myCancel') return at(await holder('bookings', args[0]), async () => {
    const { result: b } = await change(db => passes.cancelBooking(db, website(db), user, String(args[0]), now))
    if (b.paise && b.paymentId) {
      try { if (!razorpay) throw new Error('no key'); await refundRazorpayPayment(razorpay, b.paymentId, b.paise, 'Parking booking cancelled') }
      catch (error) {
        console.error('Booking refund failed: ' + b.paymentId + ' ' + error)
        await change(db => { db.offlineIssues = [...(db.offlineIssues ?? []), { at: now, opId: 'booking-' + b.id, ticketId: b.id, device: 'Razorpay', text: `${parking.prettyPlate(b.plate)}: booking cancelled on the website, but the refund of ${parking.rupees(b.paise)} did not start. Refund Razorpay payment ${b.paymentId} from the Razorpay dashboard.` }].slice(-500) })
      }
    }
    return reply({ result: await plans() })
  })
  if (action === 'myPaid') {
    const [orderId, paymentId] = args
    if (!razorpay || typeof orderId !== 'string' || !razorpayOrderId.test(orderId) || !(paymentId == null || (typeof paymentId === 'string' && razorpayPaymentId.test(paymentId)))) return reply({ error: 'Payment not found.' }, 400)
    const [order] = await database<WebOrder[]>('customer_orders?select=*&order_id=eq.' + orderId + '&user_id=eq.' + user)
    if (!order) return reply({ error: 'Payment not found.' }, 404)
    const paid = order.status === 'paid' ? undefined : await paidOrder(razorpay, orderId, order.amount_paise, paymentId as string | undefined)
    if (order.status !== 'paid' && !paid) return reply({ error: 'Razorpay has not confirmed the payment yet.' }, 409)
    if (paid) await settleOrder(order, paid.id)
    const { db } = await at(String(order.details.site ?? HOME), state), found = order.kind === 'pass' ? db.passes?.find(p => p.orderId === orderId) : db.bookings?.find(b => b.orderId === orderId)
    return reply({ result: { ...await plans(), id: found?.id } })
  }
  // myBuy(plate, plan, design, price shown, site) and myBook(plate, at, hours, price shown, site). Pages from before there were sites send none.
  const [plate, second, third, shown, where = HOME] = args
  if (typeof where !== 'string' || !(await siteCodes()).includes(where)) return reply({ error: 'Choose a site.' }, 400)
  if (typeof plate !== 'string' || !/^[A-Z0-9]{4,20}$/.test(plate)) return reply({ error: 'Choose a car.' }, 400)
  const [car] = await database<CarRow[]>('customer_cars?select=plate,category,state,since&user_id=eq.' + user + '&plate=eq.' + plate)
  if (!car || car.state === 'not_mine') return reply({ error: 'Add this car first.' }, 409)
  return at(where, async () => {
  const { db } = await state(), pass = action === 'myBuy', about = { plate, category: car.category }
  if (db.settings.hidden) return reply({ error: 'This site is not open yet.' }, 409)
  if (pass ? typeof second !== 'string' || !DESIGNS.some(d => d[0] === third) : !isTime(second) || !isInteger(third)) return reply({ error: 'Check the details and try again.' }, 400)
  const pos = pass ? 'ok' : await posNow()
  const { paise } = pass ? passes.quotePass(db, user, plate, car.category, second as string, now) : passes.quoteBooking(db, user, plate, car.category, second as number, third as number, now, pos)
  if (paise !== shown) return reply({ error: `The price is now ${parking.rupees(paise)}. Open this page again to see it.` }, 409)
  const details = { ...(pass ? { ...about, plan: second, design: third } : { ...about, at: second, hours: third }), ...(where === HOME ? {} : { site: where }) }
  if (paise === 0) {
    const { result } = await change(d => { passes.quoteBooking(d, user, plate, car.category, second as number, third as number, now, pos); return passes.addBooking(d, website(d), { ...about, user, at: second as number, hours: third as number, paise: 0, orderId: '', paymentId: '' }, now) })
    return reply({ result: { ...await plans(), id: result.id } })
  }
  if (!razorpay || paise < 100) return reply({ error: 'Online payment is not available now.' }, 503)
  const order = await createRazorpayOrder(razorpay, paise, 'INR', ((pass ? 'PASS-' : 'BOOK-') + plate + '-' + now.toString(36)).slice(0, 40))
  if (!razorpayOrderId.test(order.id) || order.amount !== paise) throw new RazorpayServiceError('Razorpay returned an unexpected order.')
  await database('customer_orders', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ order_id: order.id, user_id: user, kind: pass ? 'pass' : 'booking', details, amount_paise: paise }) })
  return reply({ result: { order: { id: order.id, amount: paise, key: razorpay.keyId } } })
  })
}

async function customerAccount(request: Request, action: string, args: unknown[]) {
  const bearer = request.headers.get('Authorization') ?? ''
  const signedIn = bearer.startsWith('Bearer ') ? await authRequest('user', {}, bearer.slice(7)) : undefined
  if (!signedIn?.ok) return reply({ error: 'Login again to continue.' }, 401)
  const person = await signedIn.json() as AuthUser
  if (!/^[0-9a-f-]{36}$/.test(person.id)) return reply({ error: 'Login again to continue.' }, 401)
  // Owner and POS sign-ins stay out of the customer website, so they can never be deleted from it.
  if (person.app_metadata?.parking_role) return reply({ error: 'This login is for the parking office. Use your own Google or Apple login here.' }, 403)
  if (action === 'myDelete') {
    const gone = await authRequest('admin/users/' + person.id, { method: 'DELETE' })
    return gone.ok ? reply({ result: true }) : reply({ error: 'Your account could not be deleted. Try again.' }, 502)
  }
  if (['myPlans', 'myBuy', 'myBook', 'myPaid', 'myCancel', 'myDesign'].includes(action)) return await customerPlans(person.id, action, args)
  const now = Date.now(), dbs = (await everySite()).map(s => s.db), [db] = dbs
  let rows = await customerRows(person.id), extra = {}
  const mine = 'user_id=eq.' + person.id
  const save = async (next: account.Rows) => {
    const cars = next.cars.filter(c => !rows.cars.includes(c)), saved = next.saved.filter(s => !rows.saved.includes(s)), upsert = { Prefer: 'resolution=merge-duplicates,return=representation' }
    if (cars.length) await database('customer_cars?on_conflict=user_id,plate', { method: 'POST', headers: upsert, body: JSON.stringify(cars.map(c => ({ ...c, user_id: person.id, since: new Date(c.since).toISOString() }))) })
    if (saved.length) await database('customer_receipts?on_conflict=user_id,token', { method: 'POST', headers: upsert, body: JSON.stringify(saved.map(s => ({ user_id: person.id, token: s.token, saved_at: new Date(s.at).toISOString() }))) })
    for (const c of rows.cars) if (!next.cars.some(n => n.plate === c.plate)) await database('customer_cars?' + mine + '&plate=eq.' + c.plate, { method: 'DELETE', headers: { Prefer: 'return=representation' } })
    rows = next
  }
  const [first, second] = args
  try {
    if (action === 'myScan' || action === 'myAnswer') {
      if (typeof first !== 'string' || !/^[a-f0-9]{32}$/.test(first)) return reply({ error: 'Ticket not found.' }, 404)
      const ticket = dbs.flatMap(d => d.tickets).find(t => t.token === first) ?? (await archivedTicket(first).catch(() => undefined))?.ticket
      if (!ticket) return reply({ error: 'Ticket not found.' }, 404)
      const kept = account.saveSlip(rows, ticket, now)
      if (action === 'myScan') { await save(kept.rows); extra = { ask: kept.ask, plate: ticket.plate, category: ticket.category } }
      else if (typeof second !== 'boolean') return reply({ error: 'Choose yes or no.' }, 400)
      else await save(account.answerCar(kept.rows, ticket, second, now))
    } else if (action === 'myAddCar') {
      if (typeof first !== 'string' || first.length > 20 || !db.categories.some(c => c.id === second && c.active)) return reply({ error: 'Enter the vehicle number and choose its type.' }, 400)
      await save(account.typeCar(rows, first, second as string, now))
    } else if (action === 'myRemoveCar') {
      if (typeof first !== 'string') return reply({ error: 'Choose a car.' }, 400)
      await save(account.removeCar(rows, first))
    } else if (action !== 'myAccount') return reply({ error: 'Unknown action.' }, 400)
  } catch (error) {
    if (error instanceof account.Problem) return reply({ error: error.message }, 409)
    throw error
  }
  return reply({ result: { ...extra, account: account.accountViews(dbs, rows, now, await customerHistory(dbs, rows).catch(() => [])) } })
}

// ---------- request limits ----------
// Counted per caller IP inside each running copy of this server (approximate, no database trip).
// Far above real use: a whole site behind one Wi-Fi (5 POS polling every 5 s plus the Owner every 2 s) is about 150 a minute.
const LIMITS = {
  any: { max: Number(Deno.env.get('PARKING_LIMIT_PER_MIN') ?? 600), ms: 60_000 },
  signIn: { max: 10, ms: 60_000 },        // PIN, setup and recovery codes
  customerWrite: { max: 10, ms: 60_000 }, // ratings, complaints, messages from the ticket page
  publicRead: { max: 120, ms: 60_000 },   // ticket page, report check, business details
  scansPerDay: { max: 400, ms: 86_400_000 },
}
const SCANS_PER_DAY_ALL = 3000 // all POS machines together, counted in the database
const buckets = new Map<string, { start: number; n: number }>()
function overLimit(key: string, { max, ms }: { max: number; ms: number }) {
  const now = Date.now()
  if (buckets.size > 20_000) for (const [k, b] of buckets) if (now - b.start >= 86_400_000 || (!k.startsWith('scan|') && now - b.start >= 60_000)) buckets.delete(k)
  const bucket = buckets.get(key)
  if (!bucket || now - bucket.start >= ms) { buckets.set(key, { start: now, n: 1 }); return false }
  return ++bucket.n > max
}
const callerIp = (request: Request) => request.headers.get('cf-connecting-ip') ?? request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
const tooMany = (seconds: number) => Response.json({ error: 'Too many requests. Wait a moment and try again.' }, { status: 429, headers: { ...headers, 'Retry-After': String(seconds) } })
const actionLimit: Record<string, keyof typeof LIMITS> = {
  ownerPinKey: 'signIn', redeemOwnerCode: 'signIn', redeemPosCode: 'signIn', pairPosDevice: 'signIn',
  customerRate: 'customerWrite', customerComplaint: 'customerWrite', customerMessage: 'customerWrite', findComplaint: 'customerWrite',
  customer: 'publicRead', verifyReport: 'publicRead', publicInfo: 'publicRead', siteInfo: 'publicRead', bookingLeft: 'publicRead',
  myAccount: 'publicRead', myScan: 'publicRead', myAnswer: 'publicRead', myAddCar: 'customerWrite', myRemoveCar: 'publicRead', myDelete: 'customerWrite',
  myPlans: 'publicRead', myBuy: 'customerWrite', myBook: 'customerWrite', myPaid: 'publicRead', myCancel: 'customerWrite', myDesign: 'publicRead',
}

async function handle(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply({ error: 'Method not allowed.' }, 405)
  try {
    const raw = await request.text()
    // Only a complaint with photos may be big (3 photos of at most ~300 KB each).
    if (raw.length > 1_300_000) return reply({ error: 'Request is too large.' }, 413)
    const body = JSON.parse(raw)
    if (raw.length > 16000 && body?.action !== 'customerComplaint') return reply({ error: 'Request is too large.' }, 413)
    const subroute = new URL(request.url).pathname.split('/').at(-1)
    // Keep-awake ping (a scheduled job calls this every few minutes so the first payment is not slow).
    if (body?.action === 'ping') {
      for (const code of await siteCodes()) await at(code, reconcileUpi).catch(error => console.error('UPI reconcile failed at ' + code + ': ' + error))
      await cleanOldScans().catch(error => console.error('Scan clean-up failed: ' + error))
      await tidyComplaints().catch(error => console.error('Complaint clean-up failed: ' + error))
      await settleOpenOrders().catch(error => console.error('Website payments not checked: ' + error))
      return reply({ ok: true })
    }
    // Razorpay webhook: Razorpay tells us the moment a QR is paid, so the gate turns Paid without waiting for a poll.
    if (subroute === 'razorpay-webhook') return await razorpayWebhook(request, raw, body)
    const action = isPaymentRoute(subroute) ? subroute : body?.action
    const args = isPaymentRoute(subroute) ? [] : body?.args
    if (typeof action !== 'string' || !Array.isArray(args)) return reply({ error: 'Invalid request.' }, 400)
    const ip = callerIp(request)
    if (Object.hasOwn(actionLimit, action) && overLimit(action + '|' + ip, LIMITS[actionLimit[action]])) return tooMany(60)
    if (isPaymentRoute(action) && (!body || typeof body !== 'object' || Array.isArray(body))) {
      return reply({ error: 'Send a JSON payment request.' }, 400)
    }
    if (isPaymentRoute(action) && body.ticket_token !== undefined && !request.headers.has('Authorization') && !request.headers.has('X-Device-Key')) {
      return await at(await siteHolding({ token: String(body.ticket_token) }), () => paymentRoute(action, body))
    }
    if (action === 'customer') {
      if (typeof args[0] !== 'string' || !/^[a-f0-9]{32}$/.test(args[0])) return reply({ error: 'Ticket not found.' }, 404)
      const [live] = await at(await siteHolding({ token: args[0] }), read)
      const ticket = live?.db.tickets.find(item => item.token === args[0])
      if (!ticket) {
        // Older than the live window: read it from the permanent history (read-only page).
        const old = await archivedTicket(args[0]).catch(() => undefined)
        const [home] = old ? await at(siteInTicket(old.ticket.id) ?? siteOf(old.ticket), read) : []
        return old && home ? reply({ db: customerView({ ...home.db, payments: old.payments }, old.ticket) }) : reply({ error: 'Ticket not found.' }, 404)
      }
      return reply({ db: customerView(live.db, ticket) })
    }
    // Ticket page (public, the slip's QR token is the key): smiley rating, complaint, writing back.
    if (action === 'customerRate' || action === 'customerComplaint' || action === 'customerMessage') {
      const token = args[0]
      if (typeof token !== 'string' || !/^[a-f0-9]{32}$/.test(token)) return reply({ error: 'Ticket not found.' }, 404)
      if (action === 'customerRate' && !(isInteger(args[1]) && (args[2] == null || isText(args[2])))) return reply({ error: 'Choose a smiley.' }, 400)
      if (action === 'customerMessage' && !(typeof args[1] === 'string' && args[1].length <= 40 && typeof args[2] === 'string' && args[2].length <= 2000)) return reply({ error: 'Write a message.' }, 400)
      return await at(await siteHolding({ token }), async () => {
      let paths: string[] = []
      if (action === 'customerComplaint') {
        const [, input, photos = []] = args
        if (!isObject(input) || !Array.isArray(photos) || photos.length > care.MAX_PHOTOS) return reply({ error: 'Check the complaint and try again.' }, 400)
        const pictures: Uint8Array<ArrayBuffer>[] = []
        for (const image of photos) {
          if (typeof image !== 'string' || image.length > 420_000 || !/^[A-Za-z0-9+/=]+$/.test(image)) return reply({ error: 'A photo is too large or not a picture.' }, 400)
          const bytes = Uint8Array.from(atob(image), c => c.charCodeAt(0))
          if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return reply({ error: 'Photos must be JPEG pictures.' }, 400)
          pictures.push(bytes)
        }
        const { db } = await state()
        const { t } = care.checkComplaint(db, token, input as unknown as care.ComplaintInput, pictures.length) // refuse before storing anything
        for (const bytes of pictures) {
          const path = new Date().toISOString().slice(0, 7) + '/' + t.id + '-' + crypto.randomUUID().slice(0, 8) + '.jpg'
          const upload = await fetch(endpoint + '/storage/v1/object/complaints/' + path, {
            method: 'POST', headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'image/jpeg' }, body: bytes,
          })
          if (!upload.ok) { await removePhotos(paths); return reply({ error: 'The photos could not be saved. Try again, or send without photos.' }, 502) }
          paths.push(path)
        }
      }
      for (let attempt = 0; attempt < 5; attempt++) {
        const { db, version } = await state()
        let result: unknown
        try {
          result = action === 'customerRate' ? care.rateVisit(db, token, args[1] as number, args[2] as string | null)
            : action === 'customerMessage' ? care.customerMessage(db, token, args[1] as string, args[2] as string)
            : care.addComplaint(db, token, args[1] as unknown as care.ComplaintInput, paths)
        } catch (error) { await removePhotos(paths); throw error }
        const saved = await saveState(db, version)
        if (saved) {
          const ticket = saved.db.tickets.find(x => x.token === token)!
          return reply({ result: result ?? true, db: customerView(saved.db, ticket) })
        }
      }
      await removePhotos(paths)
      return reply({ error: 'Busy. Please try again.' }, 409)
      })
    }
    // Public: check a printed report's code; the business details for the privacy and terms pages.
    if (action === 'verifyReport') {
      if (typeof args[0] !== 'string' || args[0].length > 20) return reply({ error: 'Enter the check code.' }, 400)
      const code = args[0], found = (await everySite()).map(s => verifyReport(s.db, code)).find(Boolean)
      return found ? reply({ result: found }) : reply({ error: 'No report has this check code.' }, 404)
    }
    // Public: a customer without the slip checks a complaint (its number and the mobile given with it must both match).
    if (action === 'findComplaint') {
      if (!args.slice(0, 2).every(v => typeof v === 'string' && v.length <= 40) || args.length !== 2) return reply({ error: 'Enter the complaint number and mobile number.' }, 400)
      const [no, mobile] = args as string[], code = care.siteInComplaint(no)
      return reply({ result: care.findComplaint((await at((await siteCodes()).includes(code) ? code : HOME, state)).db, no, mobile) })
    }
    if (action === 'siteInfo') {
      const [all, pos] = await Promise.all([everySite(), siteCodes().then(codes => Promise.all(codes.map(code => at(code, posNow))))])
      return reply({ result: account.sitesInfo(all.map(s => s.db), Date.now(), Boolean(razorpay), pos) })
    }
    // Spaces left to book at one site, for one vehicle type and time: asked again and again while the booking form is open.
    if (action === 'bookingLeft') {
      const [where, type, from, hours] = args
      if (typeof where !== 'string' || !(await siteCodes()).includes(where) || typeof type !== 'string' || !isTime(from) || !isInteger(hours) || Number(hours) < 1 || Number(hours) > 24) return reply({ error: 'Check the details and try again.' }, 400)
      return await at(where, async () => {
        const [{ db }, pos] = await Promise.all([state(), posNow()])
        if (db.settings.hidden || !db.bookingOpen?.includes(type) || !spacesFor(db, kindOf(db, type))) return reply({ error: 'Booking is not open for this vehicle type.' }, 409)
        return reply({ result: leftToBook(db, type, Number(from), Number(hours), Date.now(), pos) })
      })
    }
    if (/^my[A-Z]/.test(action)) return await customerAccount(request, action, args)
    if (action === 'publicInfo') {
      const { settings } = (await state()).db
      return reply({ result: publicInfo(settings) })
    }
    if (action === 'redeemOwnerCode') return await redeemOwnerCode(args)
    if (action === 'ownerPinKey') return await ownerPinKey(args)
    if (action === 'redeemPosCode') return await redeemPosCode(args)
    if (action === 'pairPosDevice') {
      const [code] = args
      if (typeof code !== 'string' || !/^[a-f0-9]{64}$/.test(code)) return reply({ error: 'Invalid POS setup link.' }, 400)
      const key = randomToken()
      const filter = new URLSearchParams({
        key_hash: 'eq.' + await hashCode(code), role: 'in.(entry,exit,both)', enabled: 'eq.false',
        pairing_expires_at: 'gt.' + new Date().toISOString(), select: 'id',
      })
      const [paired] = await database<Array<{ id: string }>>('parking_devices?' + filter, {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ key_hash: await hashCode(key), enabled: true, pairing_expires_at: null }),
      })
      return paired ? reply({ result: { key } }) : reply({ error: 'This POS setup link has expired or was already used.' }, 400)
    }
    const authorization = request.headers.get('Authorization')
    let digest: string | undefined
    let signedIn: AuthUser | undefined
    let role: string
    let deviceLabel: string | undefined
    let where = HOME // the site this request works on
    if (authorization?.startsWith('Bearer ')) {
      const response = await authRequest('user', {}, authorization.slice(7))
      if (!response.ok) return reply({ error: 'Sign in again to continue.' }, 401)
      signedIn = await response.json()
      const access = signedIn?.app_metadata
      if (!access?.parking_role || access.parking_enabled !== true) {
        return reply({ error: 'This login has no active parking access.' }, 403)
      }
      role = access.parking_role
      if (role === 'owner') {
        const session = verifiedSessionId(authorization.slice(7))
        if (!session || !access.parking_mobile || !await database<boolean>('rpc/parking_owner_session_valid', {
          method: 'POST', body: JSON.stringify({ owner_id: signedIn?.id, owner_session: session, owner_mobile: access.parking_mobile }),
        })) return reply({ error: 'Sign in again with your current Owner password.' }, 401)
      }
      if (isGate(role) && access.parking_site) where = access.parking_site
      if (isGate(role) && access.parking_mobile) {
        const session = verifiedSessionId(authorization.slice(7))
        if (!session || !await database<boolean>('rpc/parking_pos_session_valid', {
          method: 'POST', body: JSON.stringify({ operator_id: signedIn?.id, operator_session: session, operator_mobile: access.parking_mobile }),
        })) return reply({ error: 'Sign in again with your current PIN.' }, 401)
      }
    } else if (openAccess && !request.headers.get('X-Device-Key')) {
      role = 'open'
      deviceLabel = undefined
      // Counted so the Owner can see when no gate uses the website without a device key any more.
      // Only the action and a short one-way tag of the caller (not the IP itself) are logged.
      const tag = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('parker-open|' + ip)))).slice(0, 8)
      console.info('open-access ' + action + ' ' + tag)
    } else {
      const key = request.headers.get('X-Device-Key') ?? ''
      if (!/^[a-f0-9]{64}$/.test(key)) return reply({ error: 'Sign in to continue.' }, 401)
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key)))
      digest = Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('')
      // An approved POS is remembered for 20 s, so each tap skips one trip to the database.
      // A POS removed in the dashboard stops working within 20 s.
      const cached = deviceCache.get(digest)
      const device = cached && Date.now() - cached.at < deviceCacheMs ? cached.device
        : (await database<Array<{ role: string; label: string; site?: string }>>('parking_devices?enabled=eq.true&select=role,label,site&key_hash=eq.' + digest))[0]
      if (!device) { deviceCache.delete(digest); return reply({ error: 'This setup code is invalid or revoked.' }, 401) }
      if (!cached || cached.device !== device) deviceCache.set(digest, { device, at: Date.now() })
      role = device.role
      deviceLabel = device.label
      if (role !== 'owner' && device.site) where = device.site
      if (isGate(role)) await markSeen(digest)
    }
    // The Owner works on one site at a time and says which. A gate cannot choose: its POS belongs to one site.
    if (role === 'owner' && body.site !== undefined) {
      if (typeof body.site !== 'string' || !(await siteCodes()).includes(body.site)) return reply({ error: 'This site was not found.' }, 404)
      where = body.site
    }
    return await at(where, async () => {

    // Gates locked by the Owner: only approved POS machines (device key) or signed-in accounts may use the gates.
    if (role === 'open' && await gatesLocked()) {
      return reply({ error: 'This POS is not set up yet. Scan its setup QR from the Owner dashboard (POS devices).', code: 'POS_NOT_APPROVED' }, 403)
    }
    // Training data: the plate picture from a scan, what the scanner read, and the plate the operator saved.
    if (action === 'saveScan') {
      // Approved POS machines and the Owner only (a gate without a device key still works; its scan picture is just not kept).
      if (!['entry', 'both', 'owner'].includes(role)) return reply({ error: 'This device cannot save scans.' }, 403)
      if (overLimit('scan|' + ip, LIMITS.scansPerDay)) return tooMany(3600)
      const dayStart = new Date(Date.now() - 86_400_000).toISOString()
      const today = await database<Array<{ id: unknown }>>('parking_scans?select=id&limit=' + (SCANS_PER_DAY_ALL + 1) + '&created_at=gte.' + encodeURIComponent(dayStart))
      if (today.length > SCANS_PER_DAY_ALL) return tooMany(3600)
      const [ticketId, read, image] = args
      if (typeof ticketId !== 'string' || !anyTicketId.test(ticketId) || typeof read !== 'string' || !/^[A-Z0-9]{0,20}$/.test(read)
        || typeof image !== 'string' || image.length > 90_000 || !/^[A-Za-z0-9+/=]+$/.test(image)) return reply({ error: 'Invalid scan.' }, 400)
      const bytes = Uint8Array.from(atob(image), c => c.charCodeAt(0))
      if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return reply({ error: 'The scan picture must be a JPEG.' }, 400)
      const ticket = (await state()).db.tickets.find(t => t.id === ticketId)
      if (!ticket) return reply({ error: 'Ticket not found.' }, 404)
      const path = new Date().toISOString().slice(0, 10) + '/' + ticketId + '-' + crypto.randomUUID().slice(0, 8) + '.jpg'
      const upload = await fetch(endpoint + '/storage/v1/object/scans/' + path, {
        method: 'POST', headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'image/jpeg' }, body: bytes,
      })
      if (!upload.ok) return reply({ error: 'The scan could not be stored.' }, 502)
      await database('parking_scans', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ path, read_plate: read, confirmed_plate: ticket.plate, ticket_id: ticketId }) })
      return reply({ result: { saved: true } })
    }
    // All sites side by side, and a new one.
    if (action === 'listSites') {
      if (role !== 'owner') return reply({ error: 'Only the Owner can see all sites.' }, 403)
      const now = Date.now(), all = await everySite()
      return reply({ result: all.map(s => summary(s.db, siteOf(s.db.settings), now)) })
    }
    if (action === 'addSite') {
      if (role !== 'owner') return reply({ error: 'Only the Owner can add a site.' }, 403)
      const [input] = args
      if (!isObject(input) || !isText(input.name) || !isText(input.address) || !(input.mapUrl === undefined || isText(input.mapUrl)) || !Array.isArray(input.areas) || !Array.isArray(input.types)) return reply({ error: 'Check the details of the site.' }, 400)
      codesCache.at = 0
      const codes = await siteCodes(), code = Array.from({ length: 8 }, (_, i) => 'GA' + (i + 2)).find(c => !codes.includes(c)) ?? ''
      const { db } = await state(), next = newSite(db, { ...db.staff.find(s => s.role === 'owner')!, name: signedIn?.app_metadata?.parking_label ?? 'Owner' }, code, input as unknown as SiteInput, Date.now())
      await database('parking_site_runtime', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ site: code, db: next }) })
      codesCache.at = 0
      return reply({ result: { code } }, 201)
    }
    if (action === 'setGateLock') {
      if (site() !== HOME) return reply({ error: 'This site always needs approved POS machines.' }, 409)
      if (role !== 'owner') return reply({ error: 'Only the Owner can lock the gates.' }, 403)
      if (typeof args[0] !== 'boolean') return reply({ error: 'Choose on or off.' }, 400)
      for (let attempt = 0; attempt < 5; attempt++) {
        const { db, version } = await state()
        db.gateLock = args[0]
        lockCache = { value: args[0], at: Date.now() }
        db.audit.push({ id: crypto.randomUUID().slice(0, 8), at: Date.now(), by: 'Owner', kind: 'settings', text: args[0] ? 'Gates locked: only approved POS machines' : 'Gates unlocked: any device with the link' } as parking.DB['audit'][number])
        const saved = await saveState(db, version)
        if (saved) return reply({ result: args[0], snapshot: publishState(saved, role) })
      }
      return reply({ error: 'Try again.' }, 409)
    }
    if (isPaymentRoute(action)) return await paymentRoute(action, body, { role, label: signedIn?.app_metadata?.parking_label ?? deviceLabel ?? (role === 'open' ? 'Website · Exit gate' : role === 'owner' ? 'Owner' : undefined) })
    if (action === 'issueOwnerCode') {
      if (role !== 'owner') return reply({ error: 'Only the owner can issue a recovery code.' }, 403)
      const [mobile] = args
      if (!validMobile(mobile)) return reply({ error: 'Enter a valid Indian mobile number.' }, 400)
      const existing = (await authUsers()).find(user => user.email === loginAlias(mobile))
      if (existing && existing.app_metadata?.parking_role !== 'owner') return reply({ error: 'Use a mobile number that is separate from the POS account.' }, 409)
      const code = randomToken(16)
      const expiresAt = new Date(Date.now() + 30 * 60000).toISOString()
      await database('parking_owner_recovery?on_conflict=mobile', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ mobile, code_hash: await hashCode(code), expires_at: expiresAt, used_at: null }),
      })
      return reply({ result: { code, expiresAt } }, 201)
    }

    if (['listAccounts', 'issuePosCode', 'disablePosAccount', 'cancelPosSetup'].includes(action)) {
      if (role !== 'owner') return reply({ error: 'Only the owner can manage POS accounts.' }, 403)
      if (action === 'listAccounts') {
        const users = await authUsers()
        const accounts = users.filter(user => isGate(user.app_metadata?.parking_role)).map(user => ({
          id: user.id, mobile: user.app_metadata?.parking_mobile, role: user.app_metadata?.parking_role,
          label: user.app_metadata?.parking_label, enabled: user.app_metadata?.parking_enabled === true, pending: false,
        }))
        const pending = await database<PosSetup[]>('parking_pos_setup?select=mobile,label,gate,expires_at&used_at=is.null&expires_at=gt.' + encodeURIComponent(new Date().toISOString()))
        return reply({ result: [...accounts, ...pending.filter(item => !accounts.some(account => account.mobile === item.mobile)).map(item => ({
          id: item.mobile, mobile: item.mobile, role: item.gate, label: item.label, enabled: false, pending: true,
        }))] })
      }
      if (action === 'cancelPosSetup') {
        if (!validMobile(args[0])) return reply({ error: 'Choose a pending POS setup.' }, 400)
        await database('parking_pos_setup?' + new URLSearchParams({ mobile: 'eq.' + args[0], used_at: 'is.null' }), {
          method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ expires_at: new Date().toISOString() }),
        })
        return reply({ result: true })
      }
      if (action === 'disablePosAccount') {
        const [id] = args
        if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) return reply({ error: 'Choose a valid POS account.' }, 400)
        const response = await authRequest('admin/users/' + id)
        if (!response.ok) return reply({ error: 'POS account was not found.' }, 404)
        const account = await response.json() as AuthUser
        if (!isGate(account.app_metadata?.parking_role)) return reply({ error: 'Choose a POS account.' }, 400)
        const updated = await authRequest('admin/users/' + id, { method: 'PUT', body: JSON.stringify({
          app_metadata: { ...account.app_metadata, parking_enabled: false }, ban_duration: '876000h',
        }) })
        if (!updated.ok) throw new Error('Could not deactivate the POS account.')
        return reply({ result: true })
      }
      if (site() !== HOME) return reply({ error: 'For this site, add a POS machine under POS devices.' }, 409)
      const [mobile, gate, label] = args
      if (!validMobile(mobile) || !isGate(gate) || typeof label !== 'string' || !label.trim() || label.trim().length > 80) {
        return reply({ error: 'Enter a valid mobile number, a gate and an operator name.' }, 400)
      }
      const existing = (await authUsers()).find(user => user.email === loginAlias(mobile))
      if (existing && (!isGate(existing.app_metadata?.parking_role) || existing.app_metadata?.parking_enabled !== true)) {
        return reply({ error: 'This mobile number is unavailable for POS setup.' }, 409)
      }
      const code = randomToken(8)
      const expiresAt = new Date(Date.now() + 30 * 60000).toISOString()
      await database('parking_pos_setup?on_conflict=mobile', {
        method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ mobile, label: label.trim(), gate, code_hash: await hashCode(code), expires_at: expiresAt, used_at: null }),
      })
      return reply({ result: { code, expiresAt } }, 201)
    }

    if (action === 'listDevices' || action === 'deactivateDevice' || action === 'issuePosDeviceLink') {
      if (role !== 'owner') return reply({ error: 'Only an owner can manage devices.' }, 403)
      if (action === 'issuePosDeviceLink') {
        const [label, gate] = args
        if (typeof label !== 'string' || !label.trim() || label.length > 80 || !isGate(gate)) return reply({ error: 'Enter a device name and choose its gate access.' }, 400)
        const code = randomToken()
        await database('parking_devices', {
          method: 'POST', headers: { Prefer: 'return=representation' },
          body: JSON.stringify({ key_hash: await hashCode(code), role: gate, label: label.trim(), enabled: true, site: site() }),
        })
        return reply({ result: { code } }, 201)
      }
      if (action === 'listDevices') {
        const rows = await database<Array<{ id: string; label: string; role: string; enabled: boolean; key_hash: string; pairing_expires_at: string | null; last_seen: string | null }>>(
          'parking_devices?select=id,label,role,enabled,key_hash,pairing_expires_at,last_seen&order=role.asc,label.asc&site=eq.' + site(),
        )
        const now = new Date().toISOString()
        return reply({ result: rows.filter(row => !row.pairing_expires_at || row.pairing_expires_at > now)
          .map(({ key_hash, pairing_expires_at, last_seen, ...row }) => ({ ...row, lastSeen: last_seen, pending: Boolean(pairing_expires_at), current: key_hash === digest })) })
      }
      if (typeof args[0] !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(args[0])) {
        return reply({ error: 'Choose a valid gate device.' }, 400)
      }
      const changed = await database<Array<{ id: string }>>(
        'parking_devices?select=id&or=(enabled.eq.true,pairing_expires_at.not.is.null)&role=in.(entry,exit,both)&id=eq.' + args[0],
        { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ enabled: false, pairing_expires_at: null }) },
      )
      if (!changed.length) return reply({ error: 'This gate device is already inactive or unavailable.' }, 409)
      return reply({ result: true })
    }
    if (['ticketHistory', 'vehicleHistory', 'searchHistory', 'issueReport', 'complaintPhoto', 'previewReport'].includes(action)) {
      if (role !== 'owner') return reply({ error: 'Only the Owner can see this.' }, 403)
      if (action === 'previewReport') {
        const [type, from, to] = args
        if (!Object.hasOwn(REPORTS, type as string) || !validDay(from) || !validDay(to)) return reply({ error: 'Choose a report and dates.' }, 400)
        return reply({ result: buildReport(await withHistory((await state()).db, from, to), type as ReportType, from, to) })
      }
      if (action === 'issueReport') {
        const [type, from, to] = args
        if (!Object.hasOwn(REPORTS, type as string) || !validDay(from) || !validDay(to)) return reply({ error: 'Choose a report and dates.' }, 400)
        for (let attempt = 0; attempt < 5; attempt++) {
          const { db, version } = await state()
          const report = buildReport(await withHistory(db, from as string, to as string), type as ReportType, from, to)
          const issued = issueReport(db, { id: 'owner', name: signedIn?.app_metadata?.parking_label ?? 'Owner', role: 'owner', gate: 'Office' }, type as ReportType, from, to, await sha256(toCsv(report)))
          const saved = await saveState(db, version)
          if (saved) return reply({ result: { issued, report }, snapshot: publishState(saved, role) })
        }
        return reply({ error: 'Try again.' }, 409)
      }
      if (action === 'complaintPhoto') {
        const [id, index] = args
        const complaint = typeof id === 'string' ? (await state()).db.complaints?.find(c => c.id === id) : undefined
        const path = complaint && Number.isInteger(index) ? complaint.photos[index as number] : undefined
        if (!path) return reply({ error: 'Photo not found.' }, 404)
        const signed = await fetch(endpoint + '/storage/v1/object/sign/complaints/' + path, {
          method: 'POST', headers: { apikey: serviceKey, Authorization: 'Bearer ' + serviceKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: 300 }),
        })
        if (!signed.ok) return reply({ error: 'The photo could not be opened.' }, 502)
        const { signedURL } = await signed.json() as { signedURL: string }
        return reply({ result: endpoint + '/storage/v1' + signedURL })
      }
      // Permanent history tables (migration 202611280001). Until it is applied, answer from the live records.
      const { db } = await state()
      if (action === 'ticketHistory') {
        if (typeof args[0] !== 'string' || !anyTicketId.test(args[0])) return reply({ error: 'Choose a ticket.' }, 400)
        const local = db.audit.filter(a => a.ticketId === args[0]).map(a => ({ id: a.id, at: a.at, by: a.by, kind: a.kind, text: a.text }))
        try {
          const rows = await database<Array<{ event_id: string; at_ms: number; actor: string; kind: string; text: string }>>(
            'parking_events?select=event_id,at_ms,actor,kind,text&order=seq.asc&limit=1000&ticket_id=eq.' + encodeURIComponent(args[0]))
          const known = new Set(rows.map(r => r.event_id))
          return reply({ result: [...rows.map(r => ({ id: r.event_id, at: Number(r.at_ms), by: r.actor, kind: r.kind, text: r.text })), ...local.filter(a => !known.has(a.id))], source: 'history' })
        } catch { return reply({ result: local, source: 'live' }) }
      }
      const q = typeof args[0] === 'string' ? args[0].toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 30) : ''
      if (q.length < 2) return reply({ error: 'Type at least 2 letters or digits.' }, 400)
      const plateQ = q.replace(/-/g, '')
      const liveMatch = (t: parking.Ticket) => action === 'vehicleHistory' ? t.plate === plateQ : t.plate.includes(plateQ) || t.id.includes(q)
      const live = db.tickets.filter(liveMatch)
      try {
        const filter = action === 'vehicleHistory' ? 'plate=eq.' + encodeURIComponent(plateQ) : 'or=(plate.like.*' + plateQ + '*,id.like.*' + q + '*)'
        const rows = await database<Array<{ data: parking.Ticket }>>('parking_ticket_history?select=data&order=entry_at.desc&limit=200&site=eq.' + site() + '&' + filter)
        const byId = new Map(rows.map(r => [r.data.id, r.data]))
        for (const t of live) byId.set(t.id, t) // the live copy is the newest
        return reply({ result: [...byId.values()].sort((a, b) => b.entryAt - a.entryAt).slice(0, 200), source: 'history' })
      } catch { return reply({ result: live.sort((a, b) => b.entryAt - a.entryAt).slice(0, 200), source: 'live' }) }
    }
    if (action === 'posSnapshot') {
      if (!digest || !isGate(role)) return reply({ error: 'This link does not grant POS access.' }, 403)
      return reply({ snapshot: publishState(await state(), role) })
    }
    if (action === 'snapshot') return reply({ snapshot: publishState(await state(), role) })
    if (action === 'syncOffline') {
      // Work a POS saved while it had no internet: recorded in order, at the time it happened, never twice.
      if (!(role === 'open' || isGate(role) || role === 'owner')) return reply({ error: 'This device cannot send gate records.' }, 403)
      const ops = args[0]
      // Why an offline record cannot be used as it is (undefined = fine). One bad record must never block the others:
      // it is reported to the Owner ("Check these") and taken off the POS's outbox, while the rest are recorded.
      const why = (op: unknown) => offlineOpProblem(op, Date.now())
      if (!Array.isArray(ops) || ops.length > 200) return reply({ error: 'Check the offline records and try again.' }, 400)
      const rejected = ops.map(op => ({ op, reason: why(op) })).filter(x => x.reason)
      for (const r of rejected) console.error('Offline record refused: ' + r.reason + ' ' + JSON.stringify(r.op).slice(0, 300))
      const okOps = (ops as unknown[]).filter(op => !why(op)) as OfflineOp[]
      // A POS clock running ahead: record the work at the server's time instead of refusing it.
      const ahead: string[] = []
      for (const op of okOps) if (op.at > Date.now() + 10 * 60_000) { ahead.push(op.opId); op.at = Date.now() }
      for (let attempt = 0; attempt < 5; attempt++) {
        const { db, version } = await state()
        const seen = new Set(db.offlineSeen ?? [])
        const map: Record<string, string> = {}
        // Offline tickets that were already inside elsewhere: keep pointing them to the server ticket.
        for (const issue of db.offlineIssues ?? []) { const m = /\(([^)]+)\) but was already inside as (T-[A-Z0-9-]+)/.exec(issue.text); if (m) map[m[1]] = m[2] }
        const issues: NonNullable<parking.DB['offlineIssues']> = []
        const who = deviceLabel ?? (typeof ops[0]?.device === 'string' ? 'POS ' + ops[0].device : 'Website gate')
        for (const op of [...okOps].sort((a, b) => a.at - b.at)) {
          if (seen.has(op.opId)) continue
          const audits = db.audit.length, pays = db.payments.length
          const problem = applyOp(db, op, map)
          for (const a of db.audit.slice(audits)) a.by = who + ' (offline)'
          for (const p of db.payments.slice(pays)) p.by = who
          for (const t of db.tickets) if (t.id === op.ticketId && op.kind === 'entry' && t.entryAt === op.at) t.entryBy = who
          seen.add(op.opId)
          if (problem) issues.push({ at: op.at, opId: op.opId, ticketId: op.ticketId, device: deviceLabel ?? op.device, text: problem })
          if (ahead.includes(op.opId)) issues.push({ at: op.at, opId: op.opId + '-clock', ticketId: op.ticketId, device: deviceLabel ?? op.device, text: `The POS clock is running ahead: this ${op.kind} was recorded at the server's time. Set the POS date and time to automatic.` })
        }
        for (const { op, reason } of rejected) {
          const o = (isObject(op) ? op : {}) as Record<string, unknown>
          const id = typeof o.opId === 'string' ? o.opId.slice(0, 40) : crypto.randomUUID().slice(0, 12)
          if (seen.has(id)) continue
          seen.add(id)
          const what = [o.kind, o.plate && parking.prettyPlate(String(o.plate).slice(0, 20)), isInteger(o.paise) ? parking.rupees(o.paise as number) : '', isTime(o.at) ? new Date(o.at as number).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : ''].filter(Boolean).join(' · ')
          issues.push({ at: Date.now(), opId: id, ticketId: typeof o.ticketId === 'string' ? o.ticketId.slice(0, 30) : '?', device: deviceLabel ?? (typeof o.device === 'string' ? o.device.slice(0, 40) : undefined),
            text: `Offline record not recorded (${reason}): ${what}. Enter it again by hand if it was real.` })
        }
        db.offlineSeen = [...seen].slice(-3000)
        db.offlineIssues = [...(db.offlineIssues ?? []), ...issues].slice(-500)
        const saved = await saveState(db, version)
        if (saved) return reply({ result: { done: (ops as unknown[]).map(op => isObject(op) ? String((op as Record<string, unknown>).opId) : '').filter(Boolean), issues: issues.length }, snapshot: publishState(saved, role) })
      }
      return reply({ error: 'Another gate changed the records. Retrying shortly.' }, 409)
    }
    // A customer paid twice (an old phone payment window was paid after the ticket was settled): refund it from the dashboard.
    if (action === 'refundLatePayment') {
      if (role !== 'owner') return reply({ error: 'Only the Owner can refund.' }, 403)
      if (!razorpay) return reply({ error: 'Razorpay is not set up.' }, 503)
      const opId = String(args[0] ?? '')
      const paymentId = opId.slice(5)
      if (!opId.startsWith('late-') || !razorpayPaymentId.test(paymentId)) return reply({ error: 'This item has no payment to refund.' }, 400)
      const before = await state()
      const issue = (before.db.offlineIssues ?? []).find(i => i.opId === opId)
      if (!issue || issue.resolved) return reply({ error: 'Already handled.' }, 409)
      // Never refund money that is counted as a ticket's payment.
      if (before.db.payments.some(p => p.providerPaymentId === paymentId)) return reply({ error: 'This payment is counted on a ticket. It cannot be refunded here.' }, 409)
      const pay = await fetchRazorpayPayment(razorpay, paymentId)
      if (pay.status !== 'captured' || (pay.amount_refunded ?? 0) !== 0) return reply({ error: 'Razorpay shows this payment as ' + (pay.amount_refunded ? 'already refunded' : pay.status) + '.' }, 409)
      const refund = await refundRazorpayPayment(razorpay, paymentId, pay.amount)
      for (let attempt = 0; attempt < 5; attempt++) {
        const { db, version } = await state()
        const it = (db.offlineIssues ?? []).find(i => i.opId === opId)
        if (!it) break
        it.resolved = true
        it.text += ` Refunded ${parking.rupees(pay.amount)} (Razorpay ${refund.id}).`
        db.audit.push({ id: crypto.randomUUID().slice(0, 8), at: Date.now(), by: 'Owner', kind: 'payment', ticketId: it.ticketId, text: `Refunded second payment ${parking.rupees(pay.amount)} (Razorpay ${paymentId}, refund ${refund.id})` } as parking.DB['audit'][number])
        const saved = await saveState(db, version)
        if (saved) return reply({ result: { refundId: refund.id, amount: pay.amount }, snapshot: publishState(saved, role) })
      }
      return reply({ result: { refundId: refund.id, amount: pay.amount }, warning: 'Refunded at Razorpay, but the note could not be saved. Mark it checked.' })
    }
    if (action === 'resolveOfflineIssue') {
      if (role !== 'owner') return reply({ error: 'Only the Owner can mark these checked.' }, 403)
      for (let attempt = 0; attempt < 5; attempt++) {
        const { db, version } = await state()
        const issue = (db.offlineIssues ?? []).find(i => i.opId === args[0])
        if (!issue) return reply({ error: 'Not found.' }, 404)
        issue.resolved = true
        const saved = await saveState(db, version)
        if (saved) return reply({ result: true, snapshot: publishState(saved, role) })
      }
      return reply({ error: 'Try again.' }, 409)
    }
    if (!Object.hasOwn(actions, action)) return reply({ error: 'Unknown parking action.' }, 400)
    const command = actions[action as keyof typeof actions]
    // Open access covers the gates only. Rates, settings and the free list need the signed-in Owner.
    const allowed = role === 'open' ? command.roles.includes('entry') || command.roles.includes('exit') : role === 'both'
      ? command.roles.includes('entry') || command.roles.includes('exit')
      : command.roles.includes(role)
    if (!allowed) return reply({ error: 'This device cannot perform that action.' }, 403)

    for (let attempt = 0; attempt < 5; attempt++) {
      const { db, version } = await state()
      if (action === 'createEntry' && args.length === 4) args.push(null)
      // Older devices send markPrinted(ticket) without saying slip or receipt; addFreeVehicle note is optional.
      if ((action === 'markPrinted' || action === 'addFreeVehicle') && args.length === command.checks.length - 1) args.push(null)
      if (args.length !== command.checks.length || !command.checks.every((kind, index) => valid(kind, args[index], db))) {
        return reply({ error: 'Check the parking details and try again.' }, 400)
      }
      const commandFn = command.fn as (db: parking.DB, staff: parking.Staff, ...args: unknown[]) => unknown
      const atExit = action === 'markPrinted'
        ? args[1] === 'receipt' || (args[1] == null && db.tickets.some(ticket => ticket.id === args[0] && ticket.status === 'exited'))
        : action !== 'createEntry'
      const staffId = role === 'owner' || (role === 'open' && command.roles.length === 1 && command.roles[0] === 'owner') ? 'owner'
        : role === 'exit' || ((role === 'both' || role === 'open') && atExit) ? 'sunil' : 'ravi'
      const result = parking.runAction(db, staffId, (snapshot, staff) => {
        // Who did it, as the Owner sees it in the Activity log: the POS's dashboard name, the Owner, or the open website.
        const label = signedIn?.app_metadata?.parking_label ?? deviceLabel ?? (role === 'open' ? (staff.id === 'owner' ? 'Owner' : staff.id === 'sunil' ? 'Website · Exit gate' : 'Website · Entry gate') : role === 'owner' ? 'Owner' : undefined)
        return commandFn(snapshot, label ? { ...staff, name: label } : staff, ...args)
      })
      const saved = await saveState(db, version)
      if (saved) return reply({ result, snapshot: publishState(saved, role) })
    }
    return reply({ error: 'Another gate changed the records. Refresh and try again.' }, 409)
    })
  } catch (error) {
    if (error instanceof RazorpayServiceError) return reply({ error: error.message }, 500)
    if (error instanceof SyntaxError) return reply({ error: 'Invalid JSON.' }, 400)
    if (error instanceof parking.Refused) return reply({ error: error.message }, 409)
    return reply({ error: 'Parking server unavailable. Check the connection before retrying.' }, 503)
  }
}

Deno.serve(async request => {
  const origin = request.headers.get('Origin')
  // A page from another website: refused before anything is read or changed (preflight included).
  if (origin && !allowedOrigin(origin)) {
    return Response.json({ error: 'Not allowed.' }, { status: 403, headers: { 'Cache-Control': 'no-store', Vary: 'Origin' } })
  }
  const webhook = new URL(request.url).pathname.endsWith('/razorpay-webhook')
  if (!webhook && request.method !== 'OPTIONS' && overLimit('any|' + callerIp(request), LIMITS.any)) {
    const limited = tooMany(60)
    if (origin) limited.headers.set('Access-Control-Allow-Origin', origin)
    return limited
  }
  const response = await handle(request)
  if (origin) response.headers.set('Access-Control-Allow-Origin', origin)
  response.headers.set('Vary', 'Origin')
  return response
})
