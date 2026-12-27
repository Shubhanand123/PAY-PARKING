import assert from 'node:assert/strict'
import { test } from 'node:test'
import { billNow, createEntry, recordExit, runAction, seed, takeCash, type DB } from '../src/engine.ts'
import * as care from '../src/complaints.ts'
import * as account from '../src/customer/account.ts'

const HOUR = 3600_000, DAY = 24 * HOUR
const enter = (db: DB, plate: string) => runAction(db, 'ravi', createEntry, plate, 'car', 0).ticket
const leave = (db: DB, t: DB['tickets'][number]) => { t.entryAt -= 3 * HOUR; runAction(db, 'sunil', takeCash, t.id, t.rev, billNow(db, t, Date.now()).duePaise); runAction(db, 'sunil', recordExit, t.id) }

test('account: a scanned slip is saved, a car of theirs saves its later visits, others stay hidden', () => {
  const db = seed(false), now = Date.now()
  const older = enter(db, 'GA07AB1234'); leave(db, older); older.entryAt -= 30 * DAY; older.exitAt! -= 30 * DAY
  const first = enter(db, 'GA07AB1234'), other = enter(db, 'GA01ZZ9999')
  let rows = account.newRows()
  assert.deepEqual(account.accountView(db, rows, now), { cars: [], receipts: [], complaints: [] })
  const scan = account.saveSlip(rows, first, now); rows = scan.rows
  assert.equal(scan.ask, true)
  assert.deepEqual(account.accountView(db, rows, now).receipts.map(r => r.token), [first.token], 'only the slip before the answer')
  rows = account.answerCar(rows, first, true)
  assert.equal(account.saveSlip(rows, first, now).ask, false, 'asked once')
  leave(db, first); first.entryAt = now - 3 * HOUR; rows = { ...rows, cars: rows.cars.map(c => ({ ...c, since: first.entryAt })) }
  const second = enter(db, 'GA07AB1234')
  const seen = account.accountView(db, rows, Date.now()).receipts.map(r => r.token)
  assert.ok(seen.includes(second.token) && seen.includes(first.token))
  assert.ok(seen.includes(older.token), 'finished visits from before open too')
  assert.ok(!seen.includes(other.token))
})

test('account: a typed number opens finished visits only, and "No" is not asked again', () => {
  const db = seed(false), now = Date.now(), before = enter(db, 'GA07AB1234'); leave(db, before)
  const t = enter(db, 'GA07AB1234')
  care.addComplaint(db, before.token, { name: 'Asha Naik', mobile: '9822012345', type: 'overcharge', message: 'One hour too many', consent: true })
  let rows = account.typeCar(account.newRows(), 'ga 07 ab 1234', 'car', now - HOUR)
  const typed = account.accountView(db, rows, now)
  assert.deepEqual(typed.receipts.map(r => r.token), [before.token], 'the visit going on stays hidden: its token is the exit slip')
  assert.equal(typed.complaints.length, 0, 'complaints need the slip')
  // The link of a finished visit is in that list, so it must not open the visit going on.
  assert.equal(account.saveSlip(rows, before, now).ask, false)
  for (const from of [rows, account.newRows()]) {
    const claimed = account.answerCar(account.saveSlip(from, before, now).rows, before, true)
    assert.ok(!account.accountView(db, claimed, now).receipts.some(r => r.token === t.token), 'a finished visit never proves the car')
  }
  const scanned = account.saveSlip(rows, t, now); assert.equal(scanned.ask, true)
  assert.equal(account.accountView(db, account.answerCar(scanned.rows, t, true), now).cars[0].state, 'mine')
  assert.throws(() => account.typeCar(rows, 'GA07AB1234', 'car', now), /already added/)
  assert.throws(() => account.typeCar(rows, 'hello', 'car', now), /Check the number/)
  rows = account.answerCar(account.saveSlip(rows, t, now).rows, t, false)
  assert.equal(account.saveSlip(rows, t, now).ask, false)
  const view = account.accountView(db, rows, now)
  assert.equal(view.cars.length, 0); assert.equal(view.receipts.length, 1)
})

test('account: there is a limit on cars', () => {
  const now = Date.now()
  let rows = account.newRows()
  for (let i = 0; i < account.MAX_CARS; i++) rows = account.typeCar(rows, 'GA07AB10' + String(i).padStart(2, '0'), 'car', now)
  assert.throws(() => account.typeCar(rows, 'GA07AB2000', 'car', now), /You can keep/)
})

test('server: customer account needs its own login, keeps each person apart, and never touches office logins', async () => {
  const db = seed(false), slip = enter(db, 'GA07AB1234')
  care.addComplaint(db, slip.token, { name: 'Asha Naik', mobile: '9822012345', type: 'overcharge', message: 'One hour too many', consent: true })
  const old = { ...slip, id: 'SKC-GA2-2610-00001-1', token: 'b'.repeat(32), site: 'MLCP Parking', siteCode: 'GA2', status: 'exited', entryAt: Date.now() - 90 * DAY, exitAt: Date.now() - 90 * DAY + HOUR, totalPaise: 4000 }
  type Row = Record<string, string>
  const tables: Record<string, Row[]> = { customer_cars: [], customer_receipts: [] }, deleted: string[] = []
  const people: Record<string, object> = {
    asha: { id: '11111111-1111-4111-8111-111111111111', app_metadata: {} }, rohan: { id: '22222222-2222-4222-8222-222222222222', app_metadata: {} },
    owner: { id: '33333333-3333-4333-8333-333333333333', app_metadata: { parking_role: 'owner', parking_enabled: true } },
  }
  let handler!: (request: Request) => Promise<Response>
  const env: Record<string, string> = { SUPABASE_URL: 'https://parking.test', SUPABASE_SERVICE_ROLE_KEY: 'local-service', PARKING_OPEN_ACCESS: 'true' }
  ;(globalThis as typeof globalThis & { Deno?: unknown }).Deno = { env: { get: (k: string) => env[k] }, serve: (f: typeof handler) => { handler = f } }
  globalThis.fetch = async (resource, options) => {
    const url = new URL(String(resource)), table = tables[url.pathname.replace('/rest/v1/', '')]
    if (url.pathname === '/rest/v1/parking_runtime') return Response.json([{ db, version: 1 }])
    if (url.pathname === '/rest/v1/parking_ticket_history' && url.searchParams.get('plate') === 'eq.GA07AB1234') { assert.equal(url.searchParams.get('site'), null); return Response.json([{ data: old }]) }
    if (url.pathname === '/auth/v1/user') { const who = people[new Headers(options?.headers).get('Authorization')?.slice(7) ?? '']; return who ? Response.json(who) : new Response('{}', { status: 401 }) }
    if (url.pathname.startsWith('/auth/v1/admin/users/') && options?.method === 'DELETE') { deleted.push(url.pathname.split('/').at(-1)!); return Response.json({}) }
    if (table) {
      const match = (r: Row) => ['user_id', 'plate'].every(k => !url.searchParams.has(k) || url.searchParams.get(k) === 'eq.' + r[k])
      if (options?.method === 'POST') { const keys = url.searchParams.get('on_conflict')!.split(','); for (const row of JSON.parse(String(options.body)) as Row[]) { const i = table.findIndex(r => keys.every(k => r[k] === row[k])); if (i < 0) table.push(row); else table[i] = row } return Response.json([]) }
      if (options?.method === 'DELETE') { for (const r of table.filter(match)) table.splice(table.indexOf(r), 1); return Response.json([]) }
      assert.match(url.searchParams.get('user_id') ?? '', /^eq\./, 'every read names the person')
      return Response.json(table.filter(match))
    }
    return Response.json([])
  }
  await import('../supabase/functions/parking/index.ts')
  const call = async (who: string, action: string, ...args: unknown[]) => {
    const r = await handler(new Request('https://parking.test/functions/v1/parking', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: 'Bearer ' + who } : {}) }, body: JSON.stringify({ action, args }) }))
    return { status: r.status, body: await r.json() }
  }
  assert.equal((await call('', 'myAccount')).status, 401, 'open access does not open an account')
  assert.equal((await call('nobody', 'myAccount')).status, 401)
  assert.equal((await call('owner', 'myDelete')).status, 403); assert.deepEqual(deleted, [])
  assert.equal((await call('asha', 'myScan', 'x')).status, 404)
  const scan = await call('asha', 'myScan', slip.token)
  assert.equal(scan.status, 200); assert.equal(scan.body.result.ask, true); assert.equal(scan.body.result.plate, 'GA07AB1234')
  const mine = await call('asha', 'myAnswer', slip.token, true)
  assert.equal(mine.body.result.account.cars[0].state, 'mine'); assert.equal(mine.body.result.account.complaints.length, 1)
  assert.equal(mine.body.result.account.complaints[0].notes, undefined)
  assert.equal((await call('asha', 'myScan', slip.token)).body.result.ask, false)
  assert.deepEqual((await call('rohan', 'myAccount')).body.result.account, { cars: [], receipts: [], complaints: [] })
  const typed = await call('rohan', 'myAddCar', 'GA 07 AB 1234', 'car')
  assert.equal(typed.status, 200); assert.equal(typed.body.result.account.receipts.length, 0, 'a car parked now needs its slip')
  assert.equal((await call('rohan', 'myAddCar', 'GA07AB1234', 'car')).status, 409)
  db.archivedBefore = Date.now() - 40 * DAY
  const seen = (await call('rohan', 'myAccount')).body.result.account
  assert.deepEqual(seen.receipts.map((r: { site: string; token: string }) => [r.site, r.token]), [['MLCP Parking', old.token]], 'permanent history of every site')
  assert.equal((await call('rohan', 'myAddCar', 'GA07AB1235', 'rocket')).status, 400)
  assert.equal((await call('asha', 'myRemoveCar', 'GA07AB1234')).body.result.account.cars.length, 0)
  assert.equal(tables.customer_cars.length, 1, "the other person's car stays")
  assert.equal((await call('asha', 'myNothing')).status, 400)
  assert.equal((await call('asha', 'myDelete')).status, 200); assert.equal(deleted.length, 1)
  const site = (await call('', 'siteInfo')).body.result
  assert.equal(site.phone, '', 'no gate number on the website yet');   assert.ok(site.rates.length > 3); assert.equal(site.tickets, undefined)
})
