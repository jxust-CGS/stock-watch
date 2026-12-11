/**
 * Batch persistence, tracking and scorecard for the pick module.
 *
 * One batch = one screen run. It lives in `picks/<id>.json`, is tracked for
 * `TRACK_DAYS` trading days by appending one daily point per close, and is then
 * frozen. `picks/index.json` keeps the light list the panel renders first.
 */

import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { dateKey, isCnTradingDay } from './calendar.js'
import { dataDir } from './store.js'
import { SCORECARD, SCORECARD_WEIGHTS } from './scoring.js'
import { driftBetween } from './drift.js'
import { COST_PCT, TRACK_DAYS, WINDOWS } from './presets.js'

const INDEX_VERSION = 1
const MAX_BATCH_FILES = 200

export const BENCHMARKS = [
  { id: 'csi500', secid: '1.000905', name: '中证500' },
  { id: 'cni2000', secid: '0.399303', name: '国证2000' },
]

export const NOISE_BAND = 0.3

/** P2 出场策略：hold 持到窗口末；tp/sl/both 首次触发的收盘价出场。 */
export const EXIT_POLICIES = {
  hold: { id: 'hold', up: null, down: null },
  tp: { id: 'tp', up: 12, down: null },
  sl: { id: 'sl', up: null, down: -8 },
  both: { id: 'both', up: 12, down: -8 },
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

/** 同池等权净值：候选池全部代码的等权（无成本），与成员收益同源同口径。 */
function poolNavOn(poolBars, poolCodes, day) {
  if (!poolBars || !poolCodes || !poolCodes.length) return null
  const ratios = []
  for (const item of poolCodes) {
    const bars = poolBars.get(item.code)
    const close = bars ? bars.get(day) : null
    const base = Number(item.close)
    if (!Number.isFinite(close) || !Number.isFinite(base) || base <= 0) continue
    ratios.push(close / base)
  }
  if (!ratios.length) return null
  return round(mean(ratios), 6)
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value))
}

function baseReturn(start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start <= 0) return null
  return round((end / start - 1) * 100, 2)
}

/** Tracking days elapsed for a batch: the first daily point is the entry day. */
export function trackedDays(daily) {
  return Math.max(0, (Array.isArray(daily) ? daily.length : 0) - 1)
}

/** Count trading days strictly after `fromDate` up to `toDate` (exclusive). */
export function tradingDaysBetween(fromDate, toDate) {
  if (!fromDate || !toDate) return 0
  const start = new Date(`${fromDate}T00:00:00`)
  const end = new Date(`${toDate}T00:00:00`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0
  let count = 0
  const cursor = new Date(start)
  for (let guard = 0; guard < 400; guard += 1) {
    cursor.setDate(cursor.getDate() + 1)
    if (cursor > end) break
    if (isCnTradingDay(cursor)) count += 1
  }
  return count
}

/**
 * The last trading day whose closing price is already available. Before 15:05
 * on a trading day this is the previous trading day, so an intraday refresh can
 * never pin a live price into the ledger.
 */
export function completedTradingDate(now = new Date()) {
  const date = new Date(now)
  const minutes = date.getHours() * 60 + date.getMinutes()
  if (isCnTradingDay(date) && minutes >= 15 * 60 + 5) return dateKey(date)
  for (let guard = 0; guard < 40; guard += 1) {
    date.setDate(date.getDate() - 1)
    if (isCnTradingDay(date)) return dateKey(date)
  }
  return dateKey(date)
}

/** How many trading days are tracked but missing between entry and now. */
export function missingDaysOf(batch, now = new Date()) {
  if (!batch || batch.status !== 'tracking') return 0
  const entry = batch.tradeDate
  if (!entry) return 0
  const end = completedTradingDate(now)
  const daily = Array.isArray(batch.daily) ? batch.daily : []
  // A batch opened intraday still owes us its entry-day close once the market
  // has closed; count that as one missing day so the refresh button lights up.
  const lastPoint = daily.length ? daily[daily.length - 1] : null
  const unsettled = lastPoint && String(lastPoint.d) === end && lastPoint.settled !== true ? 1 : 0
  if (end < entry) return unsettled
  const expected = Math.min(tradingDaysBetween(entry, end), TRACK_DAYS)
  return Math.max(0, expected - trackedDays(daily) + unsettled)
}

export function batchId(at = Date.now()) {
  const date = new Date(at)
  const pad = (value) => String(value).padStart(2, '0')
  return `pk-${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

/* ------------------------------------------------------------------ */
/* Scorecard                                                           */
/* ------------------------------------------------------------------ */

/**
 * Turn the daily series into window statistics. Everything is derived from
 * `daily[].closes` so a frozen batch can be re-scored after the fact.
 */
export function computeScorecard(batch, options = {}) {
  const daily = Array.isArray(batch.daily) ? batch.daily : []
  const members = Array.isArray(batch.members) ? batch.members : []
  const bench = batch.bench || {}
  const windows = {}
  const primaryWindow = Number(batch.evalWindow) || 5
  // 成本可配（显性 0.11% + 滑点），默认沿用 COST_PCT 保持历史口径可比。
  const costPct = Number.isFinite(Number(options.costPct)) && Number(options.costPct) >= 0
    ? Number(options.costPct)
    : COST_PCT
  // 出场策略：hold 持到窗口末；tp/sl/both 首次触发的收盘价出场。
  const exitPolicy = Object.prototype.hasOwnProperty.call(EXIT_POLICIES, options.exitPolicy)
    ? options.exitPolicy
    : 'hold'
  // 可执行入场价：批次在 15:10 生成，当天收盘买不进，实际最早是次日开盘。
  // 有 entryOpen 就用它，没有（老批次/次日停牌）退回 entryPrice 并在 executedShare 里体现。
  const entryOf = (member) =>
    Number.isFinite(member.entryOpen) && member.entryOpen > 0 ? member.entryOpen : member.entryPrice
  const entryKindOf = (member) =>
    Number.isFinite(member.entryOpen) && member.entryOpen > 0 ? 'open' : 'close'

  // One point -> window statistics. Shared by the fixed milestones and the
  // rolling "current" window so both use exactly the same maths.
  /** 同池等权收益（%）：poolNav 在建仓日记为 1。 */
  function poolReturnOf(point) {
    const nav = Number(point && point.poolNav)
    return Number.isFinite(nav) ? round((nav - 1) * 100, 2) : null
  }

  function poolExcessOf(point, c500) {
    const ret = poolReturnOf(point)
    return Number.isFinite(ret) && Number.isFinite(c500) ? round(ret - c500, 2) : null
  }

  /** 在 series（含当日）里找首个触发止盈/止损的收盘价；未触发则返回当日收盘。 */
  function exitPriceOf(series, targetD, code, entry, rule) {
    if (!rule || (!rule.up && !rule.down)) return null
    for (const point of series) {
      if (!point || point.d > targetD) break
      const close = point.closes?.[code]
      if (!Number.isFinite(close)) continue
      const pct = (close / entry - 1) * 100
      if (Number.isFinite(rule.up) && pct >= rule.up) return { price: close, day: point.d, exited: true }
      if (Number.isFinite(rule.down) && pct <= rule.down) return { price: close, day: point.d, exited: true }
    }
    return null
  }

  const statsOf = (point, extra = {}) => {
    if (!point) return null
    const policy = extra.policy || 'hold'
    const series = extra.series || null
    const rule = EXIT_POLICIES[policy] || EXIT_POLICIES.hold
    const returns = []
    const hits = []
    let executed = 0
    let exited = 0
    for (const member of members) {
      const entry = entryOf(member)
      if (!Number.isFinite(entry) || entry <= 0) continue
      const hit = series ? exitPriceOf(series, point.d, member.code, entry, rule) : null
      if (hit && hit.exited) exited += 1
      const close = hit ? hit.price : point.closes?.[member.code]
      if (!Number.isFinite(close)) continue
      const gross = (close / entry - 1) * 100
      returns.push(gross)
      if (entryKindOf(member) === 'open') executed += 1
      hits.push({ code: member.code, presetId: member.presetId, gross, presetName: member.presetName || '' })
    }
    if (!returns.length) return null
    const avgReturn = mean(returns)
    const net = round(avgReturn - costPct, 2)
    const c500 = baseReturn(bench.csi500?.at, point.c500)
    const c2000 = baseReturn(bench.cni2000?.at, point.c2000)
    const excess = Number.isFinite(c500) && Number.isFinite(net) ? round(net - c500, 2) : null
    const excess2000 = Number.isFinite(c2000) && Number.isFinite(net) ? round(net - c2000, 2) : null
    // 基准缺失的样本不能算「没跑赢」：那样会把数据缺口混进命中率，看起来
    // 像策略失效。这里把这类样本排除在分母之外，单独记一笔 missingBench。
    const benchReady = Number.isFinite(c500)
    const hit = benchReady
      ? hits.filter((item) => item.gross - costPct - c500 > NOISE_BAND)
      : []
    const judged = benchReady ? returns.length : 0
    return {
      samples: returns.length,
      missingBench: benchReady ? 0 : returns.length,
      judged,
      hit: hit.length,
      hitRate: judged ? Math.round((hit.length / judged) * 100) : null,
      avgReturn: round(avgReturn, 2),
      grossReturn: round(avgReturn, 2),
      executed,
      executedShare: round((executed / returns.length) * 100, 0),
      exited,
      exitedShare: round((exited / returns.length) * 100, 0),
      net,
      c500,
      c2000,
      excess,
      excess2000,
      poolReturn: poolReturnOf(point),
      poolExcess: poolExcessOf(point, c500),
    }
  }

  for (const window of WINDOWS) {
    const stats = statsOf(daily[window], { policy: exitPolicy, series: daily.slice(0, window + 1) })
    if (!stats) continue
    windows[window] = { window, ...stats }
  }

  const lastPoint = daily.length ? daily[daily.length - 1] : null
  const lastStats = statsOf(lastPoint, { policy: exitPolicy, series: daily })
  const current = lastStats ? { day: trackedDays(daily), d: lastPoint.d, ...lastStats } : null

  // A stock can satisfy several rules at once; each of them gets credit for it
  // (the batch itself still counts it once, so avgReturn is unaffected).
  const presetIdsOf = (member) =>
    Array.isArray(member.presetIds) && member.presetIds.length
      ? member.presetIds
      : [member.presetId || 'unknown']
  const presetNameOf = (member, id) => {
    const index = Array.isArray(member.presetIds) ? member.presetIds.indexOf(id) : -1
    if (index >= 0 && Array.isArray(member.presetNames) && member.presetNames[index]) {
      return member.presetNames[index]
    }
    return id === member.presetId ? member.presetName || id : id
  }

  const byPreset = {}
  for (const member of members) {
    for (const key of presetIdsOf(member)) {
      if (!byPreset[key]) byPreset[key] = { presetId: key, name: presetNameOf(member, key), members: 0 }
      byPreset[key].members += 1
    }
  }
  const primaryPoint = daily[primaryWindow]
  const benchPrimary = primaryPoint ? {
    c500: baseReturn(bench.csi500?.at, primaryPoint.c500),
    c2000: baseReturn(bench.cni2000?.at, primaryPoint.c2000),
  } : { c500: null, c2000: null }
  for (const key of Object.keys(byPreset)) {
    const entry = byPreset[key]
    const returns = []
    let hit = 0
    if (primaryPoint) {
      for (const member of members) {
        if (!presetIdsOf(member).includes(key)) continue
        const close = primaryPoint.closes?.[member.code]
        const entry = entryOf(member)
        if (!Number.isFinite(close) || !Number.isFinite(entry) || entry <= 0) continue
        const gross = (close / entry - 1) * 100
        returns.push(gross)
        if (Number.isFinite(benchPrimary.c500) && gross - costPct - benchPrimary.c500 > NOISE_BAND) hit += 1
      }
    }
    const benchReady = Number.isFinite(benchPrimary.c500)
    entry.samples = returns.length
    entry.missingBench = benchReady ? 0 : returns.length
    entry.judged = benchReady ? returns.length : 0
    entry.hit = hit
    entry.hitRate = entry.judged ? Math.round((hit / entry.judged) * 100) : null
    entry.avgReturn = returns.length ? round(mean(returns), 2) : null
  }

  let drawdown = 0
  let peak = 0
  for (const point of daily) {
    if (!Number.isFinite(point.nav)) continue
    if (point.nav > peak) peak = point.nav
    const drop = point.nav - peak
    if (drop < drawdown) drawdown = drop
  }

  const primary = windows[primaryWindow] || null
  const positives = WINDOWS.map((window) => windows[window]).filter((entry) => entry && Number.isFinite(entry.excess))
  const positiveShare = positives.length
    ? positives.filter((entry) => entry.excess > 0).length / positives.length
    : 0.5
  const w = SCORECARD_WEIGHTS
  const scale = SCORECARD.excessScale
  const score = primary
    ? Math.round(
        100 *
          (w.excess * clamp01(((primary.excess ?? 0) + scale) / (scale * 2)) +
            w.hitRate * clamp01((Number.isFinite(primary.hitRate) ? primary.hitRate : 0) / 100) +
            w.drawdown * (1 - Math.min(1, Math.abs(drawdown) / SCORECARD.drawdownNorm)) +
            w.consistency * positiveShare),
      )
    : null

  return {
    asOf: daily.length ? daily[daily.length - 1].d : null,
    days: trackedDays(daily),
    window: primaryWindow,
    windows,
    current,
    byPreset,
    drawdown: round(drawdown, 2),
    positiveShare: round(positiveShare, 2),
    costPct,
    executedShare: current ? current.executedShare : primary ? primary.executedShare : null,
    score,
    grade:
      score === null
        ? null
        : score >= SCORECARD.gradeCuts.A
          ? 'A'
          : score >= SCORECARD.gradeCuts.B
            ? 'B'
            : score >= SCORECARD.gradeCuts.C
              ? 'C'
              : 'D',
  }
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

export function createPickStore({ dir } = {}) {
  const root = dir || path.join(dataDir(), 'picks')
  const indexPath = path.join(root, 'index.json')

  async function ensure() {
    await mkdir(root, { recursive: true })
  }

  async function readJSON(file, fallback) {
    try {
      const text = await readFile(file, 'utf8')
      return JSON.parse(text)
    } catch {
      return fallback
    }
  }

  async function writeJSON(file, value) {
    await ensure()
    const temp = `${file}.${process.pid}.tmp`
    await writeFile(temp, JSON.stringify(value, null, 2), 'utf8')
    await rename(temp, file)
  }

  async function readIndex() {
    const value = await readJSON(indexPath, { version: INDEX_VERSION, items: [] })
    if (!value || !Array.isArray(value.items)) return { version: INDEX_VERSION, items: [] }
    return value
  }

  async function writeIndex(index) {
    await writeJSON(indexPath, { version: INDEX_VERSION, updatedAt: Date.now(), items: index.items })
  }

  function summaryOf(batch) {
    const card = batch.scorecard || {}
    return {
      id: batch.id,
      at: batch.at,
      tradeDate: batch.tradeDate,
      status: batch.status,
      memberCount: (batch.members || []).length,
      presetIds: batch.presetIds || [],
      presetNames: batch.presetNames || [],
      markets: batch.markets || [],
      days: card.days || 0,
      window: card.window || batch.evalWindow || 5,
      score: card.score ?? null,
      grade: card.grade ?? null,
      // 批次卡显示的是「D+n 至今」的滚动口径，必须和详情页一致；固定窗口
      // （T+5 等）单独给出，避免同一个「超额」在两个地方指不同东西。
      excess: card.current?.excess ?? null,
      excess2000: card.current?.excess2000 ?? null,
      hitRate: card.current?.hitRate ?? null,
      windowExcess: card.windows?.[card.window]?.excess ?? null,
      review: batch.review?.status || 'skipped',
      notes: batch.notes || '',
      updatedAt: batch.updatedAt || batch.at,
      closedReason: batch.closedReason || null,
      missingDays: missingDaysOf(batch),
    }
  }

  async function latest() {
    const index = await readIndex()
    const first = index.items.find((item) => item.status !== 'deleted')
    if (!first) return null
    return readBatch(first.id)
  }

  async function readBatch(id) {
    const safe = String(id || '').replace(/[^a-zA-Z0-9-]/g, '')
    if (!safe) return null
    const batch = await readJSON(path.join(root, `${safe}.json`), null)
    if (!batch) return null
    return batch
  }

  async function saveBatch(batch) {
    batch.updatedAt = Date.now()
    await writeJSON(path.join(root, `${batch.id}.json`), batch)
    const index = await readIndex()
    const summary = summaryOf(batch)
    const at = index.items.findIndex((item) => item.id === batch.id)
    if (at >= 0) index.items[at] = summary
    else index.items.unshift(summary)
    index.items.sort((a, b) => (b.at || 0) - (a.at || 0))
    index.items = index.items.slice(0, MAX_BATCH_FILES)
    await writeIndex(index)
    return summary
  }

  async function listBatches({ status = 'all', limit = 60 } = {}) {
    const index = await readIndex()
    const items = index.items.filter((item) => {
      if (item.status === 'deleted') return false
      if (status === 'all') return true
      if (status === 'tracking') return item.status === 'tracking'
      if (status === 'closed') return item.status !== 'tracking'
      return true
    })
    // The stored summary is a snapshot from the last write; `missingDays` has to
    // be current or the refresh button keeps showing yesterday's state.
    const picked = items.slice(0, limit)
    return Promise.all(
      picked.map(async (item) => {
        if (item.status !== 'tracking') return item
        const batch = await readBatch(item.id).catch(() => null)
        if (!batch) return item
        batch.scorecard = batch.scorecard || computeScorecard(batch)
        return summaryOf(batch)
      }),
    )
  }

  async function deleteBatch(id, { hard = false } = {}) {
    const batch = await readBatch(id)
    if (!batch) return { ok: false, error: '批次不存在' }
    const index = await readIndex()
    if (hard) {
      await unlink(path.join(root, `${batch.id}.json`)).catch(() => {})
      index.items = index.items.filter((item) => item.id !== batch.id)
    } else {
      index.items = index.items.map((item) =>
        item.id === batch.id ? { ...item, status: 'deleted', deletedAt: Date.now(), updatedAt: Date.now() } : item,
      )
    }
    await writeIndex(index)
    return { ok: true, id: batch.id, hard }
  }

  /**
   * Append every missing close between the last recorded point and `today`
   * (default: the last trading day whose close is available). Bars come from
   * `fetchBars`, one call per member plus one per benchmark. Dates are derived
   * from the bars themselves, so weekends/holidays can never be recorded.
   */
  async function track({
    fetchBars,
    today = completedTradingDate(),
    log = () => {},
    ids = null,
    closed = true,
  } = {}) {
    const wanted = Array.isArray(ids) && ids.length ? new Set(ids) : null
    const open = (await listBatches({ status: 'tracking', limit: MAX_BATCH_FILES })).filter(
      (item) => !wanted || wanted.has(item.id),
    )
    if (!open.length) {
      if (wanted) {
        const only = [...wanted][0]
        const batch = await readBatch(only)
        if (!batch) return { tracked: 0, batches: [{ id: only, skipped: 'missing' }] }
        if (batch.status !== 'tracking') return { tracked: 0, batches: [{ id: only, skipped: 'closed' }] }
      }
      return { tracked: 0, batches: [] }
    }
    const benchBars = new Map()
    for (const bench of BENCHMARKS) {
      const bars = await fetchBars(bench.secid, 90).catch(() => [])
      benchBars.set(bench.id, bars || [])
    }
    const results = []
    for (const summary of open) {
      const batch = await readBatch(summary.id)
      if (!batch) continue
      const daily = Array.isArray(batch.daily) ? batch.daily : []
      const lastDate = daily.length ? String(daily[daily.length - 1].d || '') : ''
      const barsByCode = new Map()
      const poolBars = new Map()
      const dates = new Set()
      if (Array.isArray(batch.poolCodes) && batch.poolCodes.length) {
        const memberCodes = new Set((batch.members || []).map((item) => item.code))
        for (const item of batch.poolCodes) {
          if (memberCodes.has(item.code)) continue
          const bars = (await fetchBars(item.secid, 90).catch(() => [])) || []
          const byDate = new Map()
          for (const bar of bars) {
            const key = String(bar.date || '')
            const close = Number(bar.close)
            if (key && Number.isFinite(close)) byDate.set(key, close)
          }
          if (byDate.size) poolBars.set(item.code, byDate)
        }
      }
      for (const member of batch.members || []) {
        const bars = (await fetchBars(member.secid, 90).catch(() => [])) || []
        const byDate = new Map()
        for (const bar of bars) {
          const key = String(bar.date || '')
          const close = Number(bar.close)
          if (!key || !Number.isFinite(close)) continue
          const open = Number(bar.open)
          byDate.set(key, { close, open: Number.isFinite(open) && open > 0 ? open : null })
          if (key > lastDate && key <= today) dates.add(key)
        }
        barsByCode.set(member.code, byDate)
      }

      // A batch created intraday carries the entry snapshot as its D+0 point.
      // Once the close is available that same point must be rewritten with the
      // closing prices, otherwise the entry day never gets settled at all.
      let settled = false
      let settledStale = 0
      const lastPoint = daily.length ? daily[daily.length - 1] : null
      if (closed && lastPoint && String(lastPoint.d) === today && lastPoint.settled !== true) {
        const closes = {}
        const perMember = []
        let stale = 0
        for (const member of batch.members || []) {
          const close = barsByCode.get(member.code)?.get(today)?.close
          if (Number.isFinite(close)) {
            closes[member.code] = close
            if (Number.isFinite(member.entryPrice) && member.entryPrice > 0) {
              perMember.push((close / member.entryPrice - 1) * 100)
            }
          } else {
            stale += 1
          }
        }
        if (Object.keys(closes).length) {
          const gross = mean(perMember)
          lastPoint.nav = gross === null ? null : round(gross - COST_PCT, 2)
          lastPoint.poolNav = poolNavOn(poolBars, batch.poolCodes, today)
          lastPoint.c500 = lastClose(benchBars.get('csi500') || [], today)
          lastPoint.c2000 = lastClose(benchBars.get('cni2000') || [], today)
          lastPoint.closes = closes
          lastPoint.stale = stale
          lastPoint.settled = true
          settled = true
          settledStale = stale
        }
      }

      if (!dates.size && !settled) {
        // An entry-day point that still owes its close is not "already
        // tracked": the bars for today simply are not published yet.
        const owesClose = lastPoint && String(lastPoint.d) === today && lastPoint.settled === false
        const done = !owesClose && daily.some((point) => String(point.d) === today)
        results.push({ id: batch.id, skipped: done ? 'already-tracked' : 'no-new-bar' })
        continue
      }
      let appended = 0
      let staleTotal = 0
      const orderedDates = [...dates].sort()
      const firstDay = orderedDates[0] || ''
      for (const day of orderedDates) {
        const closes = {}
        const perMember = []
        let stale = 0
        for (const member of batch.members || []) {
          const close = barsByCode.get(member.code)?.get(day)?.close
          if (Number.isFinite(close)) {
            closes[member.code] = close
            if (Number.isFinite(member.entryPrice) && member.entryPrice > 0) {
              perMember.push((close / member.entryPrice - 1) * 100)
            }
          } else {
            stale += 1
          }
        }
        staleTotal += stale
        if (!Object.keys(closes).length) continue
        const gross = mean(perMember)
        daily.push({
          d: day,
          nav: gross === null ? null : round(gross - COST_PCT, 2),
          poolNav: poolNavOn(poolBars, batch.poolCodes, day),
          c500: lastClose(benchBars.get('csi500') || [], day),
          c2000: lastClose(benchBars.get('cni2000') || [], day),
          closes,
          stale,
          settled: closed,
        })
        appended += 1
        // 首个新交易日的开盘价才是「可执行的入场价」——15:10 生成的批次当天收盘买不到
        if (day === firstDay) {
          for (const member of batch.members || []) {
            const bar = barsByCode.get(member.code)?.get(day)
            if (!bar || !Number.isFinite(bar.open) || bar.open <= 0) continue
            if (Number.isFinite(member.entryOpen) && member.entryOpen > 0) continue
            member.entryOpen = round(bar.open, 3)
            member.entryOpenAt = day
          }
          batch.entryOpenAt = day
        }
      }
      if (!appended && !settled) {
        const done = daily.some((point) => String(point.d) === today)
        results.push({ id: batch.id, skipped: done ? 'already-tracked' : 'no-new-bar' })
        continue
      }
      batch.daily = daily
      batch.bench = batch.bench || {}
      for (const bench of BENCHMARKS) {
        const bars = benchBars.get(bench.id) || []
        const last = bars.length ? bars[bars.length - 1] : null
        if (!batch.bench[bench.id]) batch.bench[bench.id] = { name: bench.name, secid: bench.secid, at: null }
        if (last && batch.bench[bench.id].at == null) batch.bench[bench.id].at = last.close
      }
      batch.scorecard = computeScorecard(batch)
      const elapsed = trackedDays(batch.daily)
      if (elapsed >= TRACK_DAYS) {
        batch.status = 'closed'
        batch.closedReason = 'tracked'
      }
      await saveBatch(batch)
      log(`批次 ${batch.id} 补记 ${appended} 天${settled ? '、结算当日收盘' : ''}，累计 ${elapsed} 天`)
      results.push({
        id: batch.id,
        days: elapsed,
        appended,
        settled,
        stale: staleTotal + settledStale,
        status: batch.status,
        score: batch.scorecard?.score ?? null,
      })
    }
    return { tracked: results.filter((item) => !item.skipped).length, batches: results }
  }

  /** Recompute stored scorecards (after a bug fix or a manual price fix). */
  async function recalc(id) {
    const batch = await readBatch(id)
    if (!batch) return { ok: false, error: '批次不存在' }
    batch.scorecard = computeScorecard(batch)
    await saveBatch(batch)
    return { ok: true, scorecard: batch.scorecard }
  }

  /**
   * 单序列的显著性：按「批」为样本单位（每批一个 T+N 超额）。
   * 注意：相邻批次持仓重叠，独立同分布假设并不成立，t 值会偏乐观；
   * 所以 n 小或重叠严重时只报「样本不足」，不给结论。
   */
  function significance(series) {
    const values = (series || []).filter((value) => Number.isFinite(value))
    const n = values.length
    if (!n) return { n: 0, mean: null, std: null, t: null, ciLow: null, ciHigh: null, verdict: 'insufficient' }
    const avg = mean(values)
    if (n < 2) return { n, mean: round(avg, 2), std: null, t: null, ciLow: null, ciHigh: null, verdict: 'insufficient' }
    const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (n - 1)
    const std = Math.sqrt(variance)
    const se = std / Math.sqrt(n)
    const t = se > 0 ? avg / se : null
    const verdict = n < 8 ? 'insufficient' : Math.abs(t ?? 0) >= 2 ? 'significant' : 'flat'
    return {
      n,
      mean: round(avg, 2),
      std: round(std, 2),
      t: Number.isFinite(t) ? round(t, 2) : null,
      ciLow: Number.isFinite(t) ? round(avg - 1.96 * se, 2) : null,
      ciHigh: Number.isFinite(t) ? round(avg + 1.96 * se, 2) : null,
      verdict,
    }
  }

  /** Aggregated rule performance, grouped by preset id. */
  async function perf({ limit = 120 } = {}) {
    const items = await listBatches({ status: 'all', limit })
    const batches = []
    for (const item of items) {
      const batch = await readBatch(item.id)
      if (!batch) continue
      // 读到没有评分卡的批次（老数据/外部写入）时补算一次，保证统计口径一致。
      if (!batch.scorecard) batch.scorecard = computeScorecard(batch, { costPct: COST_PCT })
      batches.push(batch)
    }
    const groups = new Map()
    for (const batch of batches) {
      const card = batch.scorecard
      if (!card || !card.window) continue
      for (const member of batch.members || []) {
        const key = member.presetId || 'unknown'
        if (!groups.has(key)) {
          groups.set(key, { presetId: key, name: member.presetName || key, batches: 0, samples: 0, excess: [], hit: 0, judged: 0 })
        }
      }
      for (const [presetId, entry] of Object.entries(card.byPreset || {})) {
        const group = groups.get(presetId)
        if (!group) continue
        group.batches += 1
        group.samples += entry.members || 0
        // Per-rule hit rate: using the batch window here credited every rule
        // with the whole batch's hit rate.
        group.judged += Number(entry.judged) || 0
        group.hit += Number(entry.hit) || 0
      }
      for (const [presetId, group] of groups) {
        const presetCard = card.byPreset?.[presetId]
        if (presetCard && Number.isFinite(presetCard.avgReturn)) {
          const bench = card.windows?.[card.window]?.c500
          if (Number.isFinite(bench)) group.excess.push(round(presetCard.avgReturn - COST_PCT - bench, 2))
        }
      }
    }
    const presets = [...groups.values()]
      .map((group) => ({
        presetId: group.presetId,
        name: group.name,
        batches: group.batches,
        samples: group.samples,
        hitRate: group.judged ? Math.round((group.hit / group.judged) * 100) : null,
        avgExcess: group.excess.length ? round(mean(group.excess), 2) : null,
        bestExcess: group.excess.length ? Math.max(...group.excess) : null,
        worstExcess: group.excess.length ? Math.min(...group.excess) : null,
        significance: significance(group.excess),
      }))
      .sort((a, b) => (b.avgExcess ?? -99) - (a.avgExcess ?? -99))
    // P2 出场策略：同一批数据按四种出场规则重算，回答「该不该止盈/止损」。
    const exitPolicies = Object.keys(EXIT_POLICIES).map((policy) => {
      const excesses = []
      let hit = 0
      let judged = 0
      for (const batch of batches) {
        if (!batch.scorecard?.window) continue
        const rec = computeScorecard(batch, { exitPolicy: policy, costPct: COST_PCT })
        const win = rec.windows?.[rec.window]
        if (!win) continue
        if (Number.isFinite(win.excess)) excesses.push(win.excess)
        hit += Number(win.hit) || 0
        judged += Number(win.judged) || 0
      }
      const avg = excesses.length ? round(mean(excesses), 2) : null
      return {
        id: policy,
        batches: excesses.length,
        samples: judged,
        hitRate: judged ? Math.round((hit / judged) * 100) : null,
        avgExcess: avg,
        bestExcess: excesses.length ? Math.max(...excesses) : null,
        worstExcess: excesses.length ? Math.min(...excesses) : null,
      }
    })

    // P2 参数敏感性：只取前 N 只时成绩怎么变（事后切片，不是重新筛选）。
    const sensitivity = [3, 5, 8, 12]
      .map((topN) => {
        const excesses = []
        let judged = 0
        let hit = 0
        for (const batch of batches) {
          if (!batch.scorecard?.window) continue
          const members = Array.isArray(batch.members) ? batch.members : []
          if (members.length < topN) continue
          const rec = computeScorecard({ ...batch, members: members.slice(0, topN) }, { costPct: COST_PCT })
          const win = rec.windows?.[rec.window]
          if (!win) continue
          if (Number.isFinite(win.excess)) excesses.push(win.excess)
          hit += Number(win.hit) || 0
          judged += Number(win.judged) || 0
        }
        return {
          topN,
          batches: excesses.length,
          hitRate: judged ? Math.round((hit / judged) * 100) : null,
          avgExcess: excesses.length ? round(mean(excesses), 2) : null,
        }
      })
      .filter((row) => row.batches > 0)

    // P1 补做：因子 IC —— 同一批内因子值与实现收益的 Spearman 秩相关，跨批聚合。
    const factorKeys = ['trend', 'volume', 'capital', 'amp']
    const icByFactor = new Map()
    for (const batch of batches) {
      const members = Array.isArray(batch.members) ? batch.members : []
      const point = batch.daily?.[batch.daily.length - 1]
      if (!point || members.length < 4) continue
      const returns = new Map()
      for (const member of members) {
        const close = point.closes?.[member.code]
        const entry = Number.isFinite(member.entryOpen) && member.entryOpen > 0 ? member.entryOpen : member.entryPrice
        if (!Number.isFinite(close) || !Number.isFinite(entry) || entry <= 0) continue
        returns.set(member.code, (close / entry - 1) * 100)
      }
      if (returns.size < 4) continue
      for (const key of factorKeys) {
        const pairs = []
        for (const member of members) {
          const value = Number(member.factors?.[key])
          const ret = returns.get(member.code)
          if (Number.isFinite(value) && Number.isFinite(ret)) pairs.push({ value, ret })
        }
        if (pairs.length < 4) continue
        const rankOf = (list, pick) => {
          const sorted = [...list].sort((a, b) => pick(a) - pick(b))
          const rank = new Map()
          sorted.forEach((item, index) => rank.set(item, index + 1))
          return rank
        }
        const valueRank = rankOf(pairs, (item) => item.value)
        const retRank = rankOf(pairs, (item) => item.ret)
        const n = pairs.length
        let d2 = 0
        for (const pair of pairs) {
          const diff = valueRank.get(pair) - retRank.get(pair)
          d2 += diff * diff
        }
        const ic = 1 - (6 * d2) / (n * (n * n - 1))
        if (!Number.isFinite(ic)) continue
        if (!icByFactor.has(key)) icByFactor.set(key, [])
        icByFactor.get(key).push(ic)
      }
    }
    const factorIc = factorKeys
      .map((key) => {
        const list = icByFactor.get(key) || []
        if (!list.length) return null
        const avg = mean(list)
        const sd = list.length > 1 ? Math.sqrt(mean(list.map((value) => (value - avg) ** 2))) : null
        const t = sd && sd > 0 ? avg / (sd / Math.sqrt(list.length)) : null
        return {
          factor: key,
          batches: list.length,
          ic: round(avg, 3),
          t: round(t, 2),
          significant: Number.isFinite(t) && Math.abs(t) >= 2,
        }
      })
      .filter(Boolean)

    // P2 分档校准：评级是"预期"（A 应该更赚），这里用历史批次检验预期是否成立。
    const grades = ['A', 'B', 'C', 'D']
    const calibration = grades
      .map((grade) => {
        const rows = batches.filter((batch) => {
          const card = batch.scorecard
          return card && card.grade === grade && card.window && card.windows?.[card.window]
        })
        const excess = rows
          .map((batch) => batch.scorecard.windows[batch.scorecard.window].excess)
          .filter((value) => Number.isFinite(value))
        let hit = 0
        let judged = 0
        for (const batch of rows) {
          const win = batch.scorecard.windows[batch.scorecard.window]
          hit += Number(win.hit) || 0
          judged += Number(win.judged) || 0
        }
        return {
          grade,
          batches: rows.length,
          hitRate: judged ? Math.round((hit / judged) * 100) : null,
          avgExcess: excess.length ? round(mean(excess), 2) : null,
          enough: excess.length >= 3,
        }
      })
      .filter((row) => row.batches > 0)

    // P2 漂移：最新两期都带池分布时算 PSI，判断本期的分数是否还和过去可比。
    const withPool = batches
      .filter((batch) => batch.poolDistribution && batch.at)
      .sort((a, b) => a.at - b.at)
    const drift =
      withPool.length >= 2
        ? {
            ...driftBetween(withPool[withPool.length - 2].poolDistribution, withPool[withPool.length - 1].poolDistribution),
            from: withPool[withPool.length - 2].id,
            to: withPool[withPool.length - 1].id,
          }
        : null

    // P2 规则版本对比：同一条规则改过阈值后，旧批次不应与新版本混着看。
    // 每批只取「该版本下那条规则的成员」重新算一次评分卡，得到该版本的
    // 命中率与超额，按 规则+版本 聚合。
    const idsOf = (member) =>
      Array.isArray(member.presetIds) && member.presetIds.length
        ? member.presetIds
        : [member.presetId || 'unknown']
    const versionGroups = new Map()
    for (const batch of batches) {
      const versions = batch.ruleVersions
      if (!versions || typeof versions !== 'object') continue
      const seen = new Set()
      for (const member of batch.members || []) {
        for (const presetId of idsOf(member)) {
          const version = Number(versions[presetId])
          if (!Number.isFinite(version)) continue
          const groupKey = `${presetId}@${version}`
          if (seen.has(groupKey)) continue
          seen.add(groupKey)
          const scoped = (batch.members || []).filter((item) => idsOf(item).includes(presetId))
          if (!scoped.length) continue
          const mini = computeScorecard(
            { ...batch, members: scoped },
            { exitPolicy: batch.exitPolicy || 'hold' },
          )
          const current = mini.current
          if (!current) continue
          if (!versionGroups.has(groupKey)) {
            versionGroups.set(groupKey, {
              presetId,
              version,
              name: member.presetName || presetId,
              batches: 0,
              samples: 0,
              judged: 0,
              hit: 0,
              excess: [],
            })
          }
          const bucket = versionGroups.get(groupKey)
          bucket.batches += 1
          bucket.samples += Number(current.samples) || 0
          bucket.judged += Number(current.judged) || 0
          bucket.hit += Number(current.hit) || 0
          if (Number.isFinite(current.excess)) bucket.excess.push(current.excess)
        }
      }
    }
    const ruleVersions = [...versionGroups.values()]
      .map((bucket) => ({
        presetId: bucket.presetId,
        version: bucket.version,
        name: bucket.name,
        batches: bucket.batches,
        samples: bucket.samples,
        judged: bucket.judged,
        hitRate: bucket.judged ? Math.round((bucket.hit / bucket.judged) * 100) : null,
        avgExcess: bucket.excess.length ? round(mean(bucket.excess), 2) : null,
      }))
      .sort((a, b) => (a.name === b.name ? b.version - a.version : a.name < b.name ? -1 : 1))

    return {
      presets,
      calibration,
      drift,
      exitPolicies,
      sensitivity,
      factorIc,
      ruleVersions,
      batches: batches
        .filter((batch) => batch.scorecard?.window)
        .map((batch) => ({
          id: batch.id,
          at: batch.at,
          tradeDate: batch.tradeDate,
          days: batch.scorecard.days,
          score: batch.scorecard.score,
          grade: batch.scorecard.grade,
          excess: batch.scorecard.windows?.[batch.scorecard.window]?.excess ?? null,
        }))
        .sort((a, b) => (a.at || 0) - (b.at || 0)),
    }
  }

  async function prune() {
    try {
      const names = (await readdir(root)).filter((name) => name.endsWith('.json') && name !== 'index.json')
      if (names.length <= MAX_BATCH_FILES) return
      const stats = []
      for (const name of names) {
        const batch = await readJSON(path.join(root, name), null)
        stats.push({ name, at: batch?.at || 0 })
      }
      stats.sort((a, b) => b.at - a.at)
      for (const entry of stats.slice(MAX_BATCH_FILES)) {
        await unlink(path.join(root, entry.name)).catch(() => {})
      }
    } catch {
      // Retention is best effort.
    }
  }

  return {
    root,
    indexPath,
    latest,
    readBatch,
    saveBatch,
    listBatches,
    deleteBatch,
    track,
    recalc,
    perf,
    prune,
    computeScorecard,
    summaryOf,
  }
}

function lastClose(bars, today) {
  let value = null
  for (const bar of bars) {
    if (String(bar.date) <= today) value = bar.close
    else break
  }
  return value
}
