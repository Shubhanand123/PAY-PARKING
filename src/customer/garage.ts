// Customer website: which receipts and vehicles belong to a signed-in person. Pure rules, no screens and no network,
// so the server can use the same file once real sign-in is added.
//
// Owner's flow (26 Dec 2026): a slip scanned after login always saves that receipt. The first time a number is
// scanned we ask once "Is this your car?". Yes = later receipts of that number are saved by themselves and the
// person is told on every arrival. No = only the scanned receipt is kept, and we do not ask again.
import type { Ticket } from '../engine.ts'

export type Car = {
  plate: string
  mine: boolean      // true: save later receipts and tell the person on arrival
  answeredAt: number // only visits from this moment on are saved by themselves, never older ones
}
export type Garage = { name: string; cars: Car[]; tokens: string[] /* saved receipts, newest first */ }

type Visit = Pick<Ticket, 'token' | 'plate' | 'entryAt'>

export const newGarage = (name: string): Garage => ({ name, cars: [], tokens: [] })

const keep = (g: Garage, token: string): Garage => g.tokens.includes(token) ? g : { ...g, tokens: [token, ...g.tokens] }

/** A slip was scanned: keep its receipt. `ask` is true only while the person has not answered for this number. */
export const scanSlip = (g: Garage, t: Visit) => ({ garage: keep(g, t.token), ask: !g.cars.some(c => c.plate === t.plate) })

/** The answer to "Is this your car?", also used by the switch under My cars. */
export function answerCar(g: Garage, plate: string, mine: boolean, now: number): Garage {
  const old = g.cars.find(c => c.plate === plate)
  if (old?.mine === mine) return g
  return { ...g, cars: [...g.cars.filter(c => c.plate !== plate), { plate, mine, answeredAt: now }] }
}

/** New visits of the person's own cars: saved without a scan. `arrived` lists the ones to notify about. */
export function collectVisits<T extends Visit>(g: Garage, visits: T[]) {
  const arrived = visits
    .filter(t => !g.tokens.includes(t.token) && g.cars.some(c => c.mine && c.plate === t.plate && t.entryAt >= c.answeredAt))
    .sort((a, b) => a.entryAt - b.entryAt)
  return { garage: arrived.reduce((next, t) => keep(next, t.token), g), arrived }
}
