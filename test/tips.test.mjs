import test from 'node:test'
import assert from 'node:assert/strict'

import { buildTips } from '../lib/tips.js'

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
