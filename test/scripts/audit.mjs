import assert from 'node:assert/strict'
import { analyzeRun, summarizeReports } from '../../lib/report.js'
import { auditLines, buildProposal, diffLines } from '../../lib/audit.js'

const day = (n) => {
  const date = new Date(Date.UTC(2026, 10, 2 + n))
  return date.toISOString().slice(0, 10)
}
const series = (base, step) =>
  Array.from({ length: 12 }, (_, index) => ({ date: day(index), close: Number((base * (1 + step * index)).toFixed(3)) }))

const bench = series(4000, 0.0)
const rows = {
  '600519': series(100, 0.01),
  '588200': series(1, -0.01),
  '000063': series(28, 0.002),
  '601318': series(50, -0.02),
}
const sources = {
  klineSecid: async (secid) => ({ bars: secid === '1.000001' ? bench : rows[secid.split('.')[1]] || [] }),
}
const kindOf = { '600519': 'astock', '588200': 'etf', '000063': 'astock', '601318': 'astock' }
const stocks = Object.keys(kindOf).map((code) => ({ code, kind: kindOf[code] }))
const state = { stocks, snapshots: {}, market: { regime: 'bull' }, taskRuns: [] }

const run = {
  id: 'run-1',
  taskId: 'task-1',
  taskName: '测试任务',
  at: new Date('2026-11-02T09:30:00+08:00').getTime(),
  title: '偏强 播报',
  summary: '偏强',
  status: 'ok',
  output: [
    '600519 贵州茅台 100.00 加仓',
    '588200 科创芯片ETF 1.00 减仓',
    '000063 中兴通讯 28.00 观望',
    '601318 中国平安 50.00 加仓',
  ].join('\n'),
}

const analysis = await analyzeRun(run, { state, sources })
assert.equal(analysis.decisions.length, 4)
const byCode = Object.fromEntries(analysis.decisions.map((row) => [row.code, row]))
assert.equal(byCode['600519'].windows[1].directionHit, true)
assert.equal(byCode['600519'].windows[1].stockHit, true)
assert.ok(byCode['600519'].score >= 85, 'rising add scores high')
assert.equal(byCode['588200'].windows[1].directionHit, true)
assert.ok(byCode['588200'].score >= 85, 'falling trim scores high')
assert.equal(byCode['000063'].windows[1].directionHit, true)
assert.equal(byCode['601318'].windows[1].directionHit, false, 'add against a decline misses')
assert.ok(typeof analysis.audit.score === 'number')
assert.ok(['A', 'B', 'C', 'D'].includes(analysis.audit.grade))
assert.equal(analysis.audit.coverage.total, 4)

// A weak run must produce prompt rules plus the invalidation line.
const weakRun = {
  ...run,
  id: 'run-2',
  output: ['600519 贵州茅台 100.00 加仓', '601318 中国平安 50.00 加仓', '000063 中兴通讯 28.00 减仓'].join('\n'),
}
const weak = await analyzeRun(weakRun, { state, sources })
assert.ok(weak.audit.score < 75, `weak score ${weak.audit.score}`)
const lines = auditLines(weak)
assert.ok(lines.length >= 1)
assert.ok(lines.some((item) => item.key === 'invalid'))
assert.ok(weak.suggestions.length >= 1)

const agent = { id: 'agent-trader', name: '暴躁交易员', prompt: '旧提示词第一行', system: 'system' }
const proposal = buildProposal({ run: weakRun, task: { id: 't', name: 't' }, agent, analysis: weak })
assert.equal(proposal.supported, true)
assert.equal(proposal.target.kind, 'agent')
assert.ok(proposal.after.prompt.startsWith('旧提示词第一行'))
assert.ok(proposal.after.prompt.includes('## 审计反馈'))
assert.ok(proposal.addedLines.length >= 1)
assert.ok(proposal.diff.some((line) => line.type === 'add'))
assert.ok(proposal.reason.includes('评分'))

const diff = diffLines('a\nb\nc', 'a\nc\nd')
assert.deepEqual(diff.map((line) => line.type), ['same', 'del', 'same', 'add'])

// Rule-only tasks cannot be patched.
const blocked = buildProposal({ run: weakRun, task: { id: 'flow-task', name: 'flow', pipeline: { analyze: { mode: 'rule' } } }, agent: null, analysis: weak })
assert.equal(blocked.supported, false)

// Re-applying the same analysis yields no new lines.
const again = buildProposal({ run: weakRun, task: null, agent: { ...agent, prompt: proposal.after.prompt }, analysis: weak })
assert.equal(again.unchanged, true)

// Stats average the per-run scores.
const stats = summarizeReports([analysis, weak])
assert.ok(typeof stats.score === 'number')
assert.equal(stats.scoredRuns, 2)
assert.ok(['A', 'B', 'C', 'D'].includes(stats.grade))

console.log('test-audit: PASS', {
  strong: byCode['600519'].score,
  weak: weak.audit.score,
  grade: weak.audit.grade,
  lines: lines.map((item) => item.key),
  added: proposal.addedLines.length,
  statsScore: stats.score,
})
