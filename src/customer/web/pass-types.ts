// The eight looks of a pass. The vehicle number is the pass, so a design changes only how it looks.
export const DESIGNS = [
  ['bay', 'Your own bay'], ['tag', 'Mirror tag'], ['card', 'PARKER card'], ['tyre', 'Tyre key tag'],
  ['plate', 'Number plate'], ['gate', 'Your own gate'], ['meter', 'Days left counter'], ['sign', 'Parking sign'],
] as const
export type Design = typeof DESIGNS[number][0]
export const FIRST_DESIGN: Design = 'tyre' // the owner's main design (27 Dec 2026)
export type PassLook = { plate: string; category: string; name: string; till: number; no: string; daysLeft: number }
