import { getSession } from './parking-auth'
import type { DB } from './engine'
import { withPending, type OfflineOp } from './offline-sync'

export const apiEnabled = Boolean(import.meta.env.VITE_PARKING_API)
/** Temporary: no sign-in. The server must also have PARKING_OPEN_ACCESS=true. */
export const openAccess = import.meta.env.VITE_OPEN_ACCESS === 'true'
const keyName = 'parking-device-key'
// Moved to a new server (e.g. Sydney -> Mumbai): records, unsent offline work and the POS setup key saved for
// the old server mean nothing there. Clear them once, so the POS starts clean (and asks to be set up again).
try {
  const server = String(import.meta.env.VITE_PARKING_API ?? '')
  const saved = localStorage.getItem('parkar-server')
  if (server && saved !== server) {
    if (saved !== null || localStorage.getItem('parkar-snapshot')) for (const k of ['parkar-snapshot', 'parkar-outbox', 'parkar-offline-count', keyName]) localStorage.removeItem(k)
    localStorage.setItem('parkar-server', server)
  }
} catch { /* storage blocked */ }
export const deviceKey = () => localStorage.getItem(keyName) ?? ''
export function setDeviceKey(key: string) {
  if (key) localStorage.setItem(keyName, key)
  else localStorage.removeItem(keyName)
}

export class ParkingApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

export type Snapshot = { db: DB; role: 'entry' | 'exit' | 'both' | 'owner' | 'open'; version: number; site?: string }
let version = -1
// The site the Owner is looking at. A POS never chooses: the server knows its site.
const SITE_KEY = 'parker-site'
export const ownerSite = () => localStorage.getItem(SITE_KEY) ?? 'GA1'
export const setOwnerSite = (code: string) => { if (code === 'GA1') localStorage.removeItem(SITE_KEY); else localStorage.setItem(SITE_KEY, code) }

// ---------- offline: saved copy of the records + work waiting to be sent ----------
const SNAP_KEY = 'parkar-snapshot', OUTBOX_KEY = 'parkar-outbox', DEVICE_KEY = 'parkar-device', COUNT_KEY = 'parkar-offline-count'
const read = <T>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) as T : fallback } catch { return fallback } }
let serverSnapshot: Snapshot | undefined = read<Snapshot | undefined>(SNAP_KEY, undefined)
export const outbox = (): OfflineOp[] => read<OfflineOp[]>(OUTBOX_KEY, [])
function saveOutbox(ops: OfflineOp[]) { localStorage.setItem(OUTBOX_KEY, JSON.stringify(ops)); window.dispatchEvent(new CustomEvent('parkar-outbox', { detail: ops.length })) }
/** What the POS shows: the last server records plus offline work not yet sent. */
export function currentSnapshot(): Snapshot | undefined {
  return serverSnapshot && { ...serverSnapshot, db: withPending(serverSnapshot.db, outbox()) }
}
function showSnapshot() { const s = currentSnapshot(); if (s) window.dispatchEvent(new CustomEvent('parking-snapshot', { detail: s })) }
/** This POS's short code for offline ticket numbers, e.g. K7. */
export function deviceCode() {
  let code = localStorage.getItem(DEVICE_KEY)
  if (!code) {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ', digits = '23456789'
    const r = crypto.getRandomValues(new Uint8Array(2))
    code = letters[r[0] % letters.length] + digits[r[1] % digits.length]
    localStorage.setItem(DEVICE_KEY, code)
  }
  return code
}
export function nextOfflineTicketId() {
  const n = Number(localStorage.getItem(COUNT_KEY) ?? '0') + 1
  localStorage.setItem(COUNT_KEY, String(n))
  return `T-${deviceCode()}-${String(n).padStart(4, '0')}`
}
export function queueOffline(op: OfflineOp) { saveOutbox([...outbox(), op]); showSnapshot() }
/** A failure that means "no internet" (as opposed to the server refusing). */
export const isOfflineError = (error: unknown) => !navigator.onLine || error instanceof TypeError || (error instanceof DOMException && (error.name === 'TimeoutError' || error.name === 'AbortError'))
let syncing = false
/** Send saved offline work. Safe to call often; the server ignores anything it already has. */
export async function syncOutbox() {
  const ops = outbox()
  if (!ops.length || syncing || !navigator.onLine) return
  syncing = true
  try {
    const r = await callParking<{ done: string[]; issues: number }>('syncOffline', [ops.map(op => ({ ...op, device: deviceCode() }))])
    const done = new Set(r.result.done)
    saveOutbox(outbox().filter(op => !done.has(op.opId)))
    showSnapshot()
  } catch { /* try again on the next round */ } finally { syncing = false }
}
let lastSnapText = ''
export type PaymentEndpoint = 'create-order' | 'verify-payment' | 'check-payment' | 'switch-to-cash'
type ParkingResponse = { snapshot?: Snapshot }

async function requestParking<T extends ParkingResponse>(body: Record<string, unknown>, setupKey?: string, subroute?: PaymentEndpoint, to?: string): Promise<T> {
  // Owner signed in: send the Owner's session. Otherwise an approved POS sends its device key; open gates send nothing.
  const session = setupKey !== undefined ? null : await getSession()
  const key = setupKey ?? (session ? '' : deviceKey())
  const endpoint = import.meta.env.VITE_PARKING_API.replace(/\/$/, ''), asked = to ?? ownerSite()
  const response = await fetch(endpoint + (subroute ? '/' + subroute : ''), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: 'Bearer ' + session.access_token } : {}), ...(key ? { 'X-Device-Key': key } : {}) },
    body: JSON.stringify(asked === 'GA1' ? body : { ...body, site: asked }),
    signal: AbortSignal.timeout(12000),
  })
  const data = await response.json().catch(() => { throw new ParkingApiError('Parking server unavailable. Please retry.', response.status) })
  if (response.status === 404 && data.error === 'This site was not found.') setOwnerSite('GA1')
  if (!response.ok) throw new ParkingApiError(data.error ?? 'Parking server unavailable.', response.status)
  if (to) setOwnerSite(to)
  const from = data.snapshot?.site ?? 'GA1'
  // The Owner has moved to another site meanwhile: this answer is about the site shown before.
  if (data.snapshot?.role === 'owner' && from !== ownerSite()) return data as T
  if (data.snapshot && from !== (serverSnapshot?.site ?? 'GA1')) { version = -1; lastSnapText = '' } // each site counts its own versions
  if (data.snapshot && data.snapshot.version >= version) {
    version = data.snapshot.version
    // Most polls bring back exactly the same records: then nothing is redrawn, so the screen stays smooth.
    const text = JSON.stringify(data.snapshot)
    if (text !== lastSnapText) {
      lastSnapText = text
      serverSnapshot = data.snapshot
      try { localStorage.setItem(SNAP_KEY, text) } catch { /* storage full: still works online */ }
      showSnapshot()
    }
  }
  return data as T
}

/** Show another site: its records are here before the page changes, so nothing is ever saved to the wrong one. */
export const openSite = (code: string) => requestParking({ action: 'snapshot', args: [] }, undefined, undefined, code)

export function callParking<T>(action: string, args: unknown[] = [], setupKey?: string) {
  return requestParking<ParkingResponse & { result: T; db?: DB }>({ action, args }, action === 'customer' ? '' : setupKey)
}

// One QR request per ticket at a time: the bill screen starts making the QR early, and the pay screen
// joins that same request instead of asking Razorpay for a second QR.
const qrInFlight = new Map<string, Promise<unknown>>()
export function callParkingPayment<T extends object>(endpoint: PaymentEndpoint, payload: Record<string, unknown>) {
  const send = () => requestParking<T & ParkingResponse>(payload, payload.ticket_token ? '' : undefined, endpoint)
  if (endpoint !== 'create-order') return send()
  const key = [payload.ticket_id, payload.ticket_token, payload.amount, payload.upi_qr].join('|')
  const running = qrInFlight.get(key) as Promise<T & ParkingResponse> | undefined
  if (running) return running
  const request = send().finally(() => qrInFlight.delete(key))
  qrInFlight.set(key, request)
  return request
}

/** A POS or browser with gate access. lastSeen: when it last spoke to the server. */
export type ParkingDevice = {
  id: string
  label: string
  role: 'owner' | 'entry' | 'exit' | 'both'
  enabled: boolean
  current: boolean
  pending: boolean
  lastSeen?: string | null
}
