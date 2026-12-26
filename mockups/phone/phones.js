// Four phone layouts of the parking floor page. Data, forms and dialogs come from app.js
cur = 1
const wide = () => innerWidth >= 1000
const up = (t, m) => `<span class="up" style="--l:${VEH[t][1]};--m:${m}px">${ride(t)}</span>`
const cell = (a, t, x = '') => `<button data-do="${a}" ${x}>${t}</button>`
const hdr = () => `<header class="hd">${logo}${loginBtn()}</header>`
const car0 = () => S.cars.find(c => c.v), here = () => S.receipts.length && car0()
const cond = d => d === 4 ? s => s.replace(/v_car/g, 'v_van') : s => s

// what the customer has, one entry per bay
const own = () => {
  const c = here() && car0(), b = S.bookings, q = S.complaints.find(c => c.mine)
  return [
    c ? { on: 1, h: 'Parked now', s: rs(50), p: `<b>${pretty(c.p)}</b><br>2 h 20 min, since 5:40 pm`, t: c.t, a: btn('scan', 'See the bill') } : { on: 1, h: 'Parked now', p: 'No car of yours is inside. Scan the slip when you come in.', a: btn('scan', 'Scan slip', 'main', 'qr') },
    ...(b.length ? b.map((x, i) => ({ h: 'Booking', s: x.time, p: `<b>${x.day}</b><br>${pretty(x.car)}<br>${x.hrs} hours, ${x.amt ? rs(x.amt) + ' paid' : 'covered by pass'}`, t: S.cars.find(c => c.p === x.car)?.t, a: `<button class="u" data-cancel="${i}">Cancel</button>` })) : [{ h: 'Booking', p: 'Nothing booked.', a: '<button class="u" data-do="book">Book a space</button>' }]),
    ...(S.passes.length ? S.passes.map((x, i) => ({ h: 'Pass', s: `${left(x.till)} days`, p: `<b>${pretty(x.car)}</b><br>${x.name} pass<br>Till ${x.till}`, t: S.cars.find(c => c.p === x.car)?.t, a: `<button class="u" data-pass="${i}">Show pass</button>` })) : [{ h: 'Pass', p: 'No pass yet.', a: '<button class="u" data-do="pass">Get a pass</button>' }]),
    q ? { h: 'Complaint', s: STEP[q.step], p: `<b>${q.no}</b><br>${q.type}`, a: '<button class="u" data-do="mycomp">See every step</button>' } : { h: 'Complaint', p: 'Nothing open.', a: '<button class="u" data-do="complain">Make a complaint</button>' },
  ]
}
const bays = (l, all) => `${all ? '' : `<div class="now">${nowIn(l[0])}</div>`}<div class="strip" data-keep="own">${(all ? l : l.slice(1)).map(o => `<div class="slot${o.on ? ' on' : ''}"><h2>${o.h}</h2>${o.on && o.t ? ride(o.t) : ''}${o.s ? `<strong>${o.s}</strong>` : ''}<p>${o.p}</p>${o.a}</div>`).join('')}</div>`
const nowIn = o => `<h2>${o.h}</h2>${o.s ? `<strong>${o.s}</strong>${ride(o.t)}` : ''}<p>${o.p}</p>${o.a}`
const cars = () => `<section class="veh4"><h2>Your vehicles</h2><div class="strip" data-keep="cars">${S.cars.map(c => `<div class="slot car">${up(c.t, 26)}<b>${pretty(c.p)}</b><p>${c.t}${hasPass(c.p) ? ', has a pass' : ''}</p>${c.v ? '' : '<button class="u" data-do="scanadd">Old receipts</button>'}${hasPass(c.p) || S.bookings.some(b => b.car === c.p) ? '' : `<button class="u" data-rm="${c.p}">Remove</button>`}</div>`).join('')}<button class="slot add" data-do="add">${S.cars.length ? 'Add another' : 'Add your car'}</button></div></section>
  ${S.receipts.length ? `<section class="rec"><h2>Saved receipts</h2><dl>${S.receipts.map(x => `<div><dt>${x[0]}</dt><dd>${x[1].replace(/^.*?, /, '')}</dd></div>`).join('')}</dl></section>` : ''}`

// rates in the look of each design
const small = (r, u = 'an hour') => `<p>+${rs(r[1])} ${u}</p><p>${rs(r[2])} a day</p>`
const lanes = grid => `<div class="${grid ? 'lanes four' : 'lanes strip'}" data-keep="rates">${Object.entries(RATES).map(([n, r]) => `<div>${up(n, grid ? 15 : 17)}<strong>${rs(r[0])}</strong><h3>${n}</h3>${small(r, grid ? '/ hr' : undefined)}</div>`).join('')}</div>`
const rrows = () => Object.entries(RATES).map(([n, r], i) => `<div class="big${i % 2 ? ' flip' : ''}">${ride(n)}<span><strong>${rs(r[0])}</strong><b>${n}</b>${small(r)}</span></div>`).join('')
const rest = d => `<section class="rt4" data-sec="rates"><h2>First 2 hours</h2>${d === 3 ? rrows() : lanes(d === 4)}<p class="note">After 2 hours you pay by the hour, up to the day price. Leave within 5 minutes and it is free. Pay by UPI or cash at the exit gate.</p></section>
  <section class="ps4"><h2>Your car has a pass?<br>Nothing to pay.</h2><div class="ps">${passes()}</div></section>
  <section class="cr4" data-sec="care"><h2>Track your complaint</h2>${trackForm()}${btn('complain', 'Make a new complaint', 'ghost')}</section>
  <footer class="ft4"><img src="img/skc.svg" alt="SKC" width="850" height="460"><p>PARKER is an undertaking of<b>Saroj Kumar Chowdhary</b></p>${S.user ? '<button class="u" data-out>Logout</button>' : '<button class="u" data-do="privacy">Privacy</button>'}</footer>`
const me = () => S.user ? cell('my', 'My parking') : cell('login', 'Login')
const ask = () => S.user ? '<h2 class="ask4">What do you need?</h2>' : '<h1>What do you need today?</h1>'
const mineTop = all => S.user ? `<h1>Your parking</h1>${bays(own(), all)}` : ''

const P4 = [
  ['Same as the PC page', () => { const b = (a, t, r, c, x = '') => `<button class="bay4 ${x}" data-do="${a}" style="--r:${r};--c:${c}">${t}</button>`; return `${hdr()}${mineTop()}${ask()}<div class="floor4"><img src="img/s2q_a.webp" width="1080" height="2502" alt="The PARKER parking floor from above: a bus, cars, bikes and scooters">${b('scan', 'Scan slip', 0, 0, 'hot')}${b('add', 'Add your car', 0, 2)}${b('book', 'Book a space', 1, 0)}${b('pass', 'Get a pass', 1, 1)}${S.user ? b('go:cars', 'My cars', 1, 3) : b('login', 'Login', 1, 3)}${b('go:rates', 'Rates', 2, 1)}${b('complain', 'Make a complaint', 2, 2)}${b('go:care', 'Track complaint', 3, 0)}${b('lost', 'Lost your slip', 3, 2)}${b('help', 'Call the gate', 3, 3)}</div>${S.user ? `<div data-sec="cars">${cars()}</div>` : ''}${rest(1)}` }],
  ['Swipe the PC floor', () => { const b = (a, t, c) => `<button class="bay ${c}" data-do="${a}">${t}</button>`; return `${hdr()}${mineTop(true)}${ask()}<div class="swipe" data-keep="floor"><div class="lot"><img src="img/s2.webp" width="2048" height="1280" alt="The PARKER parking floor from above">${b('scan', 'Scan slip', 't1 l1 hot')}${b('add', 'Add your car', 't2 l2')}${b('book', 'Book a space', 't4 l3')}${b('pass', 'Get a pass', 't5 l5')}${S.user ? b('my', 'My parking', 't6 l6') : b('login', 'Login', 't6 l6')}${b('go:rates', 'Rates', 'b0 r0')}${b('complain', 'Make a complaint', 'b2 r1')}${b('go:care', 'Track complaint', 'b3 r3')}${b('lost', 'Lost your slip', 'b5 r4')}${b('help', 'Call the gate', 'b6 r6')}</div></div>${S.user ? cars() : ''}${rest(2)}` }],
  ['One wide bay for each thing', () => { const o = own(); return `${hdr()}${S.user ? `<h1>Your parking</h1>${o.map((x, i) => `<div class="big mine4${x.on ? ' on' : ''}${i % 2 ? ' flip' : ''}">${x.t ? ride(x.t) : ''}<span><h2>${x.h}</h2>${x.s ? `<strong>${x.s}</strong>` : ''}<p>${x.p}</p>${x.a}</span></div>`).join('')}` : ''}${ask()}${[['scan', 'Scan slip', 'Car'], ['book', 'Book a space', 'Van'], ['pass', 'Get a pass', 'Two-wheeler'], ['add', 'Add your car', 'SUV'], ['complain', 'Make a complaint', 'Auto']].map(([a, t, v], i) => `<button class="big do${i ? '' : ' on'}${i % 2 ? ' flip' : ''}" data-do="${a}">${ride(v)}<span>${t}</span></button>`).join('')}<div class="mini">${cell('go:rates', 'Rates')}${cell('go:care', 'Track complaint')}${cell('lost', 'Lost your slip')}${cell('help', 'Call the gate')}</div>${S.user ? cars() : ''}${rest(3)}` }],
  ['One bay, close up', () => { const c = here() && car0(); return `${hdr()}${S.user ? '' : '<h1>What do you need today?</h1>'}<div class="close"><img src="img/s2q_z.webp" width="1080" height="1620" alt="A white car in its bay, seen from above">${c ? `<p class="pl">${pretty(c.p)}</p>` : '<button class="sc" data-do="scan">Scan slip</button>'}</div>${c ? `<div class="paid"><strong>${rs(50)}</strong><p><b>Parked now</b><br>2 h 20 min<br>since 5:40 pm</p>${btn('scan', 'See the bill', 'white')}</div>` : ''}${S.user ? bays(own(), true).replace(/<div class="slot on">.*?<\/div>/s, '') + '<h2 class="ask4">What do you need?</h2>' : ''}<div class="row4">${S.user && c ? cell('scan', 'Scan slip') : cell('go:rates', 'Rates')}${cell('book', 'Book a space')}${cell('pass', 'Get a pass')}${cell('add', 'Add your car')}</div><div class="row4 low">${cell('complain', 'Make a complaint')}${S.user && c ? cell('go:rates', 'Rates') : cell('go:care', 'Track complaint')}${cell('lost', 'Lost your slip')}${cell('help', 'Call the gate')}</div>${S.user ? cars() : ''}${rest(4)}` }],
]
let sel = Math.min(3, Math.max(0, (+location.hash.slice(1) || 1) - 1)), last = null
const scroller = d => wide() ? d : document.scrollingElement
PHONES.paint = keep => {
  const pos = {}, w = wide(); document.querySelectorAll('.dv').forEach(d => { pos[d.dataset.n] = [scroller(d).scrollTop, [...d.querySelectorAll('[data-keep]')].map(e => [e.dataset.keep, e.scrollLeft])] })
  $('#page').className = w ? 'four4' : 'one4'
  $('#page').innerHTML = P4.map(([t, f], i) => w || i === sel ? `<section class="ph4" aria-label="Design ${i + 1}: ${t}">${w ? `<h2 class="cap"><b>${i + 1}</b>${t}</h2>` : ''}<div class="dv v${i + 1}" data-n="${i}"${w ? ' tabindex="0"' : ''}>${cond(i + 1)(f())}</div></section>` : '').join('')
  $('#pick').innerHTML = w ? '<b>PARKER on a phone</b>' : P4.map(([t], i) => `<button aria-label="Design ${i + 1}: ${t}" aria-pressed="${i === sel}" data-p4="${i}">${i + 1}</button>`).join('')
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.view === '1') === !!S.user))
  size(); document.querySelectorAll('.dv').forEach(d => { const p = pos[d.dataset.n]; if (!keep) { if (!w) scrollTo(0, 0); return } if (p) { scroller(d).scrollTop = p[0]; p[1].forEach(([k, x]) => { const e = d.querySelector(`[data-keep="${k}"]`); if (e) e.scrollLeft = x }) } })
}
const dev = () => document.querySelector(`.dv[data-n="${last ?? sel}"]`) || $('.dv')
PHONES.go = k => { const d = dev(), s = scroller(d), e = k && d.querySelector(`[data-sec="${k}"]`), z = wide() ? +getComputedStyle(d).zoom || 1 : 1; s.scrollTo({ top: e ? (e.getBoundingClientRect().top - (wide() ? d.getBoundingClientRect().top : 48)) / z + s.scrollTop : 0, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }) }
// on a big screen all four stand side by side, at the largest size that fits
function size() { if (!wide()) return; const w = document.documentElement.clientWidth, z = Math.min(1, (w - 40 - 3 * 24) / 4 / 390); $('#page').style.setProperty('--z', z); $('#page').style.setProperty('--hh', Math.round(Math.max(560, innerHeight - 48 - 74) / z) + 'px') }
let was = wide(); addEventListener('resize', () => { if (window.SITE) return; if (was !== wide()) { was = wide(); show() } else size() })
// the dialog opens as a sheet inside the phone that was touched
if (!window.SITE) document.addEventListener('click', e => { const d = e.target.closest('.dv'); if (d) last = d.dataset.n; const t = e.target.closest('[data-p4]'); if (t) { sel = last = +t.dataset.p4; history.replaceState(null, '', '#' + (sel + 1)); show() } if (wide()) { const r = dev().getBoundingClientRect(); dlg.style.cssText = `--x:${r.left}px;--w:${r.width}px;--b:${Math.max(0, innerHeight - r.bottom)}px` } else dlg.style.cssText = `--x:0px;--w:${document.documentElement.clientWidth}px;--b:0px` }, true)
if (!window.SITE) show()
