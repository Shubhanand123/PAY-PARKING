// Razorpay's own payment window: loading it, and telling the page when it is on screen.
export type Signature = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }
export type CheckoutOptions = {
  key: string
  order_id: string
  amount: number
  currency: 'INR'
  name: string
  description: string
  theme?: { color: string }
  prefill?: { contact?: string; email?: string }
  handler: (response: Signature) => void
  modal: { ondismiss: () => void }
  config?: { display: { blocks: Record<string, { name: string; instruments: { method: string; flows?: string[] }[] }>; sequence: string[]; preferences: { show_default_blocks: boolean } } }
}
type CheckoutInstance = { open: () => void; on: (event: 'payment.failed', handler: () => void) => void }
type Checkout = new (options: CheckoutOptions) => CheckoutInstance
type RazorpayWindow = Window & { Razorpay?: Checkout }

let loading: Promise<Checkout> | undefined

export function loadCheckout() {
  const existing = (window as RazorpayWindow).Razorpay
  if (existing) return Promise.resolve(existing)
  if (!loading) {
    loading = new Promise<Checkout>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://checkout.razorpay.com/v1/checkout.js'
      script.async = true
      const failed = () => {
        script.remove()
        reject(new Error('Razorpay Checkout could not load. Check the connection and try again.'))
      }
      const timeout = window.setTimeout(failed, 10_000)
      script.onload = () => {
        clearTimeout(timeout)
        const checkout = (window as RazorpayWindow).Razorpay
        if (checkout) resolve(checkout)
        else failed()
      }
      script.onerror = () => { clearTimeout(timeout); failed() }
      document.head.append(script)
    }).catch(error => { loading = undefined; throw error })
  }
  return loading
}

/** The customer website shows the bill in a modal dialog. A modal dialog covers everything else on the page and blocks
 *  its clicks, Razorpay's window included, so the website closes its dialog while Razorpay's window is open. */
export const payWindow = (open: boolean) => { window.dispatchEvent(new CustomEvent('pay-window', { detail: open })) }

/** Opens Razorpay for one order. Gives the payment id, or null when the customer closed the window. */
export async function payOrder(o: { id: string; amount: number; key: string; name: string; description: string; email?: string }) {
  const Checkout = await loadCheckout()
  try {
    return await new Promise<string | null>(done => {
      const w = new Checkout({ key: o.key, order_id: o.id, amount: o.amount, currency: 'INR', name: o.name, description: o.description, theme: { color: '#16245c' }, ...(o.email ? { prefill: { email: o.email } } : {}),
        handler: r => done(r.razorpay_payment_id), modal: { ondismiss: () => done(null) } })
      w.on('payment.failed', () => {}) // Razorpay shows the reason and lets them try again
      payWindow(true); w.open()
    })
  } finally { payWindow(false); document.body.style.overflow = ''; document.documentElement.style.overflow = '' }
}
