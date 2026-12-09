import test from 'node:test'
import assert from 'node:assert/strict'

import {
  BACKTEST_WINDOWS,
  coverage,
  judgeLiveDecisions,
  replayRuleSet,
} from '../lib/backtest.js'

function dateAt(offset) {
  const date = new Date(Date.UTC(2026, 0, 1))
  date.setUTCDate(date.getUTCDate() + offset)
  return date.toISOString().slice(0, 10)
}

function barSeries(closes, volumes) {
  return closes.map((close, index) => {
    const prev = index > 0 ? closes[index - 1] : close
    return {
      date: dateAt(index),
      open: prev,
      close,
      high: Math.max(prev, close),
      low: Math.min(prev, close),
      volume: volumes ? volumes[index] : 1_000_000,
    }
  })
}

function ruleSetOf(rules) {
  return {
    id: 'rs-test',
    name: '回测测试集',
    rules: rules.map((rule, index) => ({ id: `r${index}`, enabled: true, ...rule })),
  }
}

test('replayRuleSet judges next-open entries against the benchmark', () => {
  // Flat, then a +3% day followed by a steady drift so T+1 beats the benchmark.
  const closes = []
  let price = 100
  for (let i = 0; i < 60; i += 1) {
    if (i < 40) price *= 1.0005
    else if (i === 40) price *= 1.03
    else price *= 1.01
    closes.push(Number(price.toFixed(4)))
  }
  const stock = { code: '600519', name: '贵州茅台', kind: 'astock', secid: '1.600519' }
  const benchBars = barSeries(closes.map(() => 100))
  const result = replayRuleSet({
    ruleSet: ruleSetOf([{ kind: 'price-jump', params: { jumpPct: 2, scope: 'abs' }, data: ['quotes'] }]),
    stocks: [stock],
    barsByCode: { '600519': barSeries(closes) },
    benchBars,
    days: 45,
    windows: BACKTEST_WINDOWS,
  })

  assert.equal(result.empty, false)
  assert.ok(result.stats.events >= 1)
  const event = result.events[result.events.length - 1]
  assert.equal(event.action, 'add')
  const t1 = event.windows['1']
  assert.ok(t1, 'T+1 window is judged')
  assert.ok(t1.stockReturn > 0)
  assert.ok(t1.excess > 0)
  assert.ok(result.stats.byWindow['1'].judged >= 1)
  assert.ok(result.stats.strategy.equity.length > 1)
  assert.ok(result.stats.strategy.maxDrawdown <= 0)
  assert.equal(result.params.entry, 'next-open')
})

test('coverage reports rule kinds the replay cannot exercise', () => {
  const result = coverage(
    ruleSetOf([
      { kind: 'price-jump', params: {}, data: ['quotes'] },
      { kind: 'sector-cluster', params: {}, data: ['boards'] },
      { kind: 'key-slot', params: {}, data: [] },
      { kind: 'limit-breadth', params: {}, data: ['limits'] },
    ]),
  )
  assert.deepEqual(
    result.available.map((item) => item.kind),
    ['price-jump'],
  )
  assert.deepEqual(
    result.skipped.map((item) => item.kind).sort(),
    ['key-slot', 'limit-breadth', 'sector-cluster'],
  )
})

test('judgeLiveDecisions reuses the forward-return contract', () => {
  const closes = [100, 102, 104, 106, 108]
  const bars = barSeries(closes)
  const benchBars = barSeries(closes.map(() => 100))
  const at = Date.parse(`${dateAt(0)}T10:30:00+08:00`)
  const judged = judgeLiveDecisions({
    at,
    decisions: [{ code: '600519', action: 'add', price: 100 }],
    barsByCode: { '600519': bars },
    benchBars,
    windows: [1, 3],
  })
  assert.equal(judged.entryDate, dateAt(0))
  assert.equal(judged.rows.length, 1)
  const windows = judged.rows[0].windows
  assert.ok(windows['1'].excess > 0)
  assert.equal(windows['1'].hit, true)
})

test('replayRuleSet reports an empty replay without history', () => {
  const result = replayRuleSet({
    ruleSet: ruleSetOf([{ kind: 'price-jump', params: {}, data: ['quotes'] }]),
    stocks: [{ code: '600519', name: '贵州茅台', kind: 'astock' }],
    barsByCode: {},
    benchBars: [],
  })
  assert.equal(result.empty, true)
})
