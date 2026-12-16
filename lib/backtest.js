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
export async function loadSeries({ state, sources, days = BACKTEST_DAYS, bars = null, stocks: listOverride = null }) {
  const sourceStocks = Array.isArray(listOverride) ? listOverride : Array.isArray(state?.stocks) ? state.stocks : []
  const stocks = sourceStocks.slice(0, 40)
  const lookback = Math.min(Math.max(days + 90, 120), 520)
  const barsByCode = {}
  const load = async (secid, meta) => {
    if (bars && typeof bars.ensure === 'function') {
      try {
        const record = await bars.ensure(secid, { limit: lookback, meta })
        if (Array.isArray(record?.bars) && record.bars.length >= 2) return record.bars
      } catch {
        // fall back to a direct provider call below
      }
    }
    const result = await sources.klineSecid(secid, lookback).catch(() => ({ bars: [] }))
    return Array.isArray(result?.bars) ? result.bars : []
  }
  if (stocks.length) {
    await chunkMap(stocks, 3, async (stock) => {
      const seriesBars = await load(stock.secid, { code: stock.code, name: stock.name, kind: stock.kind, market: stock.market })
      if (seriesBars.length) barsByCode[stock.code] = seriesBars
    })
  }
  const allHk = stocks.length > 0 && stocks.every((stock) => stock.kind === 'hk')
  const benchSecid = allHk ? '124.HSTECH' : '1.000001'
  const benchBars = await load(benchSecid, { code: 'bench', name: allHk ? '恒生科技' : '上证指数', kind: 'index' })
  return {
    stocks,
    barsByCode,
    benchBars,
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

/* ------------------------------------------------------------------ */
/* Portfolio backtest                                                  */
/* ------------------------------------------------------------------ */

export const PORTFOLIO_DEFAULTS = {
  initialCapital: 100000,
  maxPositions: 5,
  commissionPct: 0.025,
  minCommission: 5,
  stampDutyPct: 0.05,
  slippagePct: 0.05,
  oosSplit: 0.7,
}

const ACTION_LABEL_OF = { add: '加仓', hold: '持有', trim: '减仓', avoid: '回避', watch: '观望' }

export const PORTFOLIO_STRATEGIES = [
  {
    id: 'ma-cross',
    name: '双均线交叉',
    description: '快线在慢线上方时买入持有，跌破慢线时卖出；收盘出信号、次日开盘成交。',
    params: [
      { key: 'fast', label: '快线周期', default: 5, min: 2, max: 120, integer: true },
      { key: 'slow', label: '慢线周期', default: 20, min: 3, max: 250, integer: true },
    ],
  },
  {
    id: 'breakout',
    name: '区间突破',
    description: '收盘突破前 N 日最高价买入，跌破前 M 日最低价卖出。',
    params: [
      { key: 'lookback', label: '突破周期', default: 20, min: 5, max: 120, integer: true },
      { key: 'exit', label: '离场周期', default: 10, min: 3, max: 120, integer: true },
    ],
  },
  {
    id: 'momentum',
    name: '动量',
    description: 'N 日涨幅超过阈值且站上均线时买入，动量转弱或跌破均线时卖出。',
    params: [
      { key: 'window', label: '动量周期', default: 20, min: 2, max: 120, integer: true },
      { key: 'threshold', label: '涨幅阈值 %', default: 3, min: 0, max: 50 },
      { key: 'ma', label: '趋势均线', default: 20, min: 5, max: 250, integer: true },
    ],
  },
  {
    id: 'rsi',
    name: 'RSI 超卖反转',
    description: 'RSI 低于买入线时买入，高于卖出线时卖出。',
    params: [
      { key: 'period', label: 'RSI 周期', default: 14, min: 5, max: 60, integer: true },
      { key: 'buy', label: '买入线', default: 30, min: 5, max: 50 },
      { key: 'sell', label: '卖出线', default: 70, min: 50, max: 95 },
    ],
  },
  {
    id: 'pullback',
    name: '上升趋势回踩',
    description: '短期均线在长期均线上方且价格回踩短期均线时买入，跌破止损线卖出。',
    params: [
      { key: 'ma', label: '回踩均线', default: 20, min: 5, max: 120, integer: true },
      { key: 'trendMa', label: '趋势均线', default: 60, min: 10, max: 250, integer: true },
      { key: 'tolerance', label: '回踩容差 %', default: 2, min: 0, max: 10 },
      { key: 'stop', label: '止损 %', default: 3, min: 0.5, max: 30 },
    ],
  },
  {
    id: 'rule-set',
    name: '规则集回放',
    description: '按规则集给出的加仓/持有信号买入，减仓/回避信号卖出（观望信号不新开仓）。',
    params: [],
  },
]

export function normalizePortfolioSettings(raw = {}) {
  const defaults = PORTFOLIO_DEFAULTS
  const number = (key, min, max) => {
    const value = Number(raw?.[key])
    const fallback = defaults[key]
    if (!Number.isFinite(value)) return fallback
    return Math.max(min, Math.min(max, value))
  }
  return {
    initialCapital: number('initialCapital', 1000, 1e9),
    maxPositions: Math.round(number('maxPositions', 1, 50)),
    commissionPct: number('commissionPct', 0, 2),
    minCommission: number('minCommission', 0, 100),
    stampDutyPct: number('stampDutyPct', 0, 2),
    slippagePct: number('slippagePct', 0, 2),
    oosSplit: number('oosSplit', 0, 0.9),
  }
}

export function normalizeStrategyParams(strategyDef, raw = {}) {
  const out = {}
  for (const def of strategyDef?.params || []) {
    let value = Number(raw?.[def.key])
    if (!Number.isFinite(value)) value = def.default
    if (def.min !== undefined) value = Math.max(def.min, value)
    if (def.max !== undefined) value = Math.min(def.max, value)
    if (def.integer) value = Math.round(value)
    out[def.key] = value
  }
  return out
}

function normalizeRawBars(raw) {
  if (!Array.isArray(raw)) return []
  const byDate = new Map()
  for (const bar of raw) {
    if (!bar || typeof bar !== 'object') continue
    const date = String(bar.date || '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue
    const close = Number(bar.close)
    if (!(close > 0)) continue
    const open = Number(bar.open) > 0 ? Number(bar.open) : close
    byDate.set(date, {
      date,
      open,
      close,
      high: Number(bar.high) > 0 ? Number(bar.high) : Math.max(open, close),
      low: Number(bar.low) > 0 ? Number(bar.low) : Math.min(open, close),
      volume: Number.isFinite(Number(bar.volume)) ? Number(bar.volume) : 0,
    })
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
}

function smaSeries(values, size) {
  const out = new Array(values.length).fill(null)
  if (!(size > 0)) return out
  let sum = 0
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i]
    if (i >= size) sum -= values[i - size]
    if (i >= size - 1) out[i] = sum / size
  }
  return out
}

function rsiSeries(closes, size) {
  const out = new Array(closes.length).fill(null)
  if (!(size > 0) || closes.length <= size) return out
  let gain = 0
  let loss = 0
  for (let i = 1; i < closes.length; i += 1) {
    const diff = closes[i] - closes[i - 1]
    const up = diff > 0 ? diff : 0
    const down = diff < 0 ? -diff : 0
    if (i <= size) {
      gain += up
      loss += down
      if (i === size) {
        const rs = loss > 0 ? gain / loss : Infinity
        out[i] = loss === 0 ? 100 : 100 - 100 / (1 + rs)
      }
    } else {
      gain = (gain * (size - 1) + up) / size
      loss = (loss * (size - 1) + down) / size
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss)
    }
  }
  return out
}

function buildPortfolioSeries(stocks, barsByCode) {
  const series = []
  for (const stock of Array.isArray(stocks) ? stocks : []) {
    if (!stock || !stock.code) continue
    const raw = Array.isArray(barsByCode[stock.code]) && barsByCode[stock.code].length
      ? barsByCode[stock.code]
      : barsByCode[stock.secid]
    const bars = normalizeRawBars(raw)
    if (bars.length < 2) continue
    const closes = bars.map((bar) => bar.close)
    const smaCache = new Map()
    const rsiCache = new Map()
    series.push({
      stock,
      bars,
      closes,
      byDate: new Map(bars.map((bar, index) => [bar.date, index])),
      sma(size) {
        if (!smaCache.has(size)) smaCache.set(size, smaSeries(closes, size))
        return smaCache.get(size)
      },
      rsi(size) {
        if (!rsiCache.has(size)) rsiCache.set(size, rsiSeries(closes, size))
        return rsiCache.get(size)
      },
    })
  }
  return series
}

function strategySignal(item, index, strategyId, params) {
  const bar = item.bars[index]
  if (!bar) return null
  const closes = item.closes
  if (strategyId === 'ma-cross') {
    const fast = item.sma(params.fast)[index]
    const slow = item.sma(params.slow)[index]
    if (fast === null || slow === null) return null
    if (fast > slow) return { side: 'buy', score: round((fast / slow - 1) * 100, 3), note: '快线在慢线上方' }
    return { side: 'sell', score: round((slow / fast - 1) * 100, 3), note: '快线跌破慢线' }
  }
  if (strategyId === 'breakout') {
    if (index < params.lookback || index < params.exit) return null
    let high = -Infinity
    for (let i = index - params.lookback; i < index; i += 1) high = Math.max(high, item.bars[i].high)
    let low = Infinity
    for (let i = index - params.exit; i < index; i += 1) low = Math.min(low, item.bars[i].low)
    if (bar.close > high) return { side: 'buy', score: round((bar.close / high - 1) * 100, 3), note: `突破 ${params.lookback} 日高点` }
    if (bar.close < low) return { side: 'sell', score: round((low / bar.close - 1) * 100, 3), note: `跌破 ${params.exit} 日低点` }
    return null
  }
  if (strategyId === 'momentum') {
    if (index < Math.max(params.window, params.ma)) return null
    const roc = (bar.close / closes[index - params.window] - 1) * 100
    const ma = item.sma(params.ma)[index]
    if (ma === null) return null
    if (roc >= params.threshold && bar.close > ma) return { side: 'buy', score: round(roc, 3), note: `动量 ${roc.toFixed(2)}%` }
    if (roc < 0 || bar.close < ma) return { side: 'sell', score: round(-roc, 3), note: '动量转弱' }
    return null
  }
  if (strategyId === 'rsi') {
    const rsi = item.rsi(params.period)[index]
    if (rsi === null) return null
    if (rsi <= params.buy) return { side: 'buy', score: round(params.buy - rsi, 2), note: `RSI ${rsi.toFixed(1)}` }
    if (rsi >= params.sell) return { side: 'sell', score: round(rsi - params.sell, 2), note: `RSI ${rsi.toFixed(1)}` }
    return null
  }
  if (strategyId === 'pullback') {
    const ma = item.sma(params.ma)[index]
    const trend = item.sma(params.trendMa)[index]
    if (ma === null || trend === null) return null
    if (
      ma > trend &&
      bar.low <= ma * (1 + params.tolerance / 100) &&
      bar.close >= ma
    ) {
      return { side: 'buy', score: round((bar.close / ma - 1) * 100, 3), note: '回踩均线企稳' }
    }
    if (bar.close < ma * (1 - params.stop / 100)) {
      return { side: 'sell', score: round((ma * (1 - params.stop / 100) / bar.close - 1) * 100, 3), note: `跌破止损线` }
    }
    return null
  }
  return null
}

function stockKindOf(stock) {
  return stock?.kind === 'hk' || stock?.kind === 'us' ? stock.kind : stock?.kind === 'etf' ? 'etf' : 'astock'
}

function lotOf(stock) {
  const kind = stockKindOf(stock)
  return kind === 'us' ? 1 : 100
}

function limitRatioOf(stock) {
  const kind = stockKindOf(stock)
  if (kind === 'hk' || kind === 'us') return null
  const code = String(stock.code || '')
  if (kind === 'etf') return 0.1
  if (/^(300|301|688|689)/.test(code)) return 0.2
  if (/^(8|4|92)/.test(code)) return 0.3
  return 0.1
}

function lockedLimit(bar, prevClose, ratio, side) {
  if (!ratio || !(prevClose > 0) || !bar) return false
  const locked = Math.abs(bar.high - bar.low) < 1e-6
  if (!locked) return false
  const pct = bar.close / prevClose - 1
  if (side === 'up') return pct >= ratio - 0.005
  return pct <= -(ratio - 0.005)
}

function commissionOf(amount, stock, cfg) {
  const rate = cfg.commissionPct / 100
  const min = stockKindOf(stock) === 'hk' || stockKindOf(stock) === 'us' ? 0 : cfg.minCommission
  return Math.max(amount * rate, min)
}

function stampDutyOf(amount, stock, cfg) {
  const kind = stockKindOf(stock)
  return kind === 'astock' || kind === 'etf' ? amount * (cfg.stampDutyPct / 100) : 0
}

function maxDrawdownOf(values, initialValue) {
  let peak = initialValue
  let worst = 0
  for (const value of values) {
    if (value > peak) peak = value
    const drawdown = peak > 0 ? value / peak - 1 : 0
    if (drawdown < worst) worst = drawdown
  }
  return worst * 100
}

function averageOf(values) {
  if (!values.length) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function computePortfolioMetrics(points, trades, initialValue, benchInitial, maxPositions) {
  if (!points.length || !(initialValue > 0)) {
    return {
      totalReturn: null,
      annualizedReturn: null,
      benchmarkReturn: null,
      excessReturn: null,
      maxDrawdown: null,
      volatility: null,
      sharpe: null,
      winRate: null,
      profitLossRatio: null,
      trades: 0,
      wins: 0,
      losses: 0,
      avgPositions: null,
      exposure: null,
      days: points.length,
    }
  }
  const last = points[points.length - 1]
  const values = points.map((point) => point.value)
  const dailyReturns = []
  for (let i = 1; i < values.length; i += 1) {
    if (values[i - 1] > 0) dailyReturns.push(values[i] / values[i - 1] - 1)
  }
  const totalReturn = (last.value / initialValue - 1) * 100
  const benchReturn = benchInitial > 0 ? (last.benchmark / benchInitial - 1) * 100 : 0
  const periods = Math.max(1, points.length - 1)
  const annualized = last.value > 0 ? ((last.value / initialValue) ** (252 / periods) - 1) * 100 : null
  const dailyMean = averageOf(dailyReturns)
  const dailyStd = stdev(dailyReturns)
  const sharpe = dailyStd > 0 ? (dailyMean / dailyStd) * Math.sqrt(252) : null
  const sells = (trades || []).filter((trade) => trade.side === 'sell')
  const wins = sells.filter((trade) => Number(trade.pnl) > 0)
  const losses = sells.filter((trade) => Number(trade.pnl) < 0)
  const avgWin = averageOf(wins.map((trade) => trade.pnl))
  const avgLoss = averageOf(losses.map((trade) => Math.abs(trade.pnl)))
  const avgPositions = averageOf(points.map((point) => Number(point.positions) || 0))
  return {
    totalReturn: round(totalReturn, 2),
    annualizedReturn: round(annualized, 2),
    benchmarkReturn: round(benchReturn, 2),
    excessReturn: round(totalReturn - benchReturn, 2),
    maxDrawdown: round(maxDrawdownOf(values, initialValue), 2),
    volatility: round(dailyStd * Math.sqrt(252) * 100, 2),
    sharpe: sharpe === null ? null : round(sharpe, 2),
    winRate: sells.length ? round((wins.length / sells.length) * 100, 1) : null,
    profitLossRatio: avgLoss > 0 ? round(avgWin / avgLoss, 2) : null,
    trades: sells.length,
    wins: wins.length,
    losses: losses.length,
    avgPositions: round(avgPositions, 2),
    exposure: maxPositions > 0 ? round((avgPositions / maxPositions) * 100, 1) : null,
    days: points.length,
  }
}

/** Pure portfolio backtest over preloaded bars. */
export function runPortfolioBacktest(options = {}) {
  const cfg = normalizePortfolioSettings(options.settings)
  const strategyDef =
    PORTFOLIO_STRATEGIES.find((item) => item.id === options.strategyId) ||
    PORTFOLIO_STRATEGIES.find((item) => item.id === 'ma-cross')
  const strategyParams = normalizeStrategyParams(strategyDef, options.params)
  const stocks = Array.isArray(options.stocks) ? options.stocks : []
  const barsByCode = options.barsByCode && typeof options.barsByCode === 'object' ? options.barsByCode : {}
  const benchBars = normalizeRawBars(options.benchBars)
  const warnings = []
  const series = buildPortfolioSeries(stocks, barsByCode)
  const warningsBase = '成交模型：信号在收盘产生、次日开盘成交；A 股/ETF 按 T+1 且一字涨跌停不成交；港股/美股 T+0；费用按初始参数扣除。'

  if (!series.length) {
    return { empty: true, reason: '没有可用的日线数据（至少 2 根）' }
  }
  const missing = stocks.filter((stock) => !series.some((item) => item.stock.code === stock.code))
  if (missing.length) warnings.push(`缺少日线：${missing.map((stock) => stock.code).join('、')}`)

  const dateSet = new Set()
  if (benchBars.length >= 2) benchBars.forEach((bar) => dateSet.add(bar.date))
  else series.forEach((item) => item.bars.forEach((bar) => dateSet.add(bar.date)))
  const from = String(options.from || '').trim().slice(0, 10)
  const to = String(options.to || '').trim().slice(0, 10)
  let dates = [...dateSet].sort()
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) dates = dates.filter((date) => date >= from)
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) dates = dates.filter((date) => date <= to)
  if (dates.length < 5) {
    return { empty: true, reason: '回测区间内交易日不足 5 天' }
  }
  if (benchBars.length < 2) warnings.push('缺少基准指数日线，基准收益按 0% 计算')
  else if (strategyDef.id === 'rule-set' && !options.ruleSet) {
    warnings.push('未找到规则集，本次没有规则信号')
  }

  const benchByDate = new Map(benchBars.map((bar) => [bar.date, bar]))
  const benchStartBar = benchBars.find((bar) => bar.date >= dates[0]) || null
  const benchStartClose = benchStartBar ? benchStartBar.close : 0
  const itemByCode = new Map(series.map((item) => [item.stock.code, item]))
  const stockByCode = new Map(series.map((item) => [item.stock.code, item.stock]))

  let cash = cfg.initialCapital
  const positions = new Map()
  const lastClose = new Map()
  const trades = []
  const points = []
  let pending = { buys: [], sells: [] }
  let lastBenchClose = 0

  const commissionRate = cfg.commissionPct / 100
  const slipRate = cfg.slippagePct / 100

  function barOn(item, date) {
    const index = item?.byDate.get(date)
    return index === undefined ? null : item.bars[index]
  }

  function prevCloseOn(item, date) {
    const index = item?.byDate.get(date)
    if (index === undefined || index <= 0) return null
    return item.bars[index - 1].close
  }

  for (let d = 0; d < dates.length; d += 1) {
    const date = dates[d]
    const benchBar = benchByDate.get(date) || null
    if (benchBar) lastBenchClose = benchBar.close

    // Execute sell orders from the previous close at today's open.
    for (const order of pending.sells) {
      const position = positions.get(order.code)
      if (!position) continue
      const stock = stockByCode.get(order.code)
      const item = itemByCode.get(order.code)
      const bar = barOn(item, date)
      if (!stock || !bar || !(bar.open > 0)) continue
      if (bar.volume === 0) continue
      const t1Blocked = (stockKindOf(stock) === 'astock' || stockKindOf(stock) === 'etf') && date <= position.buyDate
      if (t1Blocked) continue
      if (lockedLimit(bar, prevCloseOn(item, date), limitRatioOf(stock), 'down')) continue
      const price = round(bar.open * (1 - slipRate), 4)
      const amount = price * position.shares
      const fee = commissionOf(amount, stock, cfg) + stampDutyOf(amount, stock, cfg)
      const proceeds = amount - fee
      cash += proceeds
      const pnl = proceeds - position.cost
      trades.push({
        date,
        code: order.code,
        name: stock.name,
        side: 'sell',
        price,
        shares: position.shares,
        amount: round(amount, 2),
        fee: round(fee, 2),
        pnl: round(pnl, 2),
        pnlPct: position.cost > 0 ? round((pnl / position.cost) * 100, 2) : null,
        reason: order.reason || '卖出信号',
      })
      positions.delete(order.code)
    }

    // Execute buy orders. Size against current equity so positions stay spread.
    if (pending.buys.length && cash > 0) {
      let openEquity = cash
      for (const [code, position] of positions) {
        const item = itemByCode.get(code)
        const bar = barOn(item, date)
        const price = bar && bar.open > 0 ? bar.open : lastClose.get(code) || position.buyPrice
        openEquity += position.shares * price
      }
      const perSlot = openEquity / cfg.maxPositions
      let slots = cfg.maxPositions - positions.size
      for (const order of pending.buys) {
        if (slots <= 0) break
        if (positions.has(order.code)) continue
        const stock = stockByCode.get(order.code)
        const item = itemByCode.get(order.code)
        const bar = barOn(item, date)
        if (!stock || !item || !bar || !(bar.open > 0)) continue
        if (bar.volume === 0) continue
        if (lockedLimit(bar, prevCloseOn(item, date), limitRatioOf(stock), 'up')) continue
        const price = round(bar.open * (1 + slipRate), 4)
        const lot = lotOf(stock)
        const budget = Math.min(cash, perSlot)
        let shares = Math.floor(budget / (price * (1 + commissionRate)) / lot) * lot
        let cost = 0
        let fee = 0
        while (shares > 0) {
          const amount = shares * price
          fee = commissionOf(amount, stock, cfg)
          cost = amount + fee
          if (cost <= cash) break
          shares -= lot
        }
        if (shares <= 0) continue
        cash -= cost
        positions.set(order.code, {
          shares,
          buyDate: date,
          cost,
          buyPrice: price,
        })
        slots -= 1
        trades.push({
          date,
          code: order.code,
          name: stock.name,
          side: 'buy',
          price,
          shares,
          amount: round(shares * price, 2),
          fee: round(fee, 2),
          reason: order.reason || '买入信号',
        })
      }
    }

    // Mark to market at close.
    let holdingValue = 0
    for (const [code, position] of positions) {
      const item = itemByCode.get(code)
      const bar = barOn(item, date)
      const price = bar ? bar.close : lastClose.get(code) || position.buyPrice
      lastClose.set(code, price)
      holdingValue += position.shares * price
    }
    const equityValue = cash + holdingValue
    const benchValue = benchStartClose > 0 && lastBenchClose > 0
      ? cfg.initialCapital * (lastBenchClose / benchStartClose)
      : cfg.initialCapital
    points.push({
      date,
      value: round(equityValue, 2),
      benchmark: round(benchValue, 2),
      cash: round(cash, 2),
      positions: positions.size,
    })

    // Generate orders for the next open from today's close.
    const buys = []
    const sells = []
    if (strategyDef.id === 'rule-set') {
      if (options.ruleSet) {
        const benchPct = null
        const ctx = buildCtx({
          series,
          date,
          benchBar,
          benchPct,
          stocks: series.map((item) => item.stock),
        })
        let hints = {}
        try {
          hints = evaluateRuleSet(options.ruleSet, ctx).hints || {}
        } catch (error) {
          warnings.push(`规则集执行失败：${error instanceof Error ? error.message : String(error)}`)
        }
        for (const item of series) {
          const index = item.byDate.get(date)
          if (index === undefined) continue
          const hint = hints[item.stock.code]
          if (!hint) continue
          if (hint === 'add' || hint === 'hold') {
            if (!positions.has(item.stock.code)) buys.push({ code: item.stock.code, score: 1, reason: '规则集：' + (ACTION_LABEL_OF[hint] || hint) })
          } else if ((hint === 'trim' || hint === 'avoid') && positions.has(item.stock.code)) {
            sells.push({ code: item.stock.code, reason: '规则集：' + (ACTION_LABEL_OF[hint] || hint) })
          }
        }
      }
    } else {
      for (const item of series) {
        const index = item.byDate.get(date)
        if (index === undefined || index < 1) continue
        const signal = strategySignal(item, index, strategyDef.id, strategyParams)
        if (!signal) continue
        if (signal.side === 'buy' && !positions.has(item.stock.code)) {
          buys.push({ code: item.stock.code, score: signal.score, reason: signal.note })
        } else if (signal.side === 'sell' && positions.has(item.stock.code)) {
          sells.push({ code: item.stock.code, reason: signal.note })
        }
      }
    }
    buys.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0))
    pending = { buys, sells }
  }

  if (points.length === 0) return { empty: true, reason: '回测区间内没有可模拟的交易日' }

  const metrics = computePortfolioMetrics(points, trades, cfg.initialCapital, cfg.initialCapital, cfg.maxPositions)
  let oos = null
  if (cfg.oosSplit > 0 && points.length >= 20) {
    const split = Math.max(2, Math.min(points.length - 2, Math.floor(points.length * cfg.oosSplit)))
    const splitDate = points[split].date
    const inSample = computePortfolioMetrics(
      points.slice(0, split),
      trades.filter((trade) => trade.date < splitDate),
      cfg.initialCapital,
      cfg.initialCapital,
      cfg.maxPositions,
    )
    const outOfSample = computePortfolioMetrics(
      points.slice(split),
      trades.filter((trade) => trade.date >= splitDate),
      points[split].value,
      points[split].benchmark,
      cfg.maxPositions,
    )
    oos = { splitDate, ratio: cfg.oosSplit, inSample, outOfSample }
  }

  const now = Date.now()
  const seed = Math.floor(Math.random() * 1e6).toString(36)
  return {
    empty: false,
    id: `bt-${now.toString(36)}-${seed}`,
    createdAt: now,
    strategy: { id: strategyDef.id, name: strategyDef.name, params: strategyParams },
    benchmark: { secid: options.benchSecid || '', name: options.benchName || '基准' },
    from: dates[0],
    to: dates[dates.length - 1],
    days: points.length,
    settings: cfg,
    universe: series.map((item) => ({
      code: item.stock.code,
      name: item.stock.name || item.stock.code,
      secid: item.stock.secid || '',
      kind: item.stock.kind || 'astock',
    })),
    model: {
      signal: '收盘',
      entry: '次日开盘',
      t1: 'A 股/ETF T+1',
      limit: '一字涨跌停不成交',
      fees: `佣金 ${cfg.commissionPct}%（最低 ${cfg.minCommission} 元）、印花税 ${cfg.stampDutyPct}%（卖出）、滑点 ${cfg.slippagePct}%`,
    },
    metrics,
    oos,
    equity: points,
    trades: trades.slice(-2000),
    warnings: [...warnings, warningsBase],
  }
}

export function listPortfolioStrategies() {
  return PORTFOLIO_STRATEGIES.map((item) => ({ ...item, params: (item.params || []).map((param) => ({ ...param })) }))
}
