// The eight pass faces. Sample data only.
const N = 'GA 07 AB 1234', TILL = '26 Jan 2027', NO = 'SKC-P-2612-018', lg = c => `<i class="lg ${c || ''}"></i>`
const FACES = {
  bay: ['bayf', `<i class="ln"></i><img class="car" src="img/v_van.webp" alt=""><b class="no road">${N}</b><p class="dt"><span>1 month pass</span><span>Till ${TILL}</span></p>`],
  plate: ['platef', `<i class="rim"></i>${lg()}<b class="no road">${N}</b><p class="dt"><span>1 month pass</span><span>${NO}</span><span>Till ${TILL}</span></p>`, `<i class="qr"></i><p>1 month pass, ${NO}<br>PARKER is an undertaking of<br>Saroj Kumar Chowdhary</p>`],
  card: ['cardf', `${lg('big')}${lg()}<b class="no road">${N}</b><p class="dt"><span>1 month pass</span><span>Till ${TILL}</span></p>`, `${lg()}<i class="qr"></i><p>${NO}<br>For ${N} only.<br>Show this if the gate asks.</p>`],
  tag: ['tagf', `<i class="up"></i><i class="hole"></i><i class="slit"></i>${lg()}<span class="t">1 month pass, last day</span><b class="day road">26</b><b class="no road">Jan</b><b class="mon road">2027</b><p class="ft2">${N}</p>`, `<i class="up"></i><i class="hole"></i><i class="slit"></i>${lg()}<i class="qr"></i><p>${NO}<br>Hang it on the mirror</p>`],
  tyre: ['tyref', `<i class="top"></i>${lg()}<b class="no road">${N}</b><i class="qr"></i><p>1 month<br>pass<br>Till<br>26 Jan</p>`, `${lg()}<p>${NO}</p>`],
  gate: ['gatef', `<i class="post"><b class="road">P</b></i><i class="arm"></i><b class="no road">${N}</b><p class="dt"><span>1 month pass</span><span>Till ${TILL}</span></p>`],
  meter: ['meterf', `<i class="win road"><b>3</b><b>1</b></i><span class="t">days left</span><b class="no road">${N}</b>`],
  sign: ['signf', `<i class="p road">P</i><div class="low"><b class="no road">${N}</b><span>Till ${TILL}</span></div>`],
}
const face = (k, back) => `<div class="face ${FACES[k][0]}${back ? ' bk' : ''}" role="img" aria-label="${k} pass, ${back ? 'back' : 'front'}: ${N}, 1 month, till ${TILL}">${FACES[k][back ? 2 : 1]}</div>`
