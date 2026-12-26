// The online pass. Turn it with a finger or the mouse to see its front and back; "Change design" picks another look.
import { useEffect, useMemo, useRef, useState } from 'react'
import { DESIGNS, type Design, type PassLook } from './pass-types'
import { day, img, useMedia } from './parts'

const load = () => import('./pass3d')
const useLook = (l: PassLook) => { const key = JSON.stringify(l); return useMemo(() => JSON.parse(key) as PassLook, [key]) }
const fit = (cv: HTMLCanvasElement) => { const d = Math.min(2, devicePixelRatio || 1), w = Math.round(cv.clientWidth * d), h = Math.round(cv.clientHeight * d); if (cv.width !== w) cv.width = w; if (cv.height !== h) cv.height = h }

/** Shown when the device cannot draw 3D. */
const Flat = ({ l }: { l: PassLook }) => <span className="pc"><i className="ln"><img src={img(`v_${l.category}.webp`) ?? img('v_car.webp')} alt="" /></i><b>{l.plate}</b><span><span>{l.name} pass</span><span>Till {day(l.till)}</span></span></span>

/** A still picture of one design. */
export function PassPic({ design, of }: { design: Design; of: PassLook }) {
  const ref = useRef<HTMLCanvasElement>(null), l = useLook(of), [bad, setBad] = useState(false)
  useEffect(() => {
    let gone = false
    void load().then(async m => { const model = await m.build(design, l, 512); const cv = ref.current; if (!gone && cv) { fit(cv); const r = m.REST(design); m.paint(model, cv, r.turn, r.tilt) } model.free() }).catch(() => { if (!gone) setBad(true) })
    return () => { gone = true }
  }, [design, l])
  return bad ? <Flat l={l} /> : <canvas ref={ref} className="ppic" aria-hidden="true" />
}

export function PassStage({ design, of }: { design: Design; of: PassLook }) {
  const ref = useRef<HTMLCanvasElement>(null), l = useLook(of), [bad, setBad] = useState(false), [ready, setReady] = useState(false), [touched, setTouched] = useState(false)
  const still = useMedia('(prefers-reduced-motion:reduce)')
  useEffect(() => {
    const cv = ref.current; if (!cv) return
    let gone = false, off = () => {}
    setReady(false)
    void load().then(async m => {
      const model = await m.build(design, l, 1400); if (gone) return model.free()
      const rest = m.REST(design); let { turn, tilt } = rest, spin = 0, held: { id: number; x: number; y: number; t: number } | undefined, frame = 0, hint = still ? 0 : performance.now()
      const draw = () => { fit(cv); m.paint(model, cv, turn, tilt) }
      const tick = (t: number) => {
        frame = 0
        if (hint) { const p = (t - hint) / 1900; if (p < 1) turn = rest.turn + Math.sin(p * Math.PI * 2) * .5 * (1 - p); else { hint = 0; turn = rest.turn } } // a small sway once: it can be turned
        else if (!held) { turn += spin; spin *= .95; if (Math.abs(spin) < .0004) spin = 0 }
        draw(); if (hint || spin || held) next()
      }
      const next = () => { frame ||= requestAnimationFrame(tick) }
      const clamp = (v: number) => Math.max(-.55, Math.min(design === 'bay' ? 1.3 : .75, v))
      const down = (e: PointerEvent) => { if (held || e.button) return; cv.setPointerCapture(e.pointerId); held = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }; hint = spin = 0; setTouched(true); next() }
      const move = (e: PointerEvent) => { if (!held || e.pointerId !== held.id) return; const k = Math.PI * 1.15 / cv.clientWidth, d = (e.clientX - held.x) * k; turn += d; tilt = clamp(tilt + (e.clientY - held.y) * k * .6); spin = still ? 0 : Math.max(-.2, Math.min(.2, d * 16 / Math.max(8, e.timeStamp - held.t))); held = { id: held.id, x: e.clientX, y: e.clientY, t: e.timeStamp } }
      const up = (e: PointerEvent) => { if (held?.id !== e.pointerId) return; if (e.timeStamp - held.t > 90) spin = 0; held = undefined; next() }
      const key = (e: KeyboardEvent) => { const s = { ArrowLeft: [-.26, 0], ArrowRight: [.26, 0], ArrowUp: [0, -.12], ArrowDown: [0, .12] }[e.key]; if (!s) return; e.preventDefault(); hint = spin = 0; turn += s[0]; tilt = clamp(tilt + s[1]); setTouched(true); next() }
      const size = new ResizeObserver(next); size.observe(cv)
      cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('keydown', key)
      off = () => { cancelAnimationFrame(frame); size.disconnect(); cv.removeEventListener('pointerdown', down); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); cv.removeEventListener('keydown', key); model.free() }
      draw(); setReady(true); next()
    }).catch(() => { if (!gone) setBad(true) })
    return () => { gone = true; off() }
  }, [design, l, still])
  if (bad) return <Flat l={l} />
  return <div className="stage"><canvas ref={ref} tabIndex={0} role="img" aria-label={`${l.name} pass for ${l.plate}, till ${day(l.till)}. Drag, or use the arrow keys, to turn it.`} />{!ready ? <p>Opening your pass</p> : !touched && <p>Drag to turn</p>}</div>
}

/** All eight designs with the customer's own number on each. */
export const DesignPicker = ({ of, now, pick }: { of: PassLook; now: Design; pick: (d: Design) => void }) =>
  <div className="designs" role="group" aria-label="Pass design">{DESIGNS.map(([d, name]) => <button key={d} type="button" aria-pressed={d === now} onClick={() => pick(d)}><PassPic design={d} of={of} /><span>{name}</span></button>)}</div>
