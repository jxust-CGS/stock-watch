/**
 * Cross-sectional pick engine.
 *
 * The universe comes from the eastmoney `clist` ranking endpoint, gated by the
 * preset thresholds, scored with industry-neutral percentiles and then enriched
 * with K-line and concept membership for the final shortlist. Nothing here
 * touches disk: `picks.js` owns persistence and the caller owns the LLM.
 */

import { RANK_FIELDS } from './sources.js'
import { analyze, computeTrend } from './market.js'
import { BASE_SCORE, CONCEPT_BONUS_MAX, CONCEPT_HEAT, ENRICH, FACTOR_BLEND, MISSING_FACTORS } from './scoring.js'
import { distributionOf } from './drift.js'

const PAGE_SIZE = 100
const MAX_PAGES = 40
const ENRICH_LIMIT = ENRICH.limit
const ENRICH_MIN_PER_PRESET = ENRICH.minPerPreset
const ENRICH_CONCURRENCY = 4
const POLITE_DELAY_MS = ENRICH.politeDelayMs
const MIN_AMOUNT = 8e7
// 振幅因子的缺省权重：老规则没存 weight.amp 时按此补，靠 totalWeight 归一化摊薄。
const AMP_WEIGHT = 0.1

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const NO_AMOUNT_WARNING = '当前时段成交额数据为空，已改用流通市值排序取池'

/** 各市场的代码前缀。上游偶尔会忽略 fs 过滤，这里再兜一层。 */
const CODE_PATTERN = {
  main: /^(60[0135]|00[0123])/,
  gem: /^30[01]/,
  star: /^68[89]/,
}

function codeMatchesMarket(code, marketId) {
  const pattern = CODE_PATTERN[marketId]
  return pattern ? pattern.test(String(code)) : true
}

/** Which market a bare six-digit code belongs to (board rows arrive without one). */
function marketOfCode(code) {
  for (const [id, pattern] of Object.entries(CODE_PATTERN)) {
    if (pattern.test(String(code))) return id
  }
  return null
}

/** Intraday amplitude in percent, used by the low-volatility rule. */
function amplitudeOf(row) {
  if (!Number.isFinite(row.high) || !Number.isFinite(row.low) || !Number.isFinite(row.preClose)) return null
  if (!(row.preClose > 0)) return null
  return round(((row.high - row.low) / row.preClose) * 100, 2)
}

function numOf(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function mean(values) {
  const list = values.filter((value) => Number.isFinite(value))
  if (!list.length) return null
  return list.reduce((sum, value) => sum + value, 0) / list.length
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length)
  let cursor = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = cursor
      cursor += 1
      if (index >= items.length) return
      results[index] = await worker(items[index], index)
    }
  })
  await Promise.all(runners)
  return results
}

/* ------------------------------------------------------------------ */
/* Fees and labels                                                     */
/* ------------------------------------------------------------------ */

export const GATES = [
  { id: 'suspended', label: '停牌/无成交' },
  { id: 'delisting', label: '退市整理' },
  { id: 'st', label: 'ST/风险警示' },
  { id: 'newListing', label: '次新股（无 60 日数据）' },
  { id: 'amount', label: '成交额不足' },
  { id: 'floatCapLow', label: '流通市值过小' },
  { id: 'floatCapHigh', label: '流通市值过大' },
  { id: 'tooCheap', label: '股价过低' },
  { id: 'limitSealed', label: '已封涨停' },
  { id: 'oneWord', label: '一字板' },
  { id: 'pe', label: '估值异常（亏损过大）' },
  { id: 'change', label: '涨幅不在区间' },
  { id: 'turnover', label: '换手率不在区间' },
  { id: 'volRatio', label: '量比不符' },
  { id: 'chg60', label: '60 日涨幅不符' },
  { id: 'mainPct', label: '主力净占比不符' },
  { id: 'capitalOutflow', label: '主力大幅净流出' },
  { id: 'net3', label: '3 日主力净流出' },
  { id: 'pb', label: 'PB 高于上限' },
  { id: 'profit', label: '非盈利标的' },
  { id: 'concept', label: '不在热门概念' },
  { id: 'conceptResonance', label: '概念共振不足' },
  { id: 'amplitude', label: '振幅过大' },
  { id: 'sector', label: '不在热门板块' },
]

export const GATE_LABELS = Object.fromEntries(GATES.map((gate) => [gate.id, gate.label]))

/* ------------------------------------------------------------------ */
/* Universe                                                            */
/* ------------------------------------------------------------------ */

/**
 * Page through one `clist` query per market. Rows are sorted by turnover value
 * descending, so a page whose smallest amount already sits below the cheapest
 * preset threshold ends the walk — no point reading further down the board.
 *
 * Before the open every amount is zero, which makes the turnover sort useless
 * (the board comes back as an arbitrary slice of the market). When that shows up
 * on page one we re-read the page sorted by float cap instead, and keep the walk
 * bounded by page count rather than by the amount threshold.
 */
export async function buildUniverse({ sources, markets, minAmount = MIN_AMOUNT, onProgress, sectors = [] }) {
  const pool = new Map()
  const warnings = []
  let truncated = false
  let noAmountData = false
  // 同一轮里不同市场可能分别命中东财 / 新浪兜底，两者的字段完整度不同，
  // 混用会让结果与其它批次不可比，必须记下来提示用户。
  const universeSources = new Set()

  for (const market of markets) {
    let page = 1
    let total = Number.POSITIVE_INFINITY
    let fid = 'f6'
    while (page <= MAX_PAGES) {
      let result = await sources.rank({ fs: market.fs, fid, size: PAGE_SIZE, page, fields: RANK_FIELDS })
      let rows = result.rows || []
      if (!rows.length && page === 1) {
        // 榜单是选股唯一的入口，偶发的连接重置不该直接判定「池子为空」，先重试一次
        await sleep(600)
        result = await sources.rank({ fs: market.fs, fid, size: PAGE_SIZE, page, fields: RANK_FIELDS })
        rows = result.rows || []
        if (!rows.length) {
          const detail = result.error || '排行榜未返回数据'
          throw new Error(`候选池为空：${market.label} ${detail}（可在设置 → 数据源查看东方财富健康度后重试）`)
        }
      }
      if (!rows.length) {
        if (page === 1) warnings.push(`${market.label} 未返回数据`)
        break
      }
      if (result.note && !warnings.includes(result.note)) warnings.push(result.note)
      if (result.source) universeSources.add(result.source)
      if (page === 1 && fid === 'f6' && rows.every((row) => !(numOf(row.amount) > 0))) {
        fid = 'f21'
        noAmountData = true
        if (!warnings.includes(NO_AMOUNT_WARNING)) warnings.push(NO_AMOUNT_WARNING)
        continue
      }
      let smallest = Number.POSITIVE_INFINITY
      for (const row of rows) {
        if (!row.code) continue
        if (!codeMatchesMarket(row.code, market.id)) continue
        const price = numOf(row.price) > 0 ? numOf(row.price) : numOf(row.preClose)
        if (!(price > 0)) continue // 停牌或没有报价，硬筛没有意义
        if (Number.isFinite(row.amount)) smallest = Math.min(smallest, row.amount)
        if (pool.has(row.code)) continue
        pool.set(row.code, { ...row, price, amplitude: amplitudeOf(row), market: market.id, limitPct: market.limitPct })
      }
      total = Number.isFinite(result.total) && result.total > 0 ? result.total : total
      onProgress?.({ market: market.id, page, pool: pool.size })
      if (rows.length < PAGE_SIZE) break
      if (Number.isFinite(total) && page * PAGE_SIZE >= total) break
      if (fid === 'f6' && Number.isFinite(smallest) && smallest < minAmount) break
      page += 1
      await sleep(POLITE_DELAY_MS)
    }
  }

  if (universeSources.size > 1) {
    warnings.push(
      '本轮候选池混合了多个行情源（东财 / 新浪），量比、主力资金等字段完整度不一致，结果可能与其它批次不可比',
    )
  }

  // 板块动量轮动：先选板块，再只把热门板块的成分股并进池子。池子是全市场
  // 共用的一份，所以其它规则仍然可以在全市场里挑，只有带 `sectorTop` 的规则
  // 会在 gate 里要求「必须来自热门板块」。
  for (const sector of sectors) {
    let page = 1
    let matched = 0
    while (page <= 3) {
      let result
      try {
        result = await sources.rank({ fs: `b:${sector.code}`, fid: 'f6', size: PAGE_SIZE, page, fields: RANK_FIELDS })
      } catch {
        break
      }
      const rows = result.rows || []
      if (!rows.length) break
      for (const row of rows) {
        if (!row.code) continue
        const marketId = marketOfCode(row.code)
        const market = marketId ? markets.find((item) => item.id === marketId) : null
        if (!market) continue
        const price = numOf(row.price) > 0 ? numOf(row.price) : numOf(row.preClose)
        if (!(price > 0)) continue
        const existing = pool.get(row.code)
        if (existing) {
          // 已经在全市场池里：补上板块归属，让这道规则认识它
          matched += 1
          if (!existing.board) {
            existing.board = sector.name
            existing.boardCode = sector.code
            existing.boardHeat = sector.heat
            existing.boardChangePct = sector.changePct
            existing.industry = sector.name
          }
          continue
        }
        matched += 1
        pool.set(row.code, {
          ...row,
          price,
          amplitude: amplitudeOf(row),
          market: marketId,
          limitPct: market.limitPct,
          board: sector.name,
          boardCode: sector.code,
          boardHeat: sector.heat,
          boardChangePct: sector.changePct,
          industry: sector.name,
        })
      }
      if (rows.length < PAGE_SIZE) break
      page += 1
      await sleep(POLITE_DELAY_MS)
    }
    onProgress?.({ market: sector.code, page, pool: pool.size, sector: sector.name })
    if (!matched) warnings.push(`板块「${sector.name}」没有取到成分股`)
  }

  const rows = [...pool.values()]
  if (noAmountData && !rows.some((row) => numOf(row.amount) > 0)) {
    throw new Error('当前时段还没有成交数据（盘前或休市），请在 09:30 之后或收盘后再筛选')
  }
  const missingChg60 = rows.filter((row) => row.chg60 === null).length
  if (rows.length && missingChg60 / rows.length > 0.5) {
    warnings.push('60 日涨幅字段大面积缺失，已跳过次新股门槛')
    truncated = true
  }
  return { rows, warnings, skipNewListingGate: truncated, noAmountData }
}

/* ------------------------------------------------------------------ */
/* Gates                                                               */
/* ------------------------------------------------------------------ */

function inRange(value, range) {
  if (!Array.isArray(range)) return true
  const [min, max] = range
  if (min === null && max === null) return true
  if (value === null || value === undefined) return true // fail-open: missing data never blocks
  if (min !== null && value < min) return false
  if (max !== null && value > max) return false
  return true
}

/** @returns {string|null} gate id when rejected, `null` when it passes. */
export function gateRow(row, preset, env = {}) {
  const filter = preset.filter || {}
  if (!Number.isFinite(row.price) || row.price <= 0) return 'suspended'
  if (!Number.isFinite(row.volume) || row.volume <= 0) return 'suspended'
  if (/退$/.test(row.name)) return 'delisting'
  if (/ST/i.test(row.name)) return 'st'
  if (!env.skipNewListingGate && row.chg60 === null) return 'newListing'
  if (Number.isFinite(row.amount) && Number.isFinite(filter.amount) && row.amount < filter.amount) return 'amount'
  if (Number.isFinite(row.floatCap)) {
    if (row.floatCap < 20e8) return 'floatCapLow'
    if (row.floatCap > 1500e8) return 'floatCapHigh'
  }
  if (row.price < 2) return 'tooCheap'
  if (Number.isFinite(row.changePct) && Number.isFinite(row.limitPct) && row.changePct >= row.limitPct - 0.2) {
    return 'limitSealed'
  }
  if (
    Number.isFinite(row.open) &&
    Number.isFinite(row.high) &&
    Number.isFinite(row.price) &&
    Number.isFinite(row.preClose) &&
    row.open === row.high &&
    row.high === row.price &&
    row.price > row.preClose
  ) {
    return 'oneWord'
  }
  if (Number.isFinite(row.pe) && row.pe < -200) return 'pe'
  if (!inRange(row.changePct, filter.change)) return 'change'
  if (!inRange(row.turnoverRate, filter.turnover)) return 'turnover'
  if (!inRange(row.volumeRatio, filter.volRatio)) return 'volRatio'
  if (!inRange(row.chg60, filter.chg60)) return 'chg60'
  if (!inRange(row.mainPct, filter.mainPct)) return 'mainPct'
  // P1-3：资金不做加分项，改做剔除项——主力净流出超 10% 的票不进候选。
  // 回踩低吸/超跌反弹/低波价值这类「越跌越买」的规则豁免，否则会把目标票全杀掉。
  if (filter.outflowGate !== false && Number.isFinite(row.mainPct) && row.mainPct <= -10) return 'capitalOutflow'
  if (filter.net3Positive === true && Number.isFinite(row.net3) && row.net3 <= 0) return 'net3'
  if (Number.isFinite(filter.pbMax) && Number.isFinite(row.pb) && row.pb > filter.pbMax) return 'pb'
  if (filter.needProfit === true && Number.isFinite(row.pe) && row.pe <= 0) return 'profit'
  const amplitude = Number.isFinite(row.amplitude) ? row.amplitude : amplitudeOf(row)
  if (!inRange(amplitude, filter.amplitude)) return 'amplitude'
  // 板块动量轮动：只认从热门板块成分股里捞出来的标的。板块榜取不到时
  // （clist 被限流）这道门槛先放行，改用候选池内的概念热度在打分后过滤。
  if (Number.isFinite(filter.sectorTop) && filter.sectorTop > 0 && env.sectorRankReady !== false) {
    if (!row.board) return 'sector'
    if (Number.isFinite(filter.sectorHeatMin) && !(numOf(row.boardHeat) >= filter.sectorHeatMin)) return 'sector'
  }
  return null
}

/**
 * Apply every preset to the pool. One row may qualify for several presets; the
 * result keeps a per-preset candidate list plus a union count for the funnel.
 */
export function applyGates(rows, presets, { skipNewListingGate = false, sectorRankReady = true } = {}) {
  const counts = new Map()
  const candidates = new Map(presets.map((preset) => [preset.id, []]))
  const passed = new Set()

  for (const row of rows) {
    let anyPassed = false
    for (const preset of presets) {
      const reason = gateRow(row, preset, { skipNewListingGate, sectorRankReady })
      if (reason) {
        counts.set(reason, (counts.get(reason) || 0) + 1)
        continue
      }
      anyPassed = true
      candidates.get(preset.id).push({ row, presetId: preset.id })
    }
    if (anyPassed) passed.add(row.code)
  }

  return {
    counts: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({ id, label: GATE_LABELS[id] || id, count })),
    candidates,
    survivors: passed.size,
  }
}

/* ------------------------------------------------------------------ */
/* Scoring                                                             */
/* ------------------------------------------------------------------ */

function percentileOf(values, value) {
  if (!Number.isFinite(value)) return 0.5
  let below = 0
  let equal = 0
  let total = 0
  for (const item of values) {
    if (!Number.isFinite(item)) continue
    total += 1
    if (item < value) below += 1
    else if (item === value) equal += 1
  }
  if (!total) return 0.5
  return (below + equal * 0.5) / total
}

function net3Ratio(row) {
  if (!Number.isFinite(row.net3)) return null
  if (!Number.isFinite(row.floatCap) || row.floatCap <= 0) return null
  return (row.net3 / row.floatCap) * 100
}

/**
 * Industry-neutral percentiles. Industries with fewer than three names are
 * scored against the whole pool instead, otherwise a one-stock industry would
 * always look like the top decile.
 */
/** 流通市值五分位：返回一个把 floatCap 映射到 0..4 的函数（无市值数据返回 null）。 */
function capBandOf(candidates) {
  const caps = candidates.map((item) => item.row.floatCap).filter((value) => Number.isFinite(value)).sort((a, b) => a - b)
  if (!caps.length) return () => null
  const cuts = [0.2, 0.4, 0.6, 0.8].map((ratio) => caps[Math.min(caps.length - 1, Math.floor(caps.length * ratio))])
  return (cap) => {
    if (!Number.isFinite(cap)) return null
    let band = 0
    for (const cut of cuts) if (cap > cut) band += 1
    return band
  }
}

/**
 * P1-5 市值中性：先按「行业 × 市值五分位」分组，样本不足 3 只退回行业、
 * 再不足退回全池。这样「同行业同体量」才是比较基准，避免大盘股/小盘股混排。
 */
function peerGroups(candidates) {
  const bandOf = capBandOf(candidates)
  const fine = new Map()
  for (const item of candidates) {
    const base = item.row.industry || '其他'
    const band = bandOf(item.row.floatCap)
    const key = band == null ? base : `${base}|${band}`
    if (!fine.has(key)) fine.set(key, [])
    fine.get(key).push(item)
  }
  const groups = new Map()
  const byIndustry = new Map()
  for (const [key, items] of fine) {
    if (items.length >= 3) {
      groups.set(key, items)
      continue
    }
    const base = key.indexOf('|') >= 0 ? key.slice(0, key.indexOf('|')) : key
    if (!byIndustry.has(base)) byIndustry.set(base, [])
    byIndustry.get(base).push(...items)
  }
  const leftovers = []
  for (const [base, items] of byIndustry) {
    if (items.length >= 3) groups.set(base, items)
    else leftovers.push(...items)
  }
  if (leftovers.length) groups.set('全池', leftovers)
  return groups
}

export function scoreCandidates(candidates, preset) {
  const groups = peerGroups(candidates)

  const pool = candidates
  for (const [, group] of groups) {
    const peers = group.length >= 3 ? group : pool
    const chg20 = peers.map((item) => item.chg20)
    const turnover = peers.map((item) => item.row.turnoverRate)
    const volRatio = peers.map((item) => item.row.volumeRatio)
    const mainPct = peers.map((item) => item.row.mainPct)
    const net3 = peers.map((item) => net3Ratio(item.row))
    const ma20 = peers.map((item) => item.ma20Dev)
    const amp20 = peers.map((item) => item.amp20)

    for (const item of group) {
      const row = item.row
      const hasMa20 = ma20.some((value) => Number.isFinite(value))
      // P1-1：趋势因子改用 20 日涨幅（短期反转/动量窗口更短、重叠更少）；
      // 60 日涨幅仍作为硬门槛留在 filter.chg60 里。
      const trendRaw = hasMa20
        ? FACTOR_BLEND.trendChg20 * percentileOf(chg20, item.chg20) +
          FACTOR_BLEND.trendMa20 * percentileOf(ma20, item.ma20Dev)
        : percentileOf(chg20, item.chg20)
      let trend = trendRaw
      if (preset.invert.includes('trend')) trend = 1 - trend
      let volume =
        FACTOR_BLEND.volumeRatio * percentileOf(volRatio, row.volumeRatio) +
        FACTOR_BLEND.turnover * percentileOf(turnover, row.turnoverRate)
      if (preset.invert.includes('volume')) volume = 1 - volume
      const capital =
        FACTOR_BLEND.mainPct * percentileOf(mainPct, row.mainPct) + FACTOR_BLEND.net3 * percentileOf(net3, net3Ratio(row))
      // 振幅越低越好：直接取反分位
      const amplitude = Number.isFinite(item.amp20) ? 1 - percentileOf(amp20, item.amp20) : null

      const weight = preset.weight
      // 缺字段的因子不参与加权：兜底数据（如新浪）没有主力资金与 60 日涨幅时，
      // 如果仍按 0.5 的中位值计入，所有票都会挤在 50 分附近，排序失去意义。
      // 老规则（保存于振幅因子之前）没有 weight.amp：默认补 10%，由 totalWeight 归一化，
      // 不改变其它因子的相对比例；显式写 0 视为关闭。
      const ampWeight = weight.amp == null ? AMP_WEIGHT : Math.max(0, Number(weight.amp) || 0)
      const known = {
        trend: Number.isFinite(item.chg20) || Number.isFinite(item.ma20Dev),
        volume: Number.isFinite(row.volumeRatio) || Number.isFinite(row.turnoverRate),
        capital: Number.isFinite(row.mainPct) || Number.isFinite(net3Ratio(row)),
        amp: Number.isFinite(item.amp20),
      }
      const missing = Object.keys(known).filter((key) => !known[key])
      // 缺字段按中性分位计入并保留权重（跨票可比）；缺 2 个及以上不入选，
      // 但下游在候选不足时会回退保留，避免兜底数据把池子清空。
      const neutral = MISSING_FACTORS.neutral
      const pick = (key, value) => (known[key] ? value : neutral)
      const totalWeight = weight.trend + weight.volume + weight.capital + ampWeight
      const base =
        totalWeight > 0
          ? (BASE_SCORE *
              (weight.trend * pick('trend', trend) +
                weight.volume * pick('volume', volume) +
                weight.capital * pick('capital', capital) +
                ampWeight * pick('amp', amplitude ?? 0))) /
            totalWeight
          : BASE_SCORE * (weight.trend * trend + weight.volume * volume + weight.capital * capital)
      const bonus = item.conceptBonus || 0
      item.factors = {
        trend: round(trend, 3),
        volume: round(volume, 3),
        capital: round(capital, 3),
        concept: round(bonus, 3),
      }
      item.baseScore = round(base, 1)
      item.score = round(base + CONCEPT_BONUS_MAX * bonus, 1)
      item.partial = [
        Number.isFinite(item.chg20) ? null : 'chg20',
        Number.isFinite(row.mainPct) ? null : 'mainPct',
        Number.isFinite(row.volumeRatio) ? null : 'volRatio',
        Number.isFinite(item.ma20Dev) ? null : 'ma20',
        Number.isFinite(item.amp20) ? null : 'amp20',
      ].filter(Boolean)
      item.missingFactors = missing
      if (missing.length >= MISSING_FACTORS.maxMissing) item.excludeReason = 'missing-factors'
    }
  }
  return candidates.slice().sort((a, b) => b.score - a.score)
}

/* ------------------------------------------------------------------ */
/* Concepts                                                            */
/* ------------------------------------------------------------------ */

/** Top concept boards with a 0..1 heat percentile. */
export async function loadHotConcepts(sources, size = 100) {
  const result = await sources.rank({ fs: 'm:90+t:3', fid: 'f3', size, page: 1, fields: 'f2,f3,f12,f13,f14,f104,f105' })
  const rows = (result.rows || []).filter((row) => Number.isFinite(row.changePct))
  if (!rows.length) return { list: [], map: new Map(), hot: new Set() }
  const changes = rows.map((row) => row.changePct)
  const list = rows.map((row) => {
    const up = Number.isFinite(row.up) ? row.up : 0
    const down = Number.isFinite(row.down) ? row.down : 0
    const breadth = up + down > 0 ? up / (up + down) : 0.5
    const heat = round(
      CONCEPT_HEAT.changeWeight * percentileOf(changes, row.changePct) + CONCEPT_HEAT.breadthWeight * breadth,
      3,
    )
    return { code: row.code, name: row.name, changePct: row.changePct, up, down, breadth: round(breadth, 3), heat }
  })
  list.sort((a, b) => b.heat - a.heat)
  const map = new Map(list.map((item) => [item.code, item.heat]))
  const hot = new Set(list.filter((item) => item.heat >= CONCEPT_HEAT.hotThreshold).map((item) => item.code))
  return { list, map, hot }
}

/**
 * 板块榜（m:90+t:3）走的是东方财富的 clist，被限流时整张榜都拿不到。这里用候选
 * 池自己的概念标签兜底：同一板块里强势票越多、板块当日涨幅越高，热度越高。
 * 口径与榜单不同，只用来剔掉「明显不在热门板块」的标的。
 */
function rankBoardsFromItems(items) {
  const map = new Map()
  for (const item of items) {
    for (const concept of item.concepts || []) {
      if (!concept || !concept.code) continue
      const entry = map.get(concept.code) || { code: concept.code, name: concept.name, members: 0, changes: [] }
      entry.members += 1
      if (Number.isFinite(concept.changePct)) entry.changes.push(concept.changePct)
      map.set(concept.code, entry)
    }
  }
  const list = [...map.values()]
  if (!list.length) return []
  for (const item of list) {
    item.changePct = item.changes.length ? item.changes.reduce((sum, value) => sum + value, 0) / item.changes.length : 0
  }
  const changes = list.map((item) => item.changePct)
  const members = list.map((item) => item.members)
  for (const item of list) {
    item.heat = round(0.6 * percentileOf(changes, item.changePct) + 0.4 * percentileOf(members, item.members), 3)
  }
  return list.sort((a, b) => b.heat - a.heat)
}

async function attachConcepts(item, sources, hotConcepts) {
  let boards = null
  try {
    boards = await sources.boards({ secid: item.row.secid, kind: 'astock' })
  } catch {
    // 单只票的概念查询失败不该拖垮整轮筛选：按「概念未知」处理，共振门槛会 fail-open
    item.concepts = []
    item.conceptsKnown = false
    item.conceptBonus = 0
    item.hotConcept = null
    item.hotConcepts = []
    item.hotCount = 0
    item.hotStrength = 0
    return
  }
  const concepts = (boards.boards || []).filter((board) => board.kind === 'concept').slice(0, 3)
  // A 股个股至少挂 1 个概念/行业板块，空数组基本都是上游失败，按「未知」处理
  item.conceptsKnown = concepts.length > 0
  item.concepts = concepts.map((board) => ({
    code: board.code,
    name: board.name,
    changePct: board.changePct,
    heat: hotConcepts.map.get(board.code) ?? null,
  }))
  const heats = item.concepts.map((concept) => concept.heat).filter((value) => Number.isFinite(value))
  heats.sort((a, b) => b - a)
  item.conceptBonus = heats.length
    ? Math.min(1, heats[0] * CONCEPT_HEAT.primary + (heats[1] ?? 0) * CONCEPT_HEAT.secondary)
    : 0
  // 共振：同一只票落在几个当日热门概念里，是「热门概念共振」规则的核心口径
  const hotList = item.concepts.filter((concept) => hotConcepts.hot.has(concept.code))
  item.hotConcepts = hotList
  item.hotCount = hotList.length
  item.hotStrength = round(
    hotList.reduce((sum, concept) => sum + (Number.isFinite(concept.changePct) ? concept.changePct : 0), 0),
    2,
  )
  item.hotConcept = hotList[0] || null
}

async function attachMa20(item, sources) {
  const result = await sources.klineSecid(item.row.secid, 40)
  const bars = result.bars || []
  if (bars.length >= 20) {
    const window = bars.slice(-20).map((bar) => bar.close).filter(Number.isFinite)
    const ma = mean(window)
    const close = bars[bars.length - 1].close
    if (ma && Number.isFinite(close)) item.ma20Dev = round((close / ma - 1) * 100, 2)
  }
}

/**
 * Pull the latest two headlines per stock so the pitch can cite 资讯. Any
 * failure is silent: the pitch simply falls back to quote/flow/concept data.
 */
/**
 * 统一评分口径：选股批次也用与自选详情同一个 ±100 技术面模型打分，
 * 两处分不再各说各话。资金/概念/资讯仍然参与解释，只是不再单独算一个 0-100 的分。
 */
async function attachTech(item, sources, market) {
  try {
    const { bars = [] } = await sources.klineSecid(item.row.secid, 70)
    if (bars.length < 20) return
    const trend = computeTrend(bars)
    // P1-2：20 日平均振幅（越低越好）；顺带算 chg20，供后续口径使用
    const last20 = bars.slice(-20)
    const amps = last20
      .map((bar) =>
        Number.isFinite(bar.high) && Number.isFinite(bar.low) && Number.isFinite(bar.close) && bar.close > 0
          ? (bar.high - bar.low) / bar.close
          : null,
      )
      .filter(Number.isFinite)
    if (amps.length >= 10) item.amp20 = round(mean(amps) * 100, 2)
    const closes = bars.map((bar) => bar.close).filter(Number.isFinite)
    if (closes.length >= 21) {
      item.chg20 = round((closes[closes.length - 1] / closes[closes.length - 21] - 1) * 100, 2)
    }
    item.ma20Dev = Number.isFinite(trend.ma20) && Number.isFinite(item.row.price)
      ? round((item.row.price / trend.ma20 - 1) * 100, 2)
      : item.ma20Dev
    const quote = { price: item.row.price, changePct: item.row.changePct, state: 'live', name: item.row.name }
    const boards = (item.concepts || []).map((concept) => ({ name: concept.name, changePct: concept.changePct }))
    const advice = analyze({
      quote,
      trend,
      boards,
      peers: [],
      market,
      industryTrend: null,
      news: { items: item.news || [], score: 0, label: item.newsTone || 'neutral' },
    })
    item.tech = { score: advice.score, action: advice.action, band: advice.band }
  } catch {
    item.tech = null
  }
}

async function attachNews({ sources, items, perStock = 2 }) {
  await mapLimit(items, 3, async (item) => {
    try {
      const payload = await sources.news(item.row.name, perStock + 2)
      const list = payload?.news?.items || []
      item.news = list.slice(0, perStock).map((entry) => ({
        title: String(entry.title || '').slice(0, 60),
        sentiment: entry.sentiment || 'neutral',
        date: String(entry.date || '').slice(0, 10),
      }))
      item.newsTone = payload?.news?.label || 'neutral'
    } catch {
      item.news = []
      item.newsTone = 'neutral'
    }
    await sleep(POLITE_DELAY_MS)
  })
}

/* ------------------------------------------------------------------ */
/* Reasons                                                             */
/* ------------------------------------------------------------------ */

/**
 * 模型没给话术时的兜底推荐语：只用已有字段拼一句人话，
 * 保证「推荐」一行永远不为空，且不编造未见过的数据。
 */
function buildFallbackPitch(item, preset) {
  const parts = []
  if (Number.isFinite(item.row.changePct)) parts.push(`今日 ${item.row.changePct > 0 ? '+' : ''}${item.row.changePct.toFixed(2)}%`)
  if (Number.isFinite(item.row.volumeRatio)) parts.push(`量比 ${item.row.volumeRatio.toFixed(2)}`)
  if (Number.isFinite(item.row.mainPct)) parts.push(`主力净占比 ${item.row.mainPct.toFixed(1)}%`)
  if (Number.isFinite(item.row.turnoverRate)) parts.push(`换手 ${item.row.turnoverRate.toFixed(1)}%`)
  const hot = (item.hotConcepts || [])[0] || (item.concepts || [])[0]
  const concept = hot ? `属「${hot.name}」${Number.isFinite(hot.changePct) ? `（${hot.changePct > 0 ? '+' : ''}${hot.changePct.toFixed(1)}%）` : ''}` : ''
  const head = parts.length ? parts.join('、') : '量价数据暂缺'
  const rule = preset ? `${preset.name}规则` : '规则'
  return `${head}，命中${rule}${concept ? `，${concept}` : ''}。短线量价配合尚可，可作跟踪候选。`
}

function reasonList(item, preset) {
  const row = item.row
  const reasons = []
  if (preset.id === 'dip') {
    if (Number.isFinite(row.chg60)) reasons.push(`60 日涨幅 ${round(row.chg60, 1)}%，中期趋势向上`)
    if (Number.isFinite(row.volumeRatio)) reasons.push(`缩量回踩，量比 ${round(row.volumeRatio, 2)}`)
  } else if (preset.id === 'oversold') {
    if (Number.isFinite(row.chg60)) reasons.push(`60 日跌幅 ${round(row.chg60, 1)}%，超跌区间`)
    if (Number.isFinite(item.ma20Dev)) reasons.push(`距 MA20 ${round(item.ma20Dev, 1)}%`)
  } else if (preset.id === 'resonance') {
    const hot = item.hotConcepts || []
    if (hot.length) {
      reasons.push(`同时属于 ${hot.length} 个热门概念：${hot.slice(0, 2).map((c) => c.name).join('、')}`)
      if (Number.isFinite(hot[0].changePct)) reasons.push(`「${hot[0].name}」当日 ${round(hot[0].changePct, 1)}%`)
    }
    if (Number.isFinite(row.volumeRatio)) reasons.push(`量比 ${round(row.volumeRatio, 2)}`)
  } else if (Number.isFinite(preset.filter?.sectorTop) && row.board) {
    reasons.push(
      `板块「${row.board}」${Number.isFinite(row.boardChangePct) ? ` 当日 ${round(row.boardChangePct, 1)}%` : ''}`.trim(),
    )
    if (Number.isFinite(row.mainPct)) reasons.push(`主力净占比 ${round(row.mainPct, 1)}%`)
    if (Number.isFinite(row.changePct)) reasons.push(`当日 ${round(row.changePct, 2)}%`)
  } else {
    if (Number.isFinite(row.chg60)) reasons.push(`60 日涨幅 ${round(row.chg60, 1)}%`)
    if (Number.isFinite(row.volumeRatio)) reasons.push(`量比 ${round(row.volumeRatio, 2)}`)
  }
  if (preset.id === 'lowvol') {
    if (Number.isFinite(row.amplitude)) reasons.push(`振幅 ${round(row.amplitude, 1)}%，波动可控`)
    if (Number.isFinite(row.pb)) reasons.push(`PB ${round(row.pb, 1)}`)
  }
  if (Number.isFinite(row.mainPct)) reasons.push(`主力净占比 ${round(row.mainPct, 1)}%`)
  if (Number.isFinite(row.turnoverRate)) reasons.push(`换手 ${round(row.turnoverRate, 1)}%`)
  if (item.hotConcept) reasons.push(`热门概念「${item.hotConcept.name}」`)
  if (item.concepts?.length && !item.hotConcept) reasons.push(`概念「${item.concepts[0].name}」`)
  return [...new Set(reasons)].slice(0, 4)
}

/* ------------------------------------------------------------------ */
/* LLM review                                                          */
/* ------------------------------------------------------------------ */

const REVIEW_SYSTEM =
  '你是 A 股短线交易助手。先从候选里剔除明显有雷的标的，再为保留的标的写推荐话术。不许新增、不许改代码、不许编造数据。'

function buildReviewPrompt({ candidates, limit, presetNames, market }) {
  const lines = candidates.map((item, index) => {
    const row = item.row
    const concepts = (item.concepts || [])
      .map((concept) => `${concept.name}${Number.isFinite(concept.changePct) ? `(${round(concept.changePct, 1)}%)` : ''}`)
      .join('、') || '无'
    const news = (item.news || []).map((entry) => entry.title).join(' / ') || '无'
    return [
      `${index + 1}. ${row.name}(${row.code})`,
      `涨幅 ${round(row.changePct, 2)}%`,
      `换手 ${round(row.turnoverRate, 2)}%`,
      `量比 ${round(row.volumeRatio, 2)}`,
      `60日 ${round(row.chg60, 1)}%`,
      `主力净占比 ${round(row.mainPct, 2)}%`,
      `行业 ${row.industry || '未知'}`,
      `概念 ${concepts}`,
      `近期资讯 ${news}`,
      `规则 ${item.presetId}`,
    ].join('；')
  })
  return [
    `市场：${market}；规则：${presetNames}；目标 ${limit} 只，候选 ${candidates.length} 只。`,
    '候选（按规则分排序）：',
    ...lines,
    '',
    '要求：',
    '- keep：值得进入跟踪批次的标的，最多 limit 只；',
    '- reason：不超过 20 字的核心逻辑（客观陈述）；',
    '- pitch：40~80 字的口语化推荐话术，像销售推介，必须引用至少两个上面出现的数据点（涨幅/换手/量比/主力/概念/资讯），不夸大、不承诺收益、不编造数据；',
    '- drop：不值得跟踪的标的及原因（如追高、消息已兑现、概念不纯、缩量走弱）。',
    '只输出 JSON：{"keep":[{"code":"600000","reason":"核心逻辑","pitch":"推荐话术"}],"drop":[{"code":"000001","reason":"剔除原因"}],"notes":"一句话整体判断"}',
    `keep 至少 ${Math.max(1, Math.ceil(limit * 0.6))} 只、至多 ${Math.min(candidates.length, limit)} 只。`,
  ].join('\n')
}

function parseReviewJson(text) {
  const raw = String(text || '').trim()
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(raw.slice(start, end + 1))
  } catch {
    return null
  }
}

/**
 * Models sometimes answer with `600000.SH`, `SH600000` or a bare number.
 * Normalise to the six-digit code the rows use so keep/drop actually match.
 */
function normalizeCode(value) {
  const digits = String(value ?? '').replace(/[^0-9]/g, '')
  if (!digits) return ''
  return digits.length < 6 ? digits.padStart(6, '0') : digits.slice(0, 6)
}

/**
 * Ask the default model to veto candidates. Any failure degrades to pure rules:
 * the batch still lands, it just records `llm: 'degraded'`.
 */
export async function llmReview({ llm, candidates, limit, presetNames, market }) {
  if (!llm || typeof llm.complete !== 'function') return { status: 'skipped', reason: '未提供大模型服务' }
  let selection = null
  try {
    selection = llm.defaultSelection?.() || null
  } catch {
    selection = null
  }
  if (!selection?.provider || !selection?.model) return { status: 'skipped', reason: '未配置默认模型' }

  const allowed = new Map(candidates.map((item) => [item.row.code, item]))
  const minKeep = Math.max(1, Math.ceil(limit * 0.6))

  const attempt = async (reinforced) => {
    const prompt =
      buildReviewPrompt({ candidates, limit, presetNames, market }) +
      (reinforced
        ? `\n\n上一次没有给出可用结果。这次必须保留 ${minKeep} 只以上，pitch 必须是 40~80 字口语化中文并引用上面的数据点，只输出 JSON，不要任何解释或代码块标记。`
        : '')
    const text = await llm.complete({
      provider: selection.provider,
      model: selection.model,
      system: REVIEW_SYSTEM,
      prompt,
      // 复核要给每个候选一条结论 + 一句 pitch，候选越多 JSON 越长：
      // 固定 3000 在精筛 60 只时容易写不完，按候选数线性放宽（上限 6000）。
      maxTokens: Math.max(3000, Math.min(6000, 1000 + 50 * candidates.length)),
      timeoutMs: 180_000,
      temperature: reinforced ? 0.1 : 0.2,
    })
    const parsed = parseReviewJson(text)
    const keep = []
    const drop = []
    if (parsed) {
      for (const entry of Array.isArray(parsed.keep) ? parsed.keep : []) {
        const code = normalizeCode(entry?.code)
        if (!allowed.has(code) || keep.some((item) => item.code === code)) continue
        keep.push({
          code,
          reason: String(entry?.reason || '').slice(0, 40),
          pitch: String(entry?.pitch || '').slice(0, 220),
        })
      }
      for (const entry of Array.isArray(parsed.drop) ? parsed.drop : []) {
        const code = normalizeCode(entry?.code)
        if (!allowed.has(code)) continue
        drop.push({ code, reason: String(entry?.reason || '').slice(0, 40) })
      }
    }
    return {
      text: String(text || ''),
      parsed,
      keep,
      drop,
      notes: String(parsed?.notes || '').slice(0, 120),
    }
  }

  try {
    let best = null
    let firstError = null
    try {
      best = await attempt(false)
    } catch (error) {
      firstError = error instanceof Error ? error.message : String(error)
    }
    if (!best || best.keep.length < minKeep) {
      const retry = await attempt(true).catch((error) => {
        firstError = firstError || (error instanceof Error ? error.message : String(error))
        return null
      })
      if (retry && (!best || retry.keep.length > best.keep.length)) best = retry
    }
    if (!best) return { status: 'degraded', reason: firstError || '模型调用失败' }
    if (!best.parsed) return { status: 'degraded', reason: '模型返回无法解析为 JSON' }
    if (best.keep.length < minKeep) {
      // 模型比预期保守时依然采纳它的意见和话术：数量少总比没有理由强。
      const head = best.text.replace(/\s+/g, ' ').trim().slice(0, 80)
      return {
        status: best.keep.length ? 'partial' : 'degraded',
        keep: best.keep,
        drop: best.drop,
        notes: best.notes,
        model: `${selection.provider}/${selection.model}`,
        reason: best.keep.length
          ? `模型只保留 ${best.keep.length} 只（少于下限 ${minKeep}），已按模型意见执行`
          : `模型没有保留任何标的${head ? `（原文：${head}）` : ''}`,
      }
    }
    return {
      status: 'ok',
      keep: best.keep.slice(0, limit),
      drop: best.drop,
      notes: best.notes,
      model: `${selection.provider}/${selection.model}`,
    }
  } catch (error) {
    return { status: 'degraded', reason: error instanceof Error ? error.message : String(error) }
  }
}

/* ------------------------------------------------------------------ */
/* Orchestration                                                       */
/* ------------------------------------------------------------------ */

/**
 * Full pipeline. The caller supplies `sources` (host adapter), the market
 * snapshot and an optional `llm` for the veto pass.
 */
export async function runScreen({
  sources,
  market,
  presets,
  markets,
  limit,
  options = {},
  llm = null,
  onProgress,
}) {
  const minAmount = Math.min(...presets.map((preset) => preset.filter.amount ?? MIN_AMOUNT))
  const warnings = []
  // 板块动量轮动要先知道「哪些板块最强」，所以热点板块要在建池之前算好。
  const sectorPresets = presets.filter((preset) => Number.isFinite(preset.filter.sectorTop) && preset.filter.sectorTop > 0)
  let hotConcepts = { list: [], map: new Map(), hot: new Set() }
  let sectors = []
  if (sectorPresets.length) {
    hotConcepts = await loadHotConcepts(sources).catch(() => hotConcepts)
    const take = Math.max(...sectorPresets.map((preset) => preset.filter.sectorTop))
    // 只取「热度够得上最低要求」的板块，免得为注定过不了门槛的冷门板块浪费请求
    const heatFloor = Math.min(
      ...sectorPresets.map((preset) =>
        Number.isFinite(preset.filter.sectorHeatMin) ? preset.filter.sectorHeatMin : 0.85,
      ),
    )
    sectors = hotConcepts.list.filter((item) => item.heat >= heatFloor).slice(0, take)
  }
  const universe = await buildUniverse({ sources, markets, minAmount, onProgress, sectors })
  if (!universe.rows.length) {
    return { ok: false, error: '候选池为空：东方财富排行榜未返回数据，请检查数据源设置或网络', warnings: universe.warnings }
  }

  const funnel = applyGates(universe.rows, presets, {
    skipNewListingGate: universe.skipNewListingGate,
    sectorRankReady: sectors.length > 0,
  })
  warnings.push(...universe.warnings)

  const candidates = []
  for (const preset of presets) {
    const list = funnel.candidates.get(preset.id) || []
    for (const item of list) candidates.push(item)
  }

  // Stage A: score with the cheap fields only, then cut to the enrichment budget.
  for (const preset of presets) {
    const list = scoreCandidates(funnel.candidates.get(preset.id) || [], preset)
    funnel.candidates.set(preset.id, list)
  }

  const stageA = presets
    .flatMap((preset) => funnel.candidates.get(preset.id) || [])
    .sort((a, b) => b.score - a.score)
  if (!stageA.length) {
    const message =
      universe.rows.length < 300
        ? `候选池只有 ${universe.rows.length} 只，上游数据不完整，稍后重试或换一个市场`
        : '没有标的通过硬性门槛，可尝试放宽规则或增加市场'
    return { ok: false, error: message, warnings, funnel: funnel.counts, poolSize: universe.rows.length }
  }

  // 每条规则先分到自己的名额（否则池子大的规则会把精筛预算全吃掉，
  // 实测 7 条规则同跑、限额 8 只时「板块动量轮动」永远是 0 只），
  // 剩余预算再按全局分数补满。
  const enrichBudget = Math.max(ENRICH_LIMIT, limit * 4, presets.length * ENRICH_MIN_PER_PRESET)
  const perPresetBudget = Math.max(
    ENRICH_MIN_PER_PRESET,
    Math.floor(enrichBudget / Math.max(1, presets.length)),
  )
  const enrichTargets = []
  const enrichSeen = new Set()
  for (const preset of presets) {
    const list = (funnel.candidates.get(preset.id) || []).slice(0, perPresetBudget)
    for (const item of list) {
      const key = item.row.code
      if (enrichSeen.has(key)) continue
      enrichSeen.add(key)
      enrichTargets.push(item)
    }
  }
  for (const item of stageA) {
    if (enrichTargets.length >= enrichBudget) break
    const key = item.row.code
    if (enrichSeen.has(key)) continue
    enrichSeen.add(key)
    enrichTargets.push(item)
  }
  // 概念热度既用于「只看热门概念」的门槛，也参与每只票的题材加分，所以只要还有
  // 需要补数据的票就取一次；板块规则在建池前已经取过，这里不会重复请求。
  if (!hotConcepts.list.length && (enrichTargets.length || presets.some((preset) => preset.filter.sectorTop))) {
    hotConcepts = await loadHotConcepts(sources).catch(() => hotConcepts)
  }

  const needsConcept = presets.some((preset) => preset.filter.conceptTop)
  const enrichGroups = new Map()
  for (const item of enrichTargets) {
    const key = item.row.code
    const group = enrichGroups.get(key) || []
    group.push(item)
    enrichGroups.set(key, group)
  }
  await mapLimit([...enrichGroups.values()], ENRICH_CONCURRENCY, async (group) => {
    const head = group[0]
    const preset = presets.find((entry) => entry.id === head.presetId)
    if (preset?.needMa20) await attachMa20(head, sources)
    await attachConcepts(head, sources, hotConcepts)
    await attachTech(head, sources, market)
    await sleep(POLITE_DELAY_MS)
    for (const sibling of group.slice(1)) {
      if (sibling === head) continue
      if (!sibling.concepts) sibling.concepts = head.concepts
      if (sibling.conceptsKnown === undefined) sibling.conceptsKnown = head.conceptsKnown
      if (sibling.conceptBonus === undefined) sibling.conceptBonus = head.conceptBonus
      if (sibling.hotConcept === undefined) sibling.hotConcept = head.hotConcept
      if (sibling.hotConcepts === undefined) sibling.hotConcepts = head.hotConcepts
      if (sibling.hotCount === undefined) sibling.hotCount = head.hotCount
      if (sibling.hotStrength === undefined) sibling.hotStrength = head.hotStrength
      if (head.ma20Dev !== undefined && sibling.ma20Dev === undefined) sibling.ma20Dev = head.ma20Dev
      if (head.tech && !sibling.tech) sibling.tech = head.tech
      if (head.news && !sibling.news) sibling.news = head.news
    }
  })

  // Re-score with the enriched factors and apply the concept-only gate.
  const conceptAvailable = hotConcepts.list.length > 0
  let rescored = []
  const conceptDropped = { hotOnly: 0, presetTop: 0, resonance: 0, resonanceUnknown: 0 }
  for (const preset of presets) {
    const list = (funnel.candidates.get(preset.id) || []).filter((item) => item.baseScore !== undefined)
    const enriched = enrichTargets.filter((item) => item.presetId === preset.id)
    for (const item of enriched) if (!list.includes(item)) list.push(item)
    const scored = scoreCandidates(list, preset)
    for (const item of scored) {
      if (conceptAvailable && options.conceptOnly && !item.hotConcept) {
        conceptDropped.hotOnly += 1
        continue
      }
      if (conceptAvailable && preset.filter.conceptTop && !item.hotConcept) {
        conceptDropped.presetTop += 1
        continue
      }
      // 共振规则：要求同时落在 N 个热门概念里。
      // 两道 fail-open：板块榜拿不到时不算「不共振」；个股概念拉空（上游超时/限流）
      // 时也不拦，否则一次接口抖动就能把整条规则清空。
      if (conceptAvailable && Number.isFinite(preset.filter.resonanceMin)) {
        if (item.conceptsKnown === false) {
          conceptDropped.resonanceUnknown += 1
        } else if ((item.hotCount || 0) < preset.filter.resonanceMin) {
          conceptDropped.resonance += 1
          continue
        }
      }
      rescored.push(item)
    }
  }
  // P1-4：缺 2 项以上因子的候选不入选（分数跨票可比的前提），但数据源降级时
  // 宁可放宽也不能交白卷，所以只在「剩下的票够用」时才真正剔除。
  const completeCandidates = rescored.filter((item) => item.excludeReason !== 'missing-factors')
  const incompleteCandidates = rescored.filter((item) => item.excludeReason === 'missing-factors')
  if (incompleteCandidates.length) {
    if (completeCandidates.length >= Math.max(1, Math.min(limit, 4))) {
      rescored = completeCandidates
      warnings.push(`有 ${incompleteCandidates.length} 只因缺少 2 项以上因子未入选（数据源降级时常见）`)
    } else {
      warnings.push(`候选池数据不完整：${incompleteCandidates.length} 只缺 2 项以上因子，本次放宽保留`)
    }
  }
  // 「只看热门概念」偶尔会把整批清空（当日热门概念与候选池不重合）。
  // 空结果的体验太差，这里自动放宽一次并把话说清楚，而不是直接报「找不到」。
  if (conceptAvailable && options.conceptOnly && !rescored.length && conceptDropped.hotOnly > 0) {
    const relaxed = conceptDropped.hotOnly
    conceptDropped.hotOnly = 0
    for (const preset of presets) {
      const list = (funnel.candidates.get(preset.id) || []).filter((item) => item.baseScore !== undefined)
      const enriched = enrichTargets.filter((item) => item.presetId === preset.id)
      for (const item of enriched) if (!list.includes(item)) list.push(item)
      const scored = scoreCandidates(list, preset)
      for (const item of scored) {
        if (conceptAvailable && preset.filter.conceptTop && !item.hotConcept) {
          conceptDropped.presetTop += 1
          continue
        }
        if (conceptAvailable && Number.isFinite(preset.filter.resonanceMin)) {
          if (item.conceptsKnown === false) {
            conceptDropped.resonanceUnknown += 1
          } else if ((item.hotCount || 0) < preset.filter.resonanceMin) {
            conceptDropped.resonance += 1
            continue
          }
        }
        rescored.push(item)
      }
    }
    if (rescored.length) {
      warnings.push(
        `「只看热门概念」本轮会清空结果（${relaxed} 只候选不在当日热门概念内），已自动放宽该选项，结果按规则分数排序`,
      )
    } else {
      conceptDropped.hotOnly = relaxed
      const resonanceMiss = conceptDropped.resonance || 0
      warnings.push(
        resonanceMiss
          ? `当日热门概念与候选重合度太低：${resonanceMiss} 只候选没有同时命中足够多的热门概念，本轮没有可跟踪标的；可降低「热门概念共振数」或关闭「只看热门概念」`
          : `当日热门概念与候选不重合，本轮没有可跟踪标的；可关闭「只看热门概念」或换一批规则`,
      )
    }
  }

  // 概念类门槛最容易把结果清空，却不是「规则没命中」，必须说清楚是哪个开关拦的。
  if (conceptAvailable && options.conceptOnly && conceptDropped.hotOnly) {
    warnings.push(
      `「只看热门概念」已开启，${conceptDropped.hotOnly} 只候选不在当日热门概念内被剔除；若结果过少可关闭该选项`,
    )
  }
  if (conceptAvailable && conceptDropped.presetTop) {
    warnings.push(`${conceptDropped.presetTop} 只候选因所属概念热度不足，未进入限定热门概念的规则`)
  }
  if (conceptAvailable && conceptDropped.resonance) {
    warnings.push(`${conceptDropped.resonance} 只候选没有同时落在足够多的热门概念里，未进入「热门概念共振」规则`)
  }
  if (conceptAvailable && conceptDropped.resonanceUnknown) {
    warnings.push(
      `${conceptDropped.resonanceUnknown} 只候选的板块归属没取到，共振门槛对它们已跳过（概念接口异常时该规则会退化为量价筛选）`,
    )
  }

  // 板块榜拿不到时（clist 限流），用候选池内的概念热度补一道板块过滤
  if (sectorPresets.length && !sectors.length && enrichTargets.length) {
    const boards = rankBoardsFromItems(enrichTargets)
    const floor = Math.min(
      ...sectorPresets.map((preset) =>
        Number.isFinite(preset.filter.sectorHeatMin) ? preset.filter.sectorHeatMin : 0.55,
      ),
    )
    const take = Math.max(...sectorPresets.map((preset) => preset.filter.sectorTop || 3))
    const top = boards.filter((item) => item.heat >= floor).slice(0, take)
    if (top.length) {
      const allowed = new Set(top.map((item) => item.code))
      const sectorIds = new Set(sectorPresets.map((preset) => preset.id))
      const names = new Map(top.map((item) => [item.code, item.name]))
      const kept = []
      let dropped = 0
      for (const item of rescored) {
        if (!sectorIds.has(item.presetId)) {
          kept.push(item)
          continue
        }
        // 只有补过概念数据的票才有判断依据；没补到的按「未 enriched」处理，
        // 不计入剔除（它们本来也排不进最终候选）
        if (!item.concepts || !item.concepts.length) continue
        const hits = (item.concepts || []).filter((concept) => allowed.has(concept.code))
        if (hits.length) {
          if (!item.row.board) {
            item.row.board = hits[0].name
            item.row.boardCode = hits[0].code
            item.row.boardHeat = hits[0].heat
          }
          kept.push(item)
        } else {
          dropped += 1
        }
      }
      rescored.length = 0
      rescored.push(...kept)
      warnings.push(
        `板块榜不可用，已按候选池内的概念热度取前 ${top.length} 个板块（${[...names.values()].join('、')}），剔除 ${dropped} 只不在其中的标的`,
      )
    } else {
      warnings.push('板块榜不可用且候选池内概念标签不足，本批未限制板块归属')
    }
  }

  // 同一只票可能同时满足多条规则：主归因取分数最高的那条，但把全部命中的
  // 规则记进 presetIds —— 否则宽规则会系统性抢走窄规则的样本，规则成绩失真。
  const grouped = new Map()
  for (const item of rescored) {
    const list = grouped.get(item.row.code) || []
    list.push(item)
    grouped.set(item.row.code, list)
  }
  const presetNameOf = new Map(presets.map((preset) => [preset.id, preset.name]))
  let shortlist = []
  for (const list of grouped.values()) {
    list.sort((a, b) => b.score - a.score)
    const best = list[0]
    const presetIds = []
    const presetNames = []
    for (const item of list) {
      if (presetIds.includes(item.presetId)) continue
      presetIds.push(item.presetId)
      presetNames.push(item.presetName || presetNameOf.get(item.presetId) || item.presetId)
    }
    best.presetIds = presetIds
    best.presetNames = presetNames
    shortlist.push(best)
  }
  shortlist.sort((a, b) => b.score - a.score)

  if (options.excludeBearish && market && Number.isFinite(market.score) && market.score < -30) {
    const capitalKnown = shortlist.some(
      (item) => Number.isFinite(item.row.mainPct) || Number.isFinite(item.row.chg60),
    )
    if (capitalKnown) {
      const before = shortlist.length
      shortlist = shortlist.filter((item) => (item.row.mainPct ?? 0) > 0 && (item.row.chg60 ?? 0) > 0)
      if (shortlist.length < before) warnings.push('弱势行情，已只保留抗跌且资金净流入的标的')
    } else {
      warnings.push('缺资金与 60 日涨幅字段，弱势行情降级规则已跳过')
    }
  }

  const reviewPool = shortlist.slice(0, Math.max(limit * 2, limit + 4))
  const presetNames = presets.map((preset) => preset.name).join('/')
  if (options.withNews !== false) await attachNews({ sources, items: reviewPool })
  // 候选为空时没必要再问模型：既省一次调用，也避免一条误导性的「复核降级」。
  const review = reviewPool.length
    ? await llmReview({
        llm,
        candidates: reviewPool,
        limit,
        presetNames,
        market: market ? `${market.label || 'A 股'} ${market.regime || ''}`.trim() : 'A 股',
      })
    : { status: 'empty', keep: [], drop: [], notes: '', model: '', reason: '' }

  const usingModel = review.status === 'ok' || review.status === 'partial'
  const keepMap = new Map((review.keep || []).map((entry) => [entry.code, entry]))
  const dropMap = new Map((review.drop || []).map((entry) => [entry.code, entry]))
  // Without a usable model answer the top-N by rule score become the default
  // ticks, otherwise the confirmation list would open with nothing selected.
  const fallbackKeep = usingModel ? null : new Set(reviewPool.slice(0, limit).map((item) => item.row.code))
  const candidateView = reviewPool.map((item, index) => {
    const preset = presets.find((entry) => entry.id === item.presetId) || presets[0]
    const kept = keepMap.get(item.row.code)
    return {
      code: item.row.code,
      secid: item.row.secid,
      name: item.row.name,
      market: item.row.market,
      industry: item.row.industry || '',
      presetId: item.presetId,
      presetName: preset ? preset.name : item.presetId,
      presetIds: item.presetIds || [item.presetId],
      presetNames: item.presetNames || [preset ? preset.name : item.presetId],
      rank: index + 1,
      score: item.tech ? item.tech.score : item.score,
      ruleScore: item.score,
      techScore: item.tech ? item.tech.score : null,
      action: item.tech ? item.tech.action : null,
      band: item.tech ? item.tech.band : null,
      price: item.row.price,
      changePct: item.row.changePct,
      turnoverRate: item.row.turnoverRate,
      volumeRatio: item.row.volumeRatio,
      mainPct: item.row.mainPct,
      chg60: item.row.chg60,
      concepts: (item.concepts || []).map((concept) => ({
        code: concept.code,
        name: concept.name,
        changePct: concept.changePct,
        heat: concept.heat,
      })),
      news: item.news || [],
      // 热门概念共振：同时命中的热门概念数与热度之和，便于前端/复盘解释
      hotCount: item.hotCount || 0,
      hotStrength: Number.isFinite(item.hotStrength) ? item.hotStrength : 0,
      hotConcepts: (item.hotConcepts || []).map((concept) => ({
        code: concept.code,
        name: concept.name,
        changePct: concept.changePct,
        heat: concept.heat,
      })),
      reasons: reasonList(item, preset),
      pitch: kept?.pitch || buildFallbackPitch(item, preset),
      pitchSource: kept?.pitch ? 'model' : 'rules',
      llmReason: kept?.reason || '',
      keep: Boolean(kept) || Boolean(fallbackKeep && fallbackKeep.has(item.row.code)),
      dropReason: dropMap.get(item.row.code)?.reason || '',
      factors: item.factors || null,
      partial: item.partial || [],
      metrics: {
        turnoverRate: item.row.turnoverRate,
        volumeRatio: item.row.volumeRatio,
        mainPct: item.row.mainPct,
        net3: item.row.net3,
        chg60: item.row.chg60,
        floatCap: item.row.floatCap,
        pe: item.row.pe,
        pb: item.row.pb,
      },
    }
  })

  let picked = reviewPool
  let notes = ''
  if (review.status === 'ok' || review.status === 'partial') {
    const order = new Map(review.keep.map((entry, index) => [entry.code, index]))
    const reasonOf = new Map(review.keep.map((entry) => [entry.code, entry.reason]))
    const pitchOf = new Map(review.keep.map((entry) => [entry.code, entry.pitch]))
    picked = reviewPool
      .filter((item) => order.has(item.row.code))
      .sort((a, b) => order.get(a.row.code) - order.get(b.row.code))
      .map((item) => ({
        ...item,
        llmReason: reasonOf.get(item.row.code) || '',
        pitch:
          pitchOf.get(item.row.code) ||
          buildFallbackPitch(item, presets.find((entry) => entry.id === item.presetId) || presets[0]),
      }))
    notes = review.notes || ''
    if (review.status === 'partial') warnings.push(`模型复核偏保守：${review.reason}`)
  } else {
    picked = reviewPool.slice(0, limit)
    if (review.status === 'degraded') warnings.push(`模型复核降级：${review.reason}`)
  }

  const members = picked.map((item, index) => ({
    code: item.row.code,
    secid: item.row.secid,
    name: item.row.name,
    kind: 'astock',
    market: item.row.market,
    industry: item.row.industry || '',
    score: item.tech ? item.tech.score : item.score,
    ruleScore: item.score,
    techScore: item.tech && Number.isFinite(item.tech.score) ? item.tech.score : null,
    action: item.tech ? item.tech.action : null,
    band: item.tech ? item.tech.band : null,
    presetId: item.presetId,
    presetIds: item.presetIds || [item.presetId],
    presetNames: item.presetNames || [],
    rank: index + 1,
    entryPrice: item.row.price,
    entryChangePct: item.row.changePct,
    entryAt: Date.now(),
    factors: item.factors,
    partial: item.partial || [],
    metrics: {
      turnoverRate: item.row.turnoverRate,
      volumeRatio: item.row.volumeRatio,
      mainPct: item.row.mainPct,
      net3: item.row.net3,
      chg60: item.row.chg60,
      floatCap: item.row.floatCap,
      pe: item.row.pe,
      pb: item.row.pb,
    },
    concepts: (item.concepts || []).map((concept) => ({ code: concept.code, name: concept.name, changePct: concept.changePct, heat: concept.heat })),
    reasons: reasonList(item, presets.find((entry) => entry.id === item.presetId) || presets[0]),
    pitch: item.pitch || '',
    llmReason: item.llmReason || '',
    status: 'tracking',
  }))

  // P3：技术面分 ±100 与选股分 0~100 是两把尺子。这里再给一个「批内分位」，
  // 让两套分数在同一批里可比（分位越小 = 技术面在本批越强），但**不参与排序**。
  const techValues = candidateView
    .map((item) => item.techScore)
    .filter((value) => Number.isFinite(value))
  if (techValues.length >= 5) {
    const sorted = [...techValues].sort((a, b) => a - b)
    for (const item of candidateView) {
      if (!Number.isFinite(item.techScore)) continue
      let below = 0
      for (const value of sorted) if (value < item.techScore) below += 1
      item.techPct = Math.round((below / sorted.length) * 100)
    }
  }
  // members 是在 candidateView 之前建的，分位回填一次（同一批里同代码即同一只票）
  const pctByCode = new Map(candidateView.map((item) => [item.code, item.techPct ?? null]))
  for (const member of members) member.techPct = pctByCode.get(member.code) ?? null

  return {
    ok: true,
    members,
    candidates: candidateView,
    funnel: funnel.counts,
    poolSize: universe.rows.length,
    candidateCount: stageA.length,
    enrichedCount: enrichTargets.length,
    hotConcepts: hotConcepts.list.slice(0, 12),
    review: { status: review.status, reason: review.reason || '', notes, model: review.model || '' },
    warnings,
    // P2 漂移检测：记下这一期候选池的分布，之后每一期都能与它比 PSI。
    poolDistribution: distributionOf(stageA.map((item) => item.row)),
  }
}

export { capBandOf, peerGroups }
