import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_PRINCIPLES,
  TRADING,
  computeEquity,
  computeTraderStats,
  createTraderEngine,
  dayKey,
  evaluateTrigger,
  executeTrade,
  feeBreakdown,
  feeFor,
  isTraderSession,
  limitPctForCode,
  normalizeTrader,
  parseDecision,
  BUILTIN_TRADERS,
  seedBuiltinTraders,
} from '../lib/traders.js'

function sampleTrader(overrides = {}) {
  return normalizeTrader({
    id: 'trader-test',
    name: '测试交易员',
    provider: 'mock',
    model: 'mock-1',
    initialCapital: 100000,
    maxPositions: 2,
    positionPct: 50,
    pickLimit: 5,
    markets: ['main', 'gem', 'star'],
    ...overrides,
  })
}

test('normalizeTrader applies defaults and bounds', () => {
  const trader = normalizeTrader({ name: '  ' })
  assert.equal(trader.name, '未命名交易员')
  assert.equal(trader.initialCapital, 100000)
  assert.equal(trader.cash, 100000)
  assert.deepEqual(trader.markets, ['main', 'gem', 'star'])
  assert.equal(trader.intervalMin, 15)
  assert.equal(trader.maxPositions, 3)
  assert.equal(trader.positionPct, 30)
  assert.equal(trader.pickLimit, 8)
  assert.equal(trader.principles, DEFAULT_PRINCIPLES)
  assert.equal(trader.equity.length, 1)

  const clamped = normalizeTrader({ initialCapital: 1, intervalMin: 999, positionPct: 200, maxPositions: 0, markets: ['bogus'] })
  assert.equal(clamped.initialCapital, 10000)
  assert.equal(clamped.intervalMin, 240)
  assert.equal(clamped.positionPct, 100)
  assert.equal(clamped.maxPositions, 1)
  assert.deepEqual(clamped.markets, ['main', 'gem', 'star'])
})

test('parseDecision accepts fenced JSON, aliases and Chinese sides', () => {
  const parsed = parseDecision(
    '```json\n{"analysis":"偏强","trades":[{"code":"300308","side":"买入","qty":200,"reason":"突破"},{"code":"600519","action":"sell","qty":100,"reason":"止盈"}],"orders":[{"code":"600519","side":"buy","trigger":"<=","price":1400,"qty":100,"reason":"回踩"}],"principles":"新原则，足够长的一段交易原则文本用于测试自我更新。"}\n```',
  )
  assert.equal(parsed.analysis, '偏强')
  assert.equal(parsed.trades.length, 2)
  assert.equal(parsed.trades[0].side, 'buy')
  assert.equal(parsed.trades[0].qty, 200)
  assert.equal(parsed.trades[1].side, 'sell')
  assert.equal(parsed.orders.length, 1)
  assert.equal(parsed.orders[0].trigger, 'lte')
  assert.equal(parsed.orders[0].price, 1400)
  assert.ok(parsed.principles.startsWith('新原则'))

  assert.throws(() => parseDecision('not json'), /不是有效的 JSON|JSON 解析失败/)
  assert.throws(() => parseDecision(''), /没有返回内容/)
})

test('feeFor charges commission with a minimum and stamp duty on sells', () => {
  assert.equal(feeFor('buy', 10000), 5.1) // 5 commission + 0.1 transfer
  assert.equal(feeFor('sell', 10000), 10.1) // 5 commission + 0.1 transfer + 5 stamp
  assert.equal(feeFor('buy', 100000), 26) // 25 + 1 transfer
  assert.equal(feeFor('sell', 100000), 76) // 25 + 1 + 50 stamp
  assert.deepEqual(feeBreakdown('sell', 100000), { commission: 25, transfer: 1, stamp: 50, total: 76 })
  // ETFs/funds/bonds skip transfer and stamp duty.
  assert.equal(feeFor('sell', 100000, { kind: 'etf' }), 25)
})

test('limit rules: 10% main board, 20% GEM/STAR', () => {
  assert.equal(limitPctForCode('600519', 'main'), 10)
  assert.equal(limitPctForCode('300308', 'gem'), 20)
  assert.equal(limitPctForCode('688981', 'star'), 20)
  assert.equal(limitPctForCode('300308'), 20)
  assert.equal(limitPctForCode('600519', 'main', '*ST测试'), 5)
  assert.equal(limitPctForCode('300308', 'gem', 'ST测试'), 20) // GEM/STAR keeps 20% even when ST
  assert.equal(limitPctForCode('300999', 'gem', 'C测试'), null) // new listings have no price limit
  assert.equal(limitPctForCode('600999', 'main', 'N测试'), null) // main-board IPOs also have no limit for the first 5 sessions
  assert.equal(limitPctForCode('600999', 'main', 'C测试'), null)
  assert.equal(limitPctForCode('688999', 'star', 'N测试'), null)
})

test('executeTrade buys with slippage and fees, then T+1 blocks the same-day sell', () => {
  const trader = sampleTrader()
  const quote = { code: '300308', name: '中际旭创', price: 100, prevClose: 99, secid: '0.300308' }
  const at = new Date(2026, 11, 14, 10, 0).getTime()
  const trade = executeTrade(trader, quote, { code: '300308', side: 'buy', qty: 100, reason: '突破买入' }, { at, quotes: new Map([['300308', quote]]) })
  const fillPrice = 100 * (1 + TRADING.slippageRate)
  assert.equal(trade.price, Math.round(fillPrice * 10000) / 10000)
  assert.equal(trade.qty, 100)
  assert.equal(trade.fee, 5.1)
  assert.equal(trade.fees.commission, 5)
  assert.equal(trade.fees.transfer, 0.1)
  assert.ok(trader.cash < 100000)
  assert.equal(trader.positions['300308'].qty, 100)
  assert.equal(trader.dayBuys.qty['300308'], 100)
  assert.ok(trader.positions['300308'].avgCost > fillPrice) // commission is included in cost

  assert.throws(
    () => executeTrade(trader, quote, { code: '300308', side: 'sell', qty: 100, reason: '当日卖出' }, { at, quotes: new Map([['300308', quote]]) }),
    /T\+1/,
  )

  // Next trading day the position is sellable.
  const nextDay = new Date(2026, 11, 15, 10, 0).getTime()
  const sellQuote = { ...quote, price: 110, prevClose: 100 }
  const sell = executeTrade(trader, sellQuote, { code: '300308', side: 'sell', qty: 100, reason: '止盈' }, { at: nextDay })
  assert.equal(sell.side, 'sell')
  assert.equal(sell.realizedPnl > 0, true)
  assert.equal(trader.positions['300308'], undefined)
  assert.ok(trader.cash > 100000)
  assert.equal(trader.feesTotal, Math.round((5.1 + sell.fee) * 100) / 100)
})

test('executeTrade enforces limit-up, limit-down, lot size, available cash and position cap', () => {
  const at = new Date(2026, 11, 14, 10, 0).getTime()
  const trader = sampleTrader()
  const up = { code: '300308', name: '中际旭创', price: 120, prevClose: 100, secid: '0.300308' }
  assert.throws(
    () => executeTrade(trader, up, { code: '300308', side: 'buy', qty: 100 }, { at }),
    /涨停不买/,
  )
  assert.throws(
    () => executeTrade(trader, { code: '600519', price: 10, prevClose: 10 }, { code: '600519', side: 'buy', qty: 150 }, { at }),
    /100 股的整数倍/,
  )
  // Position cap rejects oversized orders instead of shrinking them.
  const quote = { code: '300308', name: '中际旭创', price: 10, prevClose: 10, secid: '0.300308' }
  assert.throws(
    () => executeTrade(trader, quote, { code: '300308', side: 'buy', qty: 10000 }, { at, quotes: new Map([['300308', quote]]) }),
    /超出单票仓位上限/,
  )
  const trade = executeTrade(trader, quote, { code: '300308', side: 'buy', qty: 1000 }, { at, quotes: new Map([['300308', quote]]) })
  assert.equal(trade.qty, 1000)

  // Cash shortfall rejects the order instead of reducing the quantity.
  const poor = sampleTrader({ positionPct: 100 })
  executeTrade(poor, quote, { code: '300308', side: 'buy', qty: 9000 }, { at })
  assert.throws(
    () => executeTrade(poor, { code: '000001', price: 10, prevClose: 10, name: '平安银行' }, { code: '000001', side: 'buy', qty: 2000 }, { at }),
    /可用资金不足/,
  )

  // Max positions prevents opening a third stock (maxPositions=2).
  const another = sampleTrader({ maxPositions: 2 })
  executeTrade(another, { code: '600519', price: 10, prevClose: 10, name: '甲' }, { code: '600519', side: 'buy', qty: 100 }, { at })
  executeTrade(another, { code: '000001', price: 10, prevClose: 10, name: '乙' }, { code: '000001', side: 'buy', qty: 100 }, { at })
  assert.throws(
    () => executeTrade(another, { code: '300308', price: 10, prevClose: 10, name: '丙' }, { code: '300308', side: 'buy', qty: 100 }, { at }),
    /持仓数量已达上限/,
  )

  // Limit-down blocks sells.
  const holder = sampleTrader()
  executeTrade(holder, { code: '600519', price: 10, prevClose: 10, name: '甲' }, { code: '600519', side: 'buy', qty: 100 }, { at })
  assert.throws(
    () => executeTrade(holder, { code: '600519', price: 9, prevClose: 10, name: '甲' }, { code: '600519', side: 'sell', qty: 100 }, { at: at + 1000 }),
    /跌停不卖/,
  )
})

test('executeTrade mirrors real trading rules: suspension, session, limit price, ST, new listings, STAR lots, odd-lot sells', () => {
  const at = new Date(2026, 11, 14, 10, 0).getTime()
  const base = { code: '600519', name: '贵州茅台', price: 100, prevClose: 99, volume: 1000, amount: 100000 }
  const buy = (trader, quote, extra = {}, context = {}) => executeTrade(
    trader,
    quote,
    { code: quote.code, side: 'buy', qty: 100, ...extra },
    { at, ...context },
  )

  // Suspended stocks cannot trade.
  assert.throws(() => buy(sampleTrader(), { ...base, volume: 0, amount: 0 }), /停牌/)
  // Orders outside the A-share session are rejected; manual runs follow the same rule.
  const lunch = new Date(2026, 11, 14, 12, 0).getTime()
  assert.throws(() => buy(sampleTrader(), base, {}, { at: lunch }), /非交易时段/)
  // Limit prices must be executable and inside the daily price limit.
  assert.throws(() => buy(sampleTrader(), base, { price: 99 }), /限价低于现价/)
  assert.throws(() => buy(sampleTrader(), base, { price: 120 }), /委托价高于涨停价/)
  const limited = buy(sampleTrader(), base, { price: 100.02 })
  assert.equal(limited.price, 100.02)
  assert.equal(limited.limitPrice, 100.02)
  // Main-board ST has a 5% limit, so 10.5 from a 10.00 close is limit-up.
  assert.throws(
    () => buy(sampleTrader(), { code: '600001', name: '*ST示例', price: 10.5, prevClose: 10 }),
    /涨停不买/,
  )
  // GEM new listings (N/C prefix) trade without a daily price limit.
  const newListing = buy(sampleTrader(), { code: '300999', name: 'C示例', price: 30, prevClose: 10 })
  assert.equal(newListing.qty, 100)
  // STAR market requires at least 200 shares per buy order.
  const star = { code: '688981', name: '中芯国际', price: 50, prevClose: 50 }
  assert.throws(() => buy(sampleTrader(), star), /科创板单笔买入不少于 200 股/)
  assert.equal(buy(sampleTrader(), star, { qty: 201 }).qty, 201)

  // Odd-lot holdings must be sold in one go; a STAR balance under 200 is sold whole.
  const holder = sampleTrader()
  holder.positions['600519'] = { code: '600519', name: '贵州茅台', secid: '1.600519', qty: 350, avgCost: 10, lastPrice: 10, openedAt: at - 86400000, updatedAt: at - 86400000 }
  holder.dayBuys = { date: '', qty: {} }
  const sell = (qty, quote = base) => executeTrade(holder, quote, { code: quote.code, side: 'sell', qty }, { at })
  assert.throws(() => sell(250), /零股须一次性卖出/)
  assert.equal(sell(350).qty, 350)

  const serveLimit = new Date(2026, 11, 15, 10, 0).getTime()
  const seller = sampleTrader()
  executeTrade(seller, base, { code: '600519', side: 'buy', qty: 100 }, { at })
  assert.throws(
    () => executeTrade(seller, { ...base, price: 105, prevClose: 100 }, { code: '600519', side: 'sell', qty: 100, price: 108 }, { at: serveLimit }),
    /限价高于现价/,
  )

  const starHolder = sampleTrader()
  starHolder.positions['688981'] = { code: '688981', name: '中芯国际', secid: '1.688981', qty: 150, avgCost: 50, lastPrice: 50, openedAt: at - 86400000, updatedAt: at - 86400000 }
  starHolder.dayBuys = { date: '', qty: {} }
  const sellStar = (qty) => executeTrade(starHolder, star, { code: '688981', side: 'sell', qty }, { at })
  assert.throws(() => sellStar(100), /科创板单笔卖出不少于 200 股/)
  assert.equal(sellStar(150).qty, 150)
})

test('evaluateTrigger honours lte and gte', () => {
  assert.equal(evaluateTrigger({ trigger: 'lte', price: 10 }, 10), true)
  assert.equal(evaluateTrigger({ trigger: 'lte', price: 10 }, 9.5), true)
  assert.equal(evaluateTrigger({ trigger: 'lte', price: 10 }, 10.5), false)
  assert.equal(evaluateTrigger({ trigger: 'gte', price: 10 }, 10.5), true)
  assert.equal(evaluateTrigger({ trigger: 'gte', price: 10 }, 9.9), false)
  assert.equal(evaluateTrigger({ trigger: 'lte', price: 0 }, 10), false)
})

test('isTraderSession matches A-share morning and afternoon sessions', () => {
  assert.equal(isTraderSession(new Date(2026, 11, 14, 10, 0)), true) // Monday
  assert.equal(isTraderSession(new Date(2026, 11, 14, 12, 0)), false)
  assert.equal(isTraderSession(new Date(2026, 11, 14, 14, 30)), true)
  assert.equal(isTraderSession(new Date(2026, 11, 14, 15, 1)), false)
  assert.equal(isTraderSession(new Date(2026, 11, 13, 10, 0)), false) // Sunday
})

test('computeTraderStats derives return, win rate and max drawdown', () => {
  const trader = sampleTrader({
    equity: [
      { at: 1, value: 100000 },
      { at: 2, value: 120000 },
      { at: 3, value: 90000 },
      { at: 4, value: 110000 },
    ],
    trades: [
      { code: '600519', side: 'buy', price: 1500, qty: 100, realizedPnl: null },
      { code: '600519', side: 'sell', price: 1500, qty: 100, realizedPnl: 2000 },
      { code: '600519', side: 'sell', price: 1500, qty: 100, realizedPnl: -500 },
    ],
    realizedPnl: 1500,
    feesTotal: 30,
  })
  const stats = computeTraderStats(trader)
  assert.equal(stats.equity, 110000)
  assert.equal(stats.returnPct, 10)
  assert.equal(stats.closedTrades, 2)
  assert.equal(stats.winRate, 50)
  assert.equal(stats.maxDrawdownPct, 25)
  assert.equal(stats.feeTotal, undefined)
  assert.equal(stats.feesTotal, 30)
})

function mockSources(quotes, rows) {
  return {
    rank: async () => ({ rows, note: '' }),
    kline: async () => ({ bars: [], source: null }),
    quotes: async (list) => {
      const map = new Map()
      for (const item of list) {
        if (quotes[item.code]) map.set(item.code, { ...quotes[item.code] })
      }
      return { quotes: map, source: 'mock', missing: [], errors: [] }
    },
  }
}

function createHarness({ now, llmReply } = {}) {
  const state = {
    stocks: [{ code: '600519', name: '贵州茅台', secid: '1.600519', kind: 'astock' }],
    market: { regime: '偏强', score: 37, indices: [{ name: '上证指数', price: 3900, changePct: 0.5 }], updatedAt: Date.now() },
    traders: [],
  }
  let reply = llmReply ?? JSON.stringify({ analysis: '突破', trades: [], orders: [], principles: '' })
  const calls = { complete: 0, quotes: 0, rank: 0 }
  const quotes = {
    '300308': { code: '300308', name: '中际旭创', price: 100, prevClose: 99, changePct: 2.5, secid: '0.300308' },
    '688981': { code: '688981', name: '中芯国际', price: 50, prevClose: 49, changePct: 1, secid: '1.688981' },
    '600519': { code: '600519', name: '贵州茅台', price: 1500, prevClose: 1490, changePct: 0.5, secid: '1.600519' },
  }
  const rows = [
    { code: '300308', name: '中际旭创', secid: '0.300308', price: 100, preClose: 99, changePct: 2.5, amount: 5e9, turnoverRate: 3.1 },
    { code: '688981', name: '中芯国际', secid: '1.688981', price: 50, preClose: 49, changePct: 1, amount: 4e9, turnoverRate: 2.2 },
    // Must never be offered to the model: it is in the user's watchlist.
    { code: '600519', name: '贵州茅台', secid: '1.600519', price: 1500, preClose: 1490, changePct: 0.5, amount: 9e9 },
  ]
  const sources = mockSources(quotes, rows)
  const llm = {
    defaultSelection: () => ({ provider: 'mock', model: 'mock-1' }),
    complete: async () => {
      calls.complete += 1
      return reply
    },
  }
  const engine = createTraderEngine({
    getState: () => state,
    persist: () => {},
    sources,
    llm,
    now: typeof now === 'function' ? now : () => new Date(2026, 11, 14, 10, 0),
  })
  return {
    state,
    engine,
    sources,
    quotes,
    calls,
    setReply: (value) => {
      reply = value
    },
  }
}

test('engine: manual run selects candidates (watchlist excluded), executes trades and records the run', async () => {
  const harness = createHarness({
    llmReply: JSON.stringify({
      analysis: '中际旭创量价齐升',
      trades: [
        { code: '300308', side: 'buy', qty: 200, reason: '突破买入' },
        { code: '600519', side: 'buy', qty: 100, reason: '自选股不在范围' },
        { code: '300308', side: 'sell', qty: 100, reason: '无持仓' },
      ],
      orders: [{ code: '300308', side: 'buy', trigger: 'lte', price: 95, qty: 100, reason: '回踩加仓' }],
      principles: '新原则：只做多头排列的强势股。',
    }),
  })
  const { engine, state, calls } = harness
  const trader = engine.saveTrader({ name: '测试交易员', provider: 'mock', model: 'mock-1', initialCapital: 100000 })
  const result = await engine.runTrader(trader.id, { manual: true })
  assert.equal(result.run.ok, true)
  assert.equal(result.run.status, 'ok')
  assert.equal(result.run.trigger, '手动触发')
  assert.equal(calls.complete, 1)
  // Only the two non-watchlist rows were put in front of the model.
  const codes = result.run.candidates.map((item) => item.code)
  assert.deepEqual(codes.sort(), ['300308', '688981'])
  // The 300308 buy filled; the watchlist buy and the unheld sell were rejected with reasons.
  assert.equal(result.run.trades.length, 1)
  assert.equal(result.run.trades[0].code, '300308')
  assert.equal(result.run.trades[0].side, 'buy')
  assert.equal(result.run.rejected.length, 2)
  assert.match(result.run.rejected.map((item) => item.reason).join('|'), /不在本轮候选/)
  assert.match(result.run.rejected.map((item) => item.reason).join('|'), /不在当前持仓/)
  assert.equal(result.run.ordersAdded.length, 1)
  assert.equal(state.traders[0].orders[0].trigger, 'lte')
  assert.equal(state.traders[0].principles, '新原则：只做多头排列的强势股。')
  assert.equal(state.traders[0].principlesHistory.length, 1)
  assert.equal(state.traders[0].principlesHistory[0].text, DEFAULT_PRINCIPLES)
  assert.ok(state.traders[0].runs.length === 1)
  assert.ok(result.run.equityAfter < 100000) // cash + position value, minus fees/slippage
  assert.equal(result.run.output.includes('中际旭创量价齐升'), true)
  // Same-day sell of today's buy must be blocked when the model asks for it.
  harness.setReply(
    JSON.stringify({ trades: [{ code: '300308', side: 'sell', qty: 100, reason: '当日卖出' }], orders: [], principles: '' }),
  )
  const second = await engine.runTrader(trader.id, { manual: true })
  assert.equal(second.run.trades.length, 0)
  assert.match(second.run.rejected.map((item) => item.reason).join('|'), /T\+1/)
})

test('engine: missing model falls back to the global default and failures are recorded', async () => {
  const harness = createHarness({ llmReply: 'not json' })
  const trader = harness.engine.saveTrader({ name: '无模型', initialCapital: 50000 })
  await assert.rejects(() => harness.engine.runTrader(trader.id, { manual: true }), /JSON/)
  const stored = harness.engine.detail(trader.id)
  assert.equal(stored.runs.length, 1)
  assert.equal(stored.runs[0].status, 'error')
  assert.match(stored.runs[0].error, /JSON/)
  assert.equal(stored.lastStatus, 'error')
})

test('engine: saveOrder + tick fills conditional orders and blocks them outside the session', async () => {
  let clock = new Date(2026, 11, 14, 10, 0)
  const harness = createHarness({ now: () => clock })
  const { engine, state, quotes } = harness
  const trader = engine.saveTrader({
    name: '条件单测试',
    provider: 'mock',
    model: 'mock-1',
    initialCapital: 100000,
    markets: ['gem', 'main'],
  })
  // Pretend it just ran so tick does not call the model again.
  engine.detail(trader.id)
  state.traders[0].lastRunAt = clock.getTime()
  const order = await engine.saveOrder(trader.id, { code: '300308', side: 'buy', trigger: 'lte', price: 95, qty: 100, reason: '回踩买入' })
  assert.equal(order.status, 'open')
  // Price above the trigger: nothing fills.
  await engine.tick()
  assert.equal(state.traders[0].orders[0].status, 'open')
  assert.equal(state.traders[0].trades.length, 0)
  // Price drops to 94: the conditional buy fills.
  clock = new Date(2026, 11, 14, 10, 1)
  quotes['300308'].price = 94
  quotes['300308'].prevClose = 99
  await engine.tick()
  const filled = state.traders[0].orders.find((item) => item.id === order.id)
  assert.equal(filled.status, 'filled')
  assert.equal(filled.tradeId, state.traders[0].trades[0].id)
  assert.equal(state.traders[0].trades[0].source, 'conditional')
  // Outside the session tick does nothing.
  clock = new Date(2026, 11, 14, 12, 0)
  const before = state.traders[0].trades.length
  quotes['300308'].price = 90
  await engine.tick()
  assert.equal(state.traders[0].trades.length, before)
  // Cancelling an open order.
  const order2 = await engine.saveOrder(trader.id, { code: '300308', side: 'buy', trigger: 'gte', price: 120, qty: 100, reason: '突破买入' })
  engine.cancelOrder(trader.id, order2.id)
  assert.equal(state.traders[0].orders.find((item) => item.id === order2.id).status, 'cancelled')
})

test('engine: tick runs due traders automatically during the session only', async () => {
  let clock = new Date(2026, 11, 14, 10, 0)
  const harness = createHarness({ now: () => clock, llmReply: JSON.stringify({ trades: [], orders: [], principles: '' }) })
  const { engine, state, calls } = harness
  const trader = engine.saveTrader({ name: '自动运行', provider: 'mock', model: 'mock-1', intervalMin: 20 })
  await engine.tick()
  assert.equal(state.traders[0].runs.length, 1)
  assert.equal(state.traders[0].runs[0].trigger, '自动运行')
  assert.equal(calls.complete, 1)
  // Within the interval: no new run.
  clock = new Date(2026, 11, 14, 10, 10)
  await engine.tick()
  assert.equal(state.traders[0].runs.length, 1)
  // After the interval: new run.
  clock = new Date(2026, 11, 14, 10, 21)
  await engine.tick()
  assert.equal(state.traders[0].runs.length, 2)
  // Lunch break / after close: no new run.
  clock = new Date(2026, 11, 14, 12, 30)
  await engine.tick()
  assert.equal(state.traders[0].runs.length, 2)
  // Disabled traders are skipped even in the session.
  clock = new Date(2026, 11, 14, 14, 30)
  engine.toggleTrader(trader.id, false)
  await engine.tick()
  assert.equal(state.traders[0].runs.length, 2)
})

test('engine: reset clears simulation state and saveTrader preserves active accounts', async () => {
  const harness = createHarness({
    llmReply: JSON.stringify({ trades: [{ code: '300308', side: 'buy', qty: 100, reason: '建仓' }], orders: [], principles: '' }),
  })
  const { engine, state } = harness
  const trader = engine.saveTrader({ name: '重置测试', provider: 'mock', model: 'mock-1', initialCapital: 100000 })
  await engine.runTrader(trader.id, { manual: true })
  assert.equal(Object.keys(state.traders[0].positions).length, 1)
  // Editing config after activity must keep cash/positions; initial capital edits are ignored.
  const updated = engine.saveTrader({ id: trader.id, name: '改名', initialCapital: 500000, positionPct: 40 })
  assert.equal(updated.name, '改名')
  assert.equal(updated.initialCapital, 100000)
  assert.equal(Object.keys(state.traders[0].positions).length, 1)
  // Reset returns the account to the initial capital.
  const reset = engine.resetTrader(trader.id)
  assert.equal(reset.cash, 100000)
  assert.equal(reset.positions.length, 0)
  assert.equal(state.traders[0].runs.length, 0)
  assert.equal(state.traders[0].trades.length, 0)
  // A fresh account can change initial capital before any activity.
  const fresh = engine.saveTrader({ name: '空账户', initialCapital: 200000 })
  const changed = engine.saveTrader({ id: fresh.id, initialCapital: 300000 })
  assert.equal(changed.initialCapital, 300000)
  assert.equal(state.traders.find((item) => item.id === fresh.id).cash, 300000)
})

test('dayKey uses local calendar day', () => {
  assert.equal(dayKey(new Date(2026, 11, 14, 10, 0).getTime()), '2026-12-14')
})

test('built-in traders are three distinct, valid configs', () => {
  assert.equal(BUILTIN_TRADERS.length, 3)
  const ids = new Set(BUILTIN_TRADERS.map((item) => item.id))
  assert.equal(ids.size, 3)
  const names = new Set(BUILTIN_TRADERS.map((item) => item.name))
  assert.equal(names.size, 3)
  for (const item of BUILTIN_TRADERS) {
    const trader = normalizeTrader(item)
    assert.equal(trader.id, item.id)
    assert.equal(trader.name, item.name)
    assert.equal(trader.enabled, true)
    assert.ok(trader.markets.length >= 1)
    assert.ok(trader.principles.includes('只做多'))
    assert.ok(trader.prompt.length > 0)
    assert.ok(trader.initialCapital >= 10000)
    assert.equal(trader.trades.length, 0)
    assert.equal(trader.cash, trader.initialCapital)
  }
})

test('seedBuiltinTraders seeds once and respects existing traders', () => {
  const state = {}
  assert.equal(seedBuiltinTraders(state, { provider: 'mock', model: 'mock-1' }, 1000), true)
  assert.equal(state.traders.length, 3)
  assert.equal(state.tradersSeeded, true)
  for (const trader of state.traders) {
    assert.equal(trader.provider, 'mock')
    assert.equal(trader.model, 'mock-1')
    assert.equal(trader.createdAt, 1000)
  }
  // Deleting one and restarting must not bring it back.
  state.traders = state.traders.filter((item) => item.id !== 'trader-builtin-steady')
  assert.equal(seedBuiltinTraders(state, { provider: 'mock', model: 'mock-1' }, 2000), false)
  assert.equal(state.traders.length, 2)
})

test('seedBuiltinTraders keeps custom traders and skips existing ids', () => {
  const custom = normalizeTrader({ id: 'trader-custom', name: '自定义' })
  const state = { traders: [custom, normalizeTrader(BUILTIN_TRADERS[0])] }
  assert.equal(seedBuiltinTraders(state, null, 3000), true)
  assert.equal(state.traders.length, 4)
  assert.equal(state.traders.filter((item) => item.id === BUILTIN_TRADERS[0].id).length, 1)
  assert.equal(state.traders[0].id, 'trader-custom')
  // Without an available default model the config is still seeded, just unconfigured.
  const added = state.traders.find((item) => item.id === BUILTIN_TRADERS[1].id)
  assert.equal(added.provider, '')
  assert.equal(added.model, '')
})
