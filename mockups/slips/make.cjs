// Slip designs for the owner to choose from (27 Dec 2026). node mockups/slips/make.cjs <out folder>
// Drawn at 384 dots and turned into pure black and white, exactly as the 58 mm printer gets them.
const { chromium } = require('playwright'), QR = require('qrcode'), fs = require('fs'), path = require('path')
const R = path.join(__dirname, '../..'), out = process.argv[2], b64 = f => fs.readFileSync(path.join(R, f)).toString('base64')
const font = (n, f) => `@font-face{font-family:${n};src:url(data:font/woff2;base64,${b64(f)});font-weight:100 900}`
;(async () => {
  
  const url = 'https://parkerparking.com/#/t/' + 'ab12'.repeat(8), qr = (await QR.toString(url, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' }))
  const P = `<img class="p" src="data:image/png;base64,${b64('public/parker-logo.png')}">`, S = `<img class="s" src="data:image/png;base64,${b64('public/skc.png')}">`
  const plate = '<div class="plate"><i>IND</i>GA 07 AB 1234</div>', row = (a, b) => `<div class="row"><span>${a}</span><b>${b}</b></div>`
  const biz = 'M/s Saroj Kumar Chowdhary<br>GSTIN: 30ACWPC7465P1ZY'
  const rates = '<div class="box l"><b>Parking charges</b><br>₹40 for the first 4 hours<br>Then ₹20 per hour (or part)<br>Free if you leave within 2 min</div>'
  const table = '<table><tr><td>First 4 hours<td>₹40<tr><td>Every next hour<td>₹20<tr><td>Within 2 minutes<td>Free</table>'
  const web = '<div class="web"><b>parkerparking.com</b><span>Save your car once and its next receipts show up there by themselves.</span><span>Book a space before you come</span><span>Weekly and monthly passes</span></div>'
  const foot = '<div class="foot"><b>Keep this slip safe.</b><br>Show it at the exit gate.</div>'
  const scan = '<h3>Scan to see your bill</h3><p>Pay from your phone before the exit.</p>'
  const D = {
    1: `<div class="lp">${P}</div><h1>MLCP Parking</h1><p>${biz}</p><div class="band">PARKING SLIP</div>${plate}${row('Ticket No.', 'SKC-GA2-2612-00101-5')}${row('Vehicle', 'Car')}${row('Gate', 'Gate 1 Entry')}${row('Time in', '27 Dec 2026, 4:23 pm')}${rates}<div class="qr">${qr}</div>${scan}${web}${foot}`,
    2: `<div class="two"><div>${P}</div><u></u><div>${S}</div></div><h1>MLCP Parking</h1><p>${biz}</p><div class="band">PARKING SLIP</div>${plate}${row('Ticket No.', 'SKC-GA2-2612-00101-5')}${row('Vehicle', 'Car')}${row('Gate', 'Gate 1 Entry')}${row('Time in', '27 Dec 2026, 4:23 pm')}${rates}<div class="qr">${qr}</div>${scan}${web}${foot}`,
    3: `<div class="top">${P}<h1>MLCP Parking</h1></div><div class="time"><span>Time in</span><strong>4:23 pm</strong><span>Sunday, 27 Dec 2026</span></div>${plate}<div class="mid">Car, Gate 1 Entry<br>SKC-GA2-2612-00101-5</div><div class="qr">${qr}</div>${scan}<hr>${table}${web}<div class="sign">${S}<p>${biz}</p></div>`,
    4: `<div class="hd"><div>${P}</div><div><h1>MLCP<br>Parking</h1></div></div><hr class="k">${plate}<div class="cut"><div class="qr">${qr}</div><div><span>In</span><strong>4:23</strong><b>pm</b><span>27 Dec</span><span>Car</span><span>Gate 1</span></div></div><div class="mid">SKC-GA2-2612-00101-5</div><p><b>Scan to see your bill and pay</b></p><hr class="k">${table}<div class="line">parkerparking.com</div><p>Save your car, book a space, buy a pass</p><hr class="k"><div class="sm">${S}<p>${biz}</p></div>`,
    5: `<div class="frame"><div class="two"><div>${P}</div><u></u><div>${S}</div></div><h1>MLCP Parking</h1>${plate}<div class="grid"><div><span>Time in</span><b>4:23 pm</b></div><div><span>Date</span><b>27 Dec 2026</b></div><div><span>Vehicle</span><b>Car</b></div><div><span>Gate</span><b>1 Entry</b></div></div></div><div class="tear"></div><div class="frame"><div class="qr">${qr}</div>${scan}</div><div class="tear"></div><div class="frame">${table}<p class="t">Ticket SKC-GA2-2612-00101-5</p></div><div class="tear"></div><div class="frame inv"><h2>parkerparking.com</h2><p>Save your car once. See every receipt.<br>Book a space. Buy a monthly pass.</p></div><p class="end">${biz}<br><b>Show this slip at the exit gate.</b></p>`,
  }
  const css = `${font('Saira', 'src/customer/web/saira.woff2')}
*{box-sizing:border-box;margin:0}body{background:#fff}.slip{width:384px;padding:14px 8px 34px;background:#fff;color:#000;font:600 18px/1.45 Inter;text-align:center}img{display:block}.p{filter:brightness(0)}
h1{font:800 31px/1.15 Inter;margin:10px 0 4px}h3{font-size:22px;font-weight:800;margin-top:10px}p{font-size:17px}.lp .p{width:250px;margin:0 auto}
.band{background:#000;color:#fff;font-weight:800;font-size:22px;letter-spacing:.18em;padding:8px;margin:14px 0}.plate{display:flex;gap:10px;align-items:center;justify-content:center;width:fit-content;margin:14px auto;padding:5px 16px 5px 7px;border:3px solid #000;border-radius:8px;font-weight:800;font-size:37px;line-height:1.25;white-space:nowrap}.plate i{font:800 12px/1 Inter;writing-mode:vertical-rl;transform:rotate(180deg);background:#000;color:#fff;padding:7px 3px;border-radius:3px}
.row{display:flex;justify-content:space-between;padding:6px 0;font-size:19px}.row b{font-weight:800}.box{border:2px solid #000;border-radius:8px;padding:10px 12px;margin-top:12px;font-size:17px}.l{text-align:left}.qr{width:231px;margin:20px auto 0}.qr svg{display:block;width:100%;shape-rendering:crispEdges}
.web{display:grid;gap:5px;margin-top:18px;border:2px solid #000;border-radius:8px;padding-bottom:10px;overflow:hidden;font-size:17px}.web b{background:#000;color:#fff;font-size:25px;padding:7px}.web span{padding:0 8px}.foot{margin-top:16px;padding-top:12px;border-top:2px dashed #000}
.two{display:grid;grid-template-columns:1fr 2px 1fr;gap:16px;align-items:center;padding:0 4px}.two u{background:#000;height:76px}.two .p{width:100%}.two .s{width:78%;margin:0 auto}
hr{border:0;border-top:2px dashed #000;margin:16px 0}hr.k{border-top:4px solid #000;margin:12px 0}table{width:100%;border-collapse:collapse;font-size:19px}td{padding:8px 2px;border-bottom:2px solid #000;text-align:left}td+td{text-align:right;font-weight:800;font-size:22px}tr:last-child td{border:0}
.d3{padding-top:0}.d3 .top{background:#000;color:#fff;margin:0 -8px;padding:20px 20px 16px}.d3 .top .p{filter:none;width:270px;margin:0 auto}.d3 h1{font:700 34px/1.1 Saira;margin-top:12px}.time{padding:14px 0 0;display:grid}.time strong{font:800 76px/1 Saira}.mid{font-size:19px;font-weight:700}.sign{display:flex;gap:14px;align-items:center;margin-top:20px;text-align:left}.sign .s{width:96px}.sign p{font-size:15px}
.hd{display:grid;grid-template-columns:1.25fr 1fr;align-items:center;gap:12px;text-align:left}.hd .p{width:100%}.d4 h1{font:800 34px/1 Saira;margin:0;text-align:right}.d4 .plate{width:100%;margin:10px 0;border-width:4px;font-size:40px}.cut{display:grid;grid-template-columns:231px 1fr;gap:26px;padding-left:10px;align-items:center;margin:14px 0 10px;text-align:left}.d4 .qr{width:231px;margin:0}.cut div+div{display:grid;font-size:19px;font-weight:700}.cut strong{font:800 56px/1 Saira}.cut b{font:800 26px/1 Saira;margin-bottom:8px}.line{background:#000;color:#fff;font-weight:800;font-size:27px;padding:7px;margin:10px 0 8px}.sm{display:flex;gap:14px;align-items:center;text-align:left}.sm .s{width:88px}.sm p{font-size:15px}
.frame{border:3px solid #000;border-radius:16px;padding:16px 14px}.tear{border-top:4px dotted #000;margin:0 20px;height:0}.d5 .plate{margin:12px auto;font-size:34px}.d5 .two{gap:12px;padding:0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 8px;text-align:left}.grid span{display:block;font-size:16px}.grid b{font-size:23px;font-weight:800}.d5 .qr{margin-top:4px}.t{margin-top:8px;font-size:16px}.inv{background:#000;color:#fff}.inv h2{font-size:28px;font-weight:800;margin-bottom:4px}.end{margin-top:14px;font-size:16px}`
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 420, height: 900 } })
  for (const [n, html] of Object.entries(D)) {
    await p.setContent(`<style>${css}</style><div class="slip d${n}">${html}</div>`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150)
    await p.locator('.slip').screenshot({ path: path.join(out, `slip-${n}.png`) })
    const wide = await p.evaluate(() => document.querySelector('.slip').scrollWidth); if (wide > 384) console.log(n, 'too wide', wide)
  }
  await b.close()
})()
