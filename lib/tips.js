// 操作建议：把「现在该做什么」拆成可执行的三段——做什么、什么价位、失效条件。
// 价位全部由规则算出（均线/日内高低/成本/涨跌停），不交给模型，避免出现经不起推敲的数字。

const round2 = (value) => Math.round(Number(value) * 100) / 100
const num = (value) => {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

/** A 股正股按 100 股一手；港股按每手不同，这里只做「整百」近似，最终数量用户可改。 */
function lotSize(kind) {
  return kind === 'hk' ? 100 : kind === 'us' ? 1 : 100
}

function tradeStop(kind, preClose) {
  if (!num(preClose)) return { up: null, down: null }
  const limit = kind === 'astock' ? 0.1 : 0.2
  return { up: round2(preClose * (1 + limit)), down: round2(preClose * (1 - limit)) }
}

export const TIP_KINDS = ['t-trade', 'trim', 'add', 'watch']

/**
 * @param {object} input
 * @param {object} input.quote     { price, changePct, high, low, preClose, volRatio, turnover }
 * @param {object} input.trend     { ma5, ma10, ma20, rsi14, volRatio }
 * @param {object} input.holding   { qty, cost } | null
 * @param {object} input.plan      { side, shares } | null
 * @param {object} input.market    { score, regimeLabel } | null
 * @param {Array}  input.boards    [{ name, changePct }]
 * @param {string} input.kind      astock | hk | etf | us
 * @param {Date}   input.now
 */
export function buildTips(input = {}) {
  const quote = input.quote || {}
  const trend = input.trend || {}
  const holding = input.holding || null
  const plan = input.plan || null
  const market = input.market || null
  const kind = input.kind || 'astock'
  const now = input.now ? new Date(input.now) : new Date()

  const price = num(quote.price)
  if (price === null) {
    return {
      kind: 'watch',
      tone: 'muted',
      title: '暂无有效行情',
      urgency: 'wait',
      levels: [],
      order: null,
      condition: null,
      invalidation: '',
      reasoning: ['行情还没拉到，稍后重试'],
      pitch: '',
      asOf: now.toISOString(),
    }
  }

  const high = num(quote.high)
  const low = num(quote.low)
  const preClose = num(quote.preClose)
  const ma5 = num(trend.ma5)
  const ma20 = num(trend.ma20)
  const rsi = num(trend.rsi14)
  const volRatio = num(quote.volRatio) ?? num(trend.volRatio)
  const cost = num(holding?.cost)
  const qty = num(holding?.qty) || 0
  const pnlPct = cost ? ((price - cost) / cost) * 100 : null
  const ampPct = high && low && preClose ? ((high - low) / preClose) * 100 : null
  const { up: limitUp, down: limitDown } = tradeStop(kind, preClose)
  const clampPrice = (value) => {
    let out = round2(value)
    if (limitUp && out > limitUp) out = limitUp
    if (limitDown && out < limitDown) out = limitDown
    return out
  }

  const reasoning = []
  const fundflow = Array.isArray(input.fundflow) ? input.fundflow.slice(-5) : []
  const news = input.news || null
  const weight = num(holding?.weight)
  const extra = []
  if (fundflow.length) {
    const last = fundflow[fundflow.length - 1]
    if (Number.isFinite(num(last?.mainPct))) extra.push(`主力净占比 ${round2(num(last.mainPct))}%`)
    const sum3 = fundflow.slice(-3).reduce((acc, item) => acc + (num(item?.main) || 0), 0)
    if (sum3) extra.push(`3 日主力 ${sum3 > 0 ? '+' : ''}${round2(sum3 / 1e8)} 亿`)
  }
  if (weight !== null) extra.push(`仓位 ${round2(weight)}%`)
  if (news && Array.isArray(news.items) && news.items.length) {
    const label = news.label || (Number(news.score) > 0 ? '偏多' : Number(news.score) < 0 ? '偏空' : '中性')
    extra.push(`资讯 ${news.items.length} 条 · ${label}`)
  }
  if (volRatio !== null) reasoning.push(`量比 ${volRatio}`)
  if (ampPct !== null) reasoning.push(`日内振幅 ${round2(ampPct)}%`)
  if (ma5 !== null) reasoning.push(`MA5 ${ma5}`)
  if (ma20 !== null) reasoning.push(`MA20 ${ma20}`)
  if (market?.score !== undefined && market?.score !== null) reasoning.push(`大盘评分 ${market.score}`)

  if (extra.length) reasoning.unshift(...extra)

  const levels = []
  const pushLevel = (value, label, why) => {
    if (value === null || !Number.isFinite(value) || value <= 0) return
    if (levels.some((item) => Math.abs(item.price - round2(value)) < 0.005)) return
    levels.push({ price: round2(value), label, why })
  }

  // 1) 做 T：有底仓 + 日内波动够大 + 量能配合。A 股只能「先卖后买」。
  if (holding && qty > 0 && ampPct !== null && ampPct >= 2.5 && (volRatio === null || volRatio >= 1)) {
    const sell = clampPrice(Math.min(high ?? price * 1.02, price * 1.02))
    const buy = clampPrice(Math.max(low ?? price * 0.98, ma5 ?? low ?? price * 0.97))
    const lot = lotSize(kind)
    const shares = Math.max(lot, Math.floor(qty / 3 / lot) * lot)
    pushLevel(sell > price ? sell : clampPrice(price * 1.015), '减 T（先卖）', '日内高点附近')
    pushLevel(buy < price ? buy : clampPrice(price * 0.985), '接回（后买）', ma5 ? '回踩 MA5 附近' : '日内低点附近')
    return {
      kind: 't-trade',
      tone: 'up',
      title: kind === 'astock' ? '做 T（先卖后买）' : '做 T（双向）',
      urgency: 'today',
      levels,
      order: {
        side: 'sell',
        price: levels[0].price,
        qty: shares,
        validity: '当日',
        text: `条件单：最新价 ≥ ${levels[0].price} 时，以对手价卖出 ${shares} 股，当日有效；回落至 ${levels[1].price} 附近再买回同等数量。`,
      },
      condition: { indicator: 'price', comparator: '>=', value: levels[0].price, note: `做 T 卖出触发` },
      invalidation: `跌破 ${round2(levels[1].price * 0.985)} 视为做 T 失败，按原计划持有`,
      reasoning: [`振幅 ${round2(ampPct)}%、量比 ${volRatio ?? '—'}，具备日内价差空间`, ...reasoning].slice(0, 5),
      pitch: '',
      asOf: now.toISOString(),
    }
  }

  // 2) 减仓/止盈：破位放量，或涨幅过大且超买。
  const brokenMa5 = ma5 !== null && price < ma5 && (volRatio ?? 0) >= 1.5
  const overheated = pnlPct !== null && pnlPct > 15 && rsi !== null && rsi >= 78
  if (holding && qty > 0 && (brokenMa5 || overheated)) {
    const lot = lotSize(kind)
    const shares = Math.max(lot, Math.floor((qty / 2) / lot) * lot)
    pushLevel(price, '减仓价', '当前价即可分批')
    pushLevel(ma20 ?? clampPrice(price * 0.95), '下一支撑', ma20 ? 'MA20 位置' : '约 -5% 位置')
    return {
      kind: 'trim',
      tone: 'down',
      title: brokenMa5 ? '减仓（跌破 MA5 且放量）' : '止盈（浮盈偏高且超买）',
      urgency: 'today',
      levels,
      order: {
        side: 'sell',
        price: levels[0].price,
        qty: shares,
        validity: '当日',
        text: `条件单：最新价 ≤ ${levels[0].price} 时，以对手价卖出 ${shares} 股，当日有效。`,
      },
      condition: { indicator: 'price', comparator: '<=', value: levels[0].price, note: '减仓触发' },
      invalidation: `若快速收复 ${ma5 ?? round2(price * 1.02)} 并放量，暂停减仓`,
      reasoning: [
        brokenMa5 ? `跌破 MA5（${ma5}）且量比 ${volRatio}` : `浮盈 ${round2(pnlPct)}%、RSI ${rsi}`,
        ...reasoning,
      ].slice(0, 5),
      pitch: '',
      asOf: now.toISOString(),
    }
  }

  // 3) 加仓：趋势向上、资金配合、仓位还有空间。
  const aboveMa20 = ma20 !== null && price >= ma20
  const canAdd = holding && qty > 0 && plan?.side !== 'reduce'
  if (canAdd && aboveMa20 && (rsi === null || rsi < 75) && (market?.score ?? 0) > -10) {
    const add = clampPrice(Math.max(ma20, price * 0.99))
    const lot = lotSize(kind)
    const shares = Math.max(lot, Math.floor((qty / 3) / lot) * lot)
    pushLevel(add, '加仓价', 'MA20 上方回踩买点')
    pushLevel(round2(add * 0.97), '止损位', '跌破则加仓失败')
    return {
      kind: 'add',
      tone: 'up',
      title: '加仓（趋势与大盘配合）',
      urgency: 'this-week',
      levels,
      order: {
        side: 'buy',
        price: levels[0].price,
        qty: shares,
        validity: '当日',
        text: `条件单：最新价 ≤ ${levels[0].price} 时，以对手价买入 ${shares} 股，当日有效。`,
      },
      condition: { indicator: 'price', comparator: '<=', value: levels[0].price, note: '加仓触发' },
      invalidation: `跌破 ${levels[1].price} 取消本次加仓计划`,
      reasoning: [`站上 MA20（${ma20}）`, `RSI ${rsi ?? '—'} 未过热`, ...reasoning].slice(0, 5),
      pitch: '',
      asOf: now.toISOString(),
    }
  }

  // 4) 观察：只给三个关键位，说明突破/失守的含义。
  pushLevel(ma5, '短线分界', '站上转强 / 跌破转弱')
  pushLevel(ma20, '中期分界', '跌破则趋势走坏')
  if (cost) pushLevel(cost, '成本线', '回本位置')
  return {
    kind: 'watch',
    tone: 'muted',
    title: holding ? '持有观察（不追不砍）' : '观察（等信号）',
    urgency: 'wait',
    levels,
    order: null,
    condition: levels.length
      ? { indicator: 'price', comparator: '<=', value: levels[0].price, note: '跌破短线分界提醒' }
      : null,
    invalidation: '',
    reasoning: reasoning.slice(0, 5),
    pitch: '',
      asOf: now.toISOString(),
  }
}


// 建议留痕的方向性评估：只吃数据，不碰 IO，便于单测与复用。
// entries: [{ code, day, kind, price }]，barMap: { [code]: [{ date, close }] }，取“记录日之后的第一根日线收盘”为结果价。
export function evaluateTipLog(entries, barMap, options = {}) {
  const noiseBand = Number.isFinite(options.noiseBand) ? options.noiseBand : 0.3
  const groups = new Map()
  const add = (key, ret) => {
    const bucket = groups.get(key) || { n: 0, hits: 0, sum: 0 }
    bucket.n += 1
    bucket.sum += ret
    if (ret > noiseBand) bucket.hits += 1
    groups.set(key, bucket)
  }
  const weekKey = (day) => {
    const d = new Date(`${day}T00:00:00Z`)
    if (Number.isNaN(d.getTime())) return null
    const dow = (d.getUTCDay() + 6) % 7
    d.setUTCDate(d.getUTCDate() - dow)
    return d.toISOString().slice(0, 10)
  }
  let total = 0
  for (const rec of Array.isArray(entries) ? entries : []) {
    if (!rec || !rec.kind || rec.kind === 'watch') continue
    if (!Number.isFinite(Number(rec.price)) || Number(rec.price) <= 0) continue
    total += 1
    const bars = (barMap && barMap[rec.code]) || []
    const next = bars.find((bar) => bar && bar.date > rec.day && Number.isFinite(Number(bar.close)))
    if (!next) continue
    const ret = (Number(next.close) / Number(rec.price) - 1) * 100
    const dir = rec.kind === 'trim' ? -ret : ret
    add(rec.kind, dir)
    add('all', dir)
    const week = weekKey(rec.day)
    if (week) add(`w:${week}`, dir)
  }
  const view = (bucket) =>
    bucket
      ? {
          n: bucket.n,
          hits: bucket.hits,
          hitRate: bucket.n ? Math.round((bucket.hits / bucket.n) * 1000) / 10 : null,
          avgRet: bucket.n ? Math.round((bucket.sum / bucket.n) * 100) / 100 : null,
        }
      : { n: 0, hits: 0, hitRate: null, avgRet: null }
  const all = view(groups.get('all'))
  const byKind = ['t-trade', 'trim', 'add'].map((kind) => ({ kind, ...view(groups.get(kind)) }))
  const byWeek = [...groups.keys()]
    .filter((key) => key.startsWith('w:'))
    .map((key) => ({ week: key.slice(2), ...view(groups.get(key)) }))
    .sort((a, b) => (a.week < b.week ? 1 : a.week > b.week ? -1 : 0))
    .slice(0, 12)
  return { total, evaluated: all.n, hitRate: all.hitRate, avgRet: all.avgRet, byKind, byWeek, noiseBand, window: 'T+1' }
}
