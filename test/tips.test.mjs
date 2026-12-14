import test from 'node:test'
import assert from 'node:assert/strict'

import { buildTips, evaluateTipLog } from '../lib/tips.js'

const base = {
  quote: { price: 10, high: 10.4, low: 9.9, preClose: 10, volRatio: 1.6, turnover: 3 },
  trend: { ma5: 10.2, ma20: 9.8, rsi14: 60 },
  holding: { qty: 1000, cost: 9.5 },
  plan: null,
  market: { score: 5 },
  kind: 'astock',
}

test('振幅够大且有底仓时给做 T 方案', () => {
  const tips = buildTips(base)
  assert.equal(tips.kind, 't-trade')
  assert.ok(tips.levels.length >= 2)
  assert.equal(tips.order.side, 'sell')
  assert.equal(tips.order.qty, 300)
  assert.equal(tips.condition.indicator, 'price')
  assert.match(tips.order.text, /条件单/)
  assert.ok(tips.invalidation.length > 0)
})

test('做 T 的卖出价不会越过涨停、接回价不低于跌停', () => {
  const tips = buildTips({ ...base, quote: { ...base.quote, price: 10.95, high: 11.3, low: 9.6 } })
  const sell = tips.levels[0].price
  assert.ok(sell <= 11, `sell ${sell} should be clamped to limit up`)
  const buy = tips.levels[1].price
  assert.ok(buy > 0)
})

test('跌破 MA5 且放量时给减仓', () => {
  const tips = buildTips({
    ...base,
    quote: { ...base.quote, price: 9.7, high: 9.76, low: 9.64, volRatio: 2.2 },
    trend: { ma5: 10.2, ma20: 9.4, rsi14: 55 },
  })
  assert.equal(tips.kind, 'trim')
  assert.equal(tips.order.side, 'sell')
  assert.ok(tips.order.qty >= 100)
})

test('趋势向上且仓位有空间时给加仓', () => {
  const tips = buildTips({
    ...base,
    quote: { ...base.quote, price: 10, high: 10.05, low: 9.98, volRatio: 0.8 },
    trend: { ma5: 9.7, ma20: 9.5, rsi14: 58 },
  })
  assert.equal(tips.kind, 'add')
  assert.equal(tips.order.side, 'buy')
  assert.ok(tips.levels[0].price <= 10)
})

test('没有持仓、波动也小时只给观察位', () => {
  const tips = buildTips({
    quote: { price: 10, high: 10.03, low: 9.98, preClose: 10, volRatio: 0.6 },
    trend: { ma5: 10.1, ma20: 9.9, rsi14: 50 },
    holding: null,
    plan: null,
    market: { score: 0 },
    kind: 'astock',
  })
  assert.equal(tips.kind, 'watch')
  assert.equal(tips.order, null)
  assert.ok(tips.levels.some((item) => item.label.includes('MA') || item.label.includes('分界')))
})

test('没有行情时给出可读的兜底', () => {
  const tips = buildTips({ quote: null, trend: null, holding: base.holding, kind: 'astock' })
  assert.equal(tips.kind, 'watch')
  assert.equal(tips.title, '暂无有效行情')
  assert.deepEqual(tips.levels, [])
})


test('evaluateTipLog: 方向收益与噪声带', () => {
  const entries = [
    { code: '600570', day: '2026-12-10', kind: 'add', price: 20 },
    { code: '600571', day: '2026-12-10', kind: 'trim', price: 20 },
    { code: '600572', day: '2026-12-10', kind: 'add', price: 10 },
    { code: '600573', day: '2026-12-10', kind: 'watch', price: 10 },
    { code: '600574', day: '2026-12-10', kind: 'add', price: 10 },
  ]
  const barMap = {
    '600570': [{ date: '2026-12-10', close: 20 }, { date: '2026-12-11', close: 20.4 }],
    '600571': [{ date: '2026-12-10', close: 20 }, { date: '2026-12-11', close: 19.6 }],
    '600572': [{ date: '2026-12-11', close: 10.02 }],
    '600574': [{ date: '2026-12-10', close: 10 }],
  }
  const stats = evaluateTipLog(entries, barMap, { noiseBand: 0.3 })
  assert.equal(stats.total, 4)
  assert.equal(stats.evaluated, 3)
  // add +2% 命中；trim 在 -2% 时反向计 +2% 命中；+0.2% 落在噪声带内不算命中
  assert.equal(stats.hitRate, 66.7)
  const add = stats.byKind.find((item) => item.kind === 'add')
  const trim = stats.byKind.find((item) => item.kind === 'trim')
  assert.equal(add.n, 2)
  assert.equal(trim.n, 1)
  assert.equal(trim.avgRet, 2)
})

test('evaluateTipLog: 无后续日线时不计入命中率', () => {
  const stats = evaluateTipLog([{ code: '600570', day: '2026-12-10', kind: 'add', price: 20 }], { '600570': [] })
  assert.equal(stats.total, 1)
  assert.equal(stats.evaluated, 0)
  assert.equal(stats.hitRate, null)
})

test('evaluateTipLog: 按周聚合（周一起始、倒序、同一周合并）', () => {
  const entries = [
    { code: '600570', day: '2026-12-01', kind: 'add', price: 10 },
    { code: '600570', day: '2026-12-08', kind: 'add', price: 10 },
    { code: '600570', day: '2026-12-10', kind: 'add', price: 10 },
  ]
  const bars = [
    { date: '2026-12-01', close: 10 },
    { date: '2026-12-02', close: 10.5 },
    { date: '2026-12-08', close: 10 },
    { date: '2026-12-09', close: 10.5 },
    { date: '2026-12-10', close: 10 },
    { date: '2026-12-11', close: 10.1 },
  ]
  const stats = evaluateTipLog(entries, { '600570': bars }, { noiseBand: 0.3 })
  assert.deepEqual(
    stats.byWeek.map((row) => row.week),
    ['2026-12-07', '2026-11-30'],
  )
  assert.equal(stats.byWeek[0].n, 2)
  assert.equal(stats.byWeek[1].n, 1)
})
