import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'dsh-cache-'))
const Archive = await import('../lib/archive.js')

test('write then read returns the archived value', () => {
  Archive.clear()
  assert.equal(Archive.write('kline:1.600519:70', [{ date: '2026-12-08', close: 10 }]), true)
  const stored = Archive.read('kline:1.600519:70')
  assert.equal(stored.value[0].close, 10)
  assert.equal(stored.stale, false)
  assert.equal(Archive.has('kline:1.600519:70'), true)
})

test('read honours maxAge and reports stale entries', () => {
  assert.equal(Archive.read('kline:1.600519:70', { maxAgeMs: 0 }).stale, true)
})

test('prune and clear keep the folder bounded', () => {
  for (let i = 0; i < 5; i += 1) Archive.write(`key:${i}`, i)
  const before = Archive.stats().files
  assert.ok(before >= 5)
  assert.ok(Archive.prune({ maxEntries: 2 }) >= 3)
  const after = Archive.stats().files
  assert.equal(after, 2)
  assert.ok(Archive.clear() >= 2)
  assert.equal(Archive.stats().files, 0)
})

test('market clock helpers return sane values', () => {
  assert.equal(Archive.marketClosed(new Date(2026, 11, 13, 10, 0)), true) // Sunday
  assert.equal(Archive.marketClosed(new Date(2026, 11, 14, 10, 0)), false) // Monday 10:00
  assert.equal(Archive.marketClosed(new Date(2026, 11, 14, 20, 0)), true)
  const now = new Date()
  assert.equal(typeof Archive.marketClosed(now), 'boolean')
  const close = Archive.lastSessionClose(now)
  assert.ok(close <= now.getTime())
  assert.ok(now.getTime() - close < 5 * 24 * 60 * 60_000)
})
