/**
 * Holdings ledger and portfolio risk.
 *
 * The plugin is a monitor, not a broker: positions are entered by hand (or by
 * recording a trade) and everything here is derived from the latest snapshot
 * quote plus cached daily bars.
 */

export const ACTION_TARGET = { add: 0.7, hold: 0.5, watch: 0.25, flat: 0.5, trim: 0.15, avoid: 0 }
export const ACTION_LABEL = { add: '加仓', hold: '持有', watch: '观望', flat: '平盘', trim: '减仓', avoid: '回避' }
export const RISK_FREE_LOT = { astock: 100, etf: 100, hk: 100, us: 1 }

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null
  const base = 10 ** digits
  return Math.round(value * base) / base
}

export function lotSize(kind) {
  return RISK_FREE_LOT[kind] || 100
}

/** Positions are stored as {code: {code, qty, cost, note, updatedAt}}. */
export function normalizePosition(raw, code) {
  const key = String(raw?.code || code || '').trim().toUpperCase()
  const qty = Math.max(0, Math.round(Number(raw?.qty) || 0))
  const cost = Math.max(0, Number(raw?.cost) || 0)
  return {
    code: key,
    qty,
    cost: round(cost, 3) || 0,
    note: String(raw?.note || '').slice(0, 200),
    updatedAt: Number(raw?.updatedAt) || Date.now(),
  }
}

export function normalizePortfolio(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const positions = {}
  const input = source.positions && typeof source.positions === 'object' ? source.positions : {}
  for (const [code, value] of Object.entries(input)) {
    const position = normalizePosition(value, code)
    if (position.code && position.qty > 0) positions[position.code] = position
  }
  const trades = (Array.isArray(source.trades) ? source.trades : [])
    .filter((trade) => trade && trade.code && Number(trade.qty) > 0 && Number(trade.price) > 0)
    .map((trade) => ({
      id: String(trade.id || `trade-${Number(trade.at) || Date.now()}-${Math.random().toString(36).slice(2, 6)}`),
      code: String(trade.code).toUpperCase(),
      name: String(trade.name || '').slice(0, 40),
      side: trade.side === 'sell' ? 'sell' : 'buy',
      price: round(Number(trade.price), 3),
      qty: Math.round(Number(trade.qty)),
      at: Number(trade.at) || Date.now(),
      note: String(trade.note || '').slice(0, 200),
      adviceAction: trade.adviceAction ? String(trade.adviceAction) : '',
      advicePrice: round(Number(trade.advicePrice), 3),
      adviceAt: Number(trade.adviceAt) || 0,
      deviationPct: Number.isFinite(Number(trade.deviationPct)) ? round(Number(trade.deviationPct), 2) : null,
      verdict: trade.verdict ? String(trade.verdict) : '',
    }))
    .sort((a, b) => b.at - a.at)
    .slice(0, 500)
  return { positions, trades, updatedAt: Number(source.updatedAt) || 0 }
}

export function positionValue(position, quote) {
  const price = Number(quote?.price)
  const qty = Number(position?.qty) || 0
  if (!Number.isFinite(price) || price <= 0 || qty <= 0) {
    return { price: Number.isFinite(price) ? price : null, value: null, pnl: null, pnlPct: null, dayPnl: null }
  }
  const value = price * qty
  const costValue = (Number(position.cost) || 0) * qty
  const pnl = value - costValue
  const prev = Number(quote?.prevClose)
  const dayPnl = Number.isFinite(prev) ? (price - prev) * qty : null
  return {
    price,
    value: round(value, 2),
    pnl: round(pnl, 2),
    pnlPct: costValue > 0 ? round((pnl / costValue) * 100, 2) : null,
    dayPnl: round(dayPnl, 2),
  }
}

/** Attach `holding` to each stock and return the aggregate. */
export function decorateStocks(stocks, portfolio) {
  const positions = (portfolio && portfolio.positions) || {}
  let marketValue = 0
  let costValue = 0
  const decorated = (stocks || []).map((stock) => {
    const position = positions[stock.code]
    if (!position) return { ...stock, holding: null }
    const stats = positionValue(position, stock.quote || {})
    if (stats.value !== null) marketValue += stats.value
    costValue += (Number(position.cost) || 0) * (Number(position.qty) || 0)
    const total = marketValue
    return {
      ...stock,
      holding: {
        qty: position.qty,
        cost: position.cost,
        note: position.note,
        updatedAt: position.updatedAt,
        ...stats,
        weight: total > 0 && stats.value !== null ? round((stats.value / total) * 100, 1) : null,
      },
    }
  })
  const pnl = marketValue - costValue
  return {
    stocks: decorated,
    summary: {
      count: decorated.filter((stock) => stock.holding).length,
      marketValue: round(marketValue, 2),
      costValue: round(costValue, 2),
      pnl: round(pnl, 2),
      pnlPct: costValue > 0 ? round((pnl / costValue) * 100, 2) : null,
    },
  }
}

/** Today's T+1 locked quantity for one code (A-share / ETF only). */
export function todayBuys(portfolio, code, now = new Date()) {
  const day = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`
  return ((portfolio && portfolio.trades) || [])
    .filter((trade) => trade.code === code && trade.side === 'buy')
    .filter((trade) => {
      const at = new Date(trade.at)
      const key = `${at.getFullYear()}${String(at.getMonth() + 1).padStart(2, '0')}${String(at.getDate()).padStart(2, '0')}`
      return key === day
    })
    .reduce((sum, trade) => sum + trade.qty, 0)
}

function firstLevel(forecast, kind, above) {
  const levels = (forecast && forecast.levels) || []
  for (const level of levels) {
    if (level.kind !== kind) continue
    if (above && Number(level.price) > 0) return Number(level.price)
    if (!above) return Number(level.price)
  }
  return null
}

/**
 * Merge the rule/agent allocation with the real position.
 * Returns a lot-rounded buy/sell instruction plus the price that invalidates it.
 */
export function planFor(stock, portfolio, summary) {
  const quote = stock?.quote || {}
  const price = Number(quote.price)
  const advice = stock?.advice || {}
  const action = advice.action || 'watch'
  const target = ACTION_TARGET[action] ?? ACTION_TARGET.watch
  const position = (portfolio && portfolio.positions && portfolio.positions[stock.code]) || null
  const kind = stock?.kind || 'astock'
  const lot = lotSize(kind)
  const total = Number(summary?.marketValue) || 0
  const currentValue = position && Number.isFinite(price) ? position.qty * price : 0
  const currentWeight = total > 0 ? currentValue / total : 0
  const holdingCost = position ? (Number(position.cost) || 0) * (Number(position.qty) || 0) : 0

  // With no positions at all we size against a notional 100k so the advice is
  // still expressible in shares; once money is in play we use the real book.
  const base = total > 0 ? total : 100_000
  const heldQty = position ? Math.max(0, Math.round(Number(position.qty) || 0)) : 0

  // The advice dictates the direction; the target weight only sizes the order.
  // A "减仓" call on a position that sits below the target weight must still
  // reduce, never flip into a buy just because the weight has room to grow.
  let sellable = heldQty
  if (kind === 'astock' || kind === 'etf') {
    sellable = Math.max(0, heldQty - todayBuys(portfolio, stock.code))
  }
  const lots = (value) => Math.floor(Math.max(0, value) / lot) * lot

  let shares = 0
  let side = 'hold'
  if (Number.isFinite(price) && price > 0) {
    if (action === 'add') {
      const room = target - currentWeight
      shares = room > 0 ? lots((room * base) / price) : 0
      if (shares > 0) side = 'add'
    } else if (action === 'trim') {
      if (sellable >= lot) {
        const byWeight = (Math.max(0, currentWeight - target) * base) / price
        // Below target weight still trims a slice of the existing position.
        const portion = Math.max(heldQty * 0.3, lot)
        shares = Math.min(lots(byWeight >= lot ? byWeight : portion), sellable)
        if (shares >= lot) side = 'reduce'
      }
    } else if (action === 'avoid') {
      shares = lots(sellable)
      if (shares >= lot) side = 'reduce'
    }
  }

  const stop = Number(stock?.forecast?.intraday?.stop)
  const longTrigger = Number(stock?.forecast?.intraday?.longTrigger)
  const resistance = firstLevel(stock?.forecast, 'pressure', true)
  let invalidation = null
  if (side === 'add') invalidation = Number.isFinite(stop) && stop > 0 ? round(stop, 2) : round(price * 0.97, 2)
  if (side === 'reduce') {
    const resume = resistance || (Number.isFinite(longTrigger) ? longTrigger : null)
    invalidation = round(resume || price * 1.03, 2)
  }

  return {
    action,
    actionLabel: ACTION_LABEL[action] || ACTION_LABEL.watch,
    side,
    shares,
    lot,
    price: round(price, 3),
    targetWeight: round(target * 100, 0),
    currentWeight: round(currentWeight * 100, 1),
    deltaWeight: round(
      ((side === 'reduce' ? -shares : side === 'add' ? shares : 0) * (Number.isFinite(price) ? price : 0) * 100) / base,
      1,
    ),
    value: round(shares * (Number.isFinite(price) ? price : 0), 2),
    sellable,
    invalidation,
    invalidationText:
      side === 'add'
        ? `跌破 ${invalidation ?? '—'} 视为失效，不再加仓`
        : side === 'reduce'
          ? `若重新站上 ${invalidation ?? '—'} 再考虑接回`
          : '',
    holdingCost: round(holdingCost, 2),
    note: advice.summary || '',
  }
}

function returnsOf(bars) {
  const points = []
  for (let index = 1; index < (bars || []).length; index += 1) {
    const prev = Number(bars[index - 1].close)
    const next = Number(bars[index].close)
    if (!Number.isFinite(prev) || !Number.isFinite(next) || prev <= 0) continue
    points.push({ date: bars[index].date, value: next / prev - 1 })
  }
  return points
}

function alignReturns(a, b) {
  const map = new Map(b.map((point) => [point.date, point.value]))
  const xs = []
  const ys = []
  for (const point of a) {
    const other = map.get(point.date)
    if (!Number.isFinite(other)) continue
    xs.push(point.value)
    ys.push(other)
  }
  return { xs, ys }
}

function pearson(xs, ys) {
  const n = Math.min(xs.length, ys.length)
  if (n < 10) return null
  const mx = xs.slice(0, n).reduce((sum, value) => sum + value, 0) / n
  const my = ys.slice(0, n).reduce((sum, value) => sum + value, 0) / n
  let cov = 0
  let vx = 0
  let vy = 0
  for (let index = 0; index < n; index += 1) {
    const dx = xs[index] - mx
    const dy = ys[index] - my
    cov += dx * dy
    vx += dx * dx
    vy += dy * dy
  }
  if (vx <= 0 || vy <= 0) return null
  return cov / Math.sqrt(vx * vy)
}

function stdev(values) {
  if (values.length < 2) return null
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (values.length - 1)
  return Math.sqrt(variance)
}

function maxDrawdown(values) {
  let peak = values[0] || 1
  let worst = 0
  for (const value of values) {
    if (value > peak) peak = value
    if (peak > 0) worst = Math.min(worst, value / peak - 1)
  }
  return worst
}

/**
 * HHI concentration, industry exposure, 60-day correlation and the portfolio
 * equity curve (weighted by current market value, cash excluded).
 */
export function computeRisk({ stocks, portfolio, barsByCode = {} }) {
  const held = (stocks || []).filter((stock) => stock.holding && stock.holding.value !== null)
  const total = held.reduce((sum, stock) => sum + stock.holding.value, 0)
  if (!held.length || total <= 0) {
    return {
      empty: true,
      count: 0,
      single: { hhi: null, effectiveN: null, top: [] },
      industry: { hhi: null, effectiveN: null, top: [] },
      correlation: { avg: null, max: null, pairs: [] },
      drawdown: null,
      volatility: null,
      totalValue: 0,
      updatedAt: Date.now(),
    }
  }

  const weights = held.map((stock) => ({ code: stock.code, name: stock.name, weight: stock.holding.value / total }))
  const singleHhi = weights.reduce((sum, item) => sum + item.weight ** 2, 0)

  const byIndustry = new Map()
  for (const stock of held) {
    const board = (stock.boards || []).find((item) => item && item.name)
    const name = board?.name || stock.industry || '未分类'
    byIndustry.set(name, (byIndustry.get(name) || 0) + stock.holding.value / total)
  }
  const industries = [...byIndustry.entries()].sort((a, b) => b[1] - a[1])
  const industryHhi = industries.reduce((sum, [, weight]) => sum + weight ** 2, 0)

  const series = {}
  for (const stock of held) {
    const bars = barsByCode[stock.code]
    if (Array.isArray(bars) && bars.length > 10) series[stock.code] = returnsOf(bars)
  }

  const pairs = []
  const codes = Object.keys(series)
  for (let i = 0; i < codes.length; i += 1) {
    for (let j = i + 1; j < codes.length; j += 1) {
      const { xs, ys } = alignReturns(series[codes[i]], series[codes[j]])
      const value = pearson(xs, ys)
      if (value === null) continue
      pairs.push({ a: codes[i], b: codes[j], value: round(value, 3) })
    }
  }
  pairs.sort((a, b) => b.value - a.value)

  // Weighted daily return series: for each date with at least one return, use
  // the renormalized weights of the codes that traded that day.
  const weightByCode = new Map(weights.map((item) => [item.code, item.weight]))
  const dates = new Map()
  for (const code of codes) {
    for (const point of series[code]) {
      const slot = dates.get(point.date) || []
      slot.push({ code, value: point.value })
      dates.set(point.date, slot)
    }
  }
  const ordered = [...dates.keys()].sort()
  const daily = []
  const curve = [1]
  for (const date of ordered) {
    const slot = dates.get(date)
    const weightSum = slot.reduce((sum, item) => sum + (weightByCode.get(item.code) || 0), 0)
    if (weightSum <= 0) continue
    const value = slot.reduce((sum, item) => sum + item.value * (weightByCode.get(item.code) || 0), 0) / weightSum
    daily.push(value)
    curve.push(curve[curve.length - 1] * (1 + value))
  }

  const vol = stdev(daily.slice(-60))
  return {
    empty: false,
    count: held.length,
    totalValue: round(total, 2),
    single: {
      hhi: round(singleHhi, 3),
      effectiveN: singleHhi > 0 ? round(1 / singleHhi, 1) : null,
      top: weights
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 5)
        .map((item) => ({ code: item.code, name: item.name, weight: round(item.weight * 100, 1) })),
    },
    industry: {
      hhi: round(industryHhi, 3),
      effectiveN: industryHhi > 0 ? round(1 / industryHhi, 1) : null,
      top: industries.slice(0, 6).map(([name, weight]) => ({ name, weight: round(weight * 100, 1) })),
    },
    correlation: {
      avg: pairs.length ? round(pairs.reduce((sum, item) => sum + item.value, 0) / pairs.length, 3) : null,
      max: pairs.length ? pairs[0].value : null,
      pairs: pairs.slice(0, 5),
    },
    drawdown: round(maxDrawdown(curve) * 100, 2),
    volatility: vol === null ? null : round(vol * Math.sqrt(252) * 100, 2),
    updatedAt: Date.now(),
  }
}

/** Record a trade, fold it into the position and compare with the live advice. */
export function applyTrade(state, raw) {
  const code = String(raw?.code || '').trim().toUpperCase()
  const price = Number(raw?.price)
  const qty = Math.round(Number(raw?.qty))
  const side = raw?.side === 'sell' ? 'sell' : 'buy'
  if (!code) throw new Error('请选择股票')
  if (!Number.isFinite(price) || price <= 0) throw new Error('成交价格无效')
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('成交数量无效')
  const portfolio = normalizePortfolio(state.portfolio)
  const position = portfolio.positions[code] || { code, qty: 0, cost: 0, note: '', updatedAt: Date.now() }
  if (side === 'sell' && qty > position.qty) throw new Error('卖出数量超过当前持仓')

  if (side === 'buy') {
    const totalCost = position.cost * position.qty + price * qty
    position.qty += qty
    position.cost = round(totalCost / position.qty, 3)
  } else {
    position.qty -= qty
  }
  position.updatedAt = Date.now()
  if (position.qty > 0) portfolio.positions[code] = position
  else delete portfolio.positions[code]

  const stock = (state.stocks || []).find((item) => item.code === code)
  const snapshot = (state.snapshots || {})[code] || {}
  const advice = snapshot.advice || {}
  const advicePrice = Number(snapshot.quote?.price)
  const deviation = Number.isFinite(advicePrice) && advicePrice > 0 ? (price / advicePrice - 1) * 100 : null
  const action = advice.action || ''
  let verdict = 'plain'
  if (action) {
    const bullish = action === 'add' || action === 'hold'
    const bearish = action === 'trim' || action === 'avoid'
    if (side === 'buy' && bullish) verdict = 'aligned'
    else if (side === 'buy' && bearish) verdict = 'contrarian'
    else if (side === 'sell' && bearish) verdict = 'aligned'
    else if (side === 'sell' && bullish) verdict = 'contrarian'
    else verdict = 'neutral'
    if (Math.abs(deviation ?? 0) >= 1.5) verdict = verdict === 'aligned' ? 'chased' : 'late'
  }

  const trade = {
    id: `trade-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    code,
    name: stock?.name || snapshot.name || code,
    side,
    price: round(price, 3),
    qty,
    at: Number(raw?.at) || Date.now(),
    note: String(raw?.note || '').slice(0, 200),
    adviceAction: action,
    advicePrice: round(advicePrice, 3),
    adviceAt: Number(snapshot.scannedAt) || 0,
    deviationPct: round(deviation, 2),
    verdict,
  }
  portfolio.trades = [trade, ...portfolio.trades].slice(0, 500)
  portfolio.updatedAt = Date.now()
  state.portfolio = portfolio
  return { trade, position: portfolio.positions[code] || null, portfolio }
}

export function tradeStats(portfolio) {
  const trades = (portfolio && portfolio.trades) || []
  if (!trades.length) return { count: 0, aligned: 0, contrarian: 0, avgDeviation: null, byCode: [] }
  const aligned = trades.filter((trade) => trade.verdict === 'aligned').length
  const contrarian = trades.filter((trade) => trade.verdict === 'contrarian').length
  const withDeviation = trades.filter((trade) => Number.isFinite(Number(trade.deviationPct)))
  const avgDeviation = withDeviation.length
    ? round(withDeviation.reduce((sum, trade) => sum + Number(trade.deviationPct), 0) / withDeviation.length, 2)
    : null
  const byCode = new Map()
  for (const trade of withDeviation) {
    const slot = byCode.get(trade.code) || { code: trade.code, name: trade.name, count: 0, sum: 0 }
    slot.count += 1
    slot.sum += Number(trade.deviationPct)
    byCode.set(trade.code, slot)
  }
  return {
    count: trades.length,
    aligned,
    contrarian,
    avgDeviation,
    byCode: [...byCode.values()]
      .map((item) => ({ code: item.code, name: item.name, count: item.count, deviationPct: round(item.sum / item.count, 2) }))
      .sort((a, b) => Math.abs(b.deviationPct) - Math.abs(a.deviationPct)),
  }
}
