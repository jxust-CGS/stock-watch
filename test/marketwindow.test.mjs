import assert from 'node:assert/strict'
import test from 'node:test'

import { boardMarketClosed, boardSessionStart } from '../lib/marketwindow.js'

const at = (year, month, day, hour, minute) => new Date(year, month - 1, day, hour, minute, 0, 0).getTime()

test('trading hours are not labelled as closed', () => {
  assert.equal(boardMarketClosed(at(2026, 12, 9, 10, 30)), false)
  assert.equal(boardMarketClosed(at(2026, 12, 9, 14, 45)), false)
})

test('pre-open, after close and weekends are closed', () => {
  assert.equal(boardMarketClosed(at(2026, 12, 9, 8, 30)), true)
  assert.equal(boardMarketClosed(at(2026, 12, 9, 15, 30)), true)
  assert.equal(boardMarketClosed(at(2026, 12, 12, 10, 0)), true)
})

test('session start is today 09:15 during a trading day', () => {
  assert.equal(boardSessionStart(at(2026, 12, 9, 14, 45)), at(2026, 12, 9, 9, 15))
})

test('session start falls back to the previous close outside the session', () => {
  // Wednesday pre-open -> Tuesday close
  assert.equal(boardSessionStart(at(2026, 12, 9, 8, 30)), at(2026, 12, 8, 16, 5))
  // Saturday -> Friday close
  assert.equal(boardSessionStart(at(2026, 12, 12, 10, 0)), at(2026, 12, 11, 16, 5))
})

test('holiday session start skips non-trading days', () => {
  // 2026-10-02 is a CN holiday, previous trading day is 2026-09-30.
  assert.equal(boardSessionStart(at(2026, 10, 2, 10, 0)), at(2026, 9, 30, 16, 5))
})
