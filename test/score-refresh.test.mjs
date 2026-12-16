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

test('批次详情把筛选时的历史分和最近一次手工计算的分拆成两列展示', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.ok(source.includes('const histScore = Number.isFinite(member.techScore) ? member.techScore : null'))
  assert.ok(source.includes('const manualScore = manualRow && Number.isFinite(manualRow.score) ? manualRow.score : null'))
  assert.ok(source.includes("t('pick.historyScore')") && source.includes("t('pick.manualScore')"))
  assert.ok(source.includes("pickDayLabel(batch.tradeDate)"))
})
