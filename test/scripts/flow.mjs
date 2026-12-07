import assert from 'node:assert/strict'
import { createTaskEngine } from '../../lib/tasks.js'
import { createFlowType } from '../../lib/flow.js'
import { defaultState } from '../../lib/store.js'

const state = defaultState()
state.stocks = [
  { code: '600519', name: '贵州茅台', secid: '1.600519', market: 1, kind: 'astock' },
  { code: '588200', name: '科创芯片ETF', secid: '1.588200', market: 1, kind: 'etf' },
  { code: '09988', name: '阿里巴巴-W', secid: '116.09988', market: 116, kind: 'hk' },
]
state.snapshots = {
  '600519': { name: '贵州茅台', quote: { price: 1410, changePct: 0.57 }, advice: { action: 'hold', summary: '均线多头，持有' }, boards: [], peers: [] },
  '588200': { name: '科创芯片ETF', quote: { price: 0.894, changePct: 1.2 }, advice: { action: 'add', summary: '放量突破' }, boards: [], peers: [] },
  '09988': { name: '阿里巴巴-W', quote: { price: 93.8, changePct: -2.2 }, advice: { action: 'trim', summary: '跌破 MA20' }, boards: [], peers: [] },
}
state.market = { regime: '偏强', score: 62, aboveMa20: true, fiveDayPct: 1.2, indices: [], hk: null }
state.taskMemory['task-flow'] = { quotes: { '600519': { pct: -0.2 } } }

const quotes = new Map([
  ['600519', { price: 1412.5, changePct: 0.9, name: '贵州茅台' }],
  ['588200', { price: 0.901, changePct: 2.1, name: '科创芯片ETF' }],
  ['09988', { price: 93.1, changePct: -2.8, name: '阿里巴巴-W' }],
])
const indices = new Map([
  ['1.000001', { price: 3421, changePct: 0.42 }],
  ['124.HSTECH', { price: 5210, changePct: -0.85 }],
])
const bars = Array.from({ length: 30 }, (_, i) => ({ date: `2026-10-${String(i + 1).padStart(2, '0')}`, close: 1400 + i * 2 }))
const sources = {
  quotes: async () => ({ quotes }),
  indices: async () => indices,
  breadth: async () => ({ up: 2810, down: 1930, total: 4740 }),
  klineSecid: async () => ({ bars, source: 'mock' }),
}
let delivered = null
const engine = createTaskEngine({
  getState: () => state,
  persist: () => {},
  sources,
  scanAll: async () => {},
  getStocks: () => state.stocks,
  refreshMarket: async () => state.market,
  deliver: async (message) => {
    delivered = message
    return { ok: true }
  },
})

const llm = {
  available: () => true,
  defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-flash' }),
  complete: async () => '**弱势普跌，先减仓。**\n\n- 贵州茅台 持有，回踩 1400 观察\n- 阿里巴巴-W 减仓，跌破 92 止损',
}
engine.registerType(createFlowType({ getState: () => state, persist: () => {}, sources, scanAll: async () => {}, llm, refreshMarket: async () => state.market }))

// 1) rule mode full report
const ruleTask = engine.normalizeTask({
  id: 'task-flow',
  name: '编排规则',
  type: 'flow',
  schedule: { mode: 'times', times: ['09:40'], days: 'trading' },
  pipeline: { collect: { blocks: ['quotes', 'indices', 'breadth', 'market', 'technical'] }, analyze: { mode: 'rule', ruleSetId: 'rs-intraday' }, output: { templateId: 'ot-markdown', html: true } },
  outputs: ['panel', 'push'],
})
const ruleRun = await engine.runTask(ruleTask, { manual: true })
assert.equal(ruleRun.ok, true, ruleRun.error)
assert.equal(ruleRun.run.status, 'ok')
assert.equal(ruleRun.run.decisions.length, 3)
assert.ok(ruleRun.report.output.includes('自选播报'), ruleRun.report.output)
assert.ok(ruleRun.report.html.includes('<html'))
assert.equal(ruleRun.report.stages.length, 3)
assert.ok(state.taskMemory['task-flow'].quotes['600519'].pct === 0.9)

// 2) agent mode
const agentTask = engine.normalizeTask({
  id: 'task-agent',
  name: '编排智能体',
  type: 'flow',
  pipeline: { collect: { blocks: ['quotes', 'indices', 'breadth', 'market'] }, analyze: { mode: 'agent', agentId: 'agent-trader' }, output: { templateId: 'ot-html', html: true } },
  outputs: ['panel', 'push'],
})
const agentRun = await engine.runTask(agentTask, { manual: true })
assert.equal(agentRun.ok, true, agentRun.error)
assert.ok(agentRun.report.output.includes('=== 模型分析 ==='))
assert.ok(agentRun.report.pushText.includes('弱势普跌'))
assert.equal(delivered.channel, '')

// 3) both mode: rule hints + agent text
const bothTask = engine.normalizeTask({
  id: 'task-both',
  name: '编排混合',
  type: 'flow',
  pipeline: { collect: { blocks: ['quotes', 'indices'] }, analyze: { mode: 'both', ruleSetId: 'rs-sensitive', agentId: 'agent-brief' }, output: { templateId: 'ot-push' } },
  outputs: ['panel'],
})
const bothRun = await engine.runTask(bothTask, { manual: true })
assert.equal(bothRun.ok, true, bothRun.error)
assert.equal(bothRun.report.meta.mode, 'both')

// 4) quiet: scheduled agent run whose model says nothing changed
const quietEngine = createTaskEngine({
  getState: () => state,
  persist: () => {},
  sources,
  scanAll: async () => {},
  getStocks: () => state.stocks,
  refreshMarket: async () => state.market,
  deliver: async () => ({ ok: true }),
})
const quietLlm = {
  available: () => true,
  defaultSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-flash' }),
  complete: async () => '本轮无新进展，维持原有判断。',
}
quietEngine.registerType(createFlowType({ getState: () => state, persist: () => {}, sources, scanAll: async () => {}, llm: quietLlm, refreshMarket: async () => state.market }))
const quietTask = quietEngine.normalizeTask({
  id: 'task-quiet',
  name: '编排安静',
  type: 'flow',
  pipeline: { collect: { blocks: ['quotes'] }, analyze: { mode: 'agent', agentId: 'agent-brief' }, output: { templateId: 'ot-markdown' } },
})
const quietRun = await quietEngine.runTask(quietTask, { scheduled: true })
assert.equal(quietRun.ok, true)
assert.equal(quietRun.run.status, 'quiet', JSON.stringify(quietRun.run))

console.log('FLOW TESTS PASS')
console.log('rule title:', ruleRun.report.title)
console.log('rule summary:', ruleRun.report.summary)
console.log('rule sections:', ruleRun.report.sections.map((s) => s.id).join(','))
console.log('agent summary:', agentRun.report.summary)
console.log('quiet:', quietRun.run.summary)
