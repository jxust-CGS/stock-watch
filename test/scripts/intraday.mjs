import os from 'node:os'
import path from 'node:path'
process.env.DSH_HOME = path.join(os.tmpdir(), `dsh-test-home-${process.pid}`)

const { createIntradayType } = await import('../../lib/intraday.js')
const { createTaskEngine } = await import('../../lib/tasks.js')

const quotes = new Map([
  ['600519', { code: '600519', name: '贵州茅台', price: 1410.27, changePct: 0.57, prevClose: 1402.3 }],
  ['588200', { code: '588200', name: '科创芯片ETF嘉实', price: 0.894, changePct: 0.68, prevClose: 0.888 }],
  ['09988', { code: '09988', name: '阿里巴巴-W', price: 93.8, changePct: -6.61, prevClose: 100.44 }],
])
const indices = new Map([
  ['1.000001', { name: '上证指数', price: 3120.5, changePct: 0.42 }],
  ['124.HSTECH', { name: '恒生科技', price: 5320.1, changePct: -0.85 }],
])

const state = {
  version: 2,
  settings: { sources: { enabled: { eastmoney: true, tencent: true } }, push: { enabled: false } },
  stocks: [
    { code: '600519', name: '贵州茅台', secid: '1.600519', kind: 'astock' },
    { code: '588200', name: '科创芯片ETF嘉实', secid: '1.588200', kind: 'etf' },
    { code: '09988', name: '阿里巴巴-W', secid: '116.09988', kind: 'hk' },
  ],
  snapshots: {
    '600519': { name: '贵州茅台', quote: { price: 1410.27, changePct: 0.57 }, advice: { action: 'hold', summary: '均线多头排列，量能温和。' } },
    '588200': { name: '科创芯片ETF嘉实', quote: { price: 0.894, changePct: 0.68 }, advice: { action: 'add', summary: '芯片板块放量，趋势向上。' } },
    '09988': { name: '阿里巴巴-W', quote: { price: 93.8, changePct: -6.61 }, advice: { action: 'trim', summary: '跌破 20 日线，止损优先。' } },
  },
  market: { regime: 'up', score: 22, indices: [] },
  taskMemory: {},
  tasks: [],
  taskRuns: [],
  taskReports: [],
  history: [],
  alerts: [],
  anomalyCooldowns: {},
  trash: [],
  pushLog: [],
}

const sources = {
  quotes: async (list) => ({ quotes: new Map(list.filter((s) => quotes.has(s.code)).map((s) => [s.code, quotes.get(s.code)])), missing: [], errors: [] }),
  indices: async () => indices,
  breadth: async () => ({ up: 2600, down: 2200, flat: 200, total: 5000 }),
  klineSecid: async () => ({ bars: [] }),
}

const type = createIntradayType({ getState: () => state, persist: () => {}, sources, scanAll: async () => ({ ok: true }) })

const task = { id: 'task-intraday-watch', name: '盯盘助手', type: 'intraday-watch', params: { times: '09:40,10:30,13:10,14:30,15:40', jumpPct: 1.5, indexPct: 1, scanOnKey: true }, outputs: ['panel', 'push', 'file'], enabled: true }

const manual = await type.run(task, { manual: true })
console.log('manual title:', manual.title)
console.log('manual summary:', manual.summary)
console.log('sections:', manual.sections.map((s) => `${s.heading}(${s.lines.length})`).join(', '))
console.log('pushText:\n' + manual.pushText)
console.log('html bytes:', manual.html.length)
console.log('memory:', JSON.stringify(state.taskMemory['task-intraday-watch']))

const quiet = await type.run(task, {})
console.log('quiet:', quiet.quiet, '|', quiet.output)

const engine = createTaskEngine({
  getState: () => state,
  persist: () => {},
  sources,
  scanAll: async () => ({ ok: true }),
  getStocks: () => [],
  refreshMarket: async () => state.market,
  deliver: async () => ({ ok: true }),
  review: async () => ({ total: 0, windows: {}, actions: {}, records: [] }),
})
engine.registerType(type)

state.tasks = [engine.normalizeTask(task)]
const run1 = await engine.runTask(state.tasks[0], { manual: true })
console.log('engine run:', run1.ok, run1.run.status, run1.run.trigger, 'output len', run1.run.output.length, 'outputs', JSON.stringify(run1.run.outputs))
console.log('run summary:', run1.run.summary)

const run2 = await engine.runTask(state.tasks[0], { scheduled: true })
console.log('engine quiet:', run2.ok, run2.run.status, '|', run2.run.output)
console.log('stored runs:', state.taskRuns.length, state.taskRuns.map((r) => r.status).join(','))
