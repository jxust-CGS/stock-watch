import test from 'node:test'
import assert from 'node:assert/strict'

import {
  ACTION_TARGET,
  applyTrade,
  computeRisk,
  decorateStocks,
  lotSize,
  normalizePortfolio,
  planFor,
  todayBuys,
  tradeStats,
} from '../lib/portfolio.js'

function stock(overrides = {}) {
  return {
    code: '600519',
    name: '贵州茅台',
    kind: 'astock',
    quote: { price: 100, prevClose: 98 },
    advice: { action: 'hold', summary: '趋势向上' },
    forecast: { intraday: { stop: 95, longTrigger: 102 }, levels: [{ kind: 'pressure', price: 110 }] },
    boards: [{ name: '白酒' }],
    ...overrides,
  }
}

test('normalizePortfolio drops empty positions and keeps valid trades', () => {
  const book = normalizePortfolio({
    positions: {
      '600519': { qty: 100, cost: 90.123 },
      '000063': { qty: 0, cost: 20 },
    },
    trades: [{ code: '600519', side: 'buy', price: 90, qty: 100, at: 1 }],
  })
  assert.deepEqual(Object.keys(book.positions), ['600519'])
  assert.equal(book.positions['600519'].cost, 90.123)
  assert.equal(book.trades.length, 1)
  assert.equal(book.trades[0].side, 'buy')
})

test('decorateStocks marks value, pnl and weight', () => {
  const book = normalizePortfolio({ positions: { '600519': { qty: 200, cost: 90 } } })
  const result = decorateStocks([stock(), stock({ code: '000063', name: '中兴通讯', quote: { price: 50, prevClose: 49 }, boards: [] })], book)
  const held = result.stocks[0].holding
  assert.equal(held.qty, 200)
  assert.equal(held.value, 20000)
  assert.equal(held.pnl, 2000)
  assert.equal(held.pnlPct, 11.11)
  assert.equal(held.weight, 100)
  assert.equal(result.stocks[1].holding, null)
  assert.equal(result.summary.count, 1)
  assert.equal(result.summary.pnl, 2000)
})

test('planFor rounds to board lots and respects T+1 sells', () => {
  const book = normalizePortfolio({ positions: { '600519': { qty: 1000, cost: 90 } } })
  const decorated = decorateStocks([stock({ advice: { action: 'avoid' } })], book)
  const plan = planFor(decorated.stocks[0], book, decorated.summary)
  assert.equal(plan.side, 'reduce')
  assert.equal(plan.shares % 100, 0)
  assert.ok(plan.shares > 0)
  assert.ok(plan.invalidation > 0)

  const withTodayBuy = normalizePortfolio({
    positions: { '600519': { qty: 100, cost: 90 } },
    trades: [{ code: '600519', side: 'buy', price: 100, qty: 100, at: Date.now() }],
  })
  assert.equal(todayBuys(withTodayBuy, '600519'), 100)
  const decorated2 = decorateStocks([stock({ advice: { action: 'avoid' } })], withTodayBuy)
  const plan2 = planFor(decorated2.stocks[0], withTodayBuy, decorated2.summary)
  assert.equal(plan2.side, 'hold')
  assert.equal(plan2.shares, 0)

  const hk = planFor({ ...stock(), kind: 'hk', quote: { price: 20, prevClose: 19.8 } }, normalizePortfolio({}), { marketValue: 0 })
  assert.equal(hk.lot, lotSize('hk'))
})

test('planFor never flips the advice direction', () => {
  // Held but underweight versus the trim target: still a sell, never a buy.
  const book = normalizePortfolio({ positions: { '513890': { qty: 1000, cost: 1 } } })
  const trim = planFor(
    { code: '513890', kind: 'etf', quote: { price: 1 }, advice: { action: 'trim' }, forecast: { intraday: { stop: 0.9 } } },
    book,
    { marketValue: 100_000 },
  )
  assert.equal(trim.side, 'reduce')
  assert.ok(trim.shares >= 100)
  assert.ok(trim.deltaWeight < 0)

  // Overweight versus the add target: the room is gone, so hold instead of adding.
  const add = planFor(
    { code: '513890', kind: 'etf', quote: { price: 1 }, advice: { action: 'add' }, forecast: { intraday: { stop: 0.9 } } },
    normalizePortfolio({ positions: { '513890': { qty: 80_000, cost: 1 } } }),
    { marketValue: 100_000 },
  )
  assert.equal(add.side, 'hold')
  assert.equal(add.shares, 0)
})

test('applyTrade folds buys into the average cost and validates sells', () => {
  const state = { stocks: [stock()], snapshots: { '600519': { quote: { price: 101 }, advice: { action: 'add' }, scannedAt: 1 } } }
  const first = applyTrade(state, { code: '600519', side: 'buy', price: 90, qty: 100 })
  assert.equal(first.position.qty, 100)
  assert.equal(first.position.cost, 90)
  // Buying 11% below the advised price is directionally right but shows a late/chasing gap.
  assert.equal(first.trade.verdict, 'chased')
  assert.ok(Math.abs(first.trade.deviationPct) > 1.5)
  const second = applyTrade(state, { code: '600519', side: 'buy', price: 110, qty: 100 })
  assert.equal(second.position.qty, 200)
  assert.equal(second.position.cost, 100)
  const sold = applyTrade(state, { code: '600519', side: 'sell', price: 120, qty: 50 })
  assert.equal(sold.position.qty, 150)
  assert.throws(() => applyTrade(state, { code: '600519', side: 'sell', price: 120, qty: 999 }), /超过当前持仓/)
  assert.equal(tradeStats(state.portfolio).count, 3)
})

test('computeRisk reports concentration, buckets and drawdown', () => {
  const flat = [100, 101, 100, 102, 101, 103, 102, 104, 103, 105, 104, 106, 105, 107]
    .map((close, index) => ({ date: `2026-11-${String(index + 1).padStart(2, '0')}`, close }))
  const wobble = [50, 49, 51, 48, 52, 47, 53, 46, 54, 45, 55, 44, 56, 43]
    .map((close, index) => ({ date: `2026-11-${String(index + 1).padStart(2, '0')}`, close }))
  const book = normalizePortfolio({
    positions: {
      '600519': { qty: 100, cost: 50 },
      '000063': { qty: 100, cost: 50 },
    },
  })
  const decorated = decorateStocks(
    [stock({ quote: { price: 100, prevClose: 99 } }), stock({ code: '000063', name: '中兴通讯', quote: { price: 50, prevClose: 49 }, boards: [{ name: '通信' }] })],
    book,
  )
  const risk = computeRisk({ stocks: decorated.stocks, portfolio: book, barsByCode: { '600519': flat, '000063': wobble } })
  assert.equal(risk.empty, false)
  assert.equal(risk.count, 2)
  // 100*100 vs 50*100 -> weights 2/3 and 1/3
  assert.ok(risk.single.hhi > 0.5 && risk.single.hhi < 0.6)
  assert.equal(risk.single.top.length, 2)
  assert.ok(risk.industry.top.some((entry) => entry.name === '通信'))
  assert.ok(risk.industry.hhi > 0.5)
  assert.ok(typeof risk.correlation.avg === 'number')
  assert.ok(risk.drawdown <= 0)
  assert.ok(risk.volatility > 0)

  const empty = computeRisk({ stocks: [], portfolio: normalizePortfolio({}), barsByCode: {} })
  assert.equal(empty.empty, true)
  assert.equal(empty.single.hhi, null)
})

test('ACTION_TARGET covers every action', () => {
  for (const action of ['add', 'hold', 'watch', 'trim', 'avoid']) {
    assert.ok(ACTION_TARGET[action] >= 0)
  }
})
