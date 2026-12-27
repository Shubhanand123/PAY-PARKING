// The real website: the parking server for everything, Supabase for the Google and Apple sign-in.
import type { Left } from '../../spaces'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DB } from '../../engine'
import type { AccountView, SitesInfo } from '../account'
import type { Api, Bought, Plans, Provider, Scanned } from './data'

const url = String(import.meta.env.VITE_PARKING_API ?? '').replace(/\/$/, ''), key = String(import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '')
const STORE = 'parker-customer-login' // its own name: a gate or Owner sign-in in the same browser is never touched
let client: Promise<SupabaseClient> | undefined
const auth = () => client ??= import('@supabase/supabase-js').then(m => m.createClient(new URL(url).origin, key, { auth: { storageKey: STORE, flowType: 'pkce' } }))
const known = () => { try { return Boolean(localStorage.getItem(STORE)) || new URLSearchParams(location.search).has('code') } catch { return false } }

async function call<T>(action: string, args: unknown[] = [], mine = false): Promise<{ result: T; db?: DB }> {
  const token = mine ? (await (await auth()).auth.getSession()).data.session?.access_token : undefined
  if (mine && !token) throw new Error('Login again to continue.')
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify({ action, args }), signal: AbortSignal.timeout(20000) })
    .catch(() => { throw new Error('No connection. Check your internet and try again.') })
  const data = await r.json().catch(() => ({ error: 'The parking server did not answer. Try again.' }))
  if (!r.ok) throw new Error(data.error ?? 'The parking server did not answer. Try again.')
  return data
}
const mine = async (action: string, ...args: unknown[]) => (await call<{ account: AccountView }>(action, args, true)).result.account
let watch: (() => void) | undefined // starts listening for the person, for a login that stays on the page
const plans = async (action: string, ...args: unknown[]) => (await call<{ plans: Plans }>(action, args, true)).result.plans
const wait = (ms: number) => new Promise(f => setTimeout(f, ms))
/** Ask for the order, open Razorpay's window, then let the server check the money with Razorpay. */
async function pay(action: string, description: string, ...args: unknown[]): Promise<Bought> {
  const { payOrder } = await import('../../razorpay-window')
  const { result } = await call<Partial<Bought> & { order?: { id: string; amount: number; key: string } }>(action, args, true)
  if (!result.order) return result as Bought // nothing to pay
  const { id, amount, key } = result.order, email = (await (await auth()).auth.getSession()).data.session?.user.email
  const paymentId = await payOrder({ id, amount, key, name: 'PARKER', description, email })
  // Closed without a payment id: a UPI app may still have paid, so look once more before saying no.
  for (let i = 0; i < (paymentId ? 5 : 1); i++) {
    try { return (await call<Bought>('myPaid', [id, paymentId ?? null], true)).result } catch { if (i < 4 && paymentId) await wait(2500) }
  }
  throw new Error(paymentId ? 'Your payment is being checked. It will show in My parking in a few minutes. Do not pay again.' : 'The payment was not finished. If money left your account, wait 5 minutes and look in My parking before you pay again.')
}

export const api: Api = {
  info: async () => (await call<SitesInfo>('siteInfo')).result,
  slip: async token => (await call('customer', [token])).db!,
  rate: async (token, score) => (await call('customerRate', [token, score, null])).db!,
  complain: async (token, input, photos) => { const r = await call<{ id: string }>('customerComplaint', [token, input, photos]); return { id: r.result.id, db: r.db! } },
  write: async (token, id, text) => (await call('customerMessage', [token, id, text])).db!,
  find: async (no, mobile) => (await call<{ token: string }>('findComplaint', [no, mobile])).result.token,

  // Supabase says which sign-ins the owner has switched on, so a button shows only when it works.
  providers: async () => {
    const s = await fetch(new URL(url).origin + '/auth/v1/settings', { headers: { apikey: key } }).then(r => r.json()) as { external?: Record<string, boolean> }
    // Email needs the owner's own mail sender in Supabase, which the settings do not tell, so it has its own switch.
    return (['google', 'apple', 'email'] as Provider[]).filter(p => s.external?.[p] && (p !== 'email' || import.meta.env.VITE_EMAIL_LOGIN === 'true'))
  },
  login: async provider => {
    const { error } = await (await auth()).auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + location.pathname, ...(provider === 'google' ? { queryParams: { prompt: 'select_account' } } : {}) } })
    if (error) throw new Error('Login did not open. Try again.')
    await new Promise(() => {}) // the page is leaving for Google or Apple
  },
  sendCode: async email => {
    const { error } = await (await auth()).auth.signInWithOtp({ email })
    if (error) throw new Error(error.status === 429 ? 'Wait a minute, then ask for a new code.' : error.code === 'email_address_invalid' ? 'Check the email address.' : 'The code was not sent. Try again.')
  },
  checkCode: async (email, code) => {
    const { error } = await (await auth()).auth.verifyOtp({ email, token: code, type: 'email' })
    if (error) throw new Error(error.status === 429 ? 'Too many tries. Wait a minute and try again.' : error.status === 403 ? 'That code is not right, or it is too old. Check it, or send a new one.' : 'The code was not checked. Try again.')
    watch?.()
  },
  logout: async () => { await (await auth()).auth.signOut({ scope: 'local' }) },
  onPerson: f => {
    let off = () => {}, gone = false, on = false
    const start = () => { if (on || gone) return; on = true; void auth().then(c => {
      const { data } = c.auth.onAuthStateChange((_e, s) => { const m = s?.user.user_metadata as { full_name?: string; name?: string } | undefined; f(s ? { name: (m?.full_name ?? m?.name ?? '').trim(), email: s.user.email ?? '' } : null) })
      off = () => data.subscription.unsubscribe(); if (gone) off()
    }).catch(() => { on = false; f(null) }) }
    watch = start
    if (known()) start(); else f(null)
    return () => { gone = true; off() }
  },

  account: () => mine('myAccount'),
  scan: async token => (await call<Scanned>('myScan', [token], true)).result,
  answer: (token, yes) => mine('myAnswer', token, yes),
  addCar: (plate, category) => mine('myAddCar', plate, category),
  removeCar: plate => mine('myRemoveCar', plate),
  removeAccount: async () => { await call('myDelete', [], true); await (await auth()).auth.signOut({ scope: 'local' }) },

  myPlans: () => plans('myPlans'),
  left: async (site, type, at, hours) => (await call<Left>('bookingLeft', [site, type, at, hours])).result,
  book: (site, plate, at, hours, paise) => pay('myBook', 'Parking booking ' + plate, plate, at, hours, paise, site),
  buy: (site, plate, plan, design, paise) => pay('myBuy', 'Parking pass ' + plate, plate, plan, design, paise, site),
  cancel: id => plans('myCancel', id),
  design: (id, design) => plans('myDesign', id, design),
}
