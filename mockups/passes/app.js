const L = [
  ['bay', 'Your own bay', 'Your vehicle stands in its own PARKER bay with its number painted in front. It matches the parking floor page, and the picture changes with the vehicle: car, bike, auto or bus.', 'The one now used in the website demo', '#dce7fd', '#10205a', '46%'],
  ['tag', 'Mirror tag', 'The last day is the biggest thing on it, so you see at once till when it is good. Each month can have its own colour.', 'Shown on the phone like a mirror tag', '#ffd9b8', '#10205a', '40%'],
  ['card', 'PARKER card', 'A metal-look card. The QR is on the back, so the front stays clean.', 'Shown on the phone like a wallet card', '#e9edf5', '#10205a', '50%'],
  ['tyre', 'Tyre key tag', 'The PARKER tyre with your number inside it. The same tyre as in the logo.', 'Good for bikes and scooters', '#f97316', '#0b1640', '48%'],
  ['plate', 'Number plate', 'Your number in raised letters, like a small plate. The strip below says till when it is good.', 'Good for a one-year pass', '#1b46b8', '#fff', '100%'],
  ['gate', 'Your own gate', 'A small PARKER gate with your number hanging from the arm. In the phone the arm can lift when the pass is checked at the real gate, and stay down when the pass is over.', 'New design', '#ffe3cc', '#10205a', '64%'],
  ['meter', 'Days left counter', 'The days left are the biggest thing on it. The numbers roll down by one each day, so nobody has to work out the last date.', 'New design', '#10205a', '#fff', '58%'],
  ['sign', 'Parking sign', 'The blue P sign everyone knows from the road, with your number on the board under it.', 'New design', '#d9e0ec', '#10205a', '42%'],
]
const N_FRAMES = 24, page = document.getElementById('page')
page.innerHTML = L.map(([k, t, p, use, bg, fg, w], i) => `<section id="p${i + 1}" style="--bg:${bg};--fg:${fg};--w:${w}"><div class="turn" data-k="${k}"><canvas width="560" height="560" role="img" aria-label="3D model of the ${t} pass"></canvas><button>Turn it around</button></div>
  <div class="txt"><h2>${i + 1}. ${t}</h2><p>${p}</p><ul class="tick"><li>${use}</li></ul><div class="flat${k === 'plate' ? ' col' : ''}">${k === 'tyre' ? `<div class="tyrer">${face(k)}</div>` : face(k)}${FACES[k][2] && k !== 'plate' ? (k === 'tyre' ? `<div class="tyrer">${face(k, 1)}</div>` : face(k, 1)) : ''}</div></div></section>`).join('')
document.getElementById('pick').innerHTML = L.map((l, i) => `<a href="#p${i + 1}" aria-label="Pass ${i + 1}: ${l[1]}">${i + 1}</a>`).join('')

// 3D: 24 pictures of the real model, all round. Drag, press the button, or use the arrow keys.
const still = matchMedia('(prefers-reduced-motion:reduce)').matches
document.querySelectorAll('.turn').forEach(el => {
  const k = el.dataset.k, cv = el.querySelector('canvas'), g = cv.getContext('2d'), first = new Image(), sheet = new Image(); let a = 1, raf = 0, near = false
  const draw = () => { const i = ((Math.round(a) % N_FRAMES) + N_FRAMES) % N_FRAMES, ok = sheet.complete && sheet.naturalWidth; if (!ok && !(first.complete && first.naturalWidth)) return; g.clearRect(0, 0, 560, 560); ok ? g.drawImage(sheet, i % 6 * 560, Math.floor(i / 6) * 560, 560, 560, 0, 0, 560, 560) : g.drawImage(first, 0, 0) }
  first.onload = sheet.onload = draw; first.src = `img/${k}_first.webp`
  const all = () => { if (!sheet.src) sheet.src = `img/${k}.webp` }
  const spin = (by, ms) => { cancelAnimationFrame(raf); if (still) { a += by; return draw() } const s = a, t0 = performance.now(), f = t => { const p = Math.min(1, (t - t0) / ms); a = s + by * (p < .5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2); draw(); if (p < 1) raf = requestAnimationFrame(f) }; raf = requestAnimationFrame(f) }
  new IntersectionObserver(e => { if (e[0].isIntersecting && !near) { near = true; all() } }, { rootMargin: '300px' }).observe(el)
  let x = null
  el.addEventListener('pointerdown', e => { if (e.target.tagName === 'BUTTON') return; cancelAnimationFrame(raf); x = [e.clientX, a]; el.setPointerCapture(e.pointerId) })
  el.addEventListener('pointermove', e => { if (x) { a = x[1] + (e.clientX - x[0]) / el.clientWidth * N_FRAMES; draw() } })
  for (const n of ['pointerup', 'pointercancel']) el.addEventListener(n, () => { x = null })
  el.querySelector('button').addEventListener('click', () => { all(); spin(N_FRAMES / 2, 1100) })
  el.querySelector('button').addEventListener('keydown', e => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { all(); a += d; draw() } })
})
const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) document.querySelectorAll('#pick a').forEach(a => a.getAttribute('href') === '#' + e.target.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')) }), { rootMargin: '-45% 0px -50% 0px' })
document.querySelectorAll('section').forEach(s => io.observe(s))
