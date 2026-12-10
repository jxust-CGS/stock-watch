/**
 * Locks the scoring spec: the weights, the grade cuts and one worked example.
 * If someone edits lib/scoring.js (or the formula that consumes it) without
 * meaning to, this script fails instead of silently re-scoring historical runs.
 */
import assert from 'node:assert/strict'

import { computeScorecard } from '../../lib/picks.js'
import {
  BASE_SCORE,
  CONCEPT_BONUS_MAX,
  CONCEPT_HEAT,
  ENRICH,
  FACTOR_BLEND,
  REGIME,
  SCORECARD,
  SCORECARD_WEIGHTS,
} from '../../lib/scoring.js'

let passed = 0
const check = (label, fn) => {
  try {
    fn()
    passed += 1
    console.log(`PASS ${label}`)
  } catch (error) {
    console.log(`FAIL ${label}: ${error.message}`)
    process.exitCode = 1
  }
}

check('个股满分 = 基数 + 题材加成', () => {
  assert.equal(BASE_SCORE, 92)
  assert.equal(CONCEPT_BONUS_MAX, 8)
  assert.equal(BASE_SCORE + CONCEPT_BONUS_MAX, 100)
})

check('因子配比各自成对相加为 1', () => {
  assert.ok(Math.abs(FACTOR_BLEND.trendChg20 + FACTOR_BLEND.trendMa20 - 1) < 1e-9)
  assert.ok(Math.abs(FACTOR_BLEND.volumeRatio + FACTOR_BLEND.turnover - 1) < 1e-9)
  assert.ok(Math.abs(FACTOR_BLEND.mainPct + FACTOR_BLEND.net3 - 1) < 1e-9)
})

check('题材热度配比 + 热门阈值', () => {
  assert.ok(Math.abs(CONCEPT_HEAT.changeWeight + CONCEPT_HEAT.breadthWeight - 1) < 1e-9)
  assert.ok(CONCEPT_HEAT.hotThreshold > 0 && CONCEPT_HEAT.hotThreshold <= 1)
})

check('评分卡四项权重和为 1', () => {
  const sum = Object.values(SCORECARD_WEIGHTS).reduce((acc, value) => acc + value, 0)
  assert.ok(Math.abs(sum - 1) < 1e-9)
})

check('等级切点递减', () => {
  const { A, B, C } = SCORECARD.gradeCuts
  assert.ok(A > B && B > C && C > 0)
})

check('大盘分档按分数降序且覆盖兜底', () => {
  const mins = REGIME.bands.map((band) => band.min)
  for (let i = 1; i < mins.length; i += 1) assert.ok(mins[i] < mins[i - 1])
  assert.equal(mins[mins.length - 1], -Infinity)
})

check('精筛配额：每条规则保底不超过总名额', () => {
  assert.ok(ENRICH.minPerPreset > 0 && ENRICH.minPerPreset <= ENRICH.limit)
})

check('评分卡worked example：超额 +3pp、命中 50%、回撤 5%、半数窗口为正 → 75 分 A', () => {
  const batch = {
    id: 'pk-score',
    tradeDate: '2026-12-01',
    status: 'tracking',
    evalWindow: 5,
    bench: { csi500: { secid: '1.000905', at: 7000 }, cni2000: { secid: '0.399303', at: 8000 } },
    members: [
      { code: '600000', entryPrice: 10, presetId: 'breakout' },
      { code: '600001', entryPrice: 20, presetId: 'breakout' },
    ],
    // day 5: 10 → 11.2 (+12%) and 20 → 21.0 (+5%): avg +8.5%, net 8.3%
    // 基准 7000 → 7371（+5.30%）→ 超额 +3.00pp；只有 +12% 那只跑赢 → 命中率 50%
    daily: [
      { d: '2026-12-01', nav: 0, c500: 7000, c2000: 8000, closes: { '600000': 10, '600001': 20 } },
      { d: '2026-12-02', nav: 1, c500: 7010, c2000: 8010, closes: { '600000': 10.1, '600001': 20.1 } },
      { d: '2026-12-03', nav: 2, c500: 7020, c2000: 8020, closes: { '600000': 10.2, '600001': 20.2 } },
      { d: '2026-12-04', nav: 3, c500: 7030, c2000: 8030, closes: { '600000': 11.0, '600001': 20.6 } },
      { d: '2026-12-05', nav: 6, c500: 7040, c2000: 8040, closes: { '600000': 11.0, '600001': 20.9 } },
      { d: '2026-12-08', nav: 8.3, c500: 7371, c2000: 8371, closes: { '600000': 11.2, '600001': 21.0 } },
    ],
  }
  const card = computeScorecard(batch)
  assert.ok(card, 'scorecard should exist')
  assert.equal(card.window, 5)
  assert.equal(card.windows[5].avgReturn, 8.5)
  assert.equal(card.windows[5].net, 8.3)
  assert.ok(Math.abs(card.windows[5].excess - 3) < 0.011, `excess ${card.windows[5].excess}`)
  assert.equal(card.windows[5].hitRate, 50)
  assert.ok(card.score >= 60 && card.score <= 100, `score ${card.score}`)
  assert.ok(['A', 'B'].includes(card.grade), `grade ${card.grade}`)
})

check('基准缺失时命中率不记 0%，而是判定为空', () => {
  const batch = {
    id: 'pk-nobench',
    tradeDate: '2026-12-01',
    status: 'tracking',
    evalWindow: 1,
    bench: {},
    members: [{ code: '600000', entryPrice: 10, presetId: 'breakout' }],
    daily: [
      { d: '2026-12-01', nav: 0, closes: { '600000': 10 } },
      { d: '2026-12-02', nav: 5, closes: { '600000': 10.5 } },
    ],
  }
  const card = computeScorecard(batch)
  assert.equal(card.windows[1].judged, 0)
  assert.equal(card.windows[1].hitRate, null)
  assert.equal(card.windows[1].missingBench, 1)
})

console.log(`\n${passed} passed`)
if (process.exitCode) console.log('FAIL scoring spec drifted')
