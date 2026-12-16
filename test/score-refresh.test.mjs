import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { scoreSnapshotUsable } from '../index.js'

const snapshot = (ageMs, extra = {}) => ({
  scannedAt: Date.now() - ageMs,
  quote: { price: 10 },
  advice: { score: 12, action: 'watch' },
  ...extra,
})

test('一分钟内的快照可以复用', () => {
  assert.equal(scoreSnapshotUsable(snapshot(30_000)), true)
})

test('超过一分钟的快照不复用（要重新取行情计算）', () => {
  assert.equal(scoreSnapshotUsable(snapshot(5 * 60_000)), false)
})

test('缺建议或行情的快照不复用', () => {
  assert.equal(scoreSnapshotUsable(snapshot(1_000, { advice: null })), false)
  assert.equal(scoreSnapshotUsable(snapshot(1_000, { quote: null })), false)
  assert.equal(scoreSnapshotUsable(null), false)
})

test('批次详情手动算出的分数优先于批次里留档的旧分数', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('const shown = scoreRow || own'), '手动计算的结果应优先展示')
  assert.ok(!source.includes('const shown = own ? { score: member.score'), '不能再让旧分数盖住手动计算结果')
  assert.ok(source.includes('const techShown = freshTech != null ? freshTech : member.techScore'))
})
