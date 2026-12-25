// Code 93 barcodes, and the "windmill" test print: the same barcode on 4 blades around the SKC logo,
// each blade facing a different way, so the POS scanner can read the slip from any side.
// Used only on the printer test screen (#/printer-test) for now.

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%'
const PATTERNS = [
  '100010100', '101001000', '101000100', '101000010', '100101000', '100100100', '100100010', '101010000', '100010010', '100001010',
  '110101000', '110100100', '110100010', '110010100', '110010010', '110001010', '101101000', '101100100', '101100010', '100110100',
  '100011010', '101011000', '101001100', '101000110', '100101100', '100010110', '110110100', '110110010', '110101100', '110100110',
  '110010110', '110011010', '101101100', '101100110', '100110110', '100111010', '100101110', '111010100', '111010010', '111001010',
  '101101110', '101110110', '110101110',
]
const START_STOP = '101011110'

function check(values: number[], maxWeight: number) {
  let sum = 0
  for (let i = 0; i < values.length; i++) sum += values[values.length - 1 - i] * ((i % maxWeight) + 1)
  return sum % 47
}

/** The bars of a Code 93 barcode as modules ('1' = black), including both check characters. */
export function code93(text: string) {
  const values = text.toUpperCase().split('').map(ch => {
    const v = CHARS.indexOf(ch)
    if (v < 0) throw new Error('Code 93 cannot hold "' + ch + '"')
    return v
  })
  const c = check(values, 20)
  const k = check([...values, c], 15)
  return START_STOP + [...values, c, k].map(v => PATTERNS[v]).join('') + START_STOP + '1'
}

/** Draws the windmill (about 360 x 360 dots) in black and white, for a 384-dot (58 mm) printer. */
export function drawWindmill(g: CanvasRenderingContext2D, cx: number, cy: number, text: string, logo?: HTMLImageElement) {
  const bars = code93(text)
  const h = 46, bearer = 3, quietOut = 10, quietIn = 30, L = bars.length + quietOut + quietIn
  for (let k = 0; k < 4; k++) {
    g.save()
    g.translate(cx, cy)
    g.rotate(-k * Math.PI / 2)
    // one blade: pointing right from the centre, just above the centre line
    g.fillStyle = '#000'
    g.fillRect(0, -h, L, bearer)
    g.fillRect(0, -bearer, L, bearer)
    for (let i = 0; i < bars.length; i++) if (bars[i] === '1') g.fillRect(quietIn + i, -h + bearer + 3, 1, h - 2 * bearer - 6)
    g.restore()
  }
  if (logo) {
    const s = 40
    g.fillStyle = '#fff'; g.fillRect(cx - s / 2, cy - s / 2, s, s)
    g.drawImage(logo, cx - s / 2, cy - s / 2 * logo.height / logo.width, s, s * logo.height / logo.width)
  }
  return 2 * L
}
