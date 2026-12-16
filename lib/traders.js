/**
 * Simulated LLM traders ("虚拟交易员").
 *
 * Each trader owns a paper account (cash, positions, trades, equity curve), a
 * schedule (its own interval, run only while the A-share market is open) and
 * an editable mandate (model, prompt, trading principles, markets, initial
 * capital...). Runs are driven by the Host scheduler in index.js; this module
 * is deliberately self-contained so it can be unit tested with mocked sources
 * and a mocked `llm`.
 *
 * A-share rules enforced on every fill (kept close to live trading):
 *  - long only; orders only fill during the continuous sessions
 *    (09:30-11:30 / 13:00-15:00 on trading days);
 *  - main board / GEM: buys and sells in 100-share lots (odd-lot remainder may
 *    only be sold in one go); STAR: buy >= 200 shares, sell >= 200 shares unless
 *    the remaining balance is under 200;
 *  - T+1: shares bought today cannot be sold today;
 *  - suspended quotes never fill; limit-up blocks buys, limit-down blocks sells;
 *    limit percentages account for main-board ST (5%), STAR/GEM ST (20%) and
 *    the no-limit first days of new GEM/STAR listings;
 *  - optional limit price (`price`): must lie inside the day's price limits and
 *    be marketable against the current quote; fills are capped at the limit;
 *  - costs: commission 2.5 bps (min ¥5, both sides, all-in), transfer fee
 *    0.1 bps (both sides, stocks only), stamp duty 5 bps (sells, stocks only),
 *    plus a 5 bps simulated slippage. Orders that cannot be paid in full are
 *    rejected (no silent downsizing).
 */

import { computeTrend } from './market.js'
import { isCnTradingDay } from './calendar.js'
import { MARKET_BY_ID } from './presets.js'

export const TRADING = {
  lot: 100,
  starMinQty: 200,
  commissionRate: 0.00025,
  commissionMin: 5,
  transferRate: 0.00001,
  stampRate: 0.0005,
  slippageRate: 0.0005,
  tolerance: 0.011,
}

export const TRADER_LIMITS = {
  traders: 20,
  runs: 100,
  trades: 300,
  equity: 800,
  orders: 100,
  openOrders: 30,
  principlesHistory: 20,
  promptChars: 4000,
  outputChars: 8000,
}

const MARKET_IDS = ['main', 'gem', 'star']

const RANK_FIELDS =
  'f2,f3,f5,f6,f8,f9,f10,f12,f13,f14,f15,f16,f17,f18,f20,f21,f23,f24,f25,f62,f100,f184,f267'

export const DEFAULT_PRINCIPLES = [
  '1. 只做 A 股、只做多，不融资、不杠杆；每个交易日最多检查一次持仓风险。',
  '2. 只买趋势或量价确认的标的：优先价格站上 20 日均线、均线多头或放量突破；避免追高已连续大涨或 RSI 过热的股票。',
  '3. 单票仓位不超过总资产的配置上限；亏损单不补仓摊低成本，盈利单可分批止盈。',
  '4. 买入前先想好止损位；跌破止损位或趋势破坏时果断卖出，不抱幻想。',
  '5. 市场明显转弱（大盘跌破 20 日均线且涨跌家数恶化）时降低仓位、谨慎开新仓。',
  '6. 每次交易都要给出简短理由；收盘后复盘失误原因，并把经验写入下一轮原则。',
].join('\n')

/** Built-in virtual traders seeded once on first run. */
export const BUILTIN_TRADERS = [
  {
    id: 'trader-builtin-steady',
    name: '稳健价值',
    enabled: true,
    prompt: '偏好主板低估值、流动性好的行业龙头；先看趋势是否站稳 20 日均线，再看估值与盈利质量，不追高、不频繁换股。',
    principles: [
      '1. 只做 A 股主板、只做多，不融资、不杠杆；优先市值大、流动性好、估值合理的行业龙头。',
      '2. 只买基本面与趋势共振的标的：股价站上 20 日均线、PE/PB 处于合理区间，避免连续大涨或 RSI 过热。',
      '3. 单票仓位不超过总资产的 30%，最多持 3 只并分散到不同行业；亏损单不补仓摊低成本。',
      '4. 买入前设定止损位（跌破买入价 7% 或 20 日均线）；趋势破坏时果断卖出。',
      '5. 大盘跌破 20 日均线或涨跌家数持续恶化时降低仓位，不急于开新仓。',
      '6. 每次交易写明理由；每轮复盘，把有效经验写入交易原则。',
    ].join('\n'),
    intervalMin: 30,
    markets: ['main'],
    initialCapital: 100000,
    maxPositions: 3,
    positionPct: 30,
    pickLimit: 8,
  },
  {
    id: 'trader-builtin-momentum',
    name: '短线动量',
    enabled: true,
    prompt: '聚焦量价突破与热点板块，优先短周期均线多头的强势股；快进快出，严格止损，不恋战。',
    principles: [
      '1. 只做 A 股主板与创业板、只做多，不融资、不杠杆；只参与量价活跃的强势股。',
      '2. 只买放量突破或均线多头的标的（5 日上穿 20 日、成交量明显放大），不追连续涨停或高位放量滞涨。',
      '3. 最多持 2 只，单票不超过总资产的 40%；行情不明时空仓等待。',
      '4. 严格止损：买入后亏损达 5% 或跌破 5 日均线立即卖出；盈利达 8% 后改用移动止盈。',
      '5. 大盘或所属板块明显走弱时减仓，不逆势抄底。',
      '6. 每笔交易写明买卖原因；每轮复盘胜率与盈亏比，把教训写入原则。',
    ].join('\n'),
    intervalMin: 10,
    markets: ['main', 'gem'],
    initialCapital: 50000,
    maxPositions: 2,
    positionPct: 40,
    pickLimit: 6,
  },
  {
    id: 'trader-builtin-rotation',
    name: '板块轮动',
    enabled: true,
    prompt: '从板块联动、行业景气与资金方向选择轮动机会，偏好板块内率先走强的标的；均衡配置，动态调仓。',
    principles: [
      '1. 只做 A 股主板、创业板与科创板、只做多，不融资、不杠杆；以板块轮动与行业景气为主要选股依据。',
      '2. 优先选择板块内涨幅居前、量价配合且趋势向上的标的，回避孤立上涨或无明显板块效应的个股。',
      '3. 最多持 4 只，单票不超过总资产的 25%，尽量分散在 2–3 个不同板块；不追高。',
      '4. 买入前设定止损（跌破 20 日均线或亏损 8%）；板块走弱或个股跌破关键均线时卖出。',
      '5. 市场整体转弱时降低仓位；轮动过快时减少交易频率。',
      '6. 每笔交易写明理由；每轮复盘板块判断，持续修正交易原则。',
    ].join('\n'),
    intervalMin: 20,
    markets: ['main', 'gem', 'star'],
    initialCapital: 100000,
    maxPositions: 4,
    positionPct: 25,
    pickLimit: 10,
  },
]
const ACTION_TEXT = { buy: '买入', sell: '卖出', hold: '持有' }
const TRIGGER_TEXT = { lte: '≤', gte: '≥' }

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null
  const base = 10 ** digits
  return Math.round(value * base) / base
}

function num(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function errMsg(error) {
  return error instanceof Error ? error.message : String(error)
}

let seq = 0
function makeId(prefix) {
  seq += 1
  return `${prefix}-${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 6)}`
}

export function dayKey(at = Date.now()) {
  const date = new Date(at)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function secidForCode(code) {
  const value = String(code || '').trim()
  return /^(6|9)/.test(value) ? `1.${value}` : `0.${value}`
}

/** Which A-share board a six-digit code belongs to (mirrors lib/screen.js). */
export function marketIdForCode(code) {
  const value = String(code || '').trim()
  if (/^68[89]/.test(value)) return 'star'
  if (/^30[01]/.test(value)) return 'gem'
  if (/^(60[0135]|00[0123])/.test(value)) return 'main'
  return null
}

export function limitPctForCode(code, marketId, name) {
  const id = (marketId && MARKET_BY_ID.has(marketId)) ? marketId : marketIdForCode(code)
  const label = String(name || '').trim()
  // 全面注册制后沪深主板/创业板/科创板新股上市前 5 个交易日不设涨跌幅（N 首日 / C 次日至第 5 日）。
  if (/^[NC]/i.test(label)) return null
  // 主板 ST 为 5%；创业板/科创板 ST 仍为 20%。
  if (id === 'main' && /(?:ST|退)/i.test(label)) return 5
  if (id && MARKET_BY_ID.has(id)) return MARKET_BY_ID.get(id).limitPct
  return 10
}

/** Cost breakdown for one fill. `kind` defaults to 'stock'; ETF/fund/bond skip stamp duty and transfer fee. */
export function feeBreakdown(side, amount, options = {}) {
  const value = Math.max(0, Number(amount) || 0)
  const kind = String(options.kind || 'stock').toLowerCase()
  const fund = kind === 'etf' || kind === 'fund' || kind === 'bond'
  const commission = value > 0 ? Math.max(TRADING.commissionMin, value * TRADING.commissionRate) : 0
  const transfer = value > 0 && !fund ? value * TRADING.transferRate : 0
  const stamp = side === 'sell' && !fund ? value * TRADING.stampRate : 0
  const total = round(commission + transfer + stamp, 2) || 0
  return {
    commission: round(commission, 2) || 0,
    transfer: round(transfer, 2) || 0,
    stamp: round(stamp, 2) || 0,
    total,
  }
}

export function feeFor(side, amount, options = {}) {
  return feeBreakdown(side, amount, options).total
}

/** A suspended stock shows zero volume/amount (or the quote carries a suspended flag). */
export function isSuspendedQuote(quote) {
  if (!quote || typeof quote !== 'object') return true
  if (quote.suspended === true) return true
  if (String(quote.state || '').toLowerCase() === 'suspended') return true
  const hasVolume = quote.volume !== null && quote.volume !== undefined && Number.isFinite(Number(quote.volume))
  const hasAmount = quote.amount !== null && quote.amount !== undefined && Number.isFinite(Number(quote.amount))
  if (hasVolume && Number(quote.volume) === 0 && (!hasAmount || Number(quote.amount) === 0)) return true
  return false
}

export function validateBuyQty(code, qty, marketId) {
  const id = marketId || marketIdForCode(code)
  if (!Number.isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) throw new Error('数量无效')
  if (id === 'star') {
    if (qty < TRADING.starMinQty) throw new Error(`科创板单笔买入不少于 ${TRADING.starMinQty} 股`)
    return
  }
  if (qty % TRADING.lot !== 0) throw new Error('数量须为 100 股的整数倍')
}

export function validateSellQty(code, qty, sellable, marketId) {
  const id = marketId || marketIdForCode(code)
  if (!Number.isFinite(qty) || qty <= 0 || Math.floor(qty) !== qty) throw new Error('数量无效')
  if (qty > sellable) throw new Error(`可卖数量不足（可卖 ${sellable} 股）`)
  if (id === 'star') {
    if (qty < TRADING.starMinQty && qty !== sellable) {
      throw new Error(`科创板单笔卖出不少于 ${TRADING.starMinQty} 股（余额不足时须一次性卖出）`)
    }
    return
  }
  if (qty % TRADING.lot !== 0 && qty !== sellable) {
    throw new Error('卖出数量须为 100 股的整数倍（零股须一次性卖出）')
  }
}

export function evaluateTrigger(order, price) {
  const triggerPrice = Number(order?.price)
  const current = Number(price)
  if (!(triggerPrice > 0) || !(current > 0)) return false
  if (order.trigger === 'gte') return current >= triggerPrice
  return current <= triggerPrice
}

export function isTraderSession(now = new Date()) {
  if (!isCnTradingDay(now)) return false
  const minutes = now.getHours() * 60 + now.getMinutes()
  return (minutes >= 570 && minutes <= 690) || (minutes >= 780 && minutes <= 900)
}

function priceLimits(code, quote, marketId, name) {
  const id = marketId || marketIdForCode(code)
  const label = String(name || quote?.name || '').trim()
  const limitPct = limitPctForCode(code, id, label)
  const prevClose = Number(quote?.prevClose)
  if (!(prevClose > 0)) return { limitPct, limitUp: null, limitDown: null }
  if (limitPct === null) return { limitPct: null, limitUp: null, limitDown: null }
  return {
    limitPct,
    limitUp: round(prevClose * (1 + limitPct / 100), 2),
    limitDown: round(prevClose * (1 - limitPct / 100), 2),
  }
}

/* ------------------------------------------------------------------ */
/* State normalization                                                 */
/* ------------------------------------------------------------------ */

function normalizePosition(raw, code) {
  if (!raw || typeof raw !== 'object') return null
  const key = String(raw.code || code || '').trim()
  const qty = Math.round(Number(raw.qty) || 0)
  if (!key || qty <= 0) return null
  return {
    code: key,
    name: String(raw.name || key).slice(0, 40),
    secid: String(raw.secid || secidForCode(key)),
    qty,
    avgCost: round(Math.max(0, Number(raw.avgCost) || 0), 4) || 0,
    lastPrice: round(Math.max(0, Number(raw.lastPrice) || 0), 4) || null,
    openedAt: Number(raw.openedAt) || Date.now(),
    updatedAt: Number(raw.updatedAt) || Date.now(),
  }
}

function normalizeOrder(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object') return null
  const code = String(raw.code || '').trim()
  const side = raw.side === 'sell' ? 'sell' : raw.side === 'buy' ? 'buy' : null
  const trigger = raw.trigger === 'gte' || raw.trigger === '>=' ? 'gte' : raw.trigger === 'lte' || raw.trigger === '<=' ? 'lte' : null
  const price = Number(raw.price)
  const qty = Math.round(Number(raw.qty) || 0)
  if (!code || !side || !trigger || !(price > 0) || qty <= 0) return null
  const status = ['open', 'filled', 'cancelled', 'rejected', 'expired'].includes(raw.status) ? raw.status : 'open'
  return {
    id: String(raw.id || makeId('torder')).slice(0, 60),
    code,
    name: String(raw.name || code).slice(0, 40),
    secid: String(raw.secid || secidForCode(code)),
    side,
    trigger,
    price: round(price, 3),
    qty,
    reason: String(raw.reason || '').slice(0, 300),
    status,
    source: raw.source === 'llm' ? 'llm' : 'manual',
    createdAt: Number(raw.createdAt) || now,
    filledAt: Number(raw.filledAt) || null,
    fillPrice: Number.isFinite(Number(raw.fillPrice)) ? Number(raw.fillPrice) : null,
    tradeId: raw.tradeId ? String(raw.tradeId) : null,
    cancelledAt: Number(raw.cancelledAt) || null,
    rejectedAt: Number(raw.rejectedAt) || null,
    error: raw.error ? String(raw.error).slice(0, 300) : '',
    runId: raw.runId ? String(raw.runId) : null,
  }
}

function normalizeTrade(raw) {
  if (!raw || typeof raw !== 'object') return null
  const code = String(raw.code || '').trim()
  const side = raw.side === 'sell' ? 'sell' : 'buy'
  const price = Number(raw.price)
  const qty = Math.round(Number(raw.qty) || 0)
  if (!code || !(price > 0) || qty <= 0) return null
  return {
    id: String(raw.id || makeId('ttrade')).slice(0, 60),
    at: Number(raw.at) || Date.now(),
    code,
    name: String(raw.name || code).slice(0, 40),
    side,
    qty,
    price: round(price, 4),
    rawPrice: round(Number(raw.rawPrice) || price, 4),
    amount: round(Number(raw.amount) || price * qty, 2),
    fee: round(Number(raw.fee) || 0, 2),
    reason: String(raw.reason || '').slice(0, 300),
    source: raw.source === 'conditional' ? 'conditional' : 'llm',
    runId: raw.runId ? String(raw.runId) : null,
    orderId: raw.orderId ? String(raw.orderId) : null,
    realizedPnl: Number.isFinite(Number(raw.realizedPnl)) && raw.side === 'sell' ? round(Number(raw.realizedPnl), 2) : null,
    cashAfter: round(Number(raw.cashAfter) || 0, 2),
  }
}

function normalizeEquityPoint(raw) {
  if (!raw || typeof raw !== 'object') return null
  const value = Number(raw.value)
  if (!(value >= 0)) return null
  return { at: Number(raw.at) || Date.now(), value: round(value, 2) }
}

function normalizeRun(raw) {
  if (!raw || typeof raw !== 'object') return null
  const id = String(raw.id || '')
  if (!id) return null
  return {
    id,
    at: Number(raw.at) || Date.now(),
    trigger: String(raw.trigger || '自动运行').slice(0, 40),
    ok: raw.ok !== false,
    status: String(raw.status || (raw.ok === false ? 'error' : 'ok')).slice(0, 20),
    ms: Number(raw.ms) || 0,
    provider: String(raw.provider || ''),
    model: String(raw.model || ''),
    summary: String(raw.summary || '').slice(0, 400),
    analysis: String(raw.analysis || '').slice(0, 2000),
    output: String(raw.output || '').slice(0, TRADER_LIMITS.outputChars),
    prompt: String(raw.prompt || '').slice(0, 4000),
    error: String(raw.error || '').slice(0, 600),
    candidates: Array.isArray(raw.candidates)
      ? raw.candidates.slice(0, 30).map((item) => ({
          code: String(item?.code || ''),
          name: String(item?.name || ''),
          price: num(item?.price),
          changePct: num(item?.changePct),
        }))
      : [],
    trades: Array.isArray(raw.trades) ? raw.trades.slice(0, 30) : [],
    rejected: Array.isArray(raw.rejected) ? raw.rejected.slice(0, 30) : [],
    ordersAdded: Array.isArray(raw.ordersAdded) ? raw.ordersAdded.slice(0, 30) : [],
    principlesUpdated: raw.principlesUpdated === true,
    equityBefore: num(raw.equityBefore),
    equityAfter: num(raw.equityAfter),
    cashAfter: num(raw.cashAfter),
    warnings: Array.isArray(raw.warnings) ? raw.warnings.map(String).slice(0, 10) : [],
  }
}

function normalizeDayBuys(raw, now = Date.now()) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const date = typeof source.date === 'string' ? source.date : ''
  const qty = {}
  if (date) {
    const input = source.qty && typeof source.qty === 'object' ? source.qty : {}
    for (const [code, value] of Object.entries(input)) {
      const count = Math.round(Number(value) || 0)
      if (count > 0) qty[code] = count
    }
  }
  return { date, qty }
}

function normalizeStringList(list, limit = 6) {
  if (!Array.isArray(list)) return []
  return list.map((item) => String(item || '').trim()).filter(Boolean).slice(0, limit)
}

/** Normalize one trader to the persisted shape; unknown fields are dropped. */
export function normalizeTrader(raw, now = Date.now()) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const id = String(source.id || '').trim() || makeId('trader')
  const initialCapital = clamp(Math.round(Number(source.initialCapital) || 100000), 10000, 1e12)
  const cashValue = Number(source.cash)
  const cash = Number.isFinite(cashValue) && cashValue >= 0 ? round(cashValue, 2) : initialCapital
  const markets = normalizeStringList(source.markets, 3).filter((item) => MARKET_IDS.includes(item))
  const positionPct = clamp(Math.round(Number(source.positionPct) || 30), 5, 100)
  const rawMaxPositions = Number(source.maxPositions)
  const maxPositionsInput =
    source.maxPositions !== null && source.maxPositions !== undefined && source.maxPositions !== '' && Number.isFinite(rawMaxPositions)
      ? rawMaxPositions
      : 3
  const positions = {}
  if (source.positions && typeof source.positions === 'object') {
    for (const [code, value] of Object.entries(source.positions)) {
      const position = normalizePosition(value, code)
      if (position) positions[position.code] = position
    }
  }
  const orders = Array.isArray(source.orders)
    ? source.orders.map((item) => normalizeOrder(item, now)).filter(Boolean).slice(0, TRADER_LIMITS.orders)
    : []
  const trades = Array.isArray(source.trades)
    ? source.trades.map(normalizeTrade).filter(Boolean).slice(0, TRADER_LIMITS.trades)
    : []
  const runs = Array.isArray(source.runs)
    ? source.runs.map(normalizeRun).filter(Boolean).slice(0, TRADER_LIMITS.runs)
    : []
  const equity = Array.isArray(source.equity)
    ? source.equity.map(normalizeEquityPoint).filter(Boolean).slice(-TRADER_LIMITS.equity)
    : []
  if (!equity.length) {
    equity.push({ at: Number(source.createdAt) || now, value: round(initialCapital, 2) })
  }
  const principlesHistory = Array.isArray(source.principlesHistory)
    ? source.principlesHistory
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          at: Number(item.at) || now,
          text: String(item.text || '').slice(0, TRADER_LIMITS.promptChars),
          reason: String(item.reason || '').slice(0, 200),
          runId: item.runId ? String(item.runId) : null,
        }))
        .slice(-TRADER_LIMITS.principlesHistory)
    : []
  return {
    id,
    name: String(source.name || '未命名交易员').trim().slice(0, 40) || '未命名交易员',
    enabled: source.enabled !== false,
    provider: String(source.provider || '').trim().slice(0, 80),
    model: String(source.model || '').trim().slice(0, 120),
    prompt: String(source.prompt || '').slice(0, TRADER_LIMITS.promptChars),
    principles: String(source.principles || DEFAULT_PRINCIPLES).slice(0, TRADER_LIMITS.promptChars),
    principlesHistory,
    intervalMin: clamp(Math.round(Number(source.intervalMin) || 15), 1, 240),
    markets: markets.length ? markets : [...MARKET_IDS],
    initialCapital,
    maxPositions: clamp(Math.round(maxPositionsInput), 1, 20),
    positionPct,
    pickLimit: clamp(Math.round(Number(source.pickLimit) || 8), 2, 20),
    cash,
    positions,
    dayBuys: normalizeDayBuys(source.dayBuys, now),
    orders,
    trades,
    runs,
    equity,
    realizedPnl: round(Number(source.realizedPnl) || 0, 2),
    feesTotal: round(Number(source.feesTotal) || 0, 2),
    lastRunAt: Number(source.lastRunAt) || 0,
    lastStatus: String(source.lastStatus || ''),
    lastError: String(source.lastError || '').slice(0, 400),
    createdAt: Number(source.createdAt) || now,
    updatedAt: Number(source.updatedAt) || now,
  }
}

export function normalizeTraders(raw) {
  if (!Array.isArray(raw)) return []
  const seen = new Set()
  const list = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const trader = normalizeTrader(item)
    if (seen.has(trader.id)) continue
    seen.add(trader.id)
    list.push(trader)
  }
  return list.slice(0, TRADER_LIMITS.traders)
}

/**
 * Seed the built-in traders exactly once. The `tradersSeeded` marker keeps
 * deleted built-ins from being re-added on the next start.
 * @returns {boolean} true when the state was changed.
 */
export function seedBuiltinTraders(state, fallback = null, now = Date.now()) {
  if (!state || typeof state !== 'object') return false
  if (state.tradersSeeded === true) return false
  if (!Array.isArray(state.traders)) state.traders = []
  const taken = new Set(state.traders.map((trader) => trader && trader.id).filter(Boolean))
  const provider = String(fallback && fallback.provider ? fallback.provider : '')
  const model = String(fallback && fallback.model ? fallback.model : '')
  for (const item of BUILTIN_TRADERS) {
    if (taken.has(item.id)) continue
    if (state.traders.length >= TRADER_LIMITS.traders) break
    state.traders.push(normalizeTrader({ ...item, provider, model }, now))
  }
  state.tradersSeeded = true
  return true
}

/* ------------------------------------------------------------------ */
/* Model output parsing                                                */
/* ------------------------------------------------------------------ */

function normalizeSide(value) {
  const text = String(value || '').trim().toLowerCase()
  if (text === 'buy' || text === 'b' || text === '买入' || text === '加仓' || text === '建仓') return 'buy'
  if (text === 'sell' || text === 's' || text === '卖出' || text === '减仓' || text === '清仓') return 'sell'
  return null
}

function normalizeTrigger(value) {
  const text = String(value || '').trim().toLowerCase()
  if (text === 'lte' || text === '<=' || text === '≤' || text === 'below' || text === '跌破') return 'lte'
  if (text === 'gte' || text === '>=' || text === '≥' || text === 'above' || text === '突破') return 'gte'
  return null
}

function normalizeTradeAction(raw) {
  if (!raw || typeof raw !== 'object') return null
  const side = normalizeSide(raw.side || raw.action || raw.direction)
  if (!side) return null
  const code = String(raw.code || raw.symbol || '').trim().toUpperCase()
  if (!code) return null
  const priceRaw = Number(raw.price ?? raw.limitPrice ?? raw.orderPrice)
  const price = Number.isFinite(priceRaw) && priceRaw > 0 ? priceRaw : null
  return {
    code,
    side,
    qty: Math.round(Number(raw.qty ?? raw.shares ?? raw.quantity) || 0),
    price,
    reason: String(raw.reason || raw.note || '').slice(0, 300),
  }
}

function normalizeOrderAction(raw) {
  if (!raw || typeof raw !== 'object') return null
  const side = normalizeSide(raw.side || raw.action || raw.direction)
  const trigger = normalizeTrigger(raw.trigger || raw.condition || raw.type)
  const code = String(raw.code || raw.symbol || '').trim().toUpperCase()
  const price = Number(raw.price ?? raw.triggerPrice ?? raw.targetPrice)
  const qty = Math.round(Number(raw.qty ?? raw.shares ?? raw.quantity) || 0)
  if (!side || !trigger || !code || !(price > 0) || qty <= 0) return null
  return { code, side, trigger, price, qty, reason: String(raw.reason || raw.note || '').slice(0, 300) }
}

/** Accept the JSON the prompt asks for (plus common variants and fenced blocks). */
export function parseDecision(text) {
  const raw = String(text || '').trim()
  if (!raw) throw new Error('模型没有返回内容')
  const cleaned = raw.replace(/^```[a-zA-Z]*\s*/m, '').replace(/```\s*$/m, '').trim()
  let body = null
  const braceStart = cleaned.indexOf('{')
  const braceEnd = cleaned.lastIndexOf('}')
  if (braceStart >= 0 && braceEnd > braceStart) {
    body = cleaned.slice(braceStart, braceEnd + 1)
  } else {
    const bracketStart = cleaned.indexOf('[')
    const bracketEnd = cleaned.lastIndexOf(']')
    if (bracketStart >= 0 && bracketEnd > bracketStart) body = cleaned.slice(bracketStart, bracketEnd + 1)
  }
  if (!body) throw new Error('模型输出不是有效的 JSON（找不到 { 或 [）')
  let parsed
  try {
    parsed = JSON.parse(body)
  } catch (error) {
    throw new Error(`模型输出 JSON 解析失败：${errMsg(error)}`)
  }
  return normalizeDecision(parsed)
}

export function normalizeDecision(value) {
  const root = Array.isArray(value) ? { trades: value } : value && typeof value === 'object' ? value : {}
  const rawTrades = Array.isArray(root.trades)
    ? root.trades
    : Array.isArray(root.actions)
      ? root.actions
      : Array.isArray(root.decisions)
        ? root.decisions
        : []
  const trades = rawTrades.map(normalizeTradeAction).filter(Boolean)
  const rawOrders = Array.isArray(root.orders) ? root.orders : Array.isArray(root.conditionalOrders) ? root.conditionalOrders : []
  const orders = rawOrders.map(normalizeOrderAction).filter(Boolean)
  const principles = typeof root.principles === 'string' ? root.principles.trim().slice(0, TRADER_LIMITS.promptChars) : ''
  const analysis = String(root.analysis ?? root.marketView ?? root.summary ?? root.reason ?? '').trim().slice(0, 2000)
  return { analysis, trades, orders, principles }
}

/* ------------------------------------------------------------------ */
/* Simulated fill engine                                               */
/* ------------------------------------------------------------------ */

/** Paper fill at the live quote. Mutates `trader`; throws Error on rule violation. */
export function executeTrade(trader, quote, input, context = {}) {
  const at = Number(context.at) || Date.now()
  const code = String(input?.code || '').trim()
  const side = input?.side === 'sell' ? 'sell' : 'buy'
  if (!code) throw new Error('缺少股票代码')
  if (isSuspendedQuote(quote)) throw new Error('停牌或无成交，无法交易')
  const rawPrice = Number(quote?.price)
  if (!(rawPrice > 0)) throw new Error('无有效行情，无法成交')
  if (context.ignoreSession !== true && !isTraderSession(new Date(at))) throw new Error('非交易时段，无法成交')
  const marketId = context.marketId || marketIdForCode(code)
  const { limitUp, limitDown } = priceLimits(code, quote, marketId, quote?.name)
  let qty = Math.floor(Number(input?.qty) || 0)
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('数量无效')
  const limitPriceRaw = Number(input?.price)
  const limitPrice = Number.isFinite(limitPriceRaw) && limitPriceRaw > 0 ? limitPriceRaw : null
  if (limitPrice !== null) {
    if (limitUp !== null && limitPrice > limitUp + 1e-9) throw new Error('委托价高于涨停价')
    if (limitDown !== null && limitPrice < limitDown - 1e-9) throw new Error('委托价低于跌停价')
    if (side === 'buy' && rawPrice > limitPrice + 1e-9) throw new Error('限价低于现价，无法立即成交')
    if (side === 'sell' && rawPrice < limitPrice - 1e-9) throw new Error('限价高于现价，无法立即成交')
  }
  if (side === 'buy') {
    validateBuyQty(code, qty, marketId)
  }

  if (side === 'buy') {
    if (limitUp !== null && rawPrice >= limitUp - TRADING.tolerance) throw new Error('涨停不买')
  } else {
    if (limitDown !== null && rawPrice <= limitDown + TRADING.tolerance) throw new Error('跌停不卖')
  }

  const today = dayKey(at)
  if (!trader.dayBuys || trader.dayBuys.date !== today) trader.dayBuys = { date: today, qty: {} }
  const positions = trader.positions && typeof trader.positions === 'object' ? trader.positions : (trader.positions = {})

  if (side === 'buy') {
    const held = positions[code]
    // Trading cap: allow adding to an existing position up to the single-name limit,
    // but never open a new position beyond `maxPositions`.
    if (!held && Object.keys(positions).length >= (trader.maxPositions || 3)) {
      throw new Error(`持仓数量已达上限（${trader.maxPositions || 3} 只）`)
    }
    const slipped = round(rawPrice * (1 + TRADING.slippageRate), 4)
    const fillPrice = limitPrice !== null ? Math.min(limitPrice, slipped) : slipped
    const equity = computeEquity(trader, context.quotes)
    const pct = clamp(Number(trader.positionPct) || 30, 5, 100) / 100
    const currentValue = held ? held.qty * rawPrice : 0
    const allowedValue = equity * pct - currentValue
    const amount = round(fillPrice * qty, 2)
    const fees = feeBreakdown('buy', amount, { kind: context.kind || 'stock' })
    if (amount + fees.total > allowedValue + 1e-6) throw new Error('超出单票仓位上限')
    if (amount + fees.total > Number(trader.cash) + 1e-6) throw new Error('可用资金不足')
    const fee = fees.total
    trader.cash = round(Math.max(0, Number(trader.cash) - amount - fee), 2)
    const oldQty = held ? held.qty : 0
    const oldCost = held ? Number(held.avgCost) || 0 : 0
    const newQty = oldQty + qty
    const avgCost = (oldCost * oldQty + amount + fee) / newQty
    positions[code] = {
      code,
      name: String(quote?.name || held?.name || code).slice(0, 40),
      secid: String(quote?.secid || held?.secid || secidForCode(code)),
      qty: newQty,
      avgCost: round(avgCost, 4),
      lastPrice: round(rawPrice, 4),
      openedAt: held?.openedAt || at,
      updatedAt: at,
    }
    trader.dayBuys.qty[code] = (Math.round(Number(trader.dayBuys.qty[code]) || 0)) + qty
    trader.feesTotal = round((Number(trader.feesTotal) || 0) + fee, 2)
    const trade = {
      id: makeId('ttrade'),
      at,
      code,
      name: positions[code].name,
      side,
      qty,
      price: fillPrice,
      rawPrice: round(rawPrice, 4),
      limitPrice: limitPrice !== null ? round(limitPrice, 4) : null,
      amount,
      fee,
      fees,
      reason: String(input?.reason || '').slice(0, 300),
      source: context.source === 'conditional' ? 'conditional' : 'llm',
      runId: context.runId || null,
      orderId: context.orderId || null,
      realizedPnl: null,
      cashAfter: trader.cash,
    }
    trader.trades = [trade, ...(Array.isArray(trader.trades) ? trader.trades : [])].slice(0, TRADER_LIMITS.trades)
    return trade
  }

  // Sell side.
  const held = positions[code]
  if (!held || held.qty <= 0) throw new Error('没有持仓')
  const todayQty = trader.dayBuys && trader.dayBuys.date === today ? Math.round(Number(trader.dayBuys.qty?.[code]) || 0) : 0
  const sellable = held.qty - todayQty
  if (sellable <= 0) throw new Error('T+1：今日买入的股份不可卖出')
  validateSellQty(code, qty, sellable, marketId)
  const slipped = round(rawPrice * (1 - TRADING.slippageRate), 4)
  const fillPrice = limitPrice !== null ? Math.max(limitPrice, slipped) : slipped
  const amount = round(fillPrice * qty, 2)
  const fees = feeBreakdown('sell', amount, { kind: context.kind || 'stock' })
  const fee = fees.total
  const proceeds = round(amount - fee, 2)
  const cost = held.avgCost * qty
  const realized = round(proceeds - cost, 2)
  trader.cash = round(Number(trader.cash) + proceeds, 2)
  held.qty -= qty
  held.lastPrice = round(rawPrice, 4)
  held.updatedAt = at
  if (held.qty <= 0) delete positions[code]
  if (todayQty > 0 && trader.dayBuys?.qty) {
    const left = Math.max(0, todayQty - qty)
    if (left > 0) trader.dayBuys.qty[code] = left
    else delete trader.dayBuys.qty[code]
  }
  trader.realizedPnl = round((Number(trader.realizedPnl) || 0) + realized, 2)
  trader.feesTotal = round((Number(trader.feesTotal) || 0) + fee, 2)
  const trade = {
    id: makeId('ttrade'),
    at,
    code,
    name: String(held.name || quote?.name || code).slice(0, 40),
    side,
    qty,
    price: fillPrice,
    rawPrice: round(rawPrice, 4),
    limitPrice: limitPrice !== null ? round(limitPrice, 4) : null,
    amount,
    fee,
    fees,
    reason: String(input?.reason || '').slice(0, 300),
    source: context.source === 'conditional' ? 'conditional' : 'llm',
    runId: context.runId || null,
    orderId: context.orderId || null,
    realizedPnl: realized,
    cashAfter: trader.cash,
  }
  trader.trades = [trade, ...(Array.isArray(trader.trades) ? trader.trades : [])].slice(0, TRADER_LIMITS.trades)
  return trade
}

function priceOfPosition(position, quotes) {
  const quote = quotes?.get ? quotes.get(position.code) : null
  const live = Number(quote?.price)
  if (live > 0) return live
  if (Number(position.lastPrice) > 0) return Number(position.lastPrice)
  return Number(position.avgCost) || 0
}

export function computeEquity(trader, quotes) {
  let value = Number(trader?.cash) || 0
  for (const position of Object.values(trader?.positions || {})) {
    value += Number(position.qty) * priceOfPosition(position, quotes)
  }
  return round(value, 2) || 0
}

/** Performance summary derived from the trade log and the equity curve. */
export function computeTraderStats(trader) {
  const trades = Array.isArray(trader?.trades) ? trader.trades : []
  const sells = trades.filter((trade) => trade.side === 'sell' && Number.isFinite(Number(trade.realizedPnl)))
  const wins = sells.filter((trade) => Number(trade.realizedPnl) > 0).length
  const values = (Array.isArray(trader?.equity) ? trader.equity : [])
    .map((point) => Number(point.value))
    .filter((value) => Number.isFinite(value))
  const initial = Number(trader?.initialCapital) || 0
  let peak = values.length ? values[0] : initial
  let maxDrawdownPct = 0
  for (const value of values) {
    if (value > peak) peak = value
    if (peak > 0) {
      const drawdown = ((peak - value) / peak) * 100
      if (drawdown > maxDrawdownPct) maxDrawdownPct = drawdown
    }
  }
  const equity = values.length ? values[values.length - 1] : initial
  const unrealizedPnl = round(
    Object.values(trader?.positions || {}).reduce((sum, position) => {
      const price = priceOfPosition(position, null)
      return sum + (price - Number(position.avgCost || 0)) * Number(position.qty || 0)
    }, 0),
    2,
  )
  return {
    equity,
    initialCapital: initial,
    returnPct: initial > 0 ? round(((equity - initial) / initial) * 100, 2) : 0,
    realizedPnl: round(Number(trader?.realizedPnl) || 0, 2),
    unrealizedPnl: unrealizedPnl || 0,
    feesTotal: round(Number(trader?.feesTotal) || 0, 2),
    tradeCount: trades.length,
    closedTrades: sells.length,
    winRate: sells.length ? round((wins / sells.length) * 100, 2) : null,
    maxDrawdownPct: round(maxDrawdownPct, 2),
    positionCount: Object.keys(trader?.positions || {}).length,
    openOrders: (trader?.orders || []).filter((order) => order.status === 'open').length,
    lastEquityAt: values.length && trader?.equity?.length ? trader.equity[trader.equity.length - 1].at : null,
  }
}

/* ------------------------------------------------------------------ */
/* Prompting                                                           */
/* ------------------------------------------------------------------ */

async function mapLimit(items, limit, worker) {
  let cursor = 0
  const results = new Array(items.length)
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor
      cursor += 1
      if (index >= items.length) return
      try {
        results[index] = await worker(items[index], index)
      } catch (error) {
        results[index] = { error: errMsg(error) }
      }
    }
  })
  await Promise.all(runners)
  return results
}

function buildSystemPrompt(trader, providerModel) {
  const markets = trader.markets.map((id) => MARKET_BY_ID.get(id)?.label || id).join('、')
  const extra = trader.prompt ? `\n\n【交易员附加指令】\n${trader.prompt}` : ''
  return [
    `你是一名 A 股虚拟交易员「${trader.name}」，在${markets}范围内自主选股、模拟交易。你只能做多，交易决策必须符合下面的交易原则与市场规则。`,
    `\n【交易原则（可自我更新）】\n${trader.principles}`,
    extra,
    `\n【硬性交易规则】`,
    '1. 只能买入「候选股票」中列出的代码，只能卖出「当前持仓」中列出的代码；禁止做空、禁止融资、禁止交易候选之外的股票。',
    '2. 仅限交易时段（09:30-11:30、13:00-15:00）成交；非交易时段或停牌股票不会成交。',
    '3. 数量规则：主板/创业板买卖须为 100 股整数倍（零股只能一次性全部卖出）；科创板单笔买入不少于 200 股，单笔卖出不少于 200 股（余额不足 200 股时须一次性卖出）。',
    '4. A 股 T+1：今日买入的股票今日不能卖出；卖出资金当日可用于再买入。',
    '5. 涨停不买、跌停不卖：主板 10%（主板 ST 为 5%）、创业板/科创板 20%（含 ST）；沪深主板/创业板/科创板新股（简称前带 N/C 标识，上市前 5 个交易日）不设涨跌幅。',
    '6. 费用与滑点：佣金万 2.5（最低 5 元，双向，已含经手费与证管费）、过户费万 0.1（双向）、印花税卖出万 5；成交价按现价 ±0.05% 滑点计算。',
    `7. 最多持有 ${trader.maxPositions} 只股票；单只股票仓位不超过总资产的 ${trader.positionPct}%。超出仓位上限或可用资金不足的委托会被拒绝，不会自动缩减数量。`,
    '8. 你可以给 trades 里的委托附加可选 `price` 作为限价（须在当日涨跌停价内；买入限价不得低于现价、卖出限价不得高于现价才能立即成交）；不填则按现价成交。',
    '9. 「条件单」用于现在不立即成交、等价格到某个位置再成交的计划：trigger=lte 表示价格 ≤ price 触发，gte 表示价格 ≥ price 触发；触发后按当时市价成交并同样受上述规则约束。',
    '\n【输出格式】只输出一个 JSON 对象，不要输出 Markdown 代码块以外的解释：',
    `{
  "analysis": "对当前市场与账户的简短分析（150 字以内）",
  "trades": [{"code": "600519", "side": "buy", "qty": 100, "price": 1450, "reason": "简短理由"}],
  "orders": [{"code": "600519", "side": "buy", "trigger": "lte", "price": 1450, "qty": 100, "reason": "条件单理由"}],
  "principles": ""
}`,
    '说明：trades 表示立即成交的委托（price 可省略，表示按现价）；orders 表示新增条件单（price 为触发价）；没有交易就返回空数组。',
    'principles：通常留空字符串；只有当你从本次行情或历史复盘中总结出新的经验、需要修订交易原则时，才返回完整的新原则文本（保留仍然有效的条款，不要无意义改写）。',
    '不要臆造行情数据；不满足条件时选择观望（trades 为空）。',
  ].join('\n')
}

function describeHoldings(trader, quotes, now) {
  const lines = []
  const today = dayKey(now)
  for (const position of Object.values(trader.positions || {})) {
    const quote = quotes.get(position.code)
    const price = Number(quote?.price) > 0 ? Number(quote.price) : Number(position.lastPrice) || Number(position.avgCost) || 0
    const pnlPct = position.avgCost > 0 ? ((price - position.avgCost) / position.avgCost) * 100 : 0
    const todayQty = trader.dayBuys?.date === today ? Number(trader.dayBuys.qty?.[position.code]) || 0 : 0
    lines.push(
      `- ${position.code} ${position.name}：${position.qty} 股，成本 ${Number(position.avgCost).toFixed(2)}，现价 ${price.toFixed(2)}，浮动盈亏 ${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%${todayQty > 0 ? `（今日买入 ${todayQty} 股，T+1 不可卖）` : ''}`,
    )
  }
  return lines.length ? lines.join('\n') : '（空仓）'
}

function describeOrders(trader) {
  const open = (trader.orders || []).filter((order) => order.status === 'open')
  if (!open.length) return '（无）'
  return open
    .map(
      (order) =>
        `- ${order.code} ${order.name} ${ACTION_TEXT[order.side] || order.side} ${order.qty} 股，触发价 ${order.trigger === 'lte' ? '≤' : '≥'} ${Number(order.price).toFixed(2)}${order.reason ? `（${order.reason}）` : ''}`,
    )
    .join('\n')
}

function describeCandidates(candidates) {
  if (!candidates.length) return '（候选池为空，本轮不能买入新股票）'
  return candidates
    .map((item) => {
      const parts = [
        `- ${item.code} ${item.name}：现价 ${Number(item.price).toFixed(2)}`,
        `涨跌 ${item.changePct >= 0 ? '+' : ''}${Number(item.changePct).toFixed(2)}%`,
      ]
      if (item.amount) parts.push(`成交额 ${(item.amount / 1e8).toFixed(2)} 亿`)
      if (item.turnoverRate) parts.push(`换手 ${item.turnoverRate.toFixed(2)}%`)
      if (item.trend) {
        const trend = item.trend
        if (trend.ma20) parts.push(`MA20 ${trend.ma20}`)
        if (trend.ma5) parts.push(`MA5 ${trend.ma5}`)
        if (trend.fiveDayPct !== null && trend.fiveDayPct !== undefined) parts.push(`5日 ${trend.fiveDayPct >= 0 ? '+' : ''}${trend.fiveDayPct}%`)
        if (trend.rsi14 !== null && trend.rsi14 !== undefined) parts.push(`RSI ${trend.rsi14}`)
        if (trend.volRatio !== null && trend.volRatio !== undefined) parts.push(`量比 ${trend.volRatio}`)
      }
      if (item.limitUp) parts.push('【当日涨停，规则禁止买入】')
      if (item.limitDown) parts.push('【当日跌停】')
      return parts.join('，')
    })
    .join('\n')
}

function describeRecentTrades(trader, limit = 6) {
  const list = (trader.trades || []).slice(0, limit)
  if (!list.length) return '（尚无交易记录）'
  return list
    .map(
      (trade) =>
        `- ${new Date(trade.at).toLocaleDateString('zh-CN')} ${ACTION_TEXT[trade.side] || trade.side} ${trade.name}(${trade.code}) ${trade.qty}股 @${trade.price}${trade.realizedPnl !== null ? `，实现盈亏 ${trade.realizedPnl}` : ''}${trade.reason ? `，理由：${trade.reason}` : ''}`,
    )
    .join('\n')
}

function buildUserPrompt(trader, ctx) {
  const { now, quotes, candidates, market, stats, warnings, equity, sessionOpen } = ctx
  const dateText = new Date(now).toLocaleString('zh-CN', { hour12: false })
  const marketLines = []
  if (market) {
    if (Array.isArray(market.indices)) {
      for (const index of market.indices.slice(0, 4)) {
        marketLines.push(`- ${index.name}：${Number(index.price).toFixed(2)}（${Number(index.changePct) >= 0 ? '+' : ''}${Number(index.changePct || 0).toFixed(2)}%）`)
      }
    }
    if (market.regime) marketLines.push(`- 市场状态：${market.regime}${market.score !== undefined && market.score !== null ? `（模型分 ${market.score}）` : ''}`)
    if (market.ma20 !== undefined && market.ma20 !== null) marketLines.push(`- 上证 20 日均线：${market.ma20}；站上 20 日线：${market.aboveMa20 === true ? '是' : market.aboveMa20 === false ? '否' : '未知'}`)
  }
  const accountLines = [
    `初始资金 ${Number(trader.initialCapital).toFixed(2)}；现金 ${Number(trader.cash).toFixed(2)}；总资产 ${Number(equity).toFixed(2)}`,
    `累计收益 ${stats.returnPct >= 0 ? '+' : ''}${stats.returnPct}%；已实现盈亏 ${stats.realizedPnl}；浮动盈亏 ${stats.unrealizedPnl}；累计费用 ${stats.feesTotal}`,
    `持仓数量 ${stats.positionCount}/${trader.maxPositions}；单票仓位上限 ${trader.positionPct}%；胜率 ${stats.winRate === null ? '暂无' : `${stats.winRate}%`}；最大回撤 ${stats.maxDrawdownPct}%`,
  ]
  return [
    `【当前时间】${dateText}`,
    `【交易状态】${sessionOpen === false ? '非交易时段（本轮只会记录分析与拒单原因，不会成交）' : '交易时段'}`,
    `【交易范围】${trader.markets.map((id) => MARKET_BY_ID.get(id)?.label || id).join('、')}（不包含你的自选股列表）`,
    `【大盘概况】\n${marketLines.length ? marketLines.join('\n') : '（暂无大盘数据）'}`,
    `【账户】\n${accountLines.join('\n')}`,
    `【当前持仓】\n${describeHoldings(trader, quotes, now)}`,
    `【未成交条件单】\n${describeOrders(trader)}`,
    `【候选股票（仅可从此买入）】\n${describeCandidates(candidates)}`,
    `【最近交易】\n${describeRecentTrades(trader)}`,
    warnings.length ? `【数据提示】\n${warnings.join('\n')}` : '',
    '请按系统提示输出 JSON 决策。',
  ]
    .filter(Boolean)
    .join('\n\n')
}

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */

export function createTraderEngine(deps) {
  const { getState, persist, sources, llm, refreshMarket } = deps
  const nowFn = typeof deps.now === 'function' ? deps.now : () => new Date()
  const running = new Set()
  const lastOrderCheck = new Map()
  let ticking = false
  let tickPromise = null

  function state() {
    const current = getState()
    if (!Array.isArray(current.traders)) current.traders = []
    return current
  }

  function find(id) {
    return state().traders.find((trader) => trader.id === id) || null
  }

  function requireTrader(id) {
    const trader = find(id)
    if (!trader) {
      const error = new Error('交易员不存在')
      error.status = 404
      throw error
    }
    return trader
  }

  function publicSummary(raw) {
    const trader = normalizeTrader(raw)
    const positions = Object.values(trader.positions).map((position) => {
      const price = Number(position.lastPrice) > 0 ? Number(position.lastPrice) : Number(position.avgCost) || 0
      const pnlPct = position.avgCost > 0 ? round(((price - position.avgCost) / position.avgCost) * 100, 2) : 0
      return {
        ...position,
        price,
        marketValue: round(price * position.qty, 2),
        pnlPct,
        pnl: round((price - position.avgCost) * position.qty, 2),
      }
    })
    const stats = computeTraderStats(trader)
    const openOrders = trader.orders.filter((order) => order.status === 'open')
    const { runs, trades, equity, principlesHistory, ...rest } = trader
    return {
      ...rest,
      positions,
      openOrders,
      stats,
      runCount: runs.length,
      tradeCount: trades.length,
      lastRun: runs[0] || null,
      principlesHistoryCount: principlesHistory.length,
    }
  }

  /** Full detail for the drawer / modal: includes runs, trades, equity and principle history. */
  function traderDetail(id) {
    const raw = requireTrader(id)
    const trader = normalizeTrader(raw)
    const positions = Object.values(trader.positions).map((position) => {
      const price = Number(position.lastPrice) > 0 ? Number(position.lastPrice) : Number(position.avgCost) || 0
      return {
        ...position,
        price,
        marketValue: round(price * position.qty, 2),
        pnlPct: position.avgCost > 0 ? round(((price - position.avgCost) / position.avgCost) * 100, 2) : 0,
      }
    })
    return {
      ...trader,
      positions,
      orders: trader.orders.slice(0, 60),
      trades: trader.trades.slice(0, 120),
      runs: trader.runs.slice(0, 40),
      equity: trader.equity.slice(-400),
      stats: computeTraderStats(trader),
    }
  }

  function saveTrader(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('交易员配置无效')
    const current = state()
    const existing = raw.id ? current.traders.find((trader) => trader.id === raw.id) : null
    if (!existing && current.traders.length >= TRADER_LIMITS.traders) {
      throw new Error(`最多创建 ${TRADER_LIMITS.traders} 位交易员`)
    }
    const now = Date.now()
    const base = existing ? normalizeTrader(existing, now) : null
    const name = (raw.name !== undefined ? String(raw.name) : base?.name || '').trim().slice(0, 40)
    if (!name) throw new Error('请填写交易员名称')
    const markets = Array.isArray(raw.markets)
      ? raw.markets.map(String).filter((item) => MARKET_IDS.includes(item))
      : base?.markets || [...MARKET_IDS]
    const active = Boolean(
      base &&
        ((base.trades && base.trades.length) ||
          (base.positions && Object.keys(base.positions).length) ||
          (base.runs && base.runs.length) ||
          (base.orders && base.orders.length)),
    )
    const pick = (field, fallback) => (raw[field] !== undefined ? raw[field] : fallback)
    const nextInitial = clamp(
      Math.round(Number(pick('initialCapital', base?.initialCapital ?? 100000)) || 100000),
      10000,
      1e12,
    )
    // Editing an account that already has activity keeps its capital/cash; use
    // "重置" to start over with a new initial capital.
    const initialCapital = active ? base.initialCapital : nextInitial
    const nextPrinciples = raw.principles !== undefined
      ? String(raw.principles).slice(0, TRADER_LIMITS.promptChars)
      : base?.principles ?? DEFAULT_PRINCIPLES
    const principlesHistory = [...(base?.principlesHistory || [])]
    if (base && nextPrinciples !== base.principles) {
      principlesHistory.push({ at: now, text: base.principles, reason: '手动修改', runId: null })
    }
    const next = normalizeTrader(
      {
        ...(base || {}),
        id: base?.id || makeId('trader'),
        name,
        enabled: pick('enabled', base?.enabled ?? true) !== false,
        provider: String(pick('provider', base?.provider || '')).trim().slice(0, 80),
        model: String(pick('model', base?.model || '')).trim().slice(0, 120),
        prompt: String(pick('prompt', base?.prompt || '')).slice(0, TRADER_LIMITS.promptChars),
        principles: nextPrinciples,
        principlesHistory: principlesHistory.slice(-TRADER_LIMITS.principlesHistory),
        intervalMin: pick('intervalMin', base?.intervalMin ?? 15),
        markets: markets.length ? markets : base?.markets || [...MARKET_IDS],
        initialCapital,
        maxPositions: pick('maxPositions', base?.maxPositions ?? 3),
        positionPct: pick('positionPct', base?.positionPct ?? 30),
        pickLimit: pick('pickLimit', base?.pickLimit ?? 8),
        cash: active ? base.cash : initialCapital,
        equity: active ? base.equity : [{ at: now, value: round(initialCapital, 2) }],
        createdAt: base?.createdAt || now,
        updatedAt: now,
      },
      now,
    )
    if (!active) {
      next.cash = initialCapital
      next.equity = [{ at: now, value: round(initialCapital, 2) }]
      next.positions = {}
      next.orders = []
      next.trades = []
      next.runs = []
      next.dayBuys = { date: '', qty: {} }
      next.realizedPnl = 0
      next.feesTotal = 0
      next.lastRunAt = 0
      next.lastStatus = ''
      next.lastError = ''
    }
    if (existing) {
      const index = current.traders.findIndex((trader) => trader.id === existing.id)
      current.traders[index] = next
    } else {
      current.traders.push(next)
    }
    persist()
    return publicSummary(next)
  }

  function deleteTrader(id) {
    const current = state()
    const index = current.traders.findIndex((trader) => trader.id === id)
    if (index < 0) {
      const error = new Error('交易员不存在')
      error.status = 404
      throw error
    }
    if (running.has(id)) throw new Error('该交易员正在运行，请稍后再删除')
    current.traders.splice(index, 1)
    persist()
    return { id }
  }

  function toggleTrader(id, enabled) {
    const trader = requireTrader(id)
    trader.enabled = enabled !== false
    trader.updatedAt = Date.now()
    persist()
    return publicSummary(trader)
  }

  function resetTrader(id) {
    const trader = requireTrader(id)
    if (running.has(id)) throw new Error('该交易员正在运行，请稍后再重置')
    const now = Date.now()
    const config = normalizeTrader(trader)
    Object.assign(trader, {
      cash: config.initialCapital,
      positions: {},
      dayBuys: { date: '', qty: {} },
      orders: [],
      trades: [],
      runs: [],
      equity: [{ at: now, value: round(config.initialCapital, 2) }],
      realizedPnl: 0,
      feesTotal: 0,
      lastRunAt: 0,
      lastStatus: '',
      lastError: '',
      updatedAt: now,
    })
    persist()
    return publicSummary(trader)
  }

  function buildQuoteList(trader, extraCodes = []) {
    const list = []
    const seen = new Set()
    const add = (code, name, secid) => {
      if (!code || seen.has(code)) return
      seen.add(code)
      list.push({ code, name: name || code, secid: secid || secidForCode(code), kind: 'astock' })
    }
    for (const position of Object.values(trader.positions || {})) add(position.code, position.name, position.secid)
    for (const order of trader.orders || []) {
      if (order.status === 'open') add(order.code, order.name, order.secid)
    }
    for (const item of extraCodes) add(item.code, item.name, item.secid)
    return list
  }

  async function quoteMapFor(trader, extraCodes = []) {
    const list = buildQuoteList(trader, extraCodes)
    if (!list.length) return new Map()
    const result = await sources.quotes(list)
    const quotes = result?.quotes instanceof Map ? result.quotes : new Map()
    for (const [code, quote] of quotes) {
      if (!quote || typeof quote !== 'object') {
        quotes.delete(code)
        continue
      }
      if (!quote.secid) quote.secid = secidForCode(code)
      const price = Number(quote.price)
      quote.price = quote.price !== null && quote.price !== undefined && Number.isFinite(price) ? price : null
    }
    return quotes
  }

  function currentQuote(trader, code, quotes) {
    const held = trader.positions?.[code]
    const quote = quotes.get(code)
    if (quote && Number(quote.price) > 0) return quote
    if (held && Number(held.lastPrice) > 0) {
      return { code, name: held.name, secid: held.secid || secidForCode(code), price: Number(held.lastPrice), prevClose: null }
    }
    return null
  }

  /** Fetch candidates from the configured A-share boards, excluding the watchlist. */
  async function collectCandidates(trader, watchSet, warnings) {
    const rowsByCode = new Map()
    for (const marketId of trader.markets) {
      const market = MARKET_BY_ID.get(marketId)
      if (!market) continue
      try {
        const result = await sources.rank({ fs: market.fs, fid: 'f6', size: 100, page: 1, fields: RANK_FIELDS })
        if (result?.note && !warnings.includes(result.note)) warnings.push(String(result.note))
        const rows = Array.isArray(result?.rows) ? result.rows : []
        if (!rows.length) {
          warnings.push(`${market.label} 候选池未返回数据${result?.error ? `：${result.error}` : ''}`)
          continue
        }
        for (const row of rows) {
          const code = String(row?.code || '').trim()
          if (!/^\d{6}$/.test(code)) continue
          if (watchSet.has(code)) continue
          if (/ST|退/i.test(String(row.name || ''))) continue
          if (isSuspendedQuote(row)) continue
          if (marketIdForCode(code) !== marketId) continue
          if (rowsByCode.has(code)) continue
          rowsByCode.set(code, { ...row, code, marketId, limitPct: market.limitPct })
        }
      } catch (error) {
        warnings.push(`${market.label} 候选池失败：${errMsg(error)}`)
      }
    }
    const ranked = [...rowsByCode.values()].sort((a, b) => {
      const amountDiff = (Number(b.amount) || 0) - (Number(a.amount) || 0)
      if (amountDiff !== 0) return amountDiff
      return (Number(b.changePct) || 0) - (Number(a.changePct) || 0)
    })
    const shortlist = ranked.slice(0, Math.min(24, Math.max(8, trader.pickLimit * 2)))
    if (!shortlist.length) return { candidates: [], warning: warnings.slice(-1)[0] || '' }

    const trends = new Map()
    await mapLimit(shortlist, 3, async (row) => {
      try {
        const result = await sources.kline({ code: row.code, secid: row.secid || secidForCode(row.code) }, 60)
        const trend = computeTrend(result?.bars || [])
        if (trend) trends.set(row.code, trend)
      } catch {
        // Technical context is optional; the model still sees raw quotes.
      }
    })

    const candidates = shortlist.map((row) => {
      const price = Number(row.price) > 0 ? Number(row.price) : Number(row.preClose) || 0
      const changePct = num(row.changePct) ?? 0
      const trend = trends.get(row.code) || null
      const { limitUp, limitDown } = priceLimits(row.code, { prevClose: Number(row.preClose) || price, name: row.name }, row.marketId, row.name)
      let score = clamp(changePct, -20, 20) * 1.2
      if (trend) {
        score += clamp(Number(trend.fiveDayPct) || 0, -20, 20) * 0.5
        const ma20 = Number(trend.ma20)
        const ma5 = Number(trend.ma5)
        if (ma20 > 0 && price > ma20) score += 4
        if (ma5 > 0 && ma20 > 0 && ma5 > ma20) score += 3
        if ((Number(trend.volRatio) || 0) >= 1.2 && changePct > 0) score += 3
        if ((Number(trend.rsi14) || 0) > 80) score -= 4
      }
      const amount = Number(row.amount) || 0
      score += clamp(Math.log10(amount / 1e8 + 1) * 4, 0, 8)
      return {
        code: row.code,
        name: String(row.name || row.code).slice(0, 40),
        secid: row.secid || secidForCode(row.code),
        marketId: row.marketId,
        price,
        changePct,
        amount,
        turnoverRate: num(row.turnoverRate),
        open: num(row.open),
        high: num(row.high),
        low: num(row.low),
        preClose: Number(row.preClose) || price,
        limitPct: row.limitPct,
        limitUp: limitUp !== null && price >= limitUp - 0.011,
        limitDown: limitDown !== null && price <= limitDown + 0.011,
        trend,
        score: round(score, 2),
      }
    })
    candidates.sort((a, b) => (b.score || 0) - (a.score || 0))
    return { candidates: candidates.slice(0, trader.pickLimit), warning: '' }
  }

  /** Evaluate open conditional orders against fresh quotes. */
  async function checkOrders(trader, quotesInput, context = {}) {
    const open = (trader.orders || []).filter((order) => order.status === 'open')
    if (!open.length) return []
    const now = Number(context.at) || nowFn().getTime()
    if (context.ignoreSession !== true && !isTraderSession(new Date(now))) return []
    const quotes = quotesInput || (await quoteMapFor(trader))
    const filled = []
    let changed = false
    for (const order of open) {
      const quote = currentQuote(trader, order.code, quotes)
      if (!quote || !(Number(quote.price) > 0)) continue
      if (!evaluateTrigger(order, quote.price)) continue
      try {
        const trade = executeTrade(
          trader,
          { ...quote, code: order.code, name: order.name || quote.name, secid: order.secid || secidForCode(order.code) },
          {
            code: order.code,
            side: order.side,
            qty: order.qty,
            reason: `条件单触发（${TRIGGER_TEXT[order.trigger]} ${Number(order.price).toFixed(2)}）：${order.reason || ''}`.slice(0, 300),
          },
          {
            at: now,
            source: 'conditional',
            orderId: order.id,
            runId: context.runId || null,
            marketId: marketIdForCode(order.code),
            quotes,
          },
        )
        order.status = 'filled'
        order.filledAt = now
        order.fillPrice = trade.price
        order.tradeId = trade.id
        filled.push(trade)
      } catch (error) {
        order.status = 'rejected'
        order.rejectedAt = now
        order.error = errMsg(error).slice(0, 300)
      }
      changed = true
    }
    if (changed) {
      trader.updatedAt = now
      // Keep the curve fresh after an order-only fill.
      if (filled.length) {
        const equity = computeEquity(trader, quotes)
        trader.equity = [...(trader.equity || []), { at: now, value: equity }].slice(-TRADER_LIMITS.equity)
        trader.lastOrderAt = now
      }
      persist()
    }
    return filled
  }

  async function saveOrder(traderId, raw) {
    const trader = requireTrader(traderId)
    if (!raw || typeof raw !== 'object') throw new Error('条件单格式无效')
    const code = String(raw.code || '').trim()
    if (!/^\d{6}$/.test(code)) throw new Error('请输入 6 位股票代码')
    const side = raw.side === 'sell' ? 'sell' : raw.side === 'buy' ? 'buy' : null
    const trigger = raw.trigger === 'gte' ? 'gte' : raw.trigger === 'lte' ? 'lte' : null
    if (!side || !trigger) throw new Error('条件单方向或触发方式无效')
    const price = Number(raw.price)
    const qty = Math.round(Number(raw.qty) || 0)
    if (!(price > 0)) throw new Error('触发价无效')
    const marketId = marketIdForCode(code)
    if (!marketId || !trader.markets.includes(marketId)) throw new Error('该股票不在交易员的市场范围内')
    if (side === 'sell') {
      const held = trader.positions?.[code]
      if (!held || held.qty <= 0) throw new Error('没有该股票的持仓，无法设置卖出条件单')
      validateSellQty(code, qty, held.qty, marketId)
    } else {
      validateBuyQty(code, qty, marketId)
    }
    const openCount = (trader.orders || []).filter((order) => order.status === 'open').length
    if (openCount >= TRADER_LIMITS.openOrders) throw new Error(`未成交条件单最多 ${TRADER_LIMITS.openOrders} 条`)
    let name = String(raw.name || '').slice(0, 40)
    let secid = secidForCode(code)
    try {
      const result = await sources.quotes([{ code, secid, name: name || code, kind: 'astock' }])
      const quote = result?.quotes?.get(code)
      if (quote) {
        if (quote.name) name = quote.name
        if (quote.secid) secid = quote.secid
      }
    } catch {
      // Name is cosmetic; the order still works with the bare code.
    }
    const order = {
      id: makeId('torder'),
      code,
      name: name || code,
      secid,
      side,
      trigger,
      price: round(price, 3),
      qty,
      reason: String(raw.reason || '').slice(0, 300),
      status: 'open',
      source: 'manual',
      createdAt: nowFn().getTime(),
      filledAt: null,
      fillPrice: null,
      tradeId: null,
      cancelledAt: null,
      rejectedAt: null,
      error: '',
      runId: null,
    }
    trader.orders = [order, ...(trader.orders || [])].slice(0, TRADER_LIMITS.orders)
    trader.updatedAt = nowFn().getTime()
    persist()
    return order
  }

  function cancelOrder(traderId, orderId) {
    const trader = requireTrader(traderId)
    const order = (trader.orders || []).find((item) => item.id === orderId)
    if (!order) throw new Error('条件单不存在')
    if (order.status !== 'open') throw new Error('该条件单已结束，无法撤单')
    order.status = 'cancelled'
    order.cancelledAt = nowFn().getTime()
    trader.updatedAt = nowFn().getTime()
    persist()
    return order
  }

  async function runTrader(traderId, options = {}) {
    const trader = requireTrader(traderId)
    const manual = options.manual === true || options.trigger === 'manual'
    const triggerText = manual ? '手动触发' : '自动运行'
    if (running.has(traderId)) {
      const error = new Error('该交易员正在运行中，请稍候')
      error.status = 409
      throw error
    }
    const nowDate = nowFn()
    const now = nowDate.getTime()
    const sessionOpen = isTraderSession(nowDate)
    if (!manual && !isTraderSession(nowDate)) {
      return { skipped: true, reason: '当前不在 A 股交易时段' }
    }
    running.add(traderId)
    const started = Date.now()
    const runId = makeId('trun')
    let promptText = ''
    let provider = trader.provider
    let model = trader.model
    try {
      if (!provider || !model) {
        if (llm && typeof llm.defaultSelection === 'function') {
          const fallback = llm.defaultSelection()
          if (fallback) {
            provider = provider || fallback.provider
            model = model || fallback.model
          }
        }
      }
      // Refresh the broad market snapshot when it is missing or older than 5 minutes.
      if (typeof refreshMarket === 'function' && (!state().market || now - (state().market?.updatedAt || 0) > 5 * 60_000)) {
        await refreshMarket().catch(() => {})
      }

      // Daily T+1 bookkeeping: yesterday's buys become sellable when the date rolls.
      const today = dayKey(now)
      if (!trader.dayBuys || trader.dayBuys.date !== today) trader.dayBuys = { date: today, qty: {} }

      // 1) Candidate shortlist from the configured boards (watchlist excluded), then live quotes.
      const watchSet = new Set((state().stocks || []).map((stock) => stock.code))
      const warnings = []
      const { candidates: picked } = await collectCandidates(trader, watchSet, warnings)
      const quotes = await quoteMapFor(trader, picked)
      for (const item of picked) {
        const quote = quotes.get(item.code)
        if (!quote) continue
        const price = Number(quote.price) > 0 ? Number(quote.price) : item.price
        item.price = price
        item.changePct = num(quote.changePct) ?? item.changePct
        item.preClose = Number(quote.prevClose) || item.preClose || price
        if (quote.name) item.name = String(quote.name).slice(0, 40)
        const { limitUp, limitDown } = priceLimits(item.code, { prevClose: item.preClose, name: item.name }, item.marketId, item.name)
        item.limitUp = limitUp !== null && price >= limitUp - 0.011
        item.limitDown = limitDown !== null && price <= limitDown + 0.011
      }
      const candidates = picked

      // 2) Conditional orders that were placed earlier are checked against live quotes.
      const orderFills = await checkOrders(trader, quotes, { runId, at: now })
      // Quotes may have changed positions only via checkOrders; refresh equity/positions below.

      // 3) Build the account snapshot.
      for (const position of Object.values(trader.positions || {})) {
        const quote = quotes.get(position.code)
        if (quote && Number(quote.price) > 0) {
          position.lastPrice = round(Number(quote.price), 4)
          position.updatedAt = now
        }
      }
      const equityBefore = computeEquity(trader, quotes)
      const stats = computeTraderStats(trader)

      if (!provider || !model) throw new Error('尚未配置大模型，请在交易员设置中选择模型')
      if (!llm || typeof llm.complete !== 'function') throw new Error('当前环境未提供大模型服务')

      // 4) Ask the model for decisions.
      const system = buildSystemPrompt(trader, { provider, model })
      const prompt = buildUserPrompt(trader, {
        now,
        quotes,
        candidates,
        market: state().market,
        stats,
        warnings,
        equity: equityBefore,
        sessionOpen,
      })
      promptText = prompt
      const response = await llm.complete({
        provider,
        model,
        system,
        prompt,
        maxTokens: 2000,
        temperature: 0.3,
        purpose: `trader:${trader.name}`,
        timeoutMs: 90_000,
      })
      const parsed = parseDecision(response)

      // 5) Execute immediate trades.
      const candidateCodes = new Set(candidates.map((item) => item.code))
      const heldCodes = new Set(Object.keys(trader.positions || {}))
      const executed = []
      const rejected = []
      for (const action of parsed.trades) {
        if (action.side === 'buy' && !candidateCodes.has(action.code)) {
          rejected.push({ code: action.code, side: action.side, qty: action.qty, price: action.price, reason: '不在本轮候选股票内' })
          continue
        }
        if (action.side === 'sell' && !heldCodes.has(action.code)) {
          rejected.push({ code: action.code, side: action.side, qty: action.qty, price: action.price, reason: '不在当前持仓内' })
          continue
        }
        const quote = currentQuote(trader, action.code, quotes)
        if (!quote || !(Number(quote.price) > 0)) {
          rejected.push({ code: action.code, side: action.side, qty: action.qty, price: action.price, reason: '无有效行情或不在可交易范围' })
          continue
        }
        try {
          const trade = executeTrade(
            trader,
            { ...quote, code: action.code, name: quote.name || action.code, secid: quote.secid || secidForCode(action.code) },
            { code: action.code, side: action.side, qty: action.qty, price: action.price, reason: action.reason },
            { at: now, runId, source: 'llm', marketId: marketIdForCode(action.code), quotes },
          )
          executed.push(trade)
        } catch (error) {
          rejected.push({ code: action.code, side: action.side, qty: action.qty, price: action.price, reason: errMsg(error) })
        }
      }

      // 6) Conditional orders suggested by the model.
      const ordersAdded = []
      const openCount = (trader.orders || []).filter((order) => order.status === 'open').length
      for (const action of parsed.orders) {
        const quote = currentQuote(trader, action.code, quotes)
        if (action.side === 'buy' && !candidateCodes.has(action.code)) {
          rejected.push({ code: action.code, side: action.side, qty: action.qty, reason: '条件单买入不在本轮候选股票内' })
          continue
        }
        if (action.side === 'sell' && !heldCodes.has(action.code)) {
          rejected.push({ code: action.code, side: action.side, qty: action.qty, reason: '条件单卖出不在当前持仓内' })
          continue
        }
        try {
          if (action.side === 'buy') {
            validateBuyQty(action.code, action.qty, marketIdForCode(action.code))
          } else {
            const held = trader.positions?.[action.code]
            if (!held || action.qty > held.qty) throw new Error('条件单卖出数量超过持仓')
            validateSellQty(action.code, action.qty, held.qty, marketIdForCode(action.code))
          }
        } catch (error) {
          rejected.push({ code: action.code, side: action.side, qty: action.qty, reason: errMsg(error) })
          continue
        }
        if (openCount + ordersAdded.length >= TRADER_LIMITS.openOrders) {
          rejected.push({ code: action.code, side: action.side, qty: action.qty, reason: '未成交条件单数量已达上限' })
          continue
        }
        const order = {
          id: makeId('torder'),
          code: action.code,
          name: String(quote?.name || '').slice(0, 40) || action.code,
          secid: String(quote?.secid || secidForCode(action.code)),
          side: action.side,
          trigger: action.trigger,
          price: round(action.price, 3),
          qty: action.qty,
          reason: action.reason,
          status: 'open',
          source: 'llm',
          createdAt: now,
          filledAt: null,
          fillPrice: null,
          tradeId: null,
          cancelledAt: null,
          rejectedAt: null,
          error: '',
          runId,
        }
        trader.orders = [order, ...(trader.orders || [])].slice(0, TRADER_LIMITS.orders)
        ordersAdded.push(order)
      }

      // 7) Optional self-update of the trading principles.
      let principlesUpdated = false
      if (parsed.principles && parsed.principles.trim() && parsed.principles.trim() !== trader.principles) {
        const nextPrinciples = parsed.principles.trim()
        if (nextPrinciples.length >= 8 && nextPrinciples.length <= TRADER_LIMITS.promptChars) {
          trader.principlesHistory = [
            ...(trader.principlesHistory || []),
            { at: now, text: trader.principles, reason: `第 ${(trader.runs || []).length + 1} 次运行后更新`, runId },
          ].slice(-TRADER_LIMITS.principlesHistory)
          trader.principles = nextPrinciples
          principlesUpdated = true
        }
      }

      // 8) Mark-to-market and equity curve.
      for (const position of Object.values(trader.positions || {})) {
        const quote = quotes.get(position.code)
        if (quote && Number(quote.price) > 0) position.lastPrice = round(Number(quote.price), 4)
      }
      const equityAfter = computeEquity(trader, quotes)
      trader.equity = [...(trader.equity || []), { at: now, value: equityAfter }].slice(-TRADER_LIMITS.equity)
      trader.cash = round(Number(trader.cash) || 0, 2)
      trader.updatedAt = now
      trader.lastRunAt = now
      trader.lastStatus = 'ok'
      trader.lastError = ''

      const parts = []
      if (executed.length) {
        parts.push(
          executed
            .map((trade) => `${ACTION_TEXT[trade.side] || trade.side} ${trade.name}(${trade.code}) ${trade.qty} 股`)
            .join('；'),
        )
      }
      if (ordersAdded.length) parts.push(`新增条件单 ${ordersAdded.length} 条`)
      if (orderFills.length) parts.push(`条件单成交 ${orderFills.length} 笔`)
      if (!parts.length) parts.push('本轮无交易')
      if (principlesUpdated) parts.push('交易原则已更新')
      const summary = parts.join('；').slice(0, 400)

      const run = {
        id: runId,
        at: now,
        trigger: triggerText,
        ok: true,
        status: 'ok',
        ms: Date.now() - started,
        provider,
        model,
        summary,
        analysis: parsed.analysis || '',
        output: String(response || '').slice(0, TRADER_LIMITS.outputChars),
        prompt: promptText.slice(0, 4000),
        error: '',
        candidates: candidates.map((item) => ({
          code: item.code,
          name: item.name,
          price: item.price,
          changePct: item.changePct,
        })),
        trades: executed.map((trade) => ({
          id: trade.id,
          code: trade.code,
          name: trade.name,
          side: trade.side,
          qty: trade.qty,
          price: trade.price,
          fee: trade.fee,
          reason: trade.reason,
          realizedPnl: trade.realizedPnl,
        })),
        rejected: rejected.slice(0, 30),
        ordersAdded: ordersAdded.map((order) => ({
          id: order.id,
          code: order.code,
          name: order.name,
          side: order.side,
          trigger: order.trigger,
          price: order.price,
          qty: order.qty,
          reason: order.reason,
        })),
        principlesUpdated,
        equityBefore,
        equityAfter,
        cashAfter: trader.cash,
        warnings: warnings.slice(0, 10),
      }
      trader.runs = [run, ...(trader.runs || [])].slice(0, TRADER_LIMITS.runs)
      persist()
      return { run, traderId, detail: traderDetail(traderId) }
    } catch (error) {
      const message = errMsg(error)
      const failedRun = {
        id: runId,
        at: now,
        trigger: triggerText,
        ok: false,
        status: 'error',
        ms: Date.now() - started,
        provider,
        model,
        summary: '运行失败',
        analysis: '',
        output: '',
        prompt: promptText.slice(0, 4000),
        error: message.slice(0, 600),
        candidates: [],
        trades: [],
        rejected: [],
        ordersAdded: [],
        principlesUpdated: false,
        equityBefore: null,
        equityAfter: computeEquity(trader, new Map()),
        cashAfter: round(Number(trader.cash) || 0, 2),
        warnings: [],
      }
      trader.runs = [failedRun, ...(trader.runs || [])].slice(0, TRADER_LIMITS.runs)
      trader.lastRunAt = now
      trader.lastStatus = 'error'
      trader.lastError = message.slice(0, 400)
      trader.updatedAt = now
      persist()
      if (manual) throw error
      return { failed: true, error: message, traderId }
    } finally {
      running.delete(traderId)
    }
  }

  /** Called by the Host every 30s: triggers due traders and checks open orders. */
  async function tick() {
    if (ticking) return tickPromise
    ticking = true
    tickPromise = (async () => {
      const current = state()
      const nowDate = nowFn()
      if (!isTraderSession(nowDate)) return { skipped: true }
      const now = nowDate.getTime()
      for (const trader of current.traders) {
        if (!trader || trader.enabled === false) continue
        if (running.has(trader.id)) continue
        // Conditional orders are checked on their own cadence (every tick) while open.
        const hasOpen = (trader.orders || []).some((order) => order.status === 'open')
        if (hasOpen && now - (lastOrderCheck.get(trader.id) || 0) >= 25_000) {
          lastOrderCheck.set(trader.id, now)
          try {
            await checkOrders(trader, null, { at: now })
          } catch {
            // A quote failure must not stop the scheduler.
          }
        }
        const intervalMin = clamp(Number(trader.intervalMin) || 15, 1, 240)
        if (now - (Number(trader.lastRunAt) || 0) < intervalMin * 60_000) continue
        try {
          await runTrader(trader.id, { trigger: 'auto' })
        } catch {
          // runTrader records failures in the trader's run history.
        }
      }
      return { ok: true }
    })()
    try {
      return await tickPromise
    } finally {
      ticking = false
      tickPromise = null
    }
  }

  return {
    createTraderEngine: true,
    list: () => state().traders.map(publicSummary),
    detail: traderDetail,
    saveTrader,
    deleteTrader,
    toggleTrader,
    resetTrader,
    saveOrder,
    cancelOrder,
    checkOrders,
    runTrader,
    tick,
    summary: publicSummary,
  }
}
