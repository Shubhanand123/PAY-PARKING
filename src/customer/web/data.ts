// What the screens need, whoever answers: the server (live.ts) or the test copy with sample data (demo.ts).
import type { Left } from '../../spaces'
import type { DB } from '../../engine'
import type { ComplaintInput } from '../../complaints'
import type { AccountView, MyBooking, MyPass, SitesInfo } from '../account'
import type { Design } from './pass-types'

export type Provider = 'google' | 'apple' | 'email'
/** From Google or Apple: shown only to the person themselves. */
export type Person = { name: string; email: string }
export type Booking = MyBooking
export type Pass = MyPass & { design: Design }
export type Plans = { bookings: Booking[]; passes: Pass[] }
/** id: the new pass or booking. */
export type Bought = { plans: Plans; id: string }
export type Scanned = { ask: boolean; plate: string; category: string; account: AccountView }

export interface Api {
  info(): Promise<SitesInfo>
  slip(token: string): Promise<DB>
  rate(token: string, score: number): Promise<DB>
  complain(token: string, input: ComplaintInput, photos: string[]): Promise<{ id: string; db: DB }>
  write(token: string, id: string, text: string): Promise<DB>
  find(no: string, mobile: string): Promise<string>

  providers(): Promise<Provider[]>
  /** On the real site this leaves the page and comes back signed in. */
  login(p: Exclude<Provider, 'email'>): Promise<void>
  /** Email: we send a code, they type it here. They stay on this page. */
  sendCode(email: string): Promise<void>
  checkCode(email: string, code: string): Promise<void>
  logout(): Promise<void>
  onPerson(f: (p: Person | null) => void): () => void

  account(): Promise<AccountView>
  scan(token: string): Promise<Scanned>
  answer(token: string, mine: boolean): Promise<AccountView>
  addCar(plate: string, category: string): Promise<AccountView>
  removeCar(plate: string): Promise<AccountView>
  removeAccount(): Promise<void>

  myPlans(): Promise<Plans>
  /** These two open the payment window. `paise` is the price on the screen: the server refuses any other. `site` is a site code. */
  /** Spaces left to book for one vehicle type and time, counted live. */
  left(site: string, type: string, at: number, hours: number): Promise<Left>
  book(site: string, plate: string, at: number, hours: number, paise: number): Promise<Bought>
  cancel(id: string): Promise<Plans>
  buy(site: string, plate: string, plan: string, design: Design, paise: number): Promise<Bought>
  design(id: string, design: Design): Promise<Plans>

  /** Test copy only: a sample slip instead of the camera, and a car that drives in. */
  sample?: { token(): string; arrive(): void; fill(): void; reset(): void }
}
export const tokenIn = (text: string) => /(?:#\/t\/|^)([a-f0-9]{32})$/.exec(text.trim())?.[1]
