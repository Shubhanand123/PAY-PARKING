// One website: the parking floor. Up to 700px wide it is the phone page (P4[0]), above that the laptop page (D[1]).
const small7 = matchMedia('(max-width:700px)'), phoneGo = PHONES.go
PHONES.paint = keep => {
  const y = scrollY, side = [...document.querySelectorAll('[data-keep]')].map(e => [e.dataset.keep, e.scrollLeft])
  $('#page').innerHTML = small7.matches ? `<div class="dv v1" data-n="0">${P4[0][1]()}</div>` : D[1][1]()
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.view === '1') === !!S.user))
  if (!keep) return scrollTo(0, 0)
  scrollTo(0, y); side.forEach(([k, x]) => { const e = $(`[data-keep="${k}"]`); if (e) e.scrollLeft = x })
}
PHONES.go = k => { if (small7.matches) return phoneGo(k); const e = k && document.getElementById(k), o = { behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }; e ? e.scrollIntoView(o) : scrollTo({ top: 0, ...o }) }
small7.addEventListener('change', () => show())
show()
