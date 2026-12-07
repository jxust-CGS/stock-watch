import { analyzeRun, parseDecisions, summarizeReports, inferSecid } from '../../lib/report.js'

const bars = (start, closes) =>
  closes.map((close, index) => {
    const date = new Date(Date.UTC(2026, 10, 2 + index))
    return { date: `2026-11-${String(2 + index).padStart(2, '0')}`, close }
  })

// 600519: entry 11-02, T+1 11-03 up 1%, T+3 down, bench flat
const maotai = bars('2026-11-02', [100, 101, 102, 99, 98])
const etf = bars('2026-11-02', [100, 100.05, 100.1, 100.2, 100.4])
const bench = bars('2026-11-02', [100, 100, 100, 100, 100])

const sources = {
  async klineSecid(secid) {
    if (secid === '1.600519') return { bars: maotai }
    if (secid === '1.588200') return { bars: etf }
    if (secid === '1.000001') return { bars: bench }
    return { bars: [] }
  },
}

const output = [
  '📊 大盘：偏强，上证 +0.42%',
  '⚪ 贵州茅台 600519 100.00 +0.57% · 持有',
  '🟡 科创芯片ETF 588200 100.00 +0.10% · 观望',
  '🔴 中国平安 601318 50.00 -1.20% · 减仓',
].join('\n')

const parsed = parseDecisions(output)
console.log('parsed', parsed.length, JSON.stringify(parsed))

const run = { id: 'run-1', taskId: 't1', taskName: '盯盘助手 · 规则', at: Date.UTC(2026, 10, 2, 2, 30), title: '盯盘播报', summary: '偏强 · 上证 +0.42%', status: 'ok', output }
const analysis = await analyzeRun(run, { state: { stocks: [], market: null }, sources })
console.log('entry', analysis.entryDate, 'call', analysis.marketCall, 'judged', analysis.judged)
for (const row of analysis.decisions) console.log(row.code, row.action, JSON.stringify(row.windows[1]))
console.log('suggestions', analysis.suggestions.map((item) => item.title))

const pendingRun = { ...run, id: 'run-2', at: Date.UTC(2026, 10, 20, 2, 30) }
const pending = await analyzeRun(pendingRun, { state: { stocks: [], market: null }, sources })
console.log('pending judged', pending.judged, 'price', pending.decisions[0]?.price)

const stats = summarizeReports([analysis, pending])
console.log('stats', JSON.stringify({ runs: stats.runs, judged: stats.judged, pending: stats.pending, direction: stats.direction, stock: stats.stock, market: stats.market, byAction: stats.byAction, byTask: stats.byTask }))
console.log('stats suggestions', stats.suggestions.map((item) => item.level + ':' + item.title))
console.log('inferSecid', inferSecid('000063', 'astock'), inferSecid('09988', 'hk'), inferSecid('588200', 'etf'), inferSecid('600519', 'astock'))

const ok =
  parsed.length === 3 &&
  analysis.decisions[0].action === 'hold' &&
  analysis.decisions[0].windows[1].directionHit === true &&
  analysis.decisions[2].windows[1] === null &&
  pending.judged === 0 &&
  stats.direction.judged === 2 &&
  inferSecid('09988', 'hk') === '116.09988'
console.log(ok ? 'REPORT TEST PASS' : 'REPORT TEST FAIL')
