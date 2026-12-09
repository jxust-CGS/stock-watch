/**
 * Daily-bar replay for rule sets.
 *
 * The live engine evaluates rules against a real intraday context (boards,
 * limit pools, news). A historical replay only has daily OHLCV, so this module
 * builds a reduced context per day and clearly reports which rule kinds cannot
 * be replayed instead of silently pretending they passed.
 *
 * Trading model (matches the live pick tracking): a signal on day D is entered
 * at the open of D+1, exits at the close of D+N, and pays a round-trip fee.
 * Bench return uses the index with the same entry/exit bars.
 */

import { evaluateRuleSet } from './rules.js'
import { ruleSetVersion } from './versioning.js'

export const BACKTEST_DAYS = 250
export const BACKTEST_WINDOWS = [1, 3, 5, 10]
export const BACKTEST_FEE_PCT = 0.2
export const NOISE_BAND = 0.3

// Rule kinds whose inputs are not in daily bars.
const UNSUPPORTED_DATA = new Set(['boards', 'limits', 'news', 'breadth', 'market', 'fundflow'])
const UNSUPPORTED_KINDS = new Set(['key-slot'])

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null
  const base = 10 ** digits
  return Math.round(value * base) / base
}

function sma(values, end, size) {
  if (end + 1 < size) return null
  let sum = 0
  for (let i = end - size + 1; i <= end; i += 1) sum += Number(values[i]) || 0
  return sum / size
}

function rsiAt(closes, end, size = 14) {
  if (end < size) return null
  let gain = 0
  let loss = 0
  for (let i = end - size + 1; i <= end; i += 1) {
    const diff = Number(closes[i]) - Number(closes[i - 1])
    if (diff > 0) gain += diff
    else loss -= diff
  }
  if (loss === 0) return 100
  const rs = gain / size / (loss / size)
  return 100 - 100 / (1 + rs)
}

function maxDrawdown(equity) {
  let peak = equity[0]?.value ?? 1
  let worst = 0
  for (const point of equity) {
    if (point.value > peak) peak = point.value
    const drawdown = peak > 0 ? point.value / peak - 1 : 0
    if (drawdown < worst) worst = drawdown
  }
  return worst * 100
}

function stdev(values) {
  if (!values.length) return 0
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  return Math.sqrt(variance)
}

/** Rule kinds this replay can actually exercise. */
export function coverage(ruleSet) {
  const rules = Array.isArray(ruleSet?.rules) ? ruleSet.rules.filter((rule) => rule.enabled !== false) : []
  const available = []
  const skipped = []
  for (const rule of rules) {
    const data = Array.isArray(rule.data) ? rule.data : []
    const blocked = UNSUPPORTED_KINDS.has(rule.kind) || data.some((item) => UNSUPPORTED_DATA.has(item))
    const entry = { kind: rule.kind, label: rule.label || rule.kind }
    if (blocked) skipped.push(entry)
    else available.push(entry)
  }
  return { available, skipped, total: rules.length }
}

function technicalOf(bars, i) {
  const closes = bars.map((bar) => bar.close)
  const vols = bars.map((bar) => bar.volume)
  const vol5 = i >= 5 ? (vols[i - 1] + vols[i - 2] + vols[i - 3] + vols[i - 4] + vols[i - 5]) / 5 : null
  const window = bars.slice(Math.max(0, i - 19), i + 1)
  return {
    ma5: sma(closes, i, 5),
    ma10: sma(closes, i, 10),
    ma20: sma(closes, i, 20),
    ma60: sma(closes, i, 60),
    rsi14: rsiAt(closes, i, 14),
    volRatio: vol5 && vol5 > 0 ? vols[i] / vol5 : null,
    high20: Math.max(...window.map((bar) => bar.high)),
    low20: Math.min(...window.map((bar) => bar.low)),
  }
}

function rowOf(stock, bars, i) {
  const bar = bars[i]
  const prev = i > 0 ? bars[i - 1] : null
  const prevClose = prev ? prev.close : bar.open
  return {
    code: stock.code,
    name: stock.name,
    kind: stock.kind || 'astock',
    price: bar.close,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    prevClose,
    pct: prevClose ? round((bar.close / prevClose - 1) * 100, 2) : null,
    gapPct: bar.open && prevClose ? round((bar.open / prevClose - 1) * 100, 2) : null,
    volume: bar.volume,
    amount: bar.amount ?? null,
    turnover: null,
    action: 'hold',
    reason: '',
    technical: technicalOf(bars, i),
    boards: [],
    peers: [],
    delta: null,
  }
}

function buildCtx({ series, date, benchBar, benchPct, stocks }) {
  const rows = []
  for (const item of series) {
    const index = item.byDate.get(date)
    if (index === undefined || index < 20) continue
    rows.push(rowOf(item.stock, item.bars, index))
  }
  return {
    now: Date.parse(`${date}T15:00:00+08:00`),
    time: '15:00',
    hh: '15:00',
    minutes: 900,
    aOpen: true,
    hkOpen: true,
    usOpen: false,
    manual: true,
    stocks,
    rows,
    indexes: benchBar ? [{ name: '基准', price: benchBar.close, pct: benchPct }] : [],
    quotes: new Map(),
    indices: benchBar ? [{ secid: 'bench', name: '基准', price: benchBar.close, changePct: benchPct, change: null }] : [],
    breadth: null,
    market: { regime: 'neutral', score: 0, indices: [] },
    snapshots: {},
    news: [],
    fundflow: null,
    bars: {},
    previous: { limits: null, amount: null },
    timings: [],
    collectMs: 0,
    limits: null,
    amount: null,
    boards: [],
    marketBoards: [],
  }
}

function evaluateEvents({ ruleSet, series, benchBars, days, windows, feePct }) {
  const start = Math.max(0, benchBars.length - days)
  const dates = benchBars.slice(start).map((bar) => bar.date)
  const benchByDate = new Map(benchBars.map((bar, index) => [bar.date, index]))
  const stocks = series.map((item) => item.stock)
  const events = []
  const prev = new Map()
  const active = new Set()
  const equity = [{ date: dates[0], value: 1 }]
  const dailyReturns = []
  let value = 1
  let turns = 0

  for (let d = 0; d < dates.length; d += 1) {
    const date = dates[d]
    const benchIndex = benchByDate.get(date)
    const benchBar = benchBars[benchIndex]
    const prevBar = benchBars[benchIndex - 1]
    const benchPct = prevBar ? round((benchBar.close / prevBar.close - 1) * 100, 2) : null

    // Position returns for names held from the previous close.
    if (d > 0 && active.size) {
      let sum = 0
      let count = 0
      for (const code of active) {
        const item = series.find((entry) => entry.stock.code === code)
        if (!item) continue
        const index = item.byDate.get(date)
        const before = index === undefined ? undefined : item.byDate.get(dates[d - 1])
        if (index === undefined || before === undefined || before <= 0) continue
        sum += item.bars[index].close / item.bars[before].close - 1
        count += 1
      }
      const daily = count ? sum / count : 0
      value *= 1 + daily
      dailyReturns.push(daily)
    }

    const ctx = buildCtx({ series, date, benchBar, benchPct, stocks })
    const result = evaluateRuleSet(ruleSet, ctx)
    const hints = result.hints || {}
    const nextActive = new Set()
    for (const [code, action] of Object.entries(hints)) {
      const item = series.find((entry) => entry.stock.code === code)
      const index = item?.byDate.get(date)
      if (index === undefined) continue
      const changed = (prev.get(code) || null) !== action
      prev.set(code, action)
      if (changed) {
        events.push({
          code,
          name: item.stock.name,
          kind: item.stock.kind || 'astock',
          date,
          action,
          rule: '',
          price: item.bars[index].close,
          signalIndex: index,
        })
      }
      if (action === 'add' || action === 'hold') nextActive.add(code)
    }
    for (const code of nextActive) if (!active.has(code)) turns += 1
    for (const code of active) if (!nextActive.has(code)) turns += 1
    for (const code of nextActive) active.add(code)
    for (const code of [...active]) if (!nextActive.has(code)) active.delete(code)

    equity.push({ date, value })
    if (d === dates.length - 1) break
  }

  // Forward returns, entered at the next open.
  for (const event of events) {
    const item = series.find((entry) => entry.stock.code === event.code)
    const entry = item ? item.byDate.get(event.date) : undefined
    if (entry === undefined || entry + 1 >= item.bars.length) continue
    const benchEntry = benchByDate.get(event.date)
    if (benchEntry === undefined) continue
    const windowsOut = {}
    for (const window of windows) {
      const exit = Math.min(entry + 1 + window, item.bars.length - 1)
      const benchExit = Math.min(benchEntry + 1 + window, benchBars.length - 1)
      if (exit <= entry) continue
      const entryPrice = item.bars[entry + 1].open
      const exitPrice = item.bars[exit].close
      if (!(entryPrice > 0)) continue
      const stockReturn = (exitPrice / entryPrice - 1) * 100
      const benchEntryPrice = benchBars[Math.min(benchEntry + 1, benchBars.length - 1)].open
      const benchReturn = (benchBars[benchExit].close / benchEntryPrice - 1) * 100
      const excess = stockReturn - benchReturn - feePct
      const up = actionIsBullish(event.action) ? excess > NOISE_BAND : excess < -NOISE_BAND
      windowsOut[window] = {
        stockReturn: round(stockReturn, 2),
        benchReturn: round(benchReturn, 2),
        excess: round(excess, 2),
        hit: up,
      }
    }
    event.windows = windowsOut
  }

  const usable = events.filter((event) => Object.keys(event.windows || {}).length > 0)
  const totalReturn = (value - 1) * 100
  const strategy = {
    totalReturn: round(totalReturn, 2),
    maxDrawdown: round(maxDrawdown(equity), 2),
    volatility: round(stdev(dailyReturns) * Math.sqrt(252) * 100, 2),
    trades: turns,
    equity: equity.map((point) => ({ date: point.date, value: round(point.value, 4) })),
  }
  return { dates, events: usable, strategy }
}

function actionIsBullish(action) {
  return action === 'add' || action === 'hold'
}

function aggregate(events, windows) {
  const byWindow = {}
  for (const window of windows) {
    const rows = []
    for (const event of events) {
      const cell = event.windows?.[window]
      if (cell) rows.push({ ...cell, action: event.action, kind: event.kind })
    }
    const hit = rows.filter((row) => row.hit).length
    const excess = rows.reduce((sum, row) => sum + (row.excess || 0), 0)
    byWindow[window] = {
      judged: rows.length,
      hit,
      rate: rows.length ? round((hit / rows.length) * 100, 1) : null,
      avgExcess: rows.length ? round(excess / rows.length, 2) : null,
    }
  }
  const actions = new Map()
  for (const event of events) {
    const cell = event.windows?.[windows[0]]
    if (!cell) continue
    const entry = actions.get(event.action) || { action: event.action, judged: 0, hit: 0, excess: 0 }
    entry.judged += 1
    if (cell.hit) entry.hit += 1
    entry.excess += cell.excess || 0
    actions.set(event.action, entry)
  }
  const markets = new Map()
  for (const event of events) {
    const cell = event.windows?.[windows[0]]
    if (!cell) continue
    const entry = markets.get(event.kind) || { kind: event.kind, judged: 0, hit: 0, excess: 0 }
    entry.judged += 1
    if (cell.hit) entry.hit += 1
    entry.excess += cell.excess || 0
    markets.set(event.kind, entry)
  }
  return {
    byWindow,
    byAction: [...actions.values()].map((entry) => ({
      action: entry.action,
      judged: entry.judged,
      hit: entry.hit,
      rate: round((entry.hit / entry.judged) * 100, 1),
      avgExcess: round(entry.excess / entry.judged, 2),
    })),
    byMarket: [...markets.values()].map((entry) => ({
      kind: entry.kind,
      judged: entry.judged,
      hit: entry.hit,
      rate: round((entry.hit / entry.judged) * 100, 1),
      avgExcess: round(entry.excess / entry.judged, 2),
    })),
  }
}

/** Pure replay over preloaded bars. */
export function replayRuleSet({
  ruleSet,
  stocks,
  barsByCode,
  benchBars,
  days = BACKTEST_DAYS,
  windows = BACKTEST_WINDOWS,
  feePct = BACKTEST_FEE_PCT,
}) {
  const series = []
  for (const stock of stocks) {
    const bars = Array.isArray(barsByCode[stock.code]) ? barsByCode[stock.code] : barsByCode[stock.secid]
    if (!Array.isArray(bars) || bars.length < 30) continue
    series.push({ stock, bars, byDate: new Map(bars.map((bar, index) => [bar.date, index])) })
  }
  if (!series.length || !Array.isArray(benchBars) || benchBars.length < 30) {
    return { empty: true, reason: '没有足够的历史日线（至少 30 根）', events: [], stats: null }
  }
  const replay = evaluateEvents({ ruleSet, series, benchBars, days, windows: windows.filter((n) => n > 0), feePct })
  const stats = aggregate(replay.events, windows)
  const dates = replay.dates
  return {
    empty: false,
    ruleSetId: ruleSet?.id || '',
    ruleSetName: ruleSet?.name || '',
    ruleSetVersion: ruleSetVersion(ruleSet),
    coverage: coverage(ruleSet),
    days: dates.length,
    from: dates[0] || null,
    to: dates[dates.length - 1] || null,
    params: { windows, feePct, noiseBand: NOISE_BAND, entry: 'next-open', exit: 'close' },
    stats: {
      events: replay.events.length,
      ...stats,
      strategy: replay.strategy,
    },
    events: replay.events
      .slice()
      .reverse()
      .slice(0, 300)
      .map((event) => ({
        code: event.code,
        name: event.name,
        kind: event.kind,
        date: event.date,
        action: event.action,
        price: round(event.price, 3),
        windows: event.windows,
      })),
    generatedAt: Date.now(),
  }
}

function chunkMap(list, limit, worker) {
  const items = list.slice()
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (items.length) {
      const item = items.shift()
      try {
        await worker(item)
      } catch {
        // A missing history simply drops that symbol from the replay.
      }
    }
  })
  return Promise.all(workers)
}

/** Load bars for the watchlist plus a benchmark index. */
export async function loadSeries({ state, sources, days = BACKTEST_DAYS }) {
  const stocks = (state.stocks || []).slice(0, 40)
  const lookback = Math.min(days + 90, 400)
  const barsByCode = {}
  if (stocks.length) {
    await chunkMap(stocks, 3, async (stock) => {
      const result = await sources.klineSecid(stock.secid, lookback)
      const bars = Array.isArray(result?.bars) ? result.bars : []
      if (bars.length) barsByCode[stock.code] = bars
    })
  }
  const allHk = stocks.length > 0 && stocks.every((stock) => stock.kind === 'hk')
  const benchSecid = allHk ? '124.HSTECH' : '1.000001'
  const bench = await sources.klineSecid(benchSecid, lookback).catch(() => ({ bars: [] }))
  return {
    stocks,
    barsByCode,
    benchBars: Array.isArray(bench?.bars) ? bench.bars : [],
    benchSecid,
  }
}

/** Forward returns for decisions recorded by live runs, same judging rules. */
export function judgeLiveDecisions({ decisions, at, barsByCode, benchBars, windows = BACKTEST_WINDOWS, feePct = BACKTEST_FEE_PCT }) {
  const date = new Date(at)
  const entryDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  const benchIndex = benchBars.findIndex((bar) => bar.date >= entryDate)
  const benchStart = benchIndex
  const rows = []
  for (const decision of decisions || []) {
    const bars = barsByCode[decision.code]
    if (!Array.isArray(bars)) continue
    const index = bars.findIndex((bar) => bar.date >= entryDate)
    if (index < 0 || index + 1 >= bars.length) continue
    const entryPrice = Number(decision.price) > 0 ? Number(decision.price) : bars[index].close
    const out = {}
    for (const window of windows) {
      const exit = Math.min(index + 1 + window, bars.length - 1)
      const benchExit = Math.min(benchStart + window, benchBars.length - 1)
      if (exit <= index || benchStart < 0) continue
      const stockReturn = (bars[exit].close / entryPrice - 1) * 100
      const benchReturn = (benchBars[benchExit].close / benchBars[benchStart].close - 1) * 100
      const excess = stockReturn - benchReturn - feePct
      out[window] = {
        stockReturn: round(stockReturn, 2),
        benchReturn: round(benchReturn, 2),
        excess: round(excess, 2),
        hit: actionIsBullish(decision.action) ? excess > NOISE_BAND : excess < -NOISE_BAND,
      }
    }
    if (Object.keys(out).length) rows.push({ code: decision.code, action: decision.action, windows: out })
  }
  return { entryDate, rows }
}
