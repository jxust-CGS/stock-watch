/**
 * Data collection stage of the pipeline.
 *
 * A task picks a list of blocks; `collect` returns one context object shared by
 * the analysis (rule set or agent) and the output renderer.
 */
import { isUsMarketOpen } from './calendar.js'
import { akshareDragonTiger, akshareMacro, akshareNorthbound } from './akshare.js'
import { fundNav } from './fund.js'

const num = (value) => {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
const round2 = (value) => (value === null || value === undefined ? null : Math.round(value * 100) / 100)

export const INDEX_NAMES = {
  '1.000001': '上证指数',
  '0.399001': '深证成指',
  '0.399006': '创业板指',
  '100.HSI': '恒生指数',
  '124.HSTECH': '恒生科技',
  '100.IXIC': '纳斯达克',
  '100.SPX': '标普500',
  '100.DJIA': '道琼斯',
}
export const INDEX_SECIDS = Object.keys(INDEX_NAMES)

export const COLLECT_BLOCKS = [
  { id: 'quotes', name: '实时行情', description: '自选现价、涨跌幅、成交额' },
  { id: 'indices', name: '大盘指数', description: '上证/深成/创业板/恒生/恒科/美股三大指数' },
  { id: 'breadth', name: '涨跌家数', description: '全市场上涨/下跌家数' },
  { id: 'market', name: '大盘趋势', description: '评分、MA20、五日涨跌、情绪' },
  { id: 'boards', name: '相关板块', description: '个股所属板块涨跌（取自最近扫描）' },
  { id: 'peers', name: '同类对比', description: '同板块个股表现（取自最近扫描）' },
  { id: 'news', name: '个股资讯', description: '最近新闻标题' },
  { id: 'fundflow', name: '资金流向', description: '个股主力净流入' },
  { id: 'chip', name: '筹码分布', description: '获利比例、平均成本、90/70 成本区间（stock-sdk）' },
  { id: 'signals', name: '买卖信号', description: 'MA/MACD/KDJ/RSI/BOLL 交叉与超买超卖（stock-sdk）' },
  { id: 'technical', name: '技术指标', description: 'K 线、均线、RSI、量比' },
  { id: 'limits', name: '涨停数据', description: '涨停家数、20cm 家数、最高连板' },
  { id: 'northbound', name: '北向资金', description: '沪深股通净买额（停披后为历史序列）' },
  { id: 'dragon', name: '龙虎榜', description: '最近交易日龙虎榜与净买额' },
  { id: 'macro', name: '宏观日历', description: 'CPI、LPR、PMI 等宏观数据' },
  { id: 'fund', name: '基金净值', description: '自选 ETF/LOF 的单位净值与净值涨跌' },
]
export const DEFAULT_BLOCKS = ['quotes', 'indices', 'breadth', 'market']

export function normalizeBlocks(raw) {
  const known = new Set(COLLECT_BLOCKS.map((block) => block.id))
  const list = Array.isArray(raw) ? raw.filter((id) => known.has(id)) : []
  return list.length ? [...new Set(list)] : [...DEFAULT_BLOCKS]
}

const A_HOURS = [
  [570, 690],
  [780, 900],
]
const HK_HOURS = [
  [570, 720],
  [780, 960],
]

function within(minutes, ranges) {
  return ranges.some(([from, to]) => minutes >= from && minutes < to)
}

export function sessionOf(date = new Date()) {
  const day = date.getDay()
  const weekday = day !== 0 && day !== 6
  const minutes = date.getHours() * 60 + date.getMinutes()
  return {
    minutes,
    aOpen: weekday && within(minutes, A_HOURS),
    hkOpen: weekday && within(minutes, HK_HOURS),
    usOpen: isUsMarketOpen(date),
  }
}

export function hhmm(date = new Date()) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

function reasonOf(advice) {
  const text = advice?.summary || (advice?.reasons || [])[0] || ''
  return String(text).slice(0, 42)
}

/**
 * @param {object} input
 * @param {string[]} input.blocks enabled block ids
 * @param {boolean} input.manual manual run bypasses session filter
 * @param {boolean} input.needBars request K lines (technical rules)
 */
export async function collect({
  state,
  sources,
  scanAll,
  refreshMarket,
  blocks,
  manual = false,
  needBars = false,
  taskId = 'flow',
  now = new Date(),
}) {
  const startedAt = Date.now()
  const enabled = new Set(normalizeBlocks(blocks))
  const { aOpen, hkOpen, usOpen } = sessionOf(now)
  const time = hhmm(now)
  const stocks = (state.stocks || []).filter((stock) =>
    manual ? true : stock.kind === 'us' ? usOpen : stock.kind === 'hk' ? hkOpen : aOpen,
  )
  const ctx = {
    now,
    time,
    hh: time,
    minutes: now.getHours() * 60 + now.getMinutes(),
    aOpen,
    hkOpen,
    usOpen,
    manual,
    stocks,
    rows: [],
    indexes: [],
    quotes: new Map(),
    indices: new Map(),
    boards: [],
    marketBoards: [],
    limits: null,
    amount: null,
    sector: [],
    sentiment: null,
    breadth: null,
    market: null,
    snapshots: state.snapshots || {},
    news: {},
    fundflow: {},
    chip: {},
    signals: {},
    bars: {},
    northbound: null,
    dragon: null,
    macro: null,
    funds: {},
    previous: (state.taskMemory || {})[taskId] || null,
    timings: [],
  }

  if ((state.stocks || []).length === 0) {
    return { empty: 'watchlist', ctx, reason: '自选为空' }
  }
  if (!aOpen && !hkOpen && !usOpen && !manual) {
    return { empty: 'closed', ctx, reason: '非交易时段' }
  }
  if (stocks.length === 0) {
    return { empty: 'closed', ctx, reason: '自选标的均已收盘' }
  }

  const timed = async (id, fn) => {
    const started = Date.now()
    try {
      await fn()
    } catch (error) {
      ctx.timings.push({ id, ms: Date.now() - started, ok: false, error: error.message })
      return
    }
    ctx.timings.push({ id, ms: Date.now() - started, ok: true })
  }

  if (enabled.has('quotes')) {
    await timed('quotes', async () => {
      const result = await sources.quotes(stocks).catch(() => ({ quotes: new Map() }))
      ctx.quotes = result.quotes || new Map()
      ctx.rows = stocks.map((stock) => {
        const quote = ctx.quotes.get(stock.code) || null
        const snapshot = ctx.snapshots[stock.code] || {}
        const advice = snapshot.advice || null
        const previous = ctx.previous?.quotes?.[stock.code]?.pct
        const pct = num(quote?.changePct)
        const open = num(quote?.open)
        const prevClose = num(quote?.prevClose)
        const gapPct = open !== null && prevClose ? round2(((open - prevClose) / prevClose) * 100) : null
        return {
          code: stock.code,
          name: quote?.name || snapshot.name || stock.name,
          kind: stock.kind,
          price: num(quote?.price),
          pct,
          delta: pct !== null && num(previous) !== null ? round2(pct - num(previous)) : null,
          open,
          prevClose,
          high: num(quote?.high),
          low: num(quote?.low),
          gapPct,
          volume: num(quote?.volume),
          amount: num(quote?.amount),
          turnover: num(quote?.turnover),
          action: advice?.action || 'watch',
          reason: reasonOf(advice),
          technical: snapshot.technical || null,
          boards: snapshot.boards || [],
          peers: snapshot.peers || [],
        }
      })
    })
  } else {
    ctx.rows = stocks.map((stock) => {
      const snapshot = ctx.snapshots[stock.code] || {}
      const quote = snapshot.quote || null
      const open = num(quote?.open)
      const prevClose = num(quote?.prevClose)
      return {
        code: stock.code,
        name: snapshot.name || stock.name,
        kind: stock.kind,
        price: num(quote?.price),
        pct: num(quote?.changePct),
        delta: null,
        open,
        prevClose,
        high: num(quote?.high),
        low: num(quote?.low),
        gapPct: open !== null && prevClose ? round2(((open - prevClose) / prevClose) * 100) : null,
        action: snapshot.advice?.action || 'watch',
        reason: reasonOf(snapshot.advice),
        boards: snapshot.boards || [],
        peers: snapshot.peers || [],
      }
    })
  }

  if (enabled.has('indices')) {
    await timed('indices', async () => {
      ctx.indices = await sources.indices(INDEX_SECIDS).catch(() => new Map())
      ctx.indexes = [...ctx.indices].map(([secid, quote]) => {
        const pct = num(quote?.changePct)
        const previous = num(ctx.previous?.indices?.[secid])
        return {
          secid,
          name: INDEX_NAMES[secid] || quote?.name || secid,
          price: num(quote?.price),
          pct,
          delta: pct !== null && previous !== null ? round2(pct - previous) : null,
        }
      })
      const amounts = ['1.000001', '0.399001']
        .map((secid) => num(ctx.indices.get(secid)?.amount))
        .filter((value) => value !== null && value > 0)
      if (amounts.length) ctx.amount = amounts.reduce((sum, value) => sum + value, 0)
    })
  }

  if (enabled.has('breadth') && typeof sources.breadth === 'function') {
    await timed('breadth', async () => {
      ctx.breadth = await sources.breadth().catch(() => null)
    })
  }

  if (enabled.has('market')) {
    await timed('market', async () => {
      try {
        ctx.market = await refreshMarket()
      } catch {
        ctx.market = state.market || null
      }
    })
  }

  if (enabled.has('market') || enabled.has('boards')) {
    await timed('boards', async () => {
      if (typeof sources.marketBoards === 'function') {
        const result = await sources.marketBoards(12).catch(() => null)
        ctx.marketBoards = result?.boards || []
      }
      // Fall back to the last successful market scan so the sector rule keeps
      // working when the live board endpoint is unavailable.
      if (!ctx.marketBoards.length && Array.isArray(ctx.market?.topBoards)) {
        ctx.marketBoards = ctx.market.topBoards
      }
      ctx.boards = ctx.marketBoards
    })
  }

  if ((enabled.has('limits') || enabled.has('market') || enabled.has('breadth')) && typeof sources.limitPool === 'function') {
    await timed('limits', async () => {
      ctx.limits = await sources.limitPool().catch(() => null)
    })
  }

  if (enabled.has('news')) {
    await timed('news', async () => {
      const top = [...ctx.rows].sort((a, b) => Math.abs(b.pct ?? 0) - Math.abs(a.pct ?? 0)).slice(0, 5)
      for (const row of top) {
        const snapshot = ctx.snapshots[row.code]
        let items = snapshot?.news || []
        if (!items.length && typeof sources.news === 'function') {
          items = await sources.news(row.code).catch(() => [])
        }
        ctx.news[row.code] = (items || []).slice(0, 5)
      }
    })
  }

  if (enabled.has('fundflow')) {
    await timed('fundflow', async () => {
      if (typeof sources.fundFlow !== 'function') return
      for (const row of ctx.rows.slice(0, 5)) {
        const stock = (ctx.stocks || []).find((item) => item.code === row.code)
        ctx.fundflow[row.code] = await sources.fundFlow(stock?.secid || row.code).catch(() => null)
      }
    })
  }

  if (enabled.has('chip') && typeof sources.chip === 'function') {
    await timed('chip', async () => {
      for (const row of ctx.rows.slice(0, 5)) {
        const result = await sources.chip(row.code).catch(() => null)
        if (result?.chip) ctx.chip[row.code] = result.chip
      }
    })
  }

  const needsExtras =
    enabled.has('northbound') || enabled.has('dragon') || enabled.has('macro') || enabled.has('fund')
  if (needsExtras) {
    await timed('extras', async () => {
      const jobs = []
      if (enabled.has('northbound')) jobs.push(akshareNorthbound().then((value) => { ctx.northbound = value }))
      if (enabled.has('dragon')) {
        jobs.push(
          (async () => {
            let value = await akshareDragonTiger().catch(() => null)
            if (!value || !(value.rows || []).length) {
              const fallback =
                typeof sources.dragonTiger === 'function' ? await sources.dragonTiger().catch(() => null) : null
              if (fallback) value = fallback
            }
            ctx.dragon = value
          })(),
        )
      }
      if (enabled.has('macro')) jobs.push(akshareMacro().then((value) => { ctx.macro = value }))
      if (enabled.has('fund')) {
        const funds = ctx.stocks.filter((stock) => stock.kind === 'etf').slice(0, 6)
        for (const stock of funds) {
          jobs.push(fundNav(stock.code).then((value) => { ctx.funds[stock.code] = value }))
        }
      }
      await Promise.all(jobs)
    })
  }

  if (enabled.has('technical') || needBars) {
    await timed('technical', async () => {
      for (const row of ctx.rows) {
        const stock = (ctx.stocks || []).find((item) => item.code === row.code)
        const bars = await sources.klineSecid(stock?.secid || row.code, 70).catch(() => null)
        if (bars?.bars?.length) ctx.bars[row.code] = bars.bars
      }
    })
  }

  if (enabled.has('signals') && typeof sources.klineSignals === 'function') {
    await timed('signals', async () => {
      for (const row of ctx.rows.slice(0, 5)) {
        const result = await sources.klineSignals(row.code).catch(() => null)
        if (result?.signals?.length) ctx.signals[row.code] = result.signals
      }
    })
  }

  ctx.collectMs = Date.now() - startedAt
  return { empty: null, ctx }
}

export function blockSummary(ctx) {
  return {
    stocks: ctx.rows.length,
    indices: ctx.indexes.length,
    breadth: ctx.breadth ? `${ctx.breadth.up}/${ctx.breadth.down}` : '',
    blocks: ctx.timings.map((item) => item.id),
  }
}
