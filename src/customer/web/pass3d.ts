// The pass in 3D, built from the customer's own number and dates. Front faces the viewer (+z), y is up.
// One WebGL renderer is shared: every picture is drawn there and copied to the canvas that asked for it.
import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import QRCode from 'qrcode'
import type { Design, PassLook } from './pass-types'
import logoUrl from './img/logo.png'

const NAVY = '#10205a', BLUE = '#1b46b8', FLOOR = '#1b4ac2', ORANGE = '#f97316', DEEP = '#0b1640', WHITE = '#f6f8fc'
type G = CanvasRenderingContext2D
type Kit = { d: PassLook; till: string; day: string; mon: string; year: string; logo: HTMLImageElement; qr: HTMLCanvasElement; size: number }

const picture = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture')); i.src = src })
let base: Promise<HTMLImageElement> | undefined
async function kit(d: PassLook, size: number): Promise<Kit> {
  base ??= Promise.all([picture(logoUrl), document.fonts.load('700 40px Road'), document.fonts.load('700 40px Jakarta')]).then(r => r[0])
  const logo = await base, qr = document.createElement('canvas'), p = (o: Intl.DateTimeFormatOptions) => new Date(d.till).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', ...o })
  await QRCode.toCanvas(qr, d.no, { margin: 1, width: 300, color: { dark: DEEP } })
  const day = p({ day: 'numeric' }), mon = p({ month: 'short' }), year = p({ year: 'numeric' })
  return { d, till: `${day} ${mon} ${year}`, day, mon, year, logo, qr, size }
}

// ---------- drawing the faces ----------
/** Text that never runs out of its space: smaller for longer numbers. */
function word(g: G, s: string, x: number, y: number, px: number, max: number, color: string, align: CanvasTextAlign = 'left', font = 'Road') {
  g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle'; g.font = `700 ${px}px ${font}, Jakarta, sans-serif`
  const w = g.measureText(s).width; if (w > max) g.font = `700 ${px * max / w}px ${font}, Jakarta, sans-serif`
  g.fillText(s, x, y)
}
const small = (g: G, s: string, x: number, y: number, px: number, max: number, color: string, align: CanvasTextAlign = 'left') => word(g, s, x, y, px, max, color, align, 'Jakarta')
function logo(g: G, k: Kit, x: number, y: number, w: number, color: string) {
  const c = document.createElement('canvas'), h = w * k.logo.naturalHeight / k.logo.naturalWidth; c.width = Math.ceil(w); c.height = Math.ceil(h)
  const q = c.getContext('2d')!; q.drawImage(k.logo, 0, 0, c.width, c.height); q.globalCompositeOperation = 'source-in'; q.fillStyle = color; q.fillRect(0, 0, c.width, c.height); g.drawImage(c, x, y)
}
/** w and h are the drawing units; the picture itself has `size` pixels on its long side. */
function skinOf(k: Kit, w: number, h: number, draw: (g: G) => void) {
  const c = document.createElement('canvas'), s = k.size / Math.max(w, h); c.width = Math.round(w * s); c.height = Math.round(h * s)
  const g = c.getContext('2d')!; g.scale(s, s); draw(g)
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t
}
const fill = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h) }

// ---------- building ----------
const mat = (color: string, roughness = .42, metalness = 0, coat = .6) => new T.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: coat, clearcoatRoughness: .18 })
const print = (map: T.Texture, roughness = .42, metalness = 0) => new T.MeshPhysicalMaterial({ map, roughness, metalness, clearcoat: .5, clearcoatRoughness: .2 })
const steel = () => mat('#c5cbd6', .25, 1, 0)
function rr(w: number, h: number, r: number) {
  const s = new T.Shape(), x = w / 2, y = h / 2
  s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2)
  s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5); return s
}
const mesh = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
function slab(s: T.Shape, depth: number, m: T.Material, bevel = .02) {
  const g = new T.ExtrudeGeometry(s, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: 20 })
  g.translate(0, 0, -depth / 2 + bevel); return mesh(g, m)
}
const box = (x: number, y: number, z: number, w: number, h: number, d: number, m: T.Material, bevel = .02) => { const o = slab(rr(w, h, Math.min(w, h, d) * .2), d, m, Math.min(bevel, d * .3, w * .2, h * .2)); o.position.set(x, y, z); return o }
const rod = (x: number, y: number, z: number, r: number, len: number, m: T.Material) => mesh(new T.CylinderGeometry(r, r, len, 40), m, x, y, z)
/** A printed face lying on the shape. `back` is read from behind. */
function face(s: T.Shape, w: number, h: number, z: number, m: T.Material, back = false) {
  const g = new T.ShapeGeometry(s, 24), p = g.attributes.position, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5)
  const o = mesh(g, m, 0, 0, z); o.castShadow = false
  if (back) { g.scale(-1, 1, 1); const ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 2)); ix.setX(i + 2, a) } o.rotation.y = Math.PI; for (let i = 0; i < p.count; i++) uv.setX(i, p.getX(i) / w + .5) }
  return o
}
/** Words standing on a surface, as a see-through print. */
function label(k: Kit, w: number, h: number, draw: (g: G) => void) {
  const o = mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: skinOf(k, w * 100, h * 100, draw), transparent: true, roughness: .5, polygonOffset: true, polygonOffsetFactor: -2 })); o.castShadow = false; return o
}

// Vehicles for "Your own bay": our own models, packed by mockups/render/pack.py.
const files = { ...import.meta.glob<string>('./models/*', { query: '?url', import: 'default' }) }
const ride: Record<string, Promise<T.Mesh | undefined>> = {}
async function bytes(url: string) {
  if (!url.startsWith('data:')) return (await fetch(url)).arrayBuffer()
  return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), c => c.charCodeAt(0)).buffer as ArrayBuffer
}
function vehicle(category: string) {
  const has = (n: string) => `./models/${n}.bin` in files, name = category === 'van' && has('suv') ? 'suv' : has(category) ? category : 'car'
  return ride[name] ??= (async () => {
    const [b, img] = await Promise.all([files[`./models/${name}.bin`]().then(bytes), files[`./models/${name}.webp`]().then(picture)])
    const [nv, ni] = new Uint32Array(b, 0, 2), f = new Float32Array(b, 8, 6), pos = new Uint16Array(b, 32, nv * 4), nor = new Int8Array(b, 32 + nv * 8, nv * 4), uv = new Uint16Array(b, 32 + nv * 12, nv * 2), idx = new Uint16Array(b, 32 + nv * 16, ni)
    const P = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) P[i * 3 + j] = f[j] + pos[i * 4 + j] / 65535 * f[3 + j]
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.InterleavedBufferAttribute(new T.InterleavedBuffer(nor, 4), 3, 0, true)); g.setAttribute('uv', new T.BufferAttribute(uv, 2, true)); g.setIndex(new T.BufferAttribute(idx, 1))
    const t = new T.Texture(img); t.flipY = false; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true
    return mesh(g, new T.MeshPhysicalMaterial({ map: t, roughness: .4, clearcoat: .5, clearcoatRoughness: .15 }))
  })().catch(() => undefined)
}

const plain = (k: Kit) => `${k.d.name} pass`
const MODELS: Record<Design, (k: Kit, root: T.Group) => void | Promise<void>> = {
  async bay(k, root) {
    const w = 3.6, h = 5.2, s = rr(w, h, .3), top = skinOf(k, 360, 520, g => {
      fill(g, FLOOR, 0, 0, 360, 520); g.strokeStyle = WHITE; g.lineWidth = 12; g.beginPath(); g.moveTo(35, 372); g.lineTo(35, 33); g.lineTo(325, 33); g.lineTo(325, 372); g.stroke()
      word(g, k.d.plate, 180, 412, 66, 300, WHITE, 'center'); small(g, plain(k), 30, 478, 20, 130, WHITE); small(g, 'Till ' + k.till, 330, 478, 20, 160, WHITE, 'right')
    })
    const tile = new T.Group(); tile.add(slab(s, .34, mat(BLUE), .05), face(s, w * 1.0, h, .171, print(top))); tile.rotation.x = -Math.PI / 2; root.add(tile)
    const car = (await vehicle(k.d.category))?.clone(); if (!car) return
    const b = new T.Box3().setFromObject(car), z = b.getSize(new T.Vector3()), f = Math.min(3.05 / z.x, 2.35 / z.z), hold = new T.Group(), c = b.getCenter(new T.Vector3())
    car.position.set(-c.x, -b.min.y, -c.z); hold.add(car); hold.scale.setScalar(f); hold.rotation.y = -Math.PI / 2; hold.position.set(0, .172, -.62); root.add(hold)
  },
  tag(k, root) {
    const w = 1.5, h = 3.317, s = rr(w, h, .135), r = .345, hz = h / 2 - .465
    // key-hole: in from the right edge through the slit, round the hole and out again
    const pts = s.getPoints(16).filter(p => !(p.x > w / 2 - .01 && Math.abs(p.y - hz) < .3)), i = pts.findIndex(p => p.x > w / 2 - .01 && p.y > hz), hole: T.Vector2[] = [new T.Vector2(w / 2, hz - .02)]
    for (let a = 16; a <= 352; a += 7) hole.push(new T.Vector2(r * Math.cos(-a * Math.PI / 180), hz + r * Math.sin(-a * Math.PI / 180))); hole.push(new T.Vector2(w / 2, hz + .16))
    const key = new T.Shape([...pts.slice(0, i), ...hole, ...pts.slice(i)])
    const front = skinOf(k, 520, 1150, g => {
      fill(g, ORANGE, 0, 0, 520, 1150); fill(g, WHITE, 0, 0, 520, 460); logo(g, k, 114, 296, 292, BLUE); small(g, plain(k) + ', last day', 47, 512, 41, 430, DEEP)
      word(g, k.day, 40, 722, 350, 440, DEEP); word(g, k.mon, 47, 922, 130, 200, DEEP); word(g, k.year, 473, 922, 130, 220, DEEP, 'right'); fill(g, DEEP, 0, 989, 520, 161); word(g, k.d.plate, 260, 1072, 92, 430, WHITE, 'center')
    })
    const back = skinOf(k, 520, 1150, g => { fill(g, BLUE, 0, 0, 520, 1150); logo(g, k, 114, 296, 292, WHITE); g.drawImage(k.qr, 94, 520, 332, 332); small(g, k.d.no, 260, 940, 38, 430, WHITE, 'center'); word(g, k.d.plate, 260, 1030, 80, 430, WHITE, 'center') })
    root.add(slab(key, .05, mat(ORANGE), .012), face(key, w, h, .0255, print(front)), face(new T.Shape(key.getPoints().map(p => new T.Vector2(p.x, p.y))), w, h, -.0255, print(back), true))
  },
  card(k, root) {
    const w = 3.37, h = 2.12, s = rr(w, h, .15), front = skinOf(k, 1000, 630, g => {
      const a = g.createLinearGradient(100, 0, 900, 630); a.addColorStop(0, '#0c1c58'); a.addColorStop(.45, NAVY); a.addColorStop(1, BLUE); g.fillStyle = a; g.fillRect(0, 0, 1000, 630)
      g.globalAlpha = .28; logo(g, k, -70, -290, 2000, '#3f74e8'); g.globalAlpha = 1; logo(g, k, 60, 57, 290, WHITE); word(g, k.d.plate, 60, 440, 132, 860, WHITE); small(g, plain(k), 60, 555, 39, 400, WHITE); small(g, 'Till ' + k.till, 940, 555, 39, 400, WHITE, 'right')
    })
    const back = skinOf(k, 1000, 630, g => { fill(g, '#0d1a4e', 0, 0, 1000, 630); logo(g, k, 60, 76, 290, WHITE); g.drawImage(k.qr, 630, 157, 310, 310); small(g, k.d.no, 60, 440, 36, 520, WHITE); small(g, `For ${k.d.plate} only.`, 60, 494, 36, 520, WHITE); small(g, 'The number is the pass.', 60, 548, 36, 520, WHITE) })
    root.add(slab(s, .05, mat('#8fb0f2', .2, 1), .012), face(s, w, h, .0255, print(front, .32, .35)), face(s, w, h, -.0255, print(back, .34, .3), true))
  },
  tyre(k, root) {
    const rub = mat('#1b1d22', .72, 0, .12), al = steel(), prof = [[.77, -.15], [.8, -.17], [.96, -.2], [1.07, -.16], [1.1, -.1], [1.1, .1], [1.07, .16], [.96, .2], [.8, .17], [.77, .15], [.77, -.15]].map(([x, y]) => new T.Vector2(x, y))
    const body = mesh(new T.LatheGeometry(prof, 96), rub); body.rotation.x = Math.PI / 2; root.add(body)
    const lug = slab(rr(.13, .12, .025), .18, rub, .015).geometry, n = 36, lugs = new T.InstancedMesh(lug, rub, n * 2), o = new T.Object3D(); lugs.castShadow = true
    for (let i = 0; i < n * 2; i++) { const a = (Math.floor(i / 2) + (i % 2) * .5) / n * Math.PI * 2; o.position.set(1.115 * Math.cos(a), 1.115 * Math.sin(a), i % 2 ? .1 : -.1); o.rotation.set(0, 0, a); o.updateMatrix(); lugs.setMatrixAt(i, o.matrix) } root.add(lugs)
    for (const z of [-.165, .165]) root.add(mesh(new T.TorusGeometry(.785, .022, 14, 96), al, 0, 0, z))
    const s = new T.Shape(); s.absarc(0, 0, .775, 0, Math.PI * 2); const w = 1.55
    const front = skinOf(k, 1000, 1000, g => {
      fill(g, WHITE, 0, 0, 1000, 1000); fill(g, BLUE, 0, 0, 1000, 300); logo(g, k, 290, 62, 420, WHITE); word(g, k.d.plate, 500, 428, 164, 850, DEEP, 'center')
      g.drawImage(k.qr, 200, 550, 290, 290); small(g, k.d.name, 520, 588, 66, 330, DEEP); small(g, 'pass, till', 520, 667, 66, 330, DEEP); small(g, `${k.day} ${k.mon}`, 520, 746, 66, 300, DEEP); small(g, k.year, 520, 825, 66, 240, DEEP)
    })
    const back = skinOf(k, 1000, 1000, g => { fill(g, BLUE, 0, 0, 1000, 1000); logo(g, k, 110, 200, 780, WHITE); word(g, k.d.plate, 500, 690, 120, 760, WHITE, 'center'); small(g, k.d.no, 500, 800, 52, 600, WHITE, 'center') })
    root.add(slab(s, .3, mat(BLUE), .01), face(s, w, w, .151, print(front, .36)), face(s, w, w, -.151, print(back, .36), true))
    root.add(box(0, 1.2, 0, .26, .24, .14, rub, .03)); const ring = mesh(new T.TorusGeometry(.27, .03, 18, 64), al, 0, 1.52, 0); ring.rotation.y = .35; root.add(ring)
  },
  plate(k, root) {
    const w = 4, h = 1.2, s = rr(w, h, .12), al = steel(), front = skinOf(k, 1000, 300, g => {
      fill(g, '#fbfbf8', 0, 0, 1000, 300); g.save(); g.beginPath(); g.roundRect(16, 16, 968, 268, 20); g.clip(); fill(g, ORANGE, 0, 230, 1000, 70); g.restore(); g.strokeStyle = BLUE; g.lineWidth = 8; g.beginPath(); g.roundRect(16, 16, 968, 268, 20); g.stroke()
      logo(g, k, 44, 76, 190, BLUE); word(g, k.d.plate, 612, 128, 142, 690, BLUE, 'center'); small(g, plain(k), 40, 258, 31, 260, DEEP); small(g, k.d.no, 500, 258, 31, 300, DEEP, 'center'); small(g, 'Till ' + k.till, 960, 258, 31, 270, DEEP, 'right')
    })
    const back = skinOf(k, 1000, 300, g => { fill(g, '#c3cad6', 0, 0, 1000, 300); g.drawImage(k.qr, 60, 50, 200, 200); small(g, `${plain(k)}, ${k.d.no}`, 310, 92, 40, 640, DEEP); small(g, 'PARKER is an undertaking of', 310, 150, 40, 640, DEEP); small(g, 'Saroj Kumar Chowdhary', 310, 208, 40, 640, DEEP) })
    root.add(slab(s, .07, al, .02), face(s, w, h, .0355, print(front, .32)), face(s, w, h, -.0355, print(back, .4, .5), true))
    for (const x of [-1.86, 1.86]) { const c = rod(x, .34, .04, .045, .03, al); c.rotation.x = Math.PI / 2; root.add(c) }
  },
  gate(k, root) {
    const navy = mat(NAVY), blue = mat(BLUE, .32), wh = mat(WHITE), org = mat(ORANGE), dk = mat('#14161c', .55, 0, .2), al = steel(), cx = -1.25
    const foot = slab(rr(3.9, 1.35, .15), .14, navy, .04); foot.rotation.x = -Math.PI / 2; foot.position.y = .07; root.add(foot)
    root.add(box(cx, .86, 0, .52, 1.46, .52, blue, .05), box(cx, 1.62, 0, .4, .07, .4, dk), rod(cx, 1.72, 0, .1, .13, new T.MeshStandardMaterial({ color: '#ffb21a', emissive: '#ff9500', emissiveIntensity: .8 })))
    for (const b of [0, 1]) { const p = label(k, .5, .62, g => word(g, 'P', 25, 32, 58, 46, WHITE, 'center')); p.position.set(cx, .98, b ? -.262 : .262); p.rotation.y = b * Math.PI; root.add(p) }
    for (const z of [-.33, .33]) { const c = rod(cx, 1.36, z * .86, .14, .1, dk); c.rotation.x = Math.PI / 2; root.add(c) }
    const n = 9, seg = 2.95 / n; for (let i = 0; i < n; i++) root.add(mesh(new T.BoxGeometry(seg, .17, .07), i % 2 ? wh : org, cx + .12 + seg * (i + .5), 1.36, .33))
    for (const x of [-.35, 1.25]) root.add(box(x, 1.16, .33, .045, .28, .03, al, .005)); root.add(box(1.62, .4, .33, .07, .56, .07, al, .01))
    const s = rr(2.36, .66, .09), board = new T.Group(); board.position.set(.45, .74, .33)
    const front = skinOf(k, 236, 66, g => { fill(g, WHITE, 0, 0, 236, 66); word(g, k.d.plate, 118, 28, 44, 210, NAVY, 'center'); small(g, `${plain(k)}, till ${k.till}`, 118, 55, 10.500, 210, NAVY, 'center') })
    board.add(slab(s, .07, wh, .018), face(s, 2.36, .66, .0355, print(front)), face(s, 2.36, .66, -.0355, print(front), true)); root.add(board)
  },
  meter(k, root) {
    const w = 3.3, h = 2.5, navy = mat(NAVY), dk = mat('#14161c', .55, 0, .2), s = rr(w - .34, h - .34, .24)
    root.add(slab(rr(w, h, .38), .95, navy, .09))
    const front = skinOf(k, 296, 216, g => { fill(g, BLUE, 0, 0, 296, 216); small(g, k.d.daysLeft === 1 ? 'day left' : 'days left', 148, 157, 21, 240, WHITE, 'center'); word(g, k.d.plate, 148, 189, 31, 250, WHITE, 'center') })
    const back = skinOf(k, 296, 216, g => { fill(g, BLUE, 0, 0, 296, 216); word(g, k.d.plate, 148, 78, 40, 260, WHITE, 'center'); small(g, plain(k), 148, 118, 18, 250, WHITE, 'center'); small(g, 'Till ' + k.till, 148, 148, 18, 250, WHITE, 'center') })
    root.add(face(s, w - .34, h - .34, .4755, print(front)), face(s, w - .34, h - .34, -.4755, print(back), true))
    // the drums: the number of days, with the next and last ones just out of sight
    const n = String(Math.max(0, k.d.daysLeft)).padStart(2, '0').split('').map(Number), W = 1.92 / n.length, R = .54, H = 2 * Math.PI * R; root.add(box(0, .27, .49, 2.1, 1.16, .08, dk))
    n.forEach((d, i) => {
      const m = print(skinOf(k, H * 100, W * 100, g => { fill(g, WHITE, 0, 0, H * 100, W * 100); for (const j of [-1, 0, 1]) { g.save(); g.translate(H * 50 + j * H * 100 * 62 / 360, W * 50); g.rotate(Math.PI / 2); word(g, String((d - j + 10) % 10), 0, 2, 66, W * 80, NAVY, 'center'); g.restore() } }), .5)
      const c = new T.Mesh(new T.CylinderGeometry(R, R, W - .06, 64, 1, true, Math.PI), m); c.castShadow = c.receiveShadow = true; c.rotation.z = Math.PI / 2; c.position.set(-.96 + W * (i + .5), .27, .2); root.add(c)
    })
    for (const y of [.77, -.23]) root.add(box(0, y, .6, 2.1, .16, .3, dk)); for (const x of [-1, 1]) root.add(box(x, .27, .6, .12, 1.12, .3, dk))
  },
  sign(k, root) {
    const al = steel(), wh = mat(WHITE), a = rr(1.5, 1.5, .16), b = rr(2.3, .92, .1)
    const p = skinOf(k, 150, 150, g => { fill(g, BLUE, 0, 0, 150, 150); g.strokeStyle = WHITE; g.lineWidth = 4; g.beginPath(); g.roundRect(8, 8, 134, 134, 11); g.stroke(); word(g, 'P', 75, 80, 118, 120, WHITE, 'center') })
    const n = skinOf(k, 230, 92, g => { fill(g, WHITE, 0, 0, 230, 92); g.strokeStyle = BLUE; g.lineWidth = 3; g.beginPath(); g.roundRect(6, 6, 218, 80, 7); g.stroke(); word(g, k.d.plate, 115, 39, 42, 196, NAVY, 'center'); small(g, `${plain(k)}, till ${k.till}`, 115, 69, 13, 196, NAVY, 'center') })
    for (const [s, w, h, y, t] of [[a, 1.5, 1.5, 2.85, p], [b, 2.3, .92, 1.58, n]] as const) { const q = new T.Group(); q.position.y = y; q.add(slab(s, .16, y > 2 ? mat(BLUE) : wh, .02), face(s, w, h, .0805, print(t)), face(s, w, h, -.0805, print(t), true)); root.add(q) }
    root.add(rod(0, .62, 0, .045, 1.1, al), rod(0, .05, 0, .55, .1, mat(NAVY)))
  },
}

// ---------- showing ----------
let stage: { r: T.WebGLRenderer; scene: T.Scene; cam: T.PerspectiveCamera; floor: T.Mesh } | undefined
function theStage() {
  if (stage) return stage
  const r = new T.WebGLRenderer({ alpha: true, antialias: true }); r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.toneMapping = T.NeutralToneMapping; r.setPixelRatio(1)
  const scene = new T.Scene(), room = new T.PMREMGenerator(r); scene.environment = room.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .62; room.dispose()
  const sun = new T.DirectionalLight('#fff', 1.7); sun.position.set(-4, 7, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.radius = 7; sun.shadow.bias = -.0006; sun.shadow.normalBias = .02
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 22 }); scene.add(sun)
  const floor = new T.Mesh(new T.PlaneGeometry(40, 40), new T.ShadowMaterial({ color: '#10205a', opacity: .2 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor)
  return stage = { r, scene, cam: new T.PerspectiveCamera(17, 1, .1, 200), floor }
}
export type Model = { group: T.Group; low: number; reach: number; free: () => void }
export async function build(design: Design, d: PassLook, size = 1024): Promise<Model> {
  const group = new T.Group(), inner = new T.Group(); await MODELS[design](await kit(d, size), inner)
  const b = new T.Box3().setFromObject(inner), c = b.getCenter(new T.Vector3()), z = b.getSize(new T.Vector3()); inner.position.sub(c); group.add(inner)
  return { group, low: -z.y / 2, reach: Math.max(z.y * .56, Math.hypot(z.x, z.z) * .53),
    free: () => inner.traverse(o => { if (o instanceof T.Mesh && o.geometry.attributes.uv?.normalized !== true) { o.geometry.dispose(); for (const m of [o.material].flat() as T.MeshPhysicalMaterial[]) { m.map?.dispose(); m.dispose() } } }) }
}
/** turn and tilt in radians. tilt 0 looks straight at it, more looks from above. */
export function paint(m: Model, cv: HTMLCanvasElement, turn: number, tilt: number) {
  const { r, scene, cam, floor } = theStage(), g = cv.getContext('2d')!; if (!cv.width || !cv.height) return
  const s = r.getSize(new T.Vector2()); if (s.x !== cv.width || s.y !== cv.height) r.setSize(cv.width, cv.height, false)
  cam.aspect = cv.width / cv.height; const far = m.reach / Math.tan(cam.fov * Math.PI / 360) / Math.min(1, cam.aspect); cam.position.set(0, Math.sin(tilt) * far, Math.cos(tilt) * far); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix()
  m.group.rotation.y = turn; floor.position.y = m.low - .01; scene.add(m.group); r.render(scene, cam); scene.remove(m.group)
  g.clearRect(0, 0, cv.width, cv.height); g.drawImage(r.domElement, 0, 0)
}
export const REST = (d: Design) => ({ turn: d === 'bay' ? .42 : .3, tilt: d === 'bay' ? .72 : d === 'gate' || d === 'sign' ? .24 : .2 })
