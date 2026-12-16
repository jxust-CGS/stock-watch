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
  assert.ok(source.includes('member.band && Number.isFinite(member.score)'))
  assert.ok(source.includes('const manualScore = manualRow && Number.isFinite(manualRow.score) ? manualRow.score : null'))
  assert.ok(source.includes("t('pick.historyScore')") && source.includes("t('pick.manualScore')"))
  assert.ok(source.includes('pickDayLabel(batch.tradeDate)'))
})

test('手工评分按批次保存在本机，切换批次或刷新页面后仍可见', () => {
  const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8')
  assert.ok(source.includes("const MANUAL_SCORES_KEY = 'stock-watch.pick-manual-scores'"))
  assert.ok(source.includes('pickStudio.manualScores'))
  assert.ok(source.includes('saveManualScores'))
  assert.ok(!source.includes('setScores({})') && !source.includes('setScoreAt(0)'))
})

test('选股自动成员映射保留 techScore，供历史分列读取', () => {
  const source = readFileSync(new URL('../lib/screen.js', import.meta.url), 'utf8')
  assert.ok(source.includes('techScore: item.tech && Number.isFinite(item.tech.score) ? item.tech.score : null'))
  const index = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  assert.ok(index.includes('techScore: Number.isFinite(member.techScore)'))
})
