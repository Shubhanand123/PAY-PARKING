export type RazorpayCredentials = { keyId: string; keySecret: string }
export type RazorpayOrder = { id: string; amount: number; currency: string; receipt: string }
type RazorpayLink = {
  id: string; amount: number; amount_paid: number; currency: string; reference_id: string; short_url: string; status: string
  order_id?: string; payments?: { payment_id: string; status: string }[] | null
}
export type RazorpayPayment = {
  id: string
  order_id: string
  amount: number
  currency: string
  status: string
  amount_refunded?: number
  created_at?: number
}

export const razorpayOrderId = /^order_[A-Za-z0-9]+$/
export const razorpayLinkId = /^plink_[A-Za-z0-9]+$/
export const razorpayPaymentId = /^pay_[A-Za-z0-9]+$/
export const razorpayQrId = /^qr_[A-Za-z0-9]+$/
export const razorpaySignature = /^[a-f0-9]{64}$/i

export class RazorpayServiceError extends Error {}

async function request<T>(credentials: RazorpayCredentials, path: string, body?: object): Promise<T> {
  try {
    const response = await fetch('https://api.razorpay.com/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Basic ' + btoa(credentials.keyId + ':' + credentials.keySecret),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(8_000),
    })
    if (!response.ok) {
      const detail = await response.json().then(body => body?.error?.description, () => undefined)
      throw new RazorpayServiceError(typeof detail === 'string' && detail ? 'Razorpay: ' + detail.slice(0, 160) : 'Razorpay could not process the request. Please retry.')
    }
    return await response.json() as T
  } catch (error) {
    if (error instanceof RazorpayServiceError) throw error
    throw new RazorpayServiceError('Razorpay could not process the request. Please retry.')
  }
}

export function createRazorpayOrder(credentials: RazorpayCredentials, amount: number, currency: 'INR', receipt: string) {
  return request<RazorpayOrder>(credentials, 'orders', { amount, currency, receipt })
}

export function createRazorpayLink(credentials: RazorpayCredentials, amount: number, referenceId: string, ticketId: string) {
  return request<RazorpayLink>(credentials, 'payment_links', {
    amount, currency: 'INR', reference_id: referenceId, description: 'Parking ticket ' + ticketId,
    upi_link: credentials.keyId.startsWith('rzp_live_'), accept_partial: false,
    notify: { sms: false, email: false }, reminder_enable: false,
    expire_by: Math.floor(Date.now() / 1000) + 1800,
  })
}

export function fetchRazorpayLink(credentials: RazorpayCredentials, linkId: string) {
  return request<RazorpayLink>(credentials, 'payment_links/' + linkId)
}

export function cancelRazorpayLink(credentials: RazorpayCredentials, linkId: string) {
  return request<RazorpayLink>(credentials, 'payment_links/' + linkId + '/cancel', {})
}

type RazorpayQr = { id: string; status: string; payment_amount: number; image_content?: string; image_url?: string }

/** Single-use UPI QR for an exact amount. Any UPI app can pay it (live mode only; test-mode QRs cannot be paid from real apps). */
export async function createRazorpayQr(credentials: RazorpayCredentials, amount: number, ticketId: string) {
  const qr = await request<RazorpayQr>(credentials, 'payments/qr_codes', {
    type: 'upi_qr', name: 'Parking', usage: 'single_use', fixed_amount: true, payment_amount: amount,
    description: 'Parking ticket ' + ticketId, close_by: Math.floor(Date.now() / 1000) + 1800,
  })
  // This account gets the QR only as a branded picture. Read the UPI text out of that very picture, every time.
  // Never build it from a saved pattern: on 26 Dec 2026 Razorpay's own QRs carried merchant code mc=7523 while
  // the copied text (25 Nov) still had mc=7349, and their number (tr) was no longer the QR's id: payments were refused.
  if (!qr.image_content && qr.image_url) qr.image_content = await upiTextFromPicture(qr.image_url, qr.id, amount)
  return qr
}

/** The UPI text only if it is a payment QR for this amount; otherwise the gate shows Razorpay's picture itself.
 *  Its number (tr) is not compared with the QR's id: seen live on 26 Dec 2026, qr_UGe8tPamykp2uj carries tr=UGe8tPo2Tao9D4qrv2.
 *  The picture's address came in the same Razorpay answer as the id, so it is this QR's picture. */
export function checkedUpiText(text: string | undefined, amount: number) {
  if (!text || !/^upi:\/\/pay\?/i.test(text)) return undefined
  const query = new URLSearchParams(text.slice(text.indexOf('?') + 1))
  return Math.round(Number(query.get('am')) * 100) === amount && query.get('pa') && query.get('tr') ? text : undefined
}

async function upiTextFromPicture(url: string, qrId: string, amount: number) {
  try {
    const response = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(8_000) })
    if (!response.ok) throw new Error('HTTP ' + response.status)
    const { Buffer } = await import('node:buffer')
    const bytes = Buffer.from(await response.arrayBuffer())
    const { default: jsQR } = await import('npm:jsqr@1.4.0')
    const picture = bytes[0] === 0x89
      ? (await import('npm:pngjs@7.0.0')).PNG.sync.read(bytes)
      : (await import('npm:jpeg-js@0.4.4')).default.decode(bytes, { useTArray: true })
    const pixels = new Uint8ClampedArray(picture.data.buffer, picture.data.byteOffset, picture.data.byteLength)
    const text = checkedUpiText(jsQR(pixels, picture.width, picture.height)?.data, amount)
    if (!text) throw new Error('no matching UPI text in the picture')
    return text
  } catch (error) {
    console.error('QR picture ' + qrId + ' not read: ' + (error instanceof Error ? error.message : String(error)))
    return undefined
  }
}

/** The QR's payment for the exact amount. A UPI payment is "authorized" (money received) a few seconds before
 *  Razorpay captures it; we capture it ourselves straight away, so the gate does not wait for Razorpay. */
export async function capturedQrPayment(credentials: RazorpayCredentials, qrId: string, amount: number) {
  const payments = await request<{ items: RazorpayPayment[] }>(credentials, 'payments/qr_codes/' + qrId + '/payments')
  const captured = payments.items.find(payment => payment.status === 'captured' && payment.amount === amount)
  if (captured) return captured
  const authorized = payments.items.find(payment => payment.status === 'authorized' && payment.amount === amount)
  if (!authorized) { if (payments.items.length) console.log('QR ' + qrId + ' payments: ' + payments.items.map(p => p.id + ' ' + p.status + ' ' + p.amount).join(', ')); return undefined }
  try { return await request<RazorpayPayment>(credentials, 'payments/' + authorized.id + '/capture', { amount, currency: 'INR' }) }
  catch {
    // Captured by Razorpay in the meantime (or capture refused): read it again.
    const again = await request<RazorpayPayment>(credentials, 'payments/' + authorized.id)
    return again.status === 'captured' ? again : undefined
  }
}

export async function closeRazorpayQr(credentials: RazorpayCredentials, qrId: string) {
  try { await request<RazorpayQr>(credentials, 'payments/qr_codes/' + qrId + '/close', {}) } catch { /* already closed or expired */ }
}

export function fetchRazorpayPayment(credentials: RazorpayCredentials, paymentId: string) {
  return request<RazorpayPayment>(credentials, 'payments/' + paymentId)
}

/** Full refund of a payment (used for a customer who paid twice). */
export function refundRazorpayPayment(credentials: RazorpayCredentials, paymentId: string, amount: number, reason = 'Paid twice for the same parking ticket') {
  return request<{ id: string; amount: number; status: string }>(credentials, 'payments/' + paymentId + '/refund', { amount, speed: 'normal', notes: { reason } })
}

export async function findCapturedPayment(credentials: RazorpayCredentials, orderId: string) {
  const payments = await request<{ items: RazorpayPayment[] }>(credentials, 'orders/' + orderId + '/payments')
  return payments.items.find(payment => payment.status === 'captured')
}

/** Money received for this order and amount: captured, or authorized and captured by us now. Asked from Razorpay with our key. */
export async function paidOrder(credentials: RazorpayCredentials, orderId: string, amount: number, paymentId?: string) {
  const right = (p: RazorpayPayment) => p.order_id === orderId && p.amount === amount && p.currency === 'INR' && !(p.amount_refunded ?? 0)
  const list = paymentId ? [await fetchRazorpayPayment(credentials, paymentId)] : (await request<{ items: RazorpayPayment[] }>(credentials, 'orders/' + orderId + '/payments')).items
  const captured = list.find(p => p.status === 'captured' && right(p))
  if (captured) return captured
  const authorized = list.find(p => p.status === 'authorized' && right(p))
  if (!authorized) return undefined
  try { return await request<RazorpayPayment>(credentials, 'payments/' + authorized.id + '/capture', { amount, currency: 'INR' }) }
  catch { const again = await fetchRazorpayPayment(credentials, authorized.id); return again.status === 'captured' ? again : undefined }
}

export async function verifyRazorpaySignature(secret: string, storedOrderId: string, paymentId: string, signature: string) {
  if (!razorpaySignature.test(signature)) return false
  const input = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', input.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const bytes = new Uint8Array(32)
  for (let index = 0; index < bytes.length; index++) bytes[index] = Number.parseInt(signature.slice(index * 2, index * 2 + 2), 16)
  return crypto.subtle.verify('HMAC', key, bytes, input.encode(storedOrderId + '|' + paymentId))
}
