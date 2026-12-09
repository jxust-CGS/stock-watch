/**
 * Unified decision ledger.
 *
 * Folds the three places where the plugin records "what it decided" into one
 * weekly / monthly view: task runs (rule + model conclusions), pick batches
 * (sample picks with their T+5/T+10 scorecards) and the manual trade log.
 */

const DAY_MS = 86_400_000

function startOfWeek(date) {
  const value = new Date(date)
  const day = (value.getDay() + 6) % 7
  value.setHours(0, 0, 0, 0)
  return value.getTime() - day * DAY_MS
}

function monthKey(date) {
  const value = new Date(date)
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}`
}

function weekLabel(ms) {
  const start = new Date(ms)
  const end = new Date(ms + 6 * DAY_MS)
  const fmt = (value) => `${value.getMonth() + 1}/${value.getDate()}`
  return `${fmt(start)} - ${fmt(end)}`
}

function emptyBucket(key, label, kind) {
  return {
    key,
    label,
    kind,
    runs: 0,
    quiet: 0,
    decisions: 0,
    trades: 0,
    buys: 0,
    sells: 0,
    turnover: 0,
    aligned: 0,
    chased: 0,
    picks: 0,
    pickHits: 0,
    pickJudged: 0,
  }
}

function ratio(hit, judged) {
  return judged ? Math.round((hit / judged) * 1000) / 10 : null
}

function finalize(bucket) {
  return {
    ...bucket,
    turnover: Math.round(bucket.turnover * 100) / 100,
    pickHitRate: ratio(bucket.pickHits, bucket.pickJudged),
  }
}

export function buildLedger({ runs = [], trades = [], picks = [], days = 90 } = {}) {
  const span = Math.max(7, Math.min(Number(days) || 90, 365))
  const cutoff = Date.now() - span * DAY_MS
  const weeks = new Map()
  const months = new Map()

  const bucketFor = (map, at, factory) => {
    const key = factory(at)
    if (!map.has(key)) map.set(key, [])
    return map.get(key)
  }

  for (const run of runs) {
    const at = Number(run?.at) || 0
    if (!at || at < cutoff) continue
    if (run.status !== 'ok' && run.status !== 'quiet') continue
    const quiet = run.quiet === true || run.status === 'quiet' ? 1 : 0
    const decisions = Array.isArray(run.decisions) ? run.decisions.length : 0
    for (const [map, factory] of [
      [weeks, startOfWeek],
      [months, monthKey],
    ]) {
      const list = bucketFor(map, at, factory)
      const bucket = list.find((item) => item.at === at)
      if (bucket) {
        bucket.runs += 1
        bucket.quiet += quiet
      } else {
        list.push({ at, runs: 1, quiet, decisions })
      }
    }
  }

  for (const trade of trades) {
    const at = Number(trade?.at) || 0
    if (!at || at < cutoff) continue
    const amount = Math.abs((Number(trade.price) || 0) * (Number(trade.qty) || 0))
    for (const [map, factory] of [
      [weeks, startOfWeek],
      [months, monthKey],
    ]) {
      const list = bucketFor(map, at, factory)
      const bucket = list.find((item) => item.at === at)
      const target = bucket || { at, runs: 0, quiet: 0, decisions: 0 }
      if (!bucket) list.push(target)
      target.trades = (target.trades || 0) + 1
      target.turnover = (target.turnover || 0) + amount
      if (trade.side === 'buy') target.buys = (target.buys || 0) + 1
      else target.sells = (target.sells || 0) + 1
      if (trade.verdict === 'aligned') target.aligned = (target.aligned || 0) + 1
      if (trade.verdict === 'chased') target.chased = (target.chased || 0) + 1
    }
  }

  for (const pick of picks) {
    const at = Number(pick?.at) || 0
    if (!at || at < cutoff) continue
    for (const [map, factory] of [
      [weeks, startOfWeek],
      [months, monthKey],
    ]) {
      const list = bucketFor(map, at, factory)
      const bucket = list.find((item) => item.at === at) || (() => {
        const created = { at, runs: 0, quiet: 0, decisions: 0 }
        list.push(created)
        return created
      })()
      bucket.picks = (bucket.picks || 0) + (Number(pick.count) || 0)
      bucket.pickJudged = (bucket.pickJudged || 0) + (Number(pick.judged) || 0)
      bucket.pickHits = (bucket.pickHits || 0) + (Number(pick.hits) || 0)
    }
  }

  const shape = (map, kind, keyOf, labelOf) =>
    [...map.entries()]
      .sort((a, b) => (kind === 'week' ? Number(b[0]) - Number(a[0]) : b[0].localeCompare(a[0])))
      .map(([key, list]) => {
        const bucket = emptyBucket(key, labelOf(key, list), kind)
        for (const item of list) {
          bucket.runs += item.runs || 0
          bucket.quiet += item.quiet || 0
          bucket.decisions += item.decisions || 0
          bucket.trades += item.trades || 0
          bucket.buys += item.buys || 0
          bucket.sells += item.sells || 0
          bucket.turnover += item.turnover || 0
          bucket.aligned += item.aligned || 0
          bucket.chased += item.chased || 0
          bucket.picks += item.picks || 0
          bucket.pickHits += item.pickHits || 0
          bucket.pickJudged += item.pickJudged || 0
        }
        return finalize(bucket)
      })

  const weekRows = shape(weeks, 'week', (key) => key, (key) => weekLabel(Number(key)))
  const monthRows = shape(months, 'month', (key) => key, (key) => key)

  const summarize = (rows) => {
    const total = emptyBucket('all', '合计', 'all')
    for (const row of rows) {
      total.runs += row.runs
      total.quiet += row.quiet
      total.decisions += row.decisions
      total.trades += row.trades
      total.buys += row.buys
      total.sells += row.sells
      total.turnover += row.turnover
      total.aligned += row.aligned
      total.chased += row.chased
      total.picks += row.picks
      total.pickHits += row.pickHits
      total.pickJudged += row.pickJudged
    }
    return finalize(total)
  }

  return {
    days: span,
    from: cutoff,
    weeks: weekRows,
    months: monthRows,
    summary: summarize(weekRows),
    generatedAt: Date.now(),
  }
}

export function ledgerCsv(ledger) {
  const head = [
    'kind',
    'bucket',
    'runs',
    'quiet',
    'decisions',
    'trades',
    'buys',
    'sells',
    'turnover',
    'alignedTrades',
    'chasedTrades',
    'picks',
    'pickJudged',
    'pickHits',
    'pickHitRate',
  ]
  const lines = [head.join(',')]
  for (const row of [...ledger.months, ...ledger.weeks]) {
    lines.push(
      [
        row.kind,
        row.label,
        row.runs,
        row.quiet,
        row.decisions,
        row.trades,
        row.buys,
        row.sells,
        row.turnover,
        row.aligned,
        row.chased,
        row.picks,
        row.pickJudged,
        row.pickHits,
        row.pickHitRate ?? '',
      ]
        .map((cell) => {
          const text = String(cell ?? '')
          return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
        })
        .join(','),
    )
  }
  return lines.join('\n')
}
