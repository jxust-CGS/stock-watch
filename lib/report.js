/**
 * Report review: judge one task run after the fact.
 *
 * Two dimensions are scored per run:
 *  - direction ("猜涨跌"): the action implies up / down / flat; the realised
 *    absolute return must agree within the ±0.3% noise band.
 *  - stock ("个股"): the action must beat the market benchmark over the same
 *    window (the same rule the history page uses).
 *
 * Market calls come from the run summary/title ("偏强", "弱势" …) and are
 * scored against the SSE Composite (A-share) or HSTECH (Hong Kong).
 */

import { NOISE_BAND, judgeAction, localDate } from './review.js'

const ACTION_DIRECTION = { add: 'up', hold: 'up', watch: 'flat', flat: 'flat', trim: 'down', avoid: 'down' }
const ACTION_LABEL = { add: '加仓', hold: '持有', watch: '观望', flat: '平盘', trim: '减仓', avoid: '回避' }
const RUNNING = ['add', 'hold', 'watch', 'flat', 'trim', 'avoid']
const UP_WORDS = ['偏强', '强势', '看多', '上涨', '反弹', '走强', '回暖']
const DOWN_WORDS = ['偏弱', '弱势', '看空', '下跌', '回落', '走弱', '跳水']
const INDEX_SECID = { astock: '1.000001', hk: '124.HSTECH', us: '100.IXIC' }

function round(value, digits = 2) {
  if (!Number.isFinite(value)) return null
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function num(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export function inferSecid(code, kind) {
  const text = String(code || '')
  if (kind === 'us' || /^[A-Za-z]{1,5}([._][A-Za-z])?$/.test(text)) return `105.${text.toUpperCase().replace('.', '_')}`
  if (kind === 'hk' || /^0\d{4}$/.test(text)) return `116.${text}`
  if (/^(5|6|9|1)\d{5}$/.test(text)) return `1.${text}`
  return `0.${text}`
}

function secidOf(code, kind, state) {
  const hit = (state?.stocks || []).find((stock) => stock.code === code)
  return hit?.secid || inferSecid(code, kind)
}

function actionOf(line) {
  if (/回避|清仓|卖出|看空/.test(line)) return 'avoid'
  if (/减仓|减持|止盈|止损/.test(line)) return 'trim'
  if (/加仓|买入|增持|看多/.test(line)) return 'add'
  if (/观望|等待|观察/.test(line)) return 'watch'
  if (/持有/.test(line)) return 'hold'
  return null
}

/** Parse `output` lines such as `⚪ 贵州茅台 600519 1410.27 +0.57% · 持有`. */
export function parseDecisions(text) {
  const seen = new Set()
  const decisions = []
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const codeMatch = line.match(/(?<!\d)(\d{5,6})(?!\d)/) || line.match(/(?<![A-Za-z0-9._])([A-Z]{2,5}(?:[._][A-Z])?)(?![A-Za-z0-9])/)
    if (!codeMatch) continue
    const code = codeMatch[1]
    const action = actionOf(line)
    if (!action || seen.has(code)) continue
    seen.add(code)
    const before = line.slice(0, codeMatch.index)
    const nameMatch = before.match(/([^\s\d·—|]{1,14})\s*$/)
    const after = line.slice((codeMatch.index || 0) + code.length)
    const priceMatch = after.match(/\s(\d+\.\d{2,3})(?!\s*%)(?!\d)/)
    const pctMatch = after.match(/([-+]?\d+\.\d{1,2})\s*%/)
    decisions.push({
      code,
      name: nameMatch ? nameMatch[1].replace(/[⚪🟢🔴🟡⛔⭐]/g, '') : code,
      action,
      price: priceMatch ? Number(priceMatch[1]) : null,
      pct: pctMatch ? Number(pctMatch[1]) : null,
    })
  }
  return decisions
}

function marketCall(run, state) {
  const text = `${run.title || ''} ${run.summary || ''}`
  const up = UP_WORDS.some((word) => text.includes(word))
  const down = DOWN_WORDS.some((word) => text.includes(word))
  if (up && !down) return 'up'
  if (down && !up) return 'down'
  const regime = String(state?.market?.regime || '')
  if (/bull|strong/i.test(regime)) return 'up'
  if (/bear|weak/i.test(regime)) return 'down'
  return null
}

function indexOnOrAfter(bars, date) {
  for (let index = 0; index < bars.length; index += 1) {
    if (String(bars[index].date) >= date) return index
  }
  return -1
}

async function barsFor(sources, cache, secid) {
  if (cache.has(secid)) return cache.get(secid)
  const result = await sources.klineSecid(secid, 60).catch(() => ({ bars: [] }))
  const bars = Array.isArray(result?.bars) ? result.bars : []
  cache.set(secid, bars)
  return bars
}

function judgeWindow(bars, entryDate, entryPrice, benchBars, benchPrice, action, window) {
  const start = indexOnOrAfter(bars, entryDate)
  const benchStart = indexOnOrAfter(benchBars, entryDate)
  const close = start >= 0 ? bars[start + window]?.close : null
  if (!close || !entryPrice) return null
  const stockReturn = (close / entryPrice - 1) * 100
  const benchClose = benchStart >= 0 ? benchBars[benchStart + window]?.close : null
  const benchReturn = benchClose && benchPrice ? (benchClose / benchPrice - 1) * 100 : null
  const excess = benchReturn === null ? null : stockReturn - benchReturn
  const direction = ACTION_DIRECTION[action] || 'flat'
  return {
    stockReturn: round(stockReturn),
    benchReturn: round(benchReturn),
    excess: round(excess),
    direction,
    directionHit:
      direction === 'up'
        ? stockReturn > NOISE_BAND
        : direction === 'down'
          ? stockReturn < -NOISE_BAND
          : Math.abs(stockReturn) <= NOISE_BAND,
    stockHit: excess === null ? null : judgeAction(action, excess),
  }
}

function priceAt(bars, entryDate, fallback) {
  if (fallback) return fallback
  const start = indexOnOrAfter(bars, entryDate)
  if (start > 0) return bars[start - 1]?.close || bars[start]?.close || null
  if (start === 0) return bars[0]?.close || null
  return bars[bars.length - 1]?.close || null
}

function rateOf(bucket) {
  return bucket.judged ? Math.round((bucket.hit / bucket.judged) * 100) : 0
}

const GRADE_LABEL = { A: '优秀', B: '良好', C: '及格', D: '待改进', pending: '待判定' }

function gradeOf(score) {
  if (score === null || score === undefined) return 'pending'
  if (score >= 85) return 'A'
  if (score >= 70) return 'B'
  if (score >= 55) return 'C'
  return 'D'
}

/** Per-decision score: 45 for direction, 45 for beating the benchmark, ±10 for excess. */
export function scoreDecision(row) {
  const window = row.windows?.[1]
  if (!window) return null
  const base = window.directionHit ? 45 : 0
  const relative = window.stockHit === true ? 45 : 0
  const bonus = window.excess === null || window.excess === undefined ? 0 : Math.max(-1, Math.min(1, Number(window.excess) / 3)) * 10
  return Math.round(Math.max(0, Math.min(100, base + relative + bonus)))
}

/**
 * Score one analysed run. Direction and relative strength weigh the same, and
 * the market call contributes 15% so a lucky stock pick cannot hide a wrong
 * market read.
 */
export function auditFor(rows, market = {}) {
  const judged = rows.filter((row) => row.score !== null && row.score !== undefined)
  const dirJudged = judged.filter((row) => row.windows?.[1])
  const dirHit = dirJudged.filter((row) => row.windows[1].directionHit).length
  const stockJudged = judged.filter((row) => row.windows?.[1]?.stockHit !== null && row.windows?.[1]?.stockHit !== undefined)
  const stockHit = stockJudged.filter((row) => row.windows[1].stockHit).length
  const totalExcess = stockJudged.reduce((sum, row) => sum + (Number(row.windows[1].excess) || 0), 0)
  const avg = judged.length ? judged.reduce((sum, row) => sum + row.score, 0) / judged.length : null
  const marketScore = market.hit === true ? 100 : market.hit === false ? 0 : null
  const score = avg === null ? null : Math.round(marketScore === null ? avg : avg * 0.85 + marketScore * 0.15)
  const grade = gradeOf(score)
  return {
    score,
    grade,
    gradeLabel: GRADE_LABEL[grade],
    coverage: { judged: judged.length, total: rows.length },
    direction: { judged: dirJudged.length, hit: dirHit, rate: rateOf({ judged: dirJudged.length, hit: dirHit }) },
    stock: {
      judged: stockJudged.length,
      hit: stockHit,
      rate: rateOf({ judged: stockJudged.length, hit: stockHit }),
      avgExcess: stockJudged.length ? round(totalExcess / stockJudged.length) : null,
    },
    market: { call: market.call || null, hit: market.hit ?? null, return1: market.return1 ?? null },
  }
}

/** Rule / prompt optimisation hints derived from the numbers, not the model. */
export function suggestionsFor(analyses) {
  const rows = analyses.flatMap((analysis) => analysis.decisions || [])
  const judged = rows.filter((row) => row.windows?.[1])
  const directionHit = judged.filter((row) => row.windows[1].directionHit).length
  const stockHit = judged.filter((row) => row.windows[1].stockHit).length
  const directionRate = judged.length ? Math.round((directionHit / judged.length) * 100) : 0
  const stockRate = judged.length ? Math.round((stockHit / judged.length) * 100) : 0
  const out = []

  if (judged.length === 0) {
    out.push({
      level: 'data',
      title: '还没有可判定的记录',
      detail: '等 T+1 收盘后再看，或先运行一次「盯盘助手」，报告里需要包含个股代码、动作与触发价。',
    })
    return out
  }
  if (directionRate < 50) {
    out.push({
      level: 'rule',
      title: '方向判断偏弱',
      detail: `猜涨跌命中率 ${directionRate}%。建议在规则模板里把加仓条件收紧为「指数在 MA20 上方 + 涨跌家数比 > 1」，并把减仓条件改为跌破 20 日低点或放量长阴。`,
    })
  }
  if (stockRate < 50) {
    out.push({
      level: 'prompt',
      title: '个股结论跑不赢基准',
      detail: `个股维度命中率 ${stockRate}%。建议提示词要求模型先给出基准（上证 / 恒科）的相对强弱，再给个股结论，并强制写出反面证据与失效价。`,
    })
  }
  const addRows = judged.filter((row) => row.action === 'add' || row.action === 'hold')
  const addHit = addRows.filter((row) => row.windows[1].stockHit).length
  if (addRows.length >= 3 && addHit / addRows.length < 0.5) {
    out.push({
      level: 'rule',
      title: '加仓 / 持有信号胜率不足',
      detail: `加仓与持有共 ${addRows.length} 次，仅 ${addHit} 次跑赢基准。建议增加成交量与板块同步确认，或在规则模板中把加仓阈值从 ±1.5pp 调到 ±2.5pp。`,
    })
  }
  const trimRows = judged.filter((row) => row.action === 'trim' || row.action === 'avoid')
  const trimHit = trimRows.filter((row) => row.windows[1].stockHit).length
  if (trimRows.length >= 3 && trimHit / trimRows.length < 0.5) {
    out.push({
      level: 'rule',
      title: '减仓 / 回避偏早',
      detail: `减仓与回避共 ${trimRows.length} 次，仅 ${trimHit} 次跑赢基准。建议改为分批减仓，并给 2% 的止损缓冲区，避免被日内波动洗出。`,
    })
  }
  const missingPrice = rows.filter((row) => !row.price).length
  if (missingPrice > 0) {
    out.push({
      level: 'data',
      title: '报告缺少触发价',
      detail: `${missingPrice} 条记录没有价格，复盘只能用收盘价近似。建议让报告固定输出「代码 名称 触发价 动作」。`,
    })
  }
  if (analyses.every((analysis) => !analysis.marketCall)) {
    out.push({
      level: 'prompt',
      title: '缺少明确的大盘方向结论',
      detail: '没有一份报告写出「偏强 / 偏弱」。建议在提示词中要求第一行固定输出方向结论，便于统计猜涨跌准确率。',
    })
  }
  return out
}

/**
 * @param {object} run  stored task run with `output`
 * @param {object} deps `{ state, sources, windows }`
 */
export async function analyzeRun(run, { state, sources, windows = [1, 3, 5], cache = new Map() } = {}) {
  const entryDate = localDate(new Date(run.at || Date.now()))
  const decisions = Array.isArray(run.decisions) && run.decisions.length ? run.decisions : parseDecisions(run.output)
  const benchKind = decisions.length && decisions.every((item) => item.kind === 'us')
    ? 'us'
    : decisions.length && decisions.every((item) => item.kind === 'hk')
      ? 'hk'
      : 'astock'
  const benchBars = await barsFor(sources, cache, INDEX_SECID[benchKind])
  const benchPrice = priceAt(benchBars, entryDate, null)

  const rows = []
  for (const decision of decisions) {
    const secid = secidOf(decision.code, decision.kind, state)
    const bars = await barsFor(sources, cache, secid)
    const price = priceAt(bars, entryDate, decision.price)
    const windowsOut = {}
    for (const window of windows) {
      windowsOut[window] = judgeWindow(bars, entryDate, price, benchBars, benchPrice, decision.action, window)
    }
    const row = {
      code: decision.code,
      name: decision.name,
      action: decision.action,
      actionLabel: ACTION_LABEL[decision.action] || decision.action,
      direction: ACTION_DIRECTION[decision.action] || 'flat',
      price: round(price),
      pct: decision.pct ?? null,
      windows: windowsOut,
    }
    row.score = scoreDecision(row)
    rows.push(row)
  }

  const call = marketCall(run, state)
  const marketWindow = judgeWindow(
    benchBars,
    entryDate,
    benchPrice,
    benchBars,
    benchPrice,
    call === 'up' ? 'add' : call === 'down' ? 'avoid' : 'watch',
    1,
  )
  const marketHit = call && marketWindow ? (call === 'up' ? marketWindow.stockReturn > NOISE_BAND : marketWindow.stockReturn < -NOISE_BAND) : null
  const audit = auditFor(rows, { call, hit: marketHit, return1: marketWindow?.stockReturn ?? null })

  return {
    runId: run.id,
    taskId: run.taskId,
    taskName: run.taskName,
    at: run.at,
    title: run.title,
    summary: run.summary,
    trigger: run.trigger,
    status: run.status,
    entryDate,
    decisions: rows,
    marketCall: call,
    market: marketWindow
      ? { return1: marketWindow.stockReturn, hit: marketHit }
      : null,
    judged: rows.filter((row) => row.windows?.[1]).length,
    score: audit.score,
    grade: audit.grade,
    gradeLabel: audit.gradeLabel,
    audit,
    suggestions: suggestionsFor([{ decisions: rows, marketCall: call }]),
  }
}

/**
 * Aggregate several analysed runs. Runs without judgement are still counted
 * so the page can explain "waiting for T+1".
 */
export function summarizeReports(analyses) {
  const rows = analyses.flatMap((analysis) => (analysis.decisions || []).map((row) => ({ ...row, analysis })))
  const judged = rows.filter((row) => row.windows?.[1])
  const dirHit = judged.filter((row) => row.windows[1].directionHit).length
  const stockHit = judged.filter((row) => row.windows[1].stockHit).length
  const source = judged.map((row) => ({
    action: row.action,
    directionHit: row.windows[1].directionHit,
    stockHit: row.windows[1].stockHit,
    excess: row.windows[1].excess,
    stockReturn: row.windows[1].stockReturn,
  }))
  const dir = { judged: judged.length, hit: dirHit, sum: 0 }
  const stock = { judged: judged.length, hit: stockHit, sum: 0 }
  for (const item of judged) stock.sum += Number(item.windows[1].excess) || 0
  const actions = {}
  for (const item of source) {
    const bucket = actions[item.action] || { action: item.action, label: ACTION_LABEL[item.action] || item.action, judged: 0, dirHit: 0, stockHit: 0, sum: 0 }
    bucket.judged += 1
    if (item.directionHit) bucket.dirHit += 1
    if (item.stockHit) bucket.stockHit += 1
    bucket.sum += Number(item.excess) || 0
    actions[item.action] = bucket
  }
  const byAction = Object.values(actions).map((bucket) => ({
    action: bucket.action,
    label: bucket.label,
    judged: bucket.judged,
    directionRate: bucket.judged ? Math.round((bucket.dirHit / bucket.judged) * 100) : 0,
    stockRate: bucket.judged ? Math.round((bucket.stockHit / bucket.judged) * 100) : 0,
    avgExcess: bucket.judged ? round(bucket.sum / bucket.judged) : null,
  }))

  const byTask = {}
  for (const row of judged) {
    const key = row.analysis.taskId || row.analysis.taskName || 'task'
    const bucket = byTask[key] || { taskId: key, taskName: row.analysis.taskName, judged: 0, dirHit: 0, stockHit: 0 }
    bucket.judged += 1
    if (row.windows[1].directionHit) bucket.dirHit += 1
    if (row.windows[1].stockHit) bucket.stockHit += 1
    byTask[key] = bucket
  }

  const market = analyses.filter((analysis) => analysis.marketCall && analysis.market && analysis.market.hit !== null)
  const marketHit = market.filter((analysis) => analysis.market.hit).length
  const scores = analyses.map((analysis) => analysis.audit?.score).filter((value) => typeof value === 'number')
  const avgScore = scores.length ? Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length) : null
  const grade = gradeOf(avgScore)

  return {
    runs: analyses.length,
    decisions: rows.length,
    judged: judged.length,
    pending: rows.length - judged.length,
    score: avgScore,
    grade,
    gradeLabel: GRADE_LABEL[grade],
    scoredRuns: scores.length,
    direction: { judged: dir.judged, hit: dir.hit, rate: rateOf(dir) },
    stock: {
      judged: stock.judged,
      hit: stock.hit,
      rate: rateOf(stock),
      avgExcess: stock.judged ? round(stock.sum / stock.judged) : null,
    },
    market: { judged: market.length, hit: marketHit, rate: market.length ? Math.round((marketHit / market.length) * 100) : 0 },
    byAction,
    byTask: Object.values(byTask).map((bucket) => ({
      taskId: bucket.taskId,
      taskName: bucket.taskName,
      judged: bucket.judged,
      directionRate: bucket.judged ? Math.round((bucket.dirHit / bucket.judged) * 100) : 0,
      stockRate: bucket.judged ? Math.round((bucket.stockHit / bucket.judged) * 100) : 0,
    })),
    suggestions: suggestionsFor(analyses),
  }
}

export { ACTION_DIRECTION, ACTION_LABEL, RUNNING }
