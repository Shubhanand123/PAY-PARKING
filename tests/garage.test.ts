import assert from 'node:assert/strict'
import { test } from 'node:test'
import { answerCar, collectVisits, newGarage, scanSlip } from '../src/customer/garage.ts'

const visit = (token: string, plate: string, entryAt: number) => ({ token, plate, entryAt })

test('a scanned slip is saved once, and the car question comes only until it is answered', () => {
  const first = scanSlip(newGarage('A'), visit('t1', 'GA07AB1234', 100))
  assert.deepEqual(first.garage.tokens, ['t1'])
  assert.equal(first.ask, true)
  assert.deepEqual(scanSlip(first.garage, visit('t1', 'GA07AB1234', 100)).garage.tokens, ['t1'])
  for (const mine of [true, false]) assert.equal(scanSlip(answerCar(first.garage, 'GA07AB1234', mine, 200), visit('t2', 'GA07AB1234', 300)).ask, false)
})

test('yes: later visits are saved and announced once; visits before the answer never appear', () => {
  const g = answerCar(scanSlip(newGarage('A'), visit('t1', 'GA07AB1234', 100)).garage, 'GA07AB1234', true, 200)
  const visits = [visit('old', 'GA07AB1234', 50), visit('t1', 'GA07AB1234', 100), visit('t2', 'GA07AB1234', 300), visit('x', 'GA03CD5678', 300)]
  const { garage, arrived } = collectVisits(g, visits)
  assert.deepEqual(arrived.map(t => t.token), ['t2'])
  assert.deepEqual(garage.tokens, ['t2', 't1'])
  assert.equal(collectVisits(garage, visits).arrived.length, 0)
})

test('no: only the scanned receipt is kept, and turning it on later starts from that moment', () => {
  const g = answerCar(scanSlip(newGarage('A'), visit('t1', 'GA07AB1234', 100)).garage, 'GA07AB1234', false, 200)
  const second = visit('t2', 'GA07AB1234', 300)
  assert.equal(collectVisits(g, [second]).arrived.length, 0)
  const on = answerCar(g, 'GA07AB1234', true, 400)
  assert.deepEqual(collectVisits(on, [second, visit('t3', 'GA07AB1234', 500)]).arrived.map(t => t.token), ['t3'])
})
