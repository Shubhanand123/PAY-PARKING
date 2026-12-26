// Reads the QR on the parking slip with the camera, or from a photo.
import { useEffect, useRef, useState } from 'react'
import { tokenIn } from './data'
import { useSite } from './parts'

type Seen = { rawValue: string }[]
type Native = { detect: (s: CanvasImageSource) => Promise<Seen> }
async function reader(): Promise<(s: HTMLVideoElement | ImageBitmap) => Promise<string | undefined>> {
  const D = (window as unknown as { BarcodeDetector?: { new(o: { formats: string[] }): Native; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector
  if (D && (await D.getSupportedFormats().catch(() => [] as string[])).includes('qr_code')) { const d = new D({ formats: ['qr_code'] }); return async s => (await d.detect(s))[0]?.rawValue }
  const { default: jsQR } = await import('jsqr'), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true })!
  return async s => {
    const w = 'videoWidth' in s ? s.videoWidth : s.width, h = 'videoHeight' in s ? s.videoHeight : s.height, k = Math.min(1, ('videoWidth' in s ? 720 : 1400) / Math.max(w, h))
    cv.width = w * k; cv.height = h * k; g.drawImage(s, 0, 0, cv.width, cv.height); const p = g.getImageData(0, 0, cv.width, cv.height); return jsQR(p.data, p.width, p.height)?.data
  }
}
const OTHER = 'This is not a PARKER slip. Scan the QR printed on your parking slip.'

export function Scanner({ found }: { found: (token: string) => void }) {
  const { api } = useSite(), video = useRef<HTMLVideoElement>(null), done = useRef(found), [note, setNote] = useState(''), [live, setLive] = useState(false)
  useEffect(() => { done.current = found })
  useEffect(() => {
    if (api.sample) return
    let gone = false, stream: MediaStream | undefined, timer = 0
    void (async () => {
      try {
        if (!navigator.mediaDevices) throw new Error('camera')
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } })
        const v = video.current; if (gone || !v) return stream.getTracks().forEach(t => t.stop())
        v.srcObject = stream; await v.play(); setLive(true); const read = await reader()
        const look = async () => {
          const text = v.readyState > 1 ? await read(v).catch(() => undefined) : undefined; if (gone) return
          const token = text && tokenIn(text); if (token) return done.current(token)
          if (text) setNote(OTHER); timer = window.setTimeout(look, 160)
        }
        void look()
      } catch { if (!gone) { setLive(false); setNote('The camera did not open. Allow it in your browser, or use a photo of the slip.') } }
    })()
    return () => { gone = true; clearTimeout(timer); stream?.getTracks().forEach(t => t.stop()) }
  }, [api])
  async function photo(f?: File) {
    if (!f) return
    setNote('')
    try { const text = await (await reader())(await createImageBitmap(f)), token = text && tokenIn(text); if (token) found(token); else setNote(text ? OTHER : 'No QR found in this photo. Take it closer and in good light.') } catch { setNote('This photo could not be opened. Try another one.') }
  }
  return <>
    {api.sample ? <button type="button" className="cam try" onClick={() => found(api.sample!.token())}><b>Use the sample slip</b><span>On the real website the camera opens here.</span></button>
      : <div className="cam" data-live={live}><video ref={video} muted playsInline aria-label="Camera" /></div>}
    <label className="b line">Use a photo of the slip<input type="file" accept="image/*" hidden onChange={e => { void photo(e.target.files?.[0]); e.target.value = '' }} /></label>
    {note && <p role="status">{note}</p>}
  </>
}
